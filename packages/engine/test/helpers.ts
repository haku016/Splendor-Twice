import {
  applyAction as applyActionForTest,
  CARDS,
  GEMS,
  TOKENS,
  setupGame,
  type Action,
  type GameState,
  type Gem,
  type Tier,
  type Token,
  type TokenCounts,
} from '../src/index';
import { expect } from 'vitest';

export const IDS = ['p1', 'p2', 'p3', 'p4'];

/** A fresh game whose seat order equals IDS order (startPlayer 0 = p1). */
export function newGame(playerCount = 2, seed = 1): GameState {
  const state = setupGame(
    IDS.slice(0, playerCount).map((id) => ({ id, name: id.toUpperCase() })),
    seed,
  );
  // Tests address seats by index, so force a known seat order.
  state.players.sort((a, b) => a.id.localeCompare(b.id));
  return state;
}

export function initialSupply(state: GameState): TokenCounts {
  const n = state.players.length;
  const gem = n === 2 ? 4 : n === 3 ? 5 : 7;
  return { white: gem, blue: gem, green: gem, red: gem, black: gem, gold: 5 };
}

/** Give a player exact tokens and recompute the bank so totals stay constant. */
export function setTokens(state: GameState, seat: number, tokens: Partial<TokenCounts>): void {
  const player = state.players[seat]!;
  player.tokens = { white: 0, blue: 0, green: 0, red: 0, black: 0, gold: 0, ...tokens };
  rebalanceBank(state);
}

/** Bank = initial supply minus everything players hold. */
export function rebalanceBank(state: GameState): void {
  const supply = initialSupply(state);
  for (const t of TOKENS) {
    const held = state.players.reduce((sum, p) => sum + p.tokens[t], 0);
    const bank = supply[t] - held;
    if (bank < 0) throw new Error(`test setup gives out more ${t} than exist`);
    state.bank[t] = bank;
  }
}

/** Empty the bank of some colours by handing them to a seat (keeps totals constant). */
export function drainBank(state: GameState, seat: number, amounts: Partial<Record<Token, number>>): void {
  const player = state.players[seat]!;
  for (const [t, n] of Object.entries(amounts) as [Token, number][]) {
    player.tokens[t] += n;
  }
  rebalanceBank(state);
}

type Place =
  | { to: 'market'; tier: Tier; slot: number }
  | { to: 'deckTop'; tier: Tier }
  | { to: 'purchased'; seat: number }
  | { to: 'reserved'; seat: number; fromDeck?: boolean };

function removeCard(state: GameState, cardId: string): void {
  for (const tier of [1, 2, 3] as const) {
    const d = state.decks[tier].indexOf(cardId);
    if (d >= 0) {
      state.decks[tier].splice(d, 1);
      return;
    }
    const m = state.market[tier].indexOf(cardId);
    if (m >= 0) {
      state.market[tier][m] = null;
      return;
    }
  }
  for (const p of state.players) {
    const i = p.purchased.indexOf(cardId);
    if (i >= 0) {
      p.purchased.splice(i, 1);
      return;
    }
    const r = p.reserved.findIndex((x) => x.cardId === cardId);
    if (r >= 0) {
      p.reserved.splice(r, 1);
      return;
    }
  }
  throw new Error(`card ${cardId} not found`);
}

/** Move a card anywhere while keeping "every card in exactly one place". */
export function moveCard(state: GameState, cardId: string, place: Place): void {
  removeCard(state, cardId);
  switch (place.to) {
    case 'market': {
      const displaced = state.market[place.tier][place.slot];
      if (displaced) state.decks[place.tier].push(displaced);
      state.market[place.tier][place.slot] = cardId;
      break;
    }
    case 'deckTop':
      state.decks[place.tier].unshift(cardId);
      break;
    case 'purchased':
      state.players[place.seat]!.purchased.push(cardId);
      break;
    case 'reserved':
      state.players[place.seat]!.reserved.push({ cardId, fromDeck: place.fromDeck ?? false });
      break;
  }
  // Fill any market hole left behind by the removal.
  for (const tier of [1, 2, 3] as const) {
    state.market[tier] = state.market[tier].map((id) => id ?? state.decks[tier].shift() ?? null);
  }
}

/** Give a seat purchased cards producing exactly these bonuses, using 0-point cards where possible. */
export function giveBonuses(state: GameState, seat: number, bonuses: Partial<Record<Gem, number>>): void {
  for (const gem of GEMS) {
    const want = bonuses[gem] ?? 0;
    const pool = CARDS.filter((c) => c.bonus === gem)
      .filter((c) => !state.players.some((p) => p.purchased.includes(c.id)))
      .sort((a, b) => a.points - b.points || a.tier - b.tier);
    for (let i = 0; i < want; i++) moveCard(state, pool[i]!.id, { to: 'purchased', seat });
  }
}

export function expectOk(state: GameState, playerId: string, action: Action): GameState {
  const res = applyActionForTest(state, playerId, action);
  if (!res.ok) throw new Error(`expected ok, got ${res.error.code}: ${res.error.message}`);
  return res.state;
}

export function expectError(state: GameState, playerId: string, action: Action, code: string): void {
  const before = JSON.stringify(state);
  const res = applyActionForTest(state, playerId, action);
  expect(res.ok).toBe(false);
  if (!res.ok) expect(res.error.code).toBe(code);
  expect(JSON.stringify(state)).toBe(before);
}
