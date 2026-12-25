import type { Action, PlayerView } from '@encore/engine';
import * as v from 'valibot';

export { describeTurn, GEM_NAME } from './log';

/** Bump when client and server can no longer talk; older clients are asked to reload. */
export const PROTOCOL_VERSION = 1;
export const MAX_MESSAGE_BYTES = 4096;
export const NAME_MAX = 24;
export const ROOM_CODE_LENGTH = 6;
/** No O/0/I/1 so codes can be read aloud and typed on phones. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomRoomCode(rng: () => number): string {
  let s = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) s += ROOM_CODE_ALPHABET[Math.floor(rng() * ROOM_CODE_ALPHABET.length)];
  return s;
}

export function isRoomCode(s: string): boolean {
  return s.length === ROOM_CODE_LENGTH && [...s].every((c) => ROOM_CODE_ALPHABET.includes(c));
}

export function normalizeName(raw: string): string {
  return raw.normalize('NFC').replace(/\s+/g, ' ').trim();
}

/** Comparison key so "Lan" and "lan" count as the same name. */
export function nameKey(name: string): string {
  return normalizeName(name).toLocaleLowerCase('vi');
}

export function isValidPin(pin: string): boolean {
  return /^\d{6}$/.test(pin);
}

// ---------------------------------------------------------------- schemas

const Gem = v.picklist(['white', 'blue', 'green', 'red', 'black']);
const TokenName = v.picklist(['white', 'blue', 'green', 'red', 'black', 'gold']);
const Count = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(20));
const Id = v.pipe(v.string(), v.maxLength(40));

const ActionSchema = v.variant('type', [
  v.object({ type: v.literal('takeDifferent'), gems: v.pipe(v.array(Gem), v.maxLength(5)) }),
  v.object({ type: v.literal('takeSame'), gem: Gem }),
  v.object({ type: v.literal('reserveVisible'), cardId: Id }),
  v.object({ type: v.literal('reserveDeck'), tier: v.picklist([1, 2, 3]) }),
  v.object({ type: v.literal('buy'), cardId: Id }),
  v.object({ type: v.literal('discard'), tokens: v.record(TokenName, Count) }),
  v.object({ type: v.literal('chooseNoble'), nobleId: Id }),
  v.object({ type: v.literal('pass') }),
]);

const ClientSchema = v.variant('t', [
  v.object({ t: v.literal('hello'), v: v.number(), token: v.optional(v.pipe(v.string(), v.minLength(20), v.maxLength(100))) }),
  v.object({
    t: v.literal('join'),
    name: v.pipe(v.string(), v.minLength(1), v.maxLength(NAME_MAX * 2)),
    pin: v.pipe(v.string(), v.regex(/^\d{6}$/)),
  }),
  v.object({ t: v.literal('start') }),
  v.object({
    t: v.literal('action'),
    actionId: v.pipe(v.string(), v.minLength(8), v.maxLength(64)),
    expectedVersion: v.pipe(v.number(), v.integer(), v.minValue(0)),
    action: ActionSchema,
  }),
  v.object({ t: v.literal('abandon') }),
  v.object({ t: v.literal('ping') }),
]);

export type ClientMessage =
  | { t: 'hello'; v: number; token?: string }
  | { t: 'join'; name: string; pin: string }
  | { t: 'start' }
  | { t: 'action'; actionId: string; expectedVersion: number; action: Action }
  | { t: 'abandon' }
  | { t: 'ping' };

export type ParseResult = { ok: true; msg: ClientMessage } | { ok: false; code: 'TOO_LARGE' | 'BAD_JSON' | 'BAD_SCHEMA' };

/** Size, JSON and schema checks for every incoming message. Unknown keys are dropped. */
export function parseClientMessage(raw: string): ParseResult {
  if (raw.length > MAX_MESSAGE_BYTES) return { ok: false, code: 'TOO_LARGE' };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, code: 'BAD_JSON' };
  }
  const res = v.safeParse(ClientSchema, data);
  return res.success ? { ok: true, msg: res.output as ClientMessage } : { ok: false, code: 'BAD_SCHEMA' };
}

// ---------------------------------------------------------------- server -> client

export type RoomStatus = 'lobby' | 'playing' | 'finished' | 'abandoned';

export interface SeatView {
  id: string;
  name: string;
  online: boolean;
}

export interface RoomView {
  code: string;
  status: RoomStatus;
  hostId: string | null;
  seats: SeatView[];
  /** Increments on every persisted change; actions must quote it. */
  version: number;
  /** null in the lobby. Built for this viewer: hidden cards removed. */
  game: PlayerView | null;
  log: string[];
  abandonedBy: string | null;
  /** The viewer's seat, or null for a spectator. */
  you: string | null;
}

export type ServerErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'BAD_MESSAGE'
  | 'RATE_LIMITED'
  | 'HELLO_FIRST'
  | 'SESSION_INVALID'
  | 'NAME_INVALID'
  | 'NAME_TAKEN'
  | 'WRONG_PIN'
  | 'LOCKED'
  | 'ROOM_FULL'
  | 'GAME_STARTED'
  | 'NOT_SEATED'
  | 'NOT_HOST'
  | 'NOT_ENOUGH_PLAYERS'
  | 'GAME_NOT_RUNNING';

export type ServerMessage =
  | { t: 'welcome'; seatId: string | null; token?: string }
  | { t: 'room'; room: RoomView }
  | { t: 'ack'; actionId: string; ok: boolean; code?: string }
  | { t: 'error'; code: ServerErrorCode; retryAfterMs?: number }
  | { t: 'replaced' }
  | { t: 'reload' }
  | { t: 'pong' };

/** WebSocket close code sent to an older connection when the seat opens elsewhere. */
export const CLOSE_REPLACED = 4001;
export const CLOSE_RELOAD = 4002;
export const CLOSE_NOT_FOUND = 4004;
