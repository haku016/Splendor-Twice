import { PROTOCOL_VERSION, type RoomView, type ServerMessage } from '@encore/protocol';
import { describe, expect, it } from 'vitest';
import { MAX_BACKOFF_MS, RoomClient, type ClientDeps, type Snapshot, type SocketLike } from '../src/net/client';

class FakeSocket implements SocketLike {
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: unknown[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.serverClose(1000);
  }
  // test helpers
  serverOpen() {
    this.readyState = 1;
    this.onopen?.();
  }
  push(msg: ServerMessage) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
  serverClose(code: number) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.({ code });
  }
}

function harness(token: string | null = null) {
  FakeSocket.all = [];
  const timers: Array<{ at: number; fn: () => void; id: number }> = [];
  let now = 0;
  let nextId = 1;
  const events = new EventTarget();
  const tokens: Array<string | null> = [];
  const snaps: Snapshot[] = [];
  const deps: ClientDeps = {
    createSocket: (url) => new FakeSocket(url),
    setTimeout: (fn, ms) => {
      const id = nextId++;
      timers.push({ at: now + ms, fn, id });
      return id;
    },
    clearTimeout: (id) => {
      const i = timers.findIndex((t) => t.id === id);
      if (i >= 0) timers.splice(i, 1);
    },
    random: () => 0.5,
    events,
    isVisible: () => true,
  };
  const client = new RoomClient({
    url: 'wss://server.test/api/rooms/ABCDEF/ws',
    token,
    deps,
    onToken: (t) => tokens.push(t),
    onChange: (s) => snaps.push(s),
  });
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const t = timers[0];
      if (!t || t.at > end) break;
      timers.shift();
      now = t.at;
      t.fn();
    }
    now = end;
  };
  const sock = () => FakeSocket.all[FakeSocket.all.length - 1]!;
  return { client, tokens, snaps, advance, sock, events, timers, now: () => now, last: () => snaps[snaps.length - 1]! };
}

const room = (version: number, extra: Partial<RoomView> = {}): RoomView => ({
  code: 'ABCDEF',
  status: 'playing',
  hostId: 's1',
  seats: [],
  version,
  game: null,
  log: [],
  abandonedBy: null,
  you: 's1',
  ...extra,
});

