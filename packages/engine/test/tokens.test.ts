import { describe, expect, it } from 'vitest';
import { legalActions, type Gem } from '../src/index';
import { drainBank, expectError, expectOk, newGame, setTokens } from './helpers';

describe('take three different gems', () => {
  it('moves one of each chosen colour from the bank and ends the turn', () => {
    const s = newGame(2);
    const next = expectOk(s, 'p1', { type: 'takeDifferent', gems: ['white', 'blue', 'green'] });
    expect(next.players[0]!.tokens).toMatchObject({ white: 1, blue: 1, green: 1, red: 0 });
    expect(next.bank).toMatchObject({ white: 3, blue: 3, green: 3, red: 4 });
    expect(next.current).toBe(1);
    expect(next.turn).toBe(1);
  });

  it('does not mutate the input state', () => {
    const s = newGame(2);
    const before = JSON.stringify(s);
    expectOk(s, 'p1', { type: 'takeDifferent', gems: ['white', 'blue', 'green'] });
    expect(JSON.stringify(s)).toBe(before);
  });

  it('rejects gold', () => {
    expectError(newGame(2), 'p1', { type: 'takeDifferent', gems: ['white', 'blue', 'gold' as Gem] }, 'GOLD_NOT_TAKEABLE');
  });

  it('rejects the same colour twice', () => {
    expectError(newGame(2), 'p1', { type: 'takeDifferent', gems: ['white', 'white', 'blue'] }, 'DUPLICATE_GEMS');
  });

  it('rejects an empty pile', () => {
    const s = newGame(2);
    drainBank(s, 1, { white: 4 });
    expectError(s, 'p1', { type: 'takeDifferent', gems: ['white', 'blue', 'green'] }, 'BANK_EMPTY');
  });

  it('requires three gems while three or more colours remain', () => {
    expectError(newGame(2), 'p1', { type: 'takeDifferent', gems: ['white', 'blue'] }, 'WRONG_GEM_COUNT');
  });

  it('must take one of each when only two colours remain', () => {
    const s = newGame(2);
    drainBank(s, 1, { white: 4, blue: 4, green: 4 });
    expectError(s, 'p1', { type: 'takeDifferent', gems: ['red'] }, 'WRONG_GEM_COUNT');
    const next = expectOk(s, 'p1', { type: 'takeDifferent', gems: ['red', 'black'] });
    expect(next.players[0]!.tokens).toMatchObject({ red: 1, black: 1 });
  });

  it('takes the single remaining colour when only one is left', () => {
    const s = newGame(2);
    drainBank(s, 1, { white: 4, blue: 4, green: 4, red: 4 });
    const next = expectOk(s, 'p1', { type: 'takeDifferent', gems: ['black'] });
    expect(next.players[0]!.tokens.black).toBe(1);
  });

  it('rejects a malformed gems list', () => {
    expectError(newGame(2), 'p1', { type: 'takeDifferent', gems: 'white' as unknown as Gem[] }, 'INVALID_ACTION');
    expectError(newGame(2), 'p1', { type: 'takeDifferent', gems: ['purple' as Gem, 'blue', 'red'] }, 'INVALID_ACTION');
  });
});

describe('take two of the same gem', () => {
  it('is allowed when the pile has 4', () => {
    const next = expectOk(newGame(2), 'p1', { type: 'takeSame', gem: 'red' });
    expect(next.players[0]!.tokens.red).toBe(2);
    expect(next.bank.red).toBe(2);
  });

  it('is rejected when the pile has 3', () => {
    const s = newGame(2);
    drainBank(s, 1, { red: 1 });
    expectError(s, 'p1', { type: 'takeSame', gem: 'red' }, 'NEED_FOUR_FOR_SAME');
  });

  it('rejects gold', () => {
    expectError(newGame(2), 'p1', { type: 'takeSame', gem: 'gold' as Gem }, 'GOLD_NOT_TAKEABLE');
  });
});

