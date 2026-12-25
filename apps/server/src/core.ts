import {
  CARD_BY_ID,
  GEMS,
  NOBLE_BY_ID,
  TIERS,
  applyAction,
  bonusesOf,
  clone,
  playerView,
  setupGame,
  tokenTotal,
  type Action,
  type GameState,
} from '@encore/engine';
import {
  NAME_MAX,
  describeTurn,
  isValidPin,
  nameKey,
  normalizeName,
  type RoomStatus,
  type RoomView,
  type ServerErrorCode,
  type ServerMessage,
} from '@encore/protocol';

/*
 * Pure room logic. No I/O: the Durable Object loads a RoomRecord, calls these functions,
 * persists the returned record and only then talks to clients.
 */

export const RECORD_SCHEMA = 1;
export const MAX_SEATS = 4;
export const MAX_FAILS = 5;
export const LOCK_MS = 5 * 60 * 1000;
export const PBKDF2_ITERATIONS = 100_000;
const MAX_LOG = 40;
const MAX_RECENT = 200;

export interface Seat {
  id: string;
  name: string;
  nameKey: string;
  pinSalt: string;
  pinHash: string;
  tokenHash: string;
  fails: number;
  lockedUntil: number;
}

export interface RecentAction {
  id: string;
  seat: string;
  ok: boolean;
  code?: string;
}

export interface RoomRecord {
  schemaVersion: typeof RECORD_SCHEMA;
  code: string;
  createdAt: number;
  lastActive: number;
  status: RoomStatus;
  hostId: string | null;
  seats: Seat[];
  game: GameState | null;
  version: number;
  log: string[];
  recent: RecentAction[];
  abandonedBy: string | null;
}

export function newRecord(code: string, now: number): RoomRecord {
  return {
    schemaVersion: RECORD_SCHEMA,
    code,
    createdAt: now,
    lastActive: now,
    status: 'lobby',
    hostId: null,
    seats: [],
    game: null,
    version: 0,
    log: [],
    recent: [],
    abandonedBy: null,
  };
}

/** Upgrade a stored record to the current schema so games in progress survive deploys. */
export function migrate(raw: unknown): RoomRecord {
  if (typeof raw !== 'object' || raw === null) throw new Error('room record missing');
  const rec = raw as { schemaVersion?: number };
  switch (rec.schemaVersion) {
    case RECORD_SCHEMA:
      return raw as RoomRecord;
    default:
      throw new Error(`unknown room schema ${String(rec.schemaVersion)}`);
  }
}

// ---------------------------------------------------------------- crypto

const enc = new TextEncoder();

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function base64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function randomToken(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32))); // 256 bits
}

export async function sha256(text: string): Promise<string> {
  return toHex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}

async function hashPin(pin: string, saltHex: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const salt = new Uint8Array(saltHex.match(/../g)!.map((h) => parseInt(h, 16)));
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITERATIONS }, key, 256);
  return toHex(bits);
}

/** Constant-time comparison for equal-length hex strings. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ---------------------------------------------------------------- seats

export type JoinResult =
  | { ok: true; record: RoomRecord; seatId: string; token: string }
  | { ok: false; record: RoomRecord; code: ServerErrorCode; retryAfterMs?: number };

function touch(r: RoomRecord, now: number): RoomRecord {
  return { ...r, lastActive: now, version: r.version + 1 };
}

/**
 * Take a new seat (lobby only) or log back in to an existing one with its PIN.
 * A successful login issues a fresh token, invalidating any other device on that seat.
 */
