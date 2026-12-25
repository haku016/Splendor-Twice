export const GEMS = ['white', 'blue', 'green', 'red', 'black'] as const;
export type Gem = (typeof GEMS)[number];
export const TOKENS = [...GEMS, 'gold'] as const;
export type Token = (typeof TOKENS)[number];
export type Tier = 1 | 2 | 3;
export const TIERS: readonly Tier[] = [1, 2, 3];
export type Phase = 'action' | 'discard' | 'chooseNoble' | 'finished';

export type GemCounts = Record<Gem, number>;
export type TokenCounts = Record<Token, number>;

export interface Card {
  readonly id: string;
  readonly tier: Tier;
  readonly bonus: Gem;
  readonly points: number;
  readonly cost: Readonly<GemCounts>;
}

export interface Noble {
  readonly id: string;
  readonly points: number;
  readonly requires: Readonly<GemCounts>;
}

export interface ReservedCard {
  cardId: string;
  /** Reserved face down from a deck: only the owner may see which card it is. */
  fromDeck: boolean;
}

export interface PlayerState {
  id: string;
  name: string;
  tokens: TokenCounts;
  purchased: string[];
  reserved: ReservedCard[];
  nobles: string[];
}

export const SCHEMA_VERSION = 1;
export const TOKEN_LIMIT = 10;
export const RESERVE_LIMIT = 3;
export const WINNING_SCORE = 15;

export interface GameState {
  schemaVersion: typeof SCHEMA_VERSION;
  /** Seat order. players[startPlayer] took the first turn. */
  players: PlayerState[];
  startPlayer: number;
  current: number;
  phase: Phase;
  bank: TokenCounts;
  /** Index 0 is the top of each deck. */
  decks: Record<Tier, string[]>;
  /** Four slots per tier; null when the deck could not refill a slot. */
  market: Record<Tier, (string | null)[]>;
  nobles: string[];
  finalRound: boolean;
  /** Consecutive passes; a full round of passes ends the game. */
  passesInRow: number;
  /** Number of completed turns since the start. */
  turn: number;
}

export type Action =
  | { type: 'takeDifferent'; gems: Gem[] }
  | { type: 'takeSame'; gem: Gem }
  | { type: 'reserveVisible'; cardId: string }
  | { type: 'reserveDeck'; tier: Tier }
  | { type: 'buy'; cardId: string }
  | { type: 'discard'; tokens: Partial<Record<Token, number>> }
  | { type: 'chooseNoble'; nobleId: string }
  | { type: 'pass' };

export type ErrorCode =
  | 'GAME_OVER'
  | 'UNKNOWN_PLAYER'
  | 'NOT_YOUR_TURN'
  | 'WRONG_PHASE'
  | 'INVALID_ACTION'
  | 'GOLD_NOT_TAKEABLE'
  | 'DUPLICATE_GEMS'
  | 'WRONG_GEM_COUNT'
  | 'BANK_EMPTY'
  | 'NEED_FOUR_FOR_SAME'
  | 'RESERVE_LIMIT'
  | 'CARD_NOT_AVAILABLE'
  | 'DECK_EMPTY'
  | 'CANNOT_AFFORD'
  | 'WRONG_DISCARD_COUNT'
  | 'NOT_ENOUGH_TOKENS'
  | 'NOBLE_NOT_ELIGIBLE'
  | 'PASS_NOT_ALLOWED';

export interface ActionError {
  code: ErrorCode;
  message: string;
}

export type ActionResult = { ok: true; state: GameState } | { ok: false; error: ActionError };

/** Game state is plain JSON, so a JSON round trip is a full deep copy in any runtime. */
export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
