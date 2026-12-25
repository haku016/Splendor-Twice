import type { Action } from '@encore/engine';
import {
  CLOSE_NOT_FOUND,
  CLOSE_RELOAD,
  CLOSE_REPLACED,
  PROTOCOL_VERSION,
  type ClientMessage,
  type RoomView,
  type ServerMessage,
} from '@encore/protocol';

/*
 * One WebSocket per room screen. The server is the only source of truth: after every
 * (re)connect we get a full room view, never a diff. Unacknowledged actions are resent
 * with the same actionId, which the server deduplicates.
 */

export const MAX_BACKOFF_MS = 10_000;
const BASE_BACKOFF_MS = 500;
const PING_EVERY_MS = 20_000;
const SILENT_LIMIT_MS = 50_000;

export type ConnState = 'connecting' | 'open' | 'offline' | 'replaced' | 'notFound' | 'reload';

export interface Snapshot {
  conn: ConnState;
  room: RoomView | null;
  seatId: string | null;
  /** True while an action waits for its ack; the UI locks its buttons. */
  pending: boolean;
  /** Last error code from the server, for a short message. */
  error: string | null;
  retryAfterMs: number | null;
}

export interface SocketLike {
  readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: (() => void) | null;
  onmessage: ((e: { data: string }) => void) | null;
  onclose: ((e: { code: number }) => void) | null;
  onerror: (() => void) | null;
}

export interface ClientDeps {
  createSocket(url: string): SocketLike;
  setTimeout(fn: () => void, ms: number): number;
  clearTimeout(id: number): void;
  random(): number;
  /** Receives 'online' and 'visibilitychange'. */
  events: EventTarget;
  isVisible(): boolean;
}

export function browserDeps(): ClientDeps {
  const events = new EventTarget();
  const forward = (type: string) => () => events.dispatchEvent(new Event(type));
  window.addEventListener('online', forward('online'));
  document.addEventListener('visibilitychange', forward('visibilitychange'));
  window.addEventListener('pageshow', forward('visibilitychange'));
  return {
    createSocket: (url) => new WebSocket(url) as unknown as SocketLike,
    setTimeout: (fn, ms) => window.setTimeout(fn, ms),
    clearTimeout: (id) => window.clearTimeout(id),
    random: Math.random,
    events,
    isVisible: () => document.visibilityState !== 'hidden',
  };
}

export interface ClientOptions {
  url: string;
  token: string | null;
  deps: ClientDeps;
  /** Persist a new session token, or forget it (null). */
  onToken(token: string | null): void;
  onChange(s: Snapshot): void;
}

function newActionId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return [...bytes].map((b) => b.toString(36).padStart(2, '0')).join('');
}

type PendingAction = Extract<ClientMessage, { t: 'action' }>;

export class RoomClient {
  private ws: SocketLike | null = null;
  private token: string | null;
  private attempt = 0;
  private retryTimer: number | null = null;
  private pingTimer: number | null = null;
  private lastHeard = 0;
  private clock = 0;
  private stopped = false;
  private pendingAction: PendingAction | null = null;
  private snap: Snapshot = { conn: 'connecting', room: null, seatId: null, pending: false, error: null, retryAfterMs: null };
  private readonly wake = () => {
    if (this.opts.deps.isVisible()) this.reconnectNow();
  };

  constructor(private readonly opts: ClientOptions) {
    this.token = opts.token;
  }

  get snapshot(): Snapshot {
    return this.snap;
  }

  start(): void {
    this.opts.deps.events.addEventListener('online', this.wake);
    this.opts.deps.events.addEventListener('visibilitychange', this.wake);
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    this.opts.deps.events.removeEventListener('online', this.wake);
    this.opts.deps.events.removeEventListener('visibilitychange', this.wake);
    this.clearTimers();
    const ws = this.ws;
    this.ws = null;
    ws?.close(1000, 'leaving');
  }

  /** Try now instead of waiting for the backoff timer. */
  reconnectNow(): void {
    if (this.stopped || this.isTerminal()) return;
    if (this.ws && this.ws.readyState <= 1) return;
    this.connect();
  }

  /** After "opened elsewhere", the user may explicitly take the seat back here. */
  takeOver(): void {
    if (this.stopped) return;
    this.set({ conn: 'connecting' });
    this.connect();
  }

  join(name: string, pin: string): void {
    this.set({ error: null, retryAfterMs: null });
    this.send({ t: 'join', name, pin });
  }

  startGame(): void {
    this.send({ t: 'start' });
  }

  abandon(): void {
    this.send({ t: 'abandon' });
  }

  /** Returns false when another action is still in flight or there is no room yet. */
  act(action: Action): boolean {
    if (this.pendingAction || !this.snap.room) return false;
    this.pendingAction = { t: 'action', actionId: newActionId(), expectedVersion: this.snap.room.version, action };
    this.set({ pending: true, error: null });
    this.send(this.pendingAction);
    return true;
  }

