import { CARD_BY_ID } from './cards';
import { SCHEMA_VERSION, TIERS, clone, type GameState, type Phase, type PlayerState, type Tier, type TokenCounts } from './types';

export interface ReservedView {
  /** null when another player reserved it face down. */
  cardId: string | null;
  tier: Tier;
  fromDeck: boolean;
}

export interface PlayerSeatView extends Omit<PlayerState, 'reserved'> {
  reserved: ReservedView[];
}

/** What one viewer may see. Deck order and hidden reservations of others are removed. */
export interface PlayerView {
  schemaVersion: number;
  viewerId: string | null;
  players: PlayerSeatView[];
  startPlayer: number;
  current: number;
  phase: Phase;
  bank: TokenCounts;
  deckCounts: Record<Tier, number>;
  market: Record<Tier, (string | null)[]>;
  nobles: string[];
  finalRound: boolean;
  passesInRow: number;
  turn: number;
}

/** Build the view for a seated player, or for a spectator when viewerId is null. */
export function playerView(state: GameState, viewerId: string | null): PlayerView {
  const s = clone(state);
  const deckCounts = {} as Record<Tier, number>;
  for (const tier of TIERS) deckCounts[tier] = s.decks[tier].length;
  return {
    schemaVersion: s.schemaVersion,
    viewerId,
    players: s.players.map((p) => ({
      ...p,
      reserved: p.reserved.map((r) => ({
        cardId: r.fromDeck && p.id !== viewerId ? null : r.cardId,
        tier: CARD_BY_ID[r.cardId]!.tier,
        fromDeck: r.fromDeck,
      })),
    })),
    startPlayer: s.startPlayer,
    current: s.current,
    phase: s.phase,
    bank: s.bank,
    deckCounts,
    market: s.market,
    nobles: s.nobles,
    finalRound: s.finalRound,
    passesInRow: s.passesInRow,
    turn: s.turn,
  };
}

/**
 * Rebuild a GameState from one player's view, with placeholder ids for cards the viewer cannot see.
 * Good for validation only (legalActions, applyAction error codes), never as the source of truth.
 */
export function stateFromView(view: PlayerView): GameState {
  const v = clone(view);
  const decks = {} as Record<Tier, string[]>;
  for (const tier of TIERS) decks[tier] = Array.from({ length: v.deckCounts[tier] }, (_, i) => `hidden-${tier}-deck-${i}`);
  return {
    schemaVersion: SCHEMA_VERSION,
    players: v.players.map((p, seat) => ({
      ...p,
      reserved: p.reserved.map((r, i) => ({
        cardId: r.cardId ?? `hidden-${r.tier}-seat${seat}-${i}`,
        fromDeck: r.fromDeck,
      })),
    })),
    startPlayer: v.startPlayer,
    current: v.current,
    phase: v.phase,
    bank: v.bank,
    decks,
    market: v.market,
    nobles: v.nobles,
    finalRound: v.finalRound,
    passesInRow: v.passesInRow,
    turn: v.turn,
  };
}
