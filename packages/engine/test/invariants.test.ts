import { describe, expect, it } from 'vitest';
import {
  TOKENS,
  applyAction,
  createRng,
  getScore,
  legalActions,
  setupGame,
  supplyFor,
  type Action,
  type GameState,
  type Rng,
} from '../src/index';

function checkInvariants(s: GameState, label: string): void {
  const supply = supplyFor(s.players.length);
  for (const t of TOKENS) {
    const held = s.players.reduce((sum, p) => sum + p.tokens[t], 0);
    expect(s.bank[t], `${label}: bank ${t}`).toBeGreaterThanOrEqual(0);
    for (const p of s.players) expect(p.tokens[t], `${label}: ${p.id} ${t}`).toBeGreaterThanOrEqual(0);
    expect(s.bank[t] + held, `${label}: total ${t}`).toBe(supply[t]);
  }

  const places: string[] = [];
  for (const tier of [1, 2, 3] as const) {
    places.push(...s.decks[tier]);
    places.push(...s.market[tier].filter((x): x is string => x !== null));
  }
  for (const p of s.players) {
    places.push(...p.purchased, ...p.reserved.map((r) => r.cardId));
    expect(p.reserved.length, `${label}: reserved`).toBeLessThanOrEqual(3);
  }
  expect(places, `${label}: card count`).toHaveLength(90);
  expect(new Set(places).size, `${label}: unique cards`).toBe(90);

  const nobleCount = s.nobles.length + s.players.reduce((n, p) => n + p.nobles.length, 0);
  expect(nobleCount, `${label}: nobles`).toBe(s.players.length + 1);

  if (s.phase === 'action') {
    for (const p of s.players) {
      const total = TOKENS.reduce((n, t) => n + p.tokens[t], 0);
      expect(total, `${label}: ${p.id} over 10 at turn start`).toBeLessThanOrEqual(10);
    }
  }
}

/** Mildly greedy random bot so games progress toward 15 points. */
function pick(legal: Action[], rng: Rng): Action {
  const buys = legal.filter((a) => a.type === 'buy');
  if (buys.length > 0 && rng() < 0.85) return buys[Math.floor(rng() * buys.length)]!;
  return legal[Math.floor(rng() * legal.length)]!;
}

function play(players: number, seed: number) {
  const rng = createRng(seed * 7919 + players);
  let s = setupGame(
    Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `P${i}` })),
    seed,
  );
  checkInvariants(s, `seed ${seed} start`);
  for (let step = 0; step < 600 && s.phase !== 'finished'; step++) {
    const id = s.players[s.current]!.id;
    const legal = legalActions(s, id);
    expect(legal.length, `seed ${seed} step ${step}: no legal action`).toBeGreaterThan(0);
    const action = pick(legal, rng);
    const res = applyAction(s, id, action);
    if (!res.ok) throw new Error(`seed ${seed} step ${step}: legal action rejected ${JSON.stringify(action)} ${res.error.code}`);
    s = res.state;
    checkInvariants(s, `seed ${seed} step ${step}`);
  }
  return s;
}

describe('invariants over seeded random games', () => {
  for (const players of [2, 3, 4]) {
    it(`holds for 150 random ${players}-player games`, () => {
      let finished = 0;
      for (let seed = 1; seed <= 150; seed++) {
        const s = play(players, seed);
        if (s.phase === 'finished') {
          finished++;
          if (s.finalRound) {
            // A game ended by reaching 15 gives everyone the same number of turns.
            expect(s.turn % players).toBe(0);
            expect(s.players.some((p) => getScore(s, p.id) >= 15)).toBe(true);
          }
        }
      }
      expect(finished).toBeGreaterThan(100);
    });
  }
});