describe('turn and identity checks', () => {
  it('rejects a player acting out of turn', () => {
    expectError(newGame(2), 'p2', { type: 'takeSame', gem: 'red' }, 'NOT_YOUR_TURN');
  });

  it('rejects an unknown player', () => {
    expectError(newGame(2), 'ghost', { type: 'takeSame', gem: 'red' }, 'UNKNOWN_PLAYER');
  });

  it('rejects an unknown action type', () => {
    expectError(newGame(2), 'p1', { type: 'steal' } as never, 'INVALID_ACTION');
  });
});

describe('ten token limit', () => {
  const tenTokens = () => {
    const s = newGame(2);
    setTokens(s, 0, { white: 2, blue: 2, green: 2, red: 2, black: 2 });
    return s;
  };

  it('enters the discard phase when a take pushes a player over 10', () => {
    const s = expectOk(tenTokens(), 'p1', { type: 'takeDifferent', gems: ['white', 'blue', 'green'] });
    expect(s.phase).toBe('discard');
    expect(s.current).toBe(0);
    expect(s.turn).toBe(0);
  });

  it('requires returning exactly the excess', () => {
    const s = expectOk(tenTokens(), 'p1', { type: 'takeDifferent', gems: ['white', 'blue', 'green'] });
    expectError(s, 'p1', { type: 'discard', tokens: { red: 2 } }, 'WRONG_DISCARD_COUNT');
    expectError(s, 'p1', { type: 'discard', tokens: { red: 4 } }, 'WRONG_DISCARD_COUNT');
  });

  it('lets the player return gems they just took', () => {
    const s = expectOk(tenTokens(), 'p1', { type: 'takeDifferent', gems: ['white', 'blue', 'green'] });
    const next = expectOk(s, 'p1', { type: 'discard', tokens: { white: 3 } });
    expect(next.players[0]!.tokens).toMatchObject({ white: 0, blue: 3, green: 3, red: 2, black: 2 });
    expect(next.bank.white).toBe(4);
    expect(next.phase).toBe('action');
    expect(next.current).toBe(1);
  });

  it('rejects returning tokens the player does not have', () => {
    const s = expectOk(tenTokens(), 'p1', { type: 'takeDifferent', gems: ['white', 'blue', 'green'] });
    expectError(s, 'p1', { type: 'discard', tokens: { gold: 3 } }, 'NOT_ENOUGH_TOKENS');
  });

  it('rejects negative or fractional discards', () => {
    const s = expectOk(tenTokens(), 'p1', { type: 'takeDifferent', gems: ['white', 'blue', 'green'] });
    expectError(s, 'p1', { type: 'discard', tokens: { white: 4, blue: -1 } }, 'INVALID_ACTION');
    expectError(s, 'p1', { type: 'discard', tokens: { white: 2.5, blue: 0.5 } }, 'INVALID_ACTION');
  });

  it('only allows discarding during the discard phase', () => {
    expectError(tenTokens(), 'p1', { type: 'discard', tokens: { white: 1 } }, 'WRONG_PHASE');
    const s = expectOk(tenTokens(), 'p1', { type: 'takeDifferent', gems: ['white', 'blue', 'green'] });
    expectError(s, 'p1', { type: 'takeSame', gem: 'red' }, 'WRONG_PHASE');
  });

  it('lists only discards of the right size as legal', () => {
    const s = expectOk(tenTokens(), 'p1', { type: 'takeDifferent', gems: ['white', 'blue', 'green'] });
    const legal = legalActions(s, 'p1');
    expect(legal.length).toBeGreaterThan(0);
    for (const a of legal) {
      expect(a.type).toBe('discard');
      if (a.type === 'discard') expect(Object.values(a.tokens).reduce((x, y) => x + (y ?? 0), 0)).toBe(3);
    }
  });
});

describe('legal actions at the start', () => {
  it('lists takes and reserves but no buys or pass', () => {
    const legal = legalActions(newGame(2), 'p1');
    const count = (t: string) => legal.filter((a) => a.type === t).length;
    expect(count('takeDifferent')).toBe(10);
    expect(count('takeSame')).toBe(5);
    expect(count('reserveVisible')).toBe(12);
    expect(count('reserveDeck')).toBe(3);
    expect(count('buy')).toBe(0);
    expect(count('pass')).toBe(0);
  });

  it('lists nothing for a player whose turn it is not', () => {
    expect(legalActions(newGame(2), 'p2')).toEqual([]);
  });
});
