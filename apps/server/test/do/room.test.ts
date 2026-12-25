import { env, exports } from 'cloudflare:workers';
import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { legalActions, stateFromView } from '@encore/engine';
import {
  CLOSE_REPLACED,
  PROTOCOL_VERSION,
  type ClientMessage,
  type RoomView,
  type ServerMessage,
} from '@encore/protocol';
import { describe, expect, it } from 'vitest';
import { ROOM_TTL_MS } from '../../src/room';

const ORIGIN = 'http://localhost:5173';
const BASE = 'https://encore.test';

async function createRoom(origin = ORIGIN): Promise<Response> {
  return exports.default.fetch(new Request(`${BASE}/api/rooms`, { method: 'POST', headers: { Origin: origin } }));
}

async function newCode(): Promise<string> {
  const res = await createRoom();
  expect(res.status).toBe(201);
  return ((await res.json()) as { code: string }).code;
}

/** A test client that buffers everything the server sends. */
class Client {
  inbox: ServerMessage[] = [];
  closed: { code: number } | null = null;
  private waiters: Array<() => void> = [];

  private constructor(readonly ws: WebSocket) {
    ws.addEventListener('message', (e) => {
      this.inbox.push(JSON.parse(e.data as string) as ServerMessage);
      this.wake();
    });
    ws.addEventListener('close', (e) => {
      this.closed = { code: e.code };
      this.wake();
    });
  }

  static async open(code: string, origin = ORIGIN): Promise<Client> {
    const res = await exports.default.fetch(
      new Request(`${BASE}/api/rooms/${code}/ws`, { headers: { Upgrade: 'websocket', Origin: origin } }),
    );
    expect(res.status).toBe(101);
    const ws = res.webSocket!;
    ws.accept();
    return new Client(ws);
  }

  private wake(): void {
    const w = this.waiters;
    this.waiters = [];
    for (const f of w) f();
  }

  send(msg: ClientMessage): void {
    this.ws.send(JSON.stringify(msg));
  }

  /** Wait for (and consume) the first message matching `pred`. */
  async next<T extends ServerMessage>(pred: (m: ServerMessage) => m is T, ms?: number): Promise<T>;
  async next(pred: (m: ServerMessage) => boolean, ms?: number): Promise<ServerMessage>;
  async next(pred: (m: ServerMessage) => boolean, ms = 4000): Promise<ServerMessage> {
    const deadline = Date.now() + ms;
    for (;;) {
      const i = this.inbox.findIndex(pred);
      if (i >= 0) return this.inbox.splice(i, 1)[0]!;
      if (Date.now() > deadline) throw new Error(`timeout; inbox: ${JSON.stringify(this.inbox).slice(0, 400)}`);
      await new Promise<void>((resolve) => {
        this.waiters.push(resolve);
        setTimeout(resolve, 50);
      });
    }
  }

  /** Latest room view, waiting until `pred` holds for it. */
  async room(pred: (r: RoomView) => boolean = () => true, ms = 4000): Promise<RoomView> {
    const deadline = Date.now() + ms;
    for (;;) {
      // Newest matching view wins; older room views are stale and dropped.
      let last = -1;
      this.inbox.forEach((m, i) => {
        if (m.t === 'room' && pred(m.room)) last = i;
      });
      if (last >= 0) {
        const hit = this.inbox[last] as Extract<ServerMessage, { t: 'room' }>;
        this.inbox = this.inbox.filter((m, i) => i >= last || m.t !== 'room');
        return hit.room;
      }
      if (Date.now() > deadline) throw new Error(`timeout; inbox: ${JSON.stringify(this.inbox).slice(0, 400)}`);
      await new Promise<void>((resolve) => {
        this.waiters.push(resolve);
        setTimeout(resolve, 50);
      });
    }
  }

  async waitClosed(ms = 4000): Promise<{ code: number }> {
    const deadline = Date.now() + ms;
    while (!this.closed) {
      if (Date.now() > deadline) throw new Error('socket did not close');
      await new Promise((r) => setTimeout(r, 20));
    }
    return this.closed;
  }

  close(): void {
    try {
      this.ws.close(1000, 'bye');
    } catch {
      // ignore
    }
  }
}

const isWelcome = (m: ServerMessage): m is Extract<ServerMessage, { t: 'welcome' }> => m.t === 'welcome';
const isAck = (m: ServerMessage): m is Extract<ServerMessage, { t: 'ack' }> => m.t === 'ack';
const isError = (m: ServerMessage): m is Extract<ServerMessage, { t: 'error' }> => m.t === 'error';

async function joinAs(code: string, name: string, pin = '123456') {
  const c = await Client.open(code);
  c.send({ t: 'hello', v: PROTOCOL_VERSION });
  await c.next(isWelcome);
  c.send({ t: 'join', name, pin });
  const w = await c.next((m): m is Extract<ServerMessage, { t: 'welcome' }> => m.t === 'welcome' && !!m.token);
  return { c, seatId: w.seatId!, token: w.token! };
}

