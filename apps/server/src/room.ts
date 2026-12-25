import { DurableObject } from 'cloudflare:workers';
import {
  CLOSE_NOT_FOUND,
  CLOSE_RELOAD,
  CLOSE_REPLACED,
  PROTOCOL_VERSION,
  parseClientMessage,
  type ClientMessage,
  type ServerMessage,
} from '@encore/protocol';
import { abandon, act, applyScenario, join, migrate, newRecord, resume, roomView, start, type RoomRecord } from './core';

/** Rooms with no activity for this long are deleted by an alarm. */
export const ROOM_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 10_000;
const RATE_MAX = 40;
const OPEN = 1;

interface Attachment {
  seatId: string | null;
  hello: boolean;
}

/** One Durable Object per room. Storage holds the only authoritative copy of the game. */
export class Room extends DurableObject<Env> {
  private record: RoomRecord | null = null;
  private queue: Promise<void> = Promise.resolve();
  private rate = new WeakMap<WebSocket, { n: number; since: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Runs again after eviction or hibernation: always rebuild from storage.
    ctx.blockConcurrencyWhile(async () => {
      const raw = await ctx.storage.get('room');
      this.record = raw ? migrate(raw) : null;
    });
  }

  /** Called by the Worker when a room code is generated. Returns false if the code is taken. */
  async create(code: string): Promise<boolean> {
    if (this.record) return false;
    await this.persist(newRecord(code, Date.now()));
    return true;
  }

  /** Browser tests only: the Worker exposes this when E2E_HOOKS is set. */
  async scenario(name: string): Promise<boolean> {
    if (!this.record) return false;
    const res = applyScenario(this.record, name, Date.now());
    if (!res.ok) return false;
    await this.persist(res.record);
    this.broadcast();
    return true;
  }

