import { describe, expect, it } from 'vitest';
import {
  applyAction,
  createRng,
  legalActions,
  playerView,
  setupGame,
  stateFromView,
  type GameState,
} from '../src/index';

describe('stateFromView', () => {
  it('gives a seated player exactly the same legal actions and errors as the full state, all game long', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const rng = createRng(seed);
      let s: GameState = setupGame(
        ['a', 'b', 'c'].map((id) => ({ id, name: id })),
        seed,
      );
      for (let step = 0; step < 300 && s.phase !== 'finished'; step++) {
        const me = s.players[s.current]!.id;
        const other = s.players[(s.current + 1) % 3]!.id;
        const fromView = stateFromView(playerView(s, me));
        const legal = legalActions(s, me);
        expect(legalActions(fromView, me)).toEqual(legal);
        expect(legalActions(stateFromView(playerView(s, other)), other)).toEqual([]);
        for (const a of legal.slice(0, 5)) expect(applyAction(fromView, me, a).ok).toBe(true);
        const bad = applyAction(fromView, me, { type: 'takeSame', gem: 'red' });
        const real = applyAction(s, me, { type: 'takeSame', gem: 'red' });
        expect(bad.ok).toBe(real.ok);
        if (!bad.ok && !real.ok) expect(bad.error.code).toBe(real.error.code);
        const pick = legal[Math.floor(rng() * legal.length)]!;
        const res = applyAction(s, me, pick);
        if (!res.ok) throw new Error(res.error.code);
        s = res.state;
      }
    }
  });

  it('fills unknown cards with placeholders that reveal nothing', () => {
    const s = setupGame(
      [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
      ],
      9,
    );
    const hidden = s.decks[1].shift()!;
    s.players[1]!.reserved.push({ cardId: hidden, fromDeck: true });
    const rebuilt = stateFromView(playerView(s, s.players[0]!.id));
    expect(rebuilt.decks[1]).toHaveLength(s.decks[1].length);
    expect(rebuilt.decks[1].every((id) => id.startsWith('hidden-'))).toBe(true);
    expect(rebuilt.players[1]!.reserved[0]!.cardId.startsWith('hidden-')).toBe(true);
    expect(JSON.stringify(rebuilt)).not.toContain(`"${hidden}"`);
  });
});