async function startedRoom(names = ['Lan', 'Minh']) {
  const code = await newCode();
  const players = [];
  for (const n of names) players.push(await joinAs(code, n));
  players[0]!.c.send({ t: 'start' });
  for (const p of players) await p.c.room((r) => r.status === 'playing');
  return { code, players };
}

function currentOf(view: RoomView): string {
  return view.game!.players[view.game!.current]!.id;
}

describe('worker routes', () => {
  it('answers health checks', async () => {
    const res = await exports.default.fetch(new Request(`${BASE}/api/health`));
    expect(await res.json()).toEqual({ ok: true });
  });

  it('creates rooms only for allowed origins, with readable codes', async () => {
    expect((await createRoom('https://evil.example')).status).toBe(403);
    const code = await newCode();
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    const pre = await exports.default.fetch(
      new Request(`${BASE}/api/rooms`, { method: 'OPTIONS', headers: { Origin: ORIGIN } }),
    );
    expect(pre.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
  });

  it('refuses websocket upgrades from other origins or without Upgrade', async () => {
    const code = await newCode();
    const bad = await exports.default.fetch(
      new Request(`${BASE}/api/rooms/${code}/ws`, { headers: { Upgrade: 'websocket', Origin: 'https://evil.example' } }),
    );
    expect(bad.status).toBe(403);
    const plain = await exports.default.fetch(new Request(`${BASE}/api/rooms/${code}/ws`, { headers: { Origin: ORIGIN } }));
    expect(plain.status).toBe(426);
  });

  it('has no test hooks unless E2E_HOOKS is set', async () => {
    const { code } = await startedRoom();
    const res = await exports.default.fetch(
      new Request(`${BASE}/api/test/rooms/${code}/scenario/discard`, { method: 'POST', headers: { Origin: ORIGIN } }),
    );
    expect(res.status).toBe(404);
  });

  it('tells clients of an unknown room that it does not exist', async () => {
    const c = await Client.open('ZZZZZZ');
    c.send({ t: 'hello', v: PROTOCOL_VERSION });
    expect(await c.next(isError)).toMatchObject({ code: 'ROOM_NOT_FOUND' });
  });
});

describe('room sessions', () => {
  it('rejects malformed messages and messages before hello', async () => {
    const c = await Client.open(await newCode());
    c.ws.send('{not json');
    expect(await c.next(isError)).toMatchObject({ code: 'BAD_MESSAGE' });
    c.send({ t: 'start' });
    expect(await c.next(isError)).toMatchObject({ code: 'HELLO_FIRST' });
  });

  it('asks an outdated client to reload', async () => {
    const c = await Client.open(await newCode());
    c.ws.send(JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION + 1 }));
    await c.next((m) => m.t === 'reload');
  });

  it('resumes the same seat from a stored token after a reload', async () => {
    const code = await newCode();
    const lan = await joinAs(code, 'Lan');
    lan.c.close();
    const again = await Client.open(code);
    again.send({ t: 'hello', v: PROTOCOL_VERSION, token: lan.token });
    expect((await again.next(isWelcome)).seatId).toBe(lan.seatId);
    expect((await again.room()).you).toBe(lan.seatId);
  });

  it('shows who is online', async () => {
    const code = await newCode();
    const lan = await joinAs(code, 'Lan');
    const minh = await joinAs(code, 'Minh');
    expect((await lan.c.room((r) => r.seats.length === 2)).seats.every((s) => s.online)).toBe(true);
    minh.c.close();
    const r = await lan.c.room((v) => v.seats.some((s) => !s.online));
    expect(r.seats.find((s) => s.id === minh.seatId)!.online).toBe(false);
  });

  it('closes the older tab with "replaced" when the same seat connects again', async () => {
    const code = await newCode();
    const lan = await joinAs(code, 'Lan');
    const tab2 = await Client.open(code);
    tab2.send({ t: 'hello', v: PROTOCOL_VERSION, token: lan.token });
    expect((await tab2.next(isWelcome)).seatId).toBe(lan.seatId);
    await lan.c.next((m) => m.t === 'replaced');
    expect((await lan.c.waitClosed()).code).toBe(CLOSE_REPLACED);
  });

  it('logs in with name and PIN from a new device and kicks the old one', async () => {
    const code = await newCode();
    const lan = await joinAs(code, 'Lan', '246810');
    const phone = await Client.open(code);
    phone.send({ t: 'hello', v: PROTOCOL_VERSION });
    await phone.next(isWelcome);
    phone.send({ t: 'join', name: 'lan', pin: '000000' });
    expect(await phone.next(isError)).toMatchObject({ code: 'WRONG_PIN' });
    phone.send({ t: 'join', name: 'lan', pin: '246810' });
    const w = await phone.next((m): m is Extract<ServerMessage, { t: 'welcome' }> => m.t === 'welcome' && !!m.token);
    expect(w.seatId).toBe(lan.seatId);
    await lan.c.next((m) => m.t === 'replaced');
    // The old token no longer works.
    const old = await Client.open(code);
    old.send({ t: 'hello', v: PROTOCOL_VERSION, token: lan.token });
    expect(await old.next(isError)).toMatchObject({ code: 'SESSION_INVALID' });
  });
});