export async function join(r: RoomRecord, rawName: string, pin: string, now: number): Promise<JoinResult> {
  const name = normalizeName(rawName);
  if (name.length === 0 || name.length > NAME_MAX || /[\u0000-\u001f\u007f]/.test(name)) {
    return { ok: false, record: r, code: 'NAME_INVALID' };
  }
  if (!isValidPin(pin)) return { ok: false, record: r, code: 'WRONG_PIN' };
  const key = nameKey(name);
  const existing = r.seats.find((s) => s.nameKey === key);

  if (existing) {
    if (existing.lockedUntil > now) {
      return { ok: false, record: r, code: 'LOCKED', retryAfterMs: existing.lockedUntil - now };
    }
    const hash = await hashPin(pin, existing.pinSalt);
    if (!safeEqual(hash, existing.pinHash)) {
      const fails = existing.fails + 1;
      const locked = fails >= MAX_FAILS;
      const seat: Seat = { ...existing, fails: locked ? 0 : fails, lockedUntil: locked ? now + LOCK_MS : 0 };
      const record = { ...r, seats: r.seats.map((s) => (s.id === seat.id ? seat : s)) };
      return locked
        ? { ok: false, record, code: 'LOCKED', retryAfterMs: LOCK_MS }
        : { ok: false, record, code: 'WRONG_PIN' };
    }
    const token = randomToken();
    const seat: Seat = { ...existing, fails: 0, lockedUntil: 0, tokenHash: await sha256(token) };
    return { ok: true, record: touch({ ...r, seats: r.seats.map((s) => (s.id === seat.id ? seat : s)) }, now), seatId: seat.id, token };
  }

  if (r.status !== 'lobby') return { ok: false, record: r, code: 'GAME_STARTED' };
  if (r.seats.length >= MAX_SEATS) return { ok: false, record: r, code: 'ROOM_FULL' };

  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)).buffer as ArrayBuffer);
  const token = randomToken();
  const id = `s${r.seats.length + 1}`;
  const seat: Seat = {
    id,
    name,
    nameKey: key,
    pinSalt: salt,
    pinHash: await hashPin(pin, salt),
    tokenHash: await sha256(token),
    fails: 0,
    lockedUntil: 0,
  };
  return { ok: true, record: touch({ ...r, seats: [...r.seats, seat], hostId: r.hostId ?? id }, now), seatId: id, token };
}

/** Seat for a session token, or null. Only hashes are stored, so a database leak gives no tokens. */
export async function resume(r: RoomRecord, token: string): Promise<string | null> {
  const hash = await sha256(token);
  return r.seats.find((s) => safeEqual(s.tokenHash, hash))?.id ?? null;
}

// ---------------------------------------------------------------- game

export type Simple = { ok: true; record: RoomRecord } | { ok: false; code: ServerErrorCode };

export function start(r: RoomRecord, seatId: string, seed: number, now: number): Simple {
  if (r.status !== 'lobby') return { ok: false, code: 'GAME_STARTED' };
  if (seatId !== r.hostId) return { ok: false, code: 'NOT_HOST' };
  if (r.seats.length < 2) return { ok: false, code: 'NOT_ENOUGH_PLAYERS' };
  const game = setupGame(
    r.seats.map((s) => ({ id: s.id, name: s.name })),
    seed,
  );
  return { ok: true, record: touch({ ...r, status: 'playing', game }, now) };
}

export interface ActMessage {
  actionId: string;
  expectedVersion: number;
  action: Action;
}

export interface ActResult {
  record: RoomRecord;
  changed: boolean;
  ack: Extract<ServerMessage, { t: 'ack' }>;
}

/**
 * Validate and apply one action. Order matters: a duplicate actionId returns its stored result
 * before the version check, so a resend after a lost acknowledgement is never applied twice.
 */
export function act(r: RoomRecord, seatId: string, msg: ActMessage, now: number): ActResult {
  const prior = r.recent.find((x) => x.id === msg.actionId && x.seat === seatId);
  if (prior) {
    return { record: r, changed: false, ack: { t: 'ack', actionId: msg.actionId, ok: prior.ok, ...(prior.code ? { code: prior.code } : {}) } };
  }
  const reject = (code: string): ActResult => ({ record: r, changed: false, ack: { t: 'ack', actionId: msg.actionId, ok: false, code } });
  if (r.status !== 'playing' || !r.game) return reject('GAME_NOT_RUNNING');
  if (msg.expectedVersion !== r.version) return reject('STALE_VERSION');

  const res = applyAction(r.game, seatId, msg.action);
  if (!res.ok) return reject(res.error.code);

  const recent = [...r.recent, { id: msg.actionId, seat: seatId, ok: true }].slice(-MAX_RECENT);
  const log = [...r.log, describeTurn(r.game, seatId, msg.action, res.state)].slice(-MAX_LOG);
  const status: RoomStatus = res.state.phase === 'finished' ? 'finished' : 'playing';
  return {
    record: touch({ ...r, game: res.state, recent, log, status }, now),
    changed: true,
    ack: { t: 'ack', actionId: msg.actionId, ok: true },
  };
}

