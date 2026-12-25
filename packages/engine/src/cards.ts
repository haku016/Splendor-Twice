import { GEMS, type Card, type GemCounts, type Noble, type Tier } from './types';

type Template = { readonly points: number; readonly cost: Readonly<Partial<Record<number, number>>> };

/**
 * Project card set (see splendor-rules skill, section 5).
 * Cost keys are offsets d on the colour wheel: the colour paid is (bonus + d) % 5.
 */
export const TEMPLATES: Readonly<Record<Tier, readonly Template[]>> = {
  1: [
    { points: 0, cost: { 1: 1, 2: 1, 3: 1, 4: 1 } },
    { points: 0, cost: { 1: 1, 2: 2, 3: 1, 4: 1 } },
    { points: 0, cost: { 1: 2, 2: 2, 4: 1 } },
    { points: 0, cost: { 0: 1, 2: 1, 3: 3 } },
    { points: 0, cost: { 3: 2, 4: 1 } },
    { points: 0, cost: { 1: 2, 4: 2 } },
    { points: 0, cost: { 2: 3 } },
    { points: 1, cost: { 3: 4 } },
  ],
  2: [
    { points: 1, cost: { 1: 3, 2: 2, 3: 2 } },
    { points: 1, cost: { 0: 2, 2: 3, 4: 3 } },
    { points: 2, cost: { 1: 1, 3: 4, 4: 2 } },
    { points: 2, cost: { 1: 5, 2: 3 } },
    { points: 2, cost: { 4: 5 } },
    { points: 3, cost: { 0: 6 } },
  ],
  3: [
    { points: 3, cost: { 1: 3, 2: 3, 3: 5, 4: 3 } },
    { points: 4, cost: { 4: 7 } },
    { points: 4, cost: { 0: 3, 3: 3, 4: 6 } },
    { points: 5, cost: { 0: 3, 4: 7 } },
  ],
};

export function emptyGems(): GemCounts {
  return { white: 0, blue: 0, green: 0, red: 0, black: 0 };
}

function gemAt(index: number) {
  return GEMS[index % GEMS.length]!;
}

function buildCards(): Card[] {
  const cards: Card[] = [];
  for (const tier of [1, 2, 3] as const) {
    GEMS.forEach((bonus, b) => {
      TEMPLATES[tier].forEach((tpl, j) => {
        const cost = emptyGems();
        for (const [d, amount] of Object.entries(tpl.cost)) {
          cost[gemAt(b + Number(d))] = amount ?? 0;
        }
        cards.push(Object.freeze({ id: `c${tier}-${bonus}-${j}`, tier, bonus, points: tpl.points, cost: Object.freeze(cost) }));
      });
    });
  }
  return cards;
}

function buildNobles(): Noble[] {
  const nobles: Noble[] = [];
  for (let i = 0; i < GEMS.length; i++) {
    const requires = emptyGems();
    requires[gemAt(i)] = 4;
    requires[gemAt(i + 1)] = 4;
    nobles.push(Object.freeze({ id: `n-pair-${i}`, points: 3, requires: Object.freeze(requires) }));
  }
  for (let i = 0; i < GEMS.length; i++) {
    const requires = emptyGems();
    requires[gemAt(i)] = 3;
    requires[gemAt(i + 1)] = 3;
    requires[gemAt(i + 2)] = 3;
    nobles.push(Object.freeze({ id: `n-triple-${i}`, points: 3, requires: Object.freeze(requires) }));
  }
  return nobles;
}

export const CARDS: readonly Card[] = Object.freeze(buildCards());
export const NOBLES: readonly Noble[] = Object.freeze(buildNobles());
export const CARD_BY_ID: Readonly<Record<string, Card>> = Object.freeze(Object.fromEntries(CARDS.map((c) => [c.id, c])));
export const NOBLE_BY_ID: Readonly<Record<string, Noble>> = Object.freeze(Object.fromEntries(NOBLES.map((n) => [n.id, n])));