describe('playing', () => {
  it('applies an action once, acknowledges it and broadcasts private views', async () => {
    const { players } = await startedRoom();
    const view = await players[0]!.c.room();
    const turn = players.find((p) => p.seatId === currentOf(view))!;
    const myView = turn === players[0] ? view : await turn.c.room();
    const action = legalActions(stateFromView(myView.game!), turn.seatId)[0]!;
    const msg: ClientMessage = { t: 'action', actionId: 'dup-action-1', expectedVersion: myView.version, action };
    turn.c.send(msg);
    expect(await turn.c.next(isAck)).toEqual({ t: 'ack', actionId: 'dup-action-1', ok: true });
    const after = await turn.c.room((r) => r.version === myView.version + 1);
    // Same actionId again (e.g. after a dropped connection): same answer, nothing applied.
    turn.c.send(msg);
    expect(await turn.c.next(isAck)).toEqual({ t: 'ack', actionId: 'dup-action-1', ok: true });
    expect((await turn.c.room()).version).toBe(after.version);
  });

  it('rejects stale versions and out-of-turn moves', async () => {
    const { players } = await startedRoom();
    const view = await players[0]!.c.room();
    const idle = players.find((p) => p.seatId !== currentOf(view))!;
    idle.c.send({ t: 'action', actionId: 'out-of-turn-1', expectedVersion: view.version, action: { type: 'pass' } });
    expect(await idle.c.next(isAck)).toMatchObject({ ok: false, code: 'NOT_YOUR_TURN' });
    idle.c.send({ t: 'action', actionId: 'stale-ver-01', expectedVersion: view.version - 1, action: { type: 'pass' } });
    expect(await idle.c.next(isAck)).toMatchObject({ ok: false, code: 'STALE_VERSION' });
  });

  it('keeps the game through a Durable Object restart', async () => {
    const { code, players } = await startedRoom();
    const before = await players[0]!.c.room();
    for (const p of players) p.c.close();
    const stub = env.ROOMS.getByName(code);
    await evictDurableObject(stub, { webSockets: 'close' });
    const c = await Client.open(code);
    c.send({ t: 'hello', v: PROTOCOL_VERSION, token: players[0]!.token });
    const after = await c.room();
    expect(after.status).toBe('playing');
    expect(after.version).toBe(before.version);
    expect(after.game).toEqual(before.game);
  });

  it('never sends deck order, seeds or face-down reserves to other players', async () => {
    const { players } = await startedRoom();
    const view = await players[0]!.c.room();
    const turn = players.find((p) => p.seatId === currentOf(view))!;
    const other = players.find((p) => p !== turn)!;
    turn.c.send({ t: 'action', actionId: 'reserve-deck-1', expectedVersion: view.version, action: { type: 'reserveDeck', tier: 1 } });
    await turn.c.next(isAck);
    const mine = await turn.c.room((r) => r.version === view.version + 1);
    const hidden = mine.game!.players.find((p) => p.id === turn.seatId)!.reserved[0]!.cardId!;
    const theirs = await other.c.room((r) => r.version === view.version + 1);
    const raw = JSON.stringify(theirs);
    expect(raw).not.toContain(`"${hidden}"`);
    expect(raw).not.toMatch(/seed|pinHash|tokenHash|"decks"/);
    const stub = env.ROOMS.getByName((await players[0]!.c.room()).code);
    await runInDurableObject(stub, async (_room, state) => {
      const stored = (await state.storage.get('room')) as { seats: Array<{ pinHash: string }> };
      expect(stored.seats[0]!.pinHash).toMatch(/^[0-9a-f]{64}$/);
    });
  });

  it('lets a player abandon the game and tells everyone who did', async () => {
    const { players } = await startedRoom();
    players[1]!.c.send({ t: 'abandon' });
    const r = await players[0]!.c.room((v) => v.status === 'abandoned');
    expect(r.abandonedBy).toBe('Minh');
  });
});

describe('expiry', () => {
  it('schedules an alarm and deletes rooms idle for the TTL', async () => {
    const code = await newCode();
    const stub = env.ROOMS.getByName(code);
    await runInDurableObject(stub, async (_room, state) => {
      expect(await state.storage.getAlarm()).not.toBeNull();
      const rec = (await state.storage.get('room')) as { lastActive: number };
      await state.storage.put('room', { ...rec, lastActive: Date.now() - ROOM_TTL_MS - 1000 });
    });
    await evictDurableObject(stub);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    await runInDurableObject(stub, async (_room, state) => {
      expect(await state.storage.get('room')).toBeUndefined();
    });
  });

  it('keeps an active room and moves its alarm forward', async () => {
    const code = await newCode();
    const stub = env.ROOMS.getByName(code);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    await runInDurableObject(stub, async (_room, state) => {
      expect(await state.storage.get('room')).toBeDefined();
      expect(await state.storage.getAlarm()).toBeGreaterThan(Date.now());
    });
  });
});
