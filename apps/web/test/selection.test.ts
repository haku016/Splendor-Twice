import { describe, expect, it } from 'vitest';
import type { TokenCounts } from '@encore/engine';
import { selectionToAction, toggleGem } from '../src/ui/selection';

const full: TokenCounts = { white: 4, blue: 4, green: 4, red: 4, black: 4, gold: 5 };

describe('token selection', () => {
  it('adds up to three different colours', () => {
    let sel = toggleGem({}, 'white', full);
    sel = toggleGem(sel, 'blue', full);
    sel = toggleGem(sel, 'green', full);
    expect(sel).toEqual({ white: 1, blue: 1, green: 1 });
    expect(toggleGem(sel, 'red', full)).toEqual(sel);
  });

  it('turns a lone colour into two of it when the pile has four', () => {
    const sel = toggleGem(toggleGem({}, 'red', full), 'red', full);
    expect(sel).toEqual({ red: 2 });
    expect(toggleGem(sel, 'red', full)).toEqual({});
  });

  it('removes a colour instead of doubling it when the pile has fewer than four', () => {
    const bank = { ...full, red: 3 };
    expect(toggleGem({ red: 1 }, 'red', bank)).toEqual({});
  });

  it('removes a colour on second tap when others are selected', () => {
    expect(toggleGem({ red: 1, blue: 1 }, 'red', full)).toEqual({ blue: 1 });
  });

  it('starts over with a new colour after a double pick', () => {
    expect(toggleGem({ red: 2 }, 'blue', full)).toEqual({ blue: 1 });
  });

  it('ignores empty piles', () => {
    expect(toggleGem({}, 'white', { ...full, white: 0 })).toEqual({});
  });

  it('converts a selection into an action', () => {
    expect(selectionToAction({})).toBeNull();
    expect(selectionToAction({ red: 2 })).toEqual({ type: 'takeSame', gem: 'red' });
    expect(selectionToAction({ green: 1, white: 1 })).toEqual({ type: 'takeDifferent', gems: ['white', 'green'] });
  });
});