  // ------------------------------------------------------------------ internals

  private isTerminal(): boolean {
    return this.snap.conn === 'replaced' || this.snap.conn === 'notFound' || this.snap.conn === 'reload';
  }

  private set(patch: Partial<Snapshot>): void {
    this.snap = { ...this.snap, ...patch };
    this.opts.onChange(this.snap);
  }

  private send(msg: ClientMessage): void {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg));
  }

  private clearTimers(): void {
    if (this.retryTimer !== null) this.opts.deps.clearTimeout(this.retryTimer);
    if (this.pingTimer !== null) this.opts.deps.clearTimeout(this.pingTimer);
    this.retryTimer = null;
    this.pingTimer = null;
  }

  private connect(): void {
    this.clearTimers();
    const old = this.ws;
    if (old) {
      old.onclose = null;
      old.onmessage = null;
      try {
        old.close(1000, 'reconnecting');
      } catch {
        // ignore
      }
    }
    this.set({ conn: 'connecting' });
    const ws = this.opts.deps.createSocket(this.opts.url);
    this.ws = ws;
    ws.onopen = () => {
      // The token travels in the first message, never in the URL.
      ws.send(JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, ...(this.token ? { token: this.token } : {}) }));
      this.heard();
    };
    ws.onmessage = (e) => {
      this.heard();
      let msg: ServerMessage;
      try {
        msg = JSON.parse(e.data) as ServerMessage;
      } catch {
        return;
      }
      this.onMessage(msg);
    };
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.onClosed(e.code);
    };
    ws.onerror = () => {};
  }

  private heard(): void {
    this.lastHeard = this.clock;
    if (this.pingTimer !== null) this.opts.deps.clearTimeout(this.pingTimer);
    this.pingTimer = this.opts.deps.setTimeout(() => this.tick(), PING_EVERY_MS);
  }

  /** Ping regularly; a connection that stays silent is dead even if the browser has not noticed. */
  private tick(): void {
    this.clock += PING_EVERY_MS;
    this.pingTimer = null;
    if (!this.ws || this.ws.readyState !== 1) return;
    if (this.clock - this.lastHeard >= SILENT_LIMIT_MS) {
      const ws = this.ws;
      this.ws = null;
      ws.onclose = null;
      try {
        ws.close(4000, 'silent');
      } catch {
        // ignore
      }
      this.onClosed(1006);
      return;
    }
    this.send({ t: 'ping' });
    this.pingTimer = this.opts.deps.setTimeout(() => this.tick(), PING_EVERY_MS);
  }

  private onMessage(msg: ServerMessage): void {
    switch (msg.t) {
      case 'welcome':
        this.attempt = 0;
        if (msg.token) {
          this.token = msg.token;
          this.opts.onToken(msg.token);
        }
        this.set({ conn: 'open', seatId: msg.seatId });
        // Anything not yet acknowledged goes again with the same id.
        if (this.pendingAction && msg.seatId) this.send(this.pendingAction);
        return;
      case 'room':
        this.set({ room: msg.room, seatId: msg.room.you });
        return;
      case 'ack':
        if (this.pendingAction?.actionId !== msg.actionId) return;
        this.pendingAction = null;
        this.set({ pending: false, error: msg.ok ? null : (msg.code ?? 'INVALID_ACTION') });
        return;
      case 'error':
        if (msg.code === 'SESSION_INVALID') {
          this.token = null;
          this.pendingAction = null;
          this.opts.onToken(null);
          this.set({ seatId: null, pending: false });
          return;
        }
        if (msg.code === 'ROOM_NOT_FOUND') {
          this.set({ conn: 'notFound' });
          return;
        }
        this.set({ error: msg.code, retryAfterMs: msg.retryAfterMs ?? null });
        return;
      case 'replaced':
        this.set({ conn: 'replaced' });
        return;
      case 'reload':
        this.set({ conn: 'reload' });
        return;
      case 'pong':
        return;
    }
  }

  private onClosed(code: number): void {
    this.clearTimers();
    if (this.stopped) return;
    if (code === CLOSE_REPLACED) return this.set({ conn: 'replaced' });
    if (code === CLOSE_RELOAD) return this.set({ conn: 'reload' });
    if (code === CLOSE_NOT_FOUND) return this.set({ conn: 'notFound' });
    if (this.isTerminal()) return;
    this.set({ conn: 'offline' });
    // Exponential backoff with jitter, capped near ten seconds.
    const base = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** this.attempt);
    const delay = Math.round(base * (0.5 + this.opts.deps.random() * 0.5));
    this.attempt++;
    this.retryTimer = this.opts.deps.setTimeout(() => {
      this.retryTimer = null;
      this.connect();
    }, delay);
  }
}