  override async fetch(): Promise<Response> {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ seatId: null, hello: false } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, message: ArrayBuffer | string): Promise<void> {
    // Serialise handling: PIN hashing awaits outside storage, so messages could otherwise interleave.
    const run = this.queue.then(() => this.handle(ws, message));
    this.queue = run.catch(() => {});
    await run;
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    try {
      ws.close(code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code) ? code : 1000, reason);
    } catch {
      // Already closed.
    }
    this.broadcast(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    this.broadcast(ws);
  }

  override async alarm(): Promise<void> {
    const r = this.record;
    if (!r) return;
    const expires = r.lastActive + ROOM_TTL_MS;
    if (Date.now() < expires) {
      await this.ctx.storage.setAlarm(expires);
      return;
    }
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.close(CLOSE_NOT_FOUND, 'room expired');
      } catch {
        // ignore
      }
    }
    await this.ctx.storage.deleteAll();
    this.record = null;
  }

  // ------------------------------------------------------------------ internals

  private send(ws: WebSocket, msg: ServerMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // Socket went away; presence is recomputed on close.
    }
  }

  private attachment(ws: WebSocket): Attachment {
    return (ws.deserializeAttachment() as Attachment | null) ?? { seatId: null, hello: false };
  }

  private online(except?: WebSocket): Set<string> {
    const ids = new Set<string>();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except || ws.readyState !== OPEN) continue;
      const a = this.attachment(ws);
      if (a.seatId) ids.add(a.seatId);
    }
    return ids;
  }

  /** Send each connection its own view of the room. */
  private broadcast(except?: WebSocket): void {
    if (!this.record) return;
    const online = this.online(except);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except || ws.readyState !== OPEN) continue;
      const a = this.attachment(ws);
      if (!a.hello) continue;
      this.send(ws, { t: 'room', room: roomView(this.record, a.seatId, online) });
    }
  }

  /** Persist first, cache second, then let the caller notify clients. */
  private async persist(next: RoomRecord): Promise<void> {
    await this.ctx.storage.put('room', next);
    this.record = next;
    await this.ctx.storage.setAlarm(next.lastActive + ROOM_TTL_MS);
  }

  /** A seat is used by one connection at a time; older ones are told and closed. */
  private claimSeat(ws: WebSocket, seatId: string): void {
    ws.serializeAttachment({ seatId, hello: true } satisfies Attachment);
    for (const other of this.ctx.getWebSockets()) {
      if (other === ws) continue;
      if (this.attachment(other).seatId !== seatId) continue;
      other.serializeAttachment({ seatId: null, hello: false } satisfies Attachment);
      this.send(other, { t: 'replaced' });
      try {
        other.close(CLOSE_REPLACED, 'opened elsewhere');
      } catch {
        // ignore
      }
    }
  }

  private allow(ws: WebSocket): boolean {
    const now = Date.now();
    const r = this.rate.get(ws);
    if (!r || now - r.since > RATE_WINDOW_MS) {
      this.rate.set(ws, { n: 1, since: now });
      return true;
    }
    r.n++;
    return r.n <= RATE_MAX;
  }

  private async handle(ws: WebSocket, message: ArrayBuffer | string): Promise<void> {
    if (!this.allow(ws)) return this.send(ws, { t: 'error', code: 'RATE_LIMITED', retryAfterMs: RATE_WINDOW_MS });
    const text = typeof message === 'string' ? message : new TextDecoder().decode(message);
    const parsed = parseClientMessage(text);
    if (!parsed.ok) return this.send(ws, { t: 'error', code: 'BAD_MESSAGE' });
    const msg: ClientMessage = parsed.msg;

    if (!this.record) {
      this.send(ws, { t: 'error', code: 'ROOM_NOT_FOUND' });
      ws.close(CLOSE_NOT_FOUND, 'room not found');
      return;
    }
    if (msg.t === 'ping') return this.send(ws, { t: 'pong' });

    const att = this.attachment(ws);
    if (msg.t === 'hello') {
      if (msg.v !== PROTOCOL_VERSION) {
        this.send(ws, { t: 'reload' });
        ws.close(CLOSE_RELOAD, 'protocol changed');
        return;
      }
      const seatId = msg.token ? await resume(this.record, msg.token) : null;
      if (msg.token && !seatId) this.send(ws, { t: 'error', code: 'SESSION_INVALID' });
      if (seatId) this.claimSeat(ws, seatId);
      else ws.serializeAttachment({ seatId: null, hello: true } satisfies Attachment);
      this.send(ws, { t: 'welcome', seatId });
      this.broadcast();
      return;
    }
    if (!att.hello) return this.send(ws, { t: 'error', code: 'HELLO_FIRST' });

    const now = Date.now();
    switch (msg.t) {
      case 'join': {
        const res = await join(this.record, msg.name, msg.pin, now);
        if (res.record !== this.record) await this.persist(res.record);
        if (!res.ok) {
          return this.send(ws, { t: 'error', code: res.code, ...(res.retryAfterMs ? { retryAfterMs: res.retryAfterMs } : {}) });
        }
        this.claimSeat(ws, res.seatId);
        this.send(ws, { t: 'welcome', seatId: res.seatId, token: res.token });
        this.broadcast();
        return;
      }
      case 'start':
      case 'abandon': {
        if (!att.seatId) return this.send(ws, { t: 'error', code: 'NOT_SEATED' });
        const res =
          msg.t === 'start'
            ? start(this.record, att.seatId, crypto.getRandomValues(new Uint32Array(1))[0]!, now)
            : abandon(this.record, att.seatId, now);
        if (!res.ok) return this.send(ws, { t: 'error', code: res.code });
        await this.persist(res.record);
        this.broadcast();
        return;
      }
      case 'action': {
        if (!att.seatId) return this.send(ws, { t: 'error', code: 'NOT_SEATED' });
        const res = act(this.record, att.seatId, msg, now);
        if (res.changed) await this.persist(res.record);
        this.send(ws, res.ack);
        if (res.changed) this.broadcast();
        else this.send(ws, { t: 'room', room: roomView(this.record, att.seatId, this.online()) });
        return;
      }
    }
  }
}
