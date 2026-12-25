import { describe, expect, it } from 'vitest';
import { applyAction, setupGame, type GameState } from '@encore/engine';
import { describeTurn } from '../src/ui/log';

function game(): GameState {
  const s = setupGame(
    [
      { id: 'a', name: 'Lan' },
      { id: 'b', name: 'Minh' },
    ],
    3,
  );
  s.players.sort((x, y) => x.id.localeCompare(y.id));
  return s;
}

describe('describeTurn', () => {
  it('names the player and the gems they took', () => {
    const s = game();
    const res = applyAction(s, 'a', { type: 'takeDifferent', gems: ['white', 'blue', 'green'] });
    if (!res.ok) throw new Error(res.error.code);
    expect(describeTurn(s, 'a', { type: 'takeDifferent', gems: ['white', 'blue', 'green'] }, res.state)).toBe(
      'Lan lấy Trắng, Lam, Lục',
    );
  });

  it('never reveals a card reserved face down', () => {
    const s = game();
    const hidden = s.decks[2][0]!;
    const res = applyAction(s, 'a', { type: 'reserveDeck', tier: 2 });
    if (!res.ok) throw new Error(res.error.code);
    const text = describeTurn(s, 'a', { type: 'reserveDeck', tier: 2 }, res.state);
    expect(text).toBe('Lan giữ úp một thẻ cấp 2 và nhận 1 vàng');
    expect(text).not.toContain(hidden);
  });

  it('mentions a noble visit', () => {
    const s = game();
    s.nobles = ['n-pair-0', 'n-pair-1', 'n-pair-2'];
    const whites = ['c1-white-0', 'c1-white-1', 'c1-white-2', 'c1-white-3'];
    const blues = ['c1-blue-0', 'c1-blue-1', 'c1-blue-2', 'c1-blue-3'];
    for (const id of [...whites, ...blues]) {
      for (const t of [1, 2, 3] as const) {
        s.decks[t] = s.decks[t].filter((x) => x !== id);
        s.market[t] = s.market[t].map((x) => (x === id ? s.decks[t].shift() ?? null : x));
      }
      s.players[0]!.purchased.push(id);
    }
    const action = { type: 'takeDifferent', gems: ['red', 'black', 'green'] } as const;
    const res = applyAction(s, 'a', { ...action, gems: [...action.gems] });
    if (!res.ok) throw new Error(res.error.code);
    expect(describeTurn(s, 'a', { ...action, gems: [...action.gems] }, res.state)).toContain('quý tộc');
  });
});