export function abandon(r: RoomRecord, seatId: string, now: number): Simple {
  if (r.status !== 'playing') return { ok: false, code: 'GAME_NOT_RUNNING' };
  const seat = r.seats.find((s) => s.id === seatId);
  if (!seat) return { ok: false, code: 'NOT_SEATED' };
  return { ok: true, record: touch({ ...r, status: 'abandoned', abandonedBy: seat.name }, now) };
}

/** What one connection may see. Secrets and hidden cards never leave the server. */
export function roomView(r: RoomRecord, viewer: string | null, online: ReadonlySet<string>): RoomView {
  const seated = viewer !== null && r.seats.some((s) => s.id === viewer) ? viewer : null;
  return {
    code: r.code,
    status: r.status,
    hostId: r.hostId,
    seats: r.seats.map((s) => ({ id: s.id, name: s.name, online: online.has(s.id) })),
    version: r.version,
    game: r.game ? playerView(r.game, seated) : null,
    log: r.log.slice(-10),
    abandonedBy: r.abandonedBy,
    you: seated,
  };
}

// ---------------------------------------------------------------- end-to-end test scenarios

export type ScenarioName = 'discard' | 'nobles';

/**
 * Rearranges a running game so browser tests can reach rare phases quickly. Only reachable
 * through a route that exists when the E2E_HOOKS variable is set, which deploys never set.
 * Cards and tokens are moved, never created, so the game stays consistent.
 */
export function applyScenario(r: RoomRecord, name: string, now: number): Simple {
  if (r.status !== 'playing' || !r.game || r.game.phase !== 'action') return { ok: false, code: 'GAME_NOT_RUNNING' };
  const game: GameState = clone(r.game);
  const p = game.players[game.current]!;

  if (name === 'discard') {
    // Up to exactly 10 tokens while leaving at least one of every colour in the bank.
    let moved = true;
    while (tokenTotal(p.tokens) < 10 && moved) {
      moved = false;
      for (const g of GEMS) {
        if (tokenTotal(p.tokens) >= 10) break;
        if (game.bank[g] > 1) {
          game.bank[g]--;
          p.tokens[g]++;
          moved = true;
        }
      }
    }
    if (tokenTotal(p.tokens) !== 10) return { ok: false, code: 'GAME_NOT_RUNNING' };
  } else if (name === 'nobles') {
    const [a, b] = game.nobles;
    if (!a || !b) return { ok: false, code: 'GAME_NOT_RUNNING' };
    const need = bonusesOf(p);
    for (const g of GEMS) {
      const want = Math.max(NOBLE_BY_ID[a]!.requires[g] ?? 0, NOBLE_BY_ID[b]!.requires[g] ?? 0);
      for (let have = need[g]; have < want; have++) {
        // Take a matching card from the bottom of any deck; the market stays as it is.
        const tier = TIERS.find((t) => game.decks[t].some((id) => CARD_BY_ID[id]!.bonus === g));
        if (!tier) return { ok: false, code: 'GAME_NOT_RUNNING' };
        const deck = game.decks[tier];
        const idx = deck.map((id) => CARD_BY_ID[id]!.bonus).lastIndexOf(g);
        p.purchased.push(deck.splice(idx, 1)[0]!);
      }
    }
  } else {
    return { ok: false, code: 'BAD_MESSAGE' };
  }
  return { ok: true, record: touch({ ...r, game }, now) };
}
