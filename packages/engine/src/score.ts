import { CARD_BY_ID, NOBLE_BY_ID, emptyGems } from './cards';
import { GEMS, TOKENS, type GameState, type GemCounts, type Phase, type PlayerState, type TokenCounts } from './types';

/** The parts of a seat that scoring needs; satisfied by both PlayerState and a player view. */
export type ScoredSeat = Pick<PlayerState, 'id' | 'purchased' | 'nobles'>;

export function findPlayer(state: GameState, playerId: string): PlayerState | undefined {
  return state.players.find((p) => p.id === playerId);
}

export function tokenTotal(tokens: TokenCounts): number {
  return TOKENS.reduce((n, t) => n + tokens[t], 0);
}

/** Bonuses come from purchased cards only; reserved cards give nothing. */
export function bonusesOf(player: Pick<PlayerState, 'purchased'>): GemCounts {
  const bonuses = emptyGems();
  for (const id of player.purchased) bonuses[CARD_BY_ID[id]!.bonus]++;
  return bonuses;
}

export function scoreOf(player: Pick<PlayerState, 'purchased' | 'nobles'>): number {
  const cardPoints = player.purchased.reduce((n, id) => n + CARD_BY_ID[id]!.points, 0);
  const noblePoints = player.nobles.reduce((n, id) => n + NOBLE_BY_ID[id]!.points, 0);
  return cardPoints + noblePoints;
}

export function getBonuses(state: GameState, playerId: string): GemCounts {
  const p = findPlayer(state, playerId);
  return p ? bonusesOf(p) : emptyGems();
}

export function getScore(state: GameState, playerId: string): number {
  const p = findPlayer(state, playerId);
  return p ? scoreOf(p) : 0;
}

/** Nobles on the table whose bonus requirements this player meets. */
export function eligibleNobles(state: GameState, player: PlayerState): string[] {
  const bonuses = bonusesOf(player);
  return state.nobles.filter((id) => GEMS.every((g) => bonuses[g] >= NOBLE_BY_ID[id]!.requires[g]));
}

export interface Payment {
  /** Tokens the player hands back to the bank, gold included. */
  tokens: TokenCounts;
  gold: number;
}

/**
 * What a player would pay for a card: coloured gems first, gold only for the shortfall.
 * Returns null when the player cannot afford it. Does not check where the card is.
 */
export function paymentFor(state: GameState, playerId: string, cardId: string): Payment | null {
  const player = findPlayer(state, playerId);
  const card = CARD_BY_ID[cardId];
  if (!player || !card) return null;
  const bonuses = bonusesOf(player);
  const tokens: TokenCounts = { white: 0, blue: 0, green: 0, red: 0, black: 0, gold: 0 };
  let shortfall = 0;
  for (const g of GEMS) {
    const need = Math.max(0, card.cost[g] - bonuses[g]);
    const paid = Math.min(need, player.tokens[g]);
    tokens[g] = paid;
    shortfall += need - paid;
  }
  if (shortfall > player.tokens.gold) return null;
  tokens.gold = shortfall;
  return { tokens, gold: shortfall };
}

/** Highest score wins; ties go to fewer purchased cards; a full tie is shared. */
export function getWinners(state: { phase: Phase; players: readonly ScoredSeat[] }): string[] {
  if (state.phase !== 'finished') return [];
  const best = Math.max(...state.players.map(scoreOf));
  const top = state.players.filter((p) => scoreOf(p) === best);
  const fewest = Math.min(...top.map((p) => p.purchased.length));
  return top.filter((p) => p.purchased.length === fewest).map((p) => p.id);
}
