import { describe, expect, it } from 'vitest';
import { playerView } from '../src/index';
import { moveCard, newGame } from './helpers';

function setup() {
  const s = newGame(3);
  const hidden = s.decks[2][0]!;
  const open = s.market[1][0]!;
  moveCard(s, hidden, { to: 'reserved', seat: 0, fromDeck: true });
  moveCard(s, open, { to: 'reserved', seat: 0, fromDeck: false });
  return { s, hidden, open };
}

describe('playerView', () => {
  it('shows deck sizes but never deck contents', () => {
    const { s } = setup();
    const v = playerView(s, 'p2');
    expect(v.deckCounts).toEqual({ 1: s.decks[1].length, 2: s.decks[2].length, 3: s.decks[3].length });
    expect('decks' in v).toBe(false);
    const json = JSON.stringify(v);
    for (const tier of [1, 2, 3] as const) for (const id of s.decks[tier]) expect(json).not.toContain(`"${id}"`);
  });

  it("hides another player's face-down reservation but keeps face-up ones public", () => {
    const { s, hidden, open } = setup();
    const v = playerView(s, 'p2');
    expect(v.players[0]!.reserved).toEqual([
      { cardId: null, tier: 2, fromDeck: true },
      { cardId: open, tier: 1, fromDeck: false },
    ]);
    expect(JSON.stringify(v)).not.toContain(`"${hidden}"`);
  });

  it('shows the owner their own face-down reservation', () => {
    const { s, hidden } = setup();
    const v = playerView(s, 'p1');
    expect(v.players[0]!.reserved[0]).toEqual({ cardId: hidden, tier: 2, fromDeck: true });
    expect(v.viewerId).toBe('p1');
  });

  it('gives spectators no hidden cards', () => {
    const { s, hidden } = setup();
    const v = playerView(s, null);
    expect(v.viewerId).toBeNull();
    expect(JSON.stringify(v)).not.toContain(`"${hidden}"`);
    expect(JSON.stringify(v)).not.toMatch(/seed/i);
  });

  it('does not share structure with the state', () => {
    const { s } = setup();
    const v = playerView(s, 'p1');
    v.players[0]!.tokens.white = 99;
    v.market[1][0] = 'x';
    expect(s.players[0]!.tokens.white).toBe(0);
    expect(s.market[1][0]).not.toBe('x');
  });
});