describe('RoomClient', () => {
  it('sends hello with the stored token as the first message, never on the URL', () => {
    const h = harness('secret-token');
    h.client.start();
    expect(h.sock().url).not.toContain('secret-token');
    expect(h.last().conn).toBe('connecting');
    h.sock().serverOpen();
    expect(h.sock().sent[0]).toEqual({ t: 'hello', v: PROTOCOL_VERSION, token: 'secret-token' });
  });

  it('stores a new token from welcome and reports the room', () => {
    const h = harness();
    h.client.start();
    h.sock().serverOpen();
    h.sock().push({ t: 'welcome', seatId: null });
    h.client.join('Lan', '123456');
    expect(h.sock().sent[1]).toEqual({ t: 'join', name: 'Lan', pin: '123456' });
    h.sock().push({ t: 'welcome', seatId: 's1', token: 'tok-1' });
    h.sock().push({ t: 'room', room: room(3) });
    expect(h.tokens).toEqual(['tok-1']);
    expect(h.last()).toMatchObject({ conn: 'open', seatId: 's1', room: { version: 3 } });
  });

  it('resends an unacknowledged action with the same id after reconnecting', () => {
    const h = harness('tok');
    h.client.start();
    h.sock().serverOpen();
    h.sock().push({ t: 'welcome', seatId: 's1' });
    h.sock().push({ t: 'room', room: room(7) });
    h.client.act({ type: 'takeSame', gem: 'red' });
    const first = h.sock().sent[1] as { actionId: string; expectedVersion: number };
    expect(first).toMatchObject({ t: 'action', expectedVersion: 7, action: { type: 'takeSame', gem: 'red' } });
    expect(first.actionId.length).toBeGreaterThanOrEqual(8);
    expect(h.last().pending).toBe(true);

    h.sock().serverClose(1006);
    expect(h.last().conn).toBe('offline');
    h.advance(MAX_BACKOFF_MS);
    h.sock().serverOpen();
    h.sock().push({ t: 'welcome', seatId: 's1' });
    expect(h.sock().sent).toEqual([
      { t: 'hello', v: PROTOCOL_VERSION, token: 'tok' },
      { t: 'action', actionId: first.actionId, expectedVersion: 7, action: { type: 'takeSame', gem: 'red' } },
    ]);
    h.sock().push({ t: 'ack', actionId: first.actionId, ok: true });
    expect(h.last().pending).toBe(false);
  });

  it('refuses a second action while one is pending', () => {
    const h = harness('tok');
    h.client.start();
    h.sock().serverOpen();
    h.sock().push({ t: 'welcome', seatId: 's1' });
    h.sock().push({ t: 'room', room: room(1) });
    expect(h.client.act({ type: 'pass' })).toBe(true);
    expect(h.client.act({ type: 'pass' })).toBe(false);
    expect(h.sock().sent.filter((m) => (m as { t: string }).t === 'action')).toHaveLength(1);
  });

  it('reports a rejected action and clears it', () => {
    const h = harness('tok');
    h.client.start();
    h.sock().serverOpen();
    h.sock().push({ t: 'welcome', seatId: 's1' });
    h.sock().push({ t: 'room', room: room(1) });
    h.client.act({ type: 'pass' });
    const id = (h.sock().sent[1] as { actionId: string }).actionId;
    h.sock().push({ t: 'ack', actionId: id, ok: false, code: 'STALE_VERSION' });
    expect(h.last()).toMatchObject({ pending: false, error: 'STALE_VERSION' });
  });

  it('backs off with jitter up to about ten seconds', () => {
    const h = harness();
    h.client.start();
    const gaps: number[] = [];
    for (let i = 0; i < 8; i++) {
      h.sock().serverClose(1006);
      const t = h.timers[h.timers.length - 1]!;
      gaps.push(t.at - h.now());
      h.advance(t.at - h.now());
    }
    // Grows, then stays capped; jitter keeps it between half and the full step.
    expect(gaps[1]!).toBeGreaterThan(gaps[0]!);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(MAX_BACKOFF_MS);
    expect(gaps[7]!).toBeGreaterThanOrEqual(MAX_BACKOFF_MS / 2);
    expect(FakeSocket.all.length).toBe(9);
  });

  it('reconnects at once when the network returns or the page becomes visible', () => {
    const h = harness('tok');
    h.client.start();
    h.sock().serverClose(1006);
    const count = FakeSocket.all.length;
    h.events.dispatchEvent(new Event('online'));
    expect(FakeSocket.all.length).toBe(count + 1);
    h.sock().serverClose(1006);
    h.events.dispatchEvent(new Event('visibilitychange'));
    expect(FakeSocket.all.length).toBe(count + 2);
  });

  it('stops for good when the seat was opened elsewhere', () => {
    const h = harness('tok');
    h.client.start();
    h.sock().serverOpen();
    h.sock().push({ t: 'replaced' });
    h.sock().serverClose(4001);
    expect(h.last().conn).toBe('replaced');
    const count = FakeSocket.all.length;
    h.advance(60_000);
    h.events.dispatchEvent(new Event('online'));
    expect(FakeSocket.all.length).toBe(count);
  });

  it('forgets an invalid session token and stays connected as a guest', () => {
    const h = harness('old');
    h.client.start();
    h.sock().serverOpen();
    h.sock().push({ t: 'error', code: 'SESSION_INVALID' });
    h.sock().push({ t: 'welcome', seatId: null });
    expect(h.tokens).toEqual([null]);
    expect(h.last()).toMatchObject({ conn: 'open', seatId: null });
  });

  it('stops when the room does not exist or the app must reload', () => {
    const a = harness();
    a.client.start();
    a.sock().serverOpen();
    a.sock().push({ t: 'error', code: 'ROOM_NOT_FOUND' });
    a.sock().serverClose(4004);
    expect(a.last().conn).toBe('notFound');
    const b = harness();
    b.client.start();
    b.sock().serverOpen();
    b.sock().push({ t: 'reload' });
    b.sock().serverClose(4002);
    expect(b.last().conn).toBe('reload');
  });

  it('closes a silent connection and reconnects', () => {
    const h = harness('tok');
    h.client.start();
    h.sock().serverOpen();
    h.sock().push({ t: 'welcome', seatId: 's1' });
    const count = FakeSocket.all.length;
    h.advance(120_000);
    expect(FakeSocket.all.length).toBeGreaterThan(count);
  });

  it('stop() closes the socket and never reconnects', () => {
    const h = harness('tok');
    h.client.start();
    h.sock().serverOpen();
    h.client.stop();
    const count = FakeSocket.all.length;
    h.advance(60_000);
    h.events.dispatchEvent(new Event('online'));
    expect(FakeSocket.all.length).toBe(count);
  });
});
