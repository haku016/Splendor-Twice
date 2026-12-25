import { describe, expect, it } from 'vitest';
import { CARDS, CARD_BY_ID, GEMS, NOBLES, NOBLE_BY_ID } from '../src/index';

describe('card data', () => {
  it('has 40 / 30 / 20 cards per tier', () => {
    expect(CARDS.filter((c) => c.tier === 1)).toHaveLength(40);
    expect(CARDS.filter((c) => c.tier === 2)).toHaveLength(30);
    expect(CARDS.filter((c) => c.tier === 3)).toHaveLength(20);
    expect(CARDS).toHaveLength(90);
  });

  it('has 8 / 6 / 4 cards of each bonus colour per tier', () => {
    for (const gem of GEMS) {
      expect(CARDS.filter((c) => c.tier === 1 && c.bonus === gem)).toHaveLength(8);
      expect(CARDS.filter((c) => c.tier === 2 && c.bonus === gem)).toHaveLength(6);
      expect(CARDS.filter((c) => c.tier === 3 && c.bonus === gem)).toHaveLength(4);
    }
  });

  it('gives every card a unique id', () => {
    expect(new Set(CARDS.map((c) => c.id)).size).toBe(90);
    expect(Object.keys(CARD_BY_ID)).toHaveLength(90);
  });

  it('prices cards in the five gem colours only, never gold', () => {
    for (const card of CARDS) {
      expect(Object.keys(card.cost).sort()).toEqual([...GEMS].sort());
      expect('gold' in card.cost).toBe(false);
    }
    const c = CARD_BY_ID['c1-white-0']!;
    expect(c.cost).toEqual({ white: 0, blue: 1, green: 1, red: 1, black: 1 });
  });

  it('rotates cost offsets around the colour wheel', () => {
    // Tier 3 template 1: 7 of offset 4. For a blue card (index 1) that is (1+4)%5 = white.
    const c = CARD_BY_ID['c3-blue-1']!;
    expect(c.points).toBe(4);
    expect(c.cost).toEqual({ white: 7, blue: 0, green: 0, red: 0, black: 0 });
    // Tier 2 template 5: 6 of offset 0 = own colour.
    const r = CARD_BY_ID['c2-red-5']!;
    expect(r.points).toBe(3);
    expect(r.cost.red).toBe(6);
  });

  it('has 10 nobles worth 3 points with unique ids', () => {
    expect(NOBLES).toHaveLength(10);
    expect(new Set(NOBLES.map((n) => n.id)).size).toBe(10);
    expect(Object.keys(NOBLE_BY_ID)).toHaveLength(10);
    for (const n of NOBLES) expect(n.points).toBe(3);
  });

  it('builds nobles as five 4+4 pairs and five 3+3+3 triples', () => {
    const pair = NOBLE_BY_ID['n-pair-4']!;
    expect(pair.requires).toEqual({ white: 4, blue: 0, green: 0, red: 0, black: 4 });
    const triple = NOBLE_BY_ID['n-triple-3']!;
    // i = 3 -> red, black, white
    expect(triple.requires).toEqual({ white: 3, blue: 0, green: 0, red: 3, black: 3 });
    const sums = NOBLES.map((n) => Object.values(n.requires).reduce((a, b) => a + b, 0)).sort();
    expect(sums).toEqual([8, 8, 8, 8, 8, 9, 9, 9, 9, 9]);
  });
});
