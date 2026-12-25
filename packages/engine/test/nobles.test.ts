import { describe, expect, it } from 'vitest';
import { getScore, legalActions, type Action } from '../src/index';
import { expectError, expectOk, giveBonuses, moveCard, newGame, setTokens } from './helpers';

// n-pair-0 needs white 4 + blue 4. n-triple-0 needs white 3 + blue 3 + green 3.
const PAIR = 'n-pair-0';
const TRIPLE = 'n-triple-0';
const OTHER = 'n-pair-2'; // green 4 + red 4

const take: Action = { type: 'takeDifferent', gems: ['red', 'black', 'green'] };

describe('nobles', () => {
  it('visits automatically at the end of the turn when exactly one qualifies', () => {
    const s = newGame(2);
    s.nobles = [PAIR, OTHER, 'n-pair-3'];
    giveBonuses(s, 0, { white: 4, blue: 4 });
    const next = expectOk(s, 'p1', take);
    expect(next.players[0]!.nobles).toEqual([PAIR]);
    expect(next.nobles).toEqual([OTHER, 'n-pair-3']);
    expect(next.current).toBe(1);
    expect(getScore(next, 'p1')).toBe(3);
  });

  it('asks the player to choose when two qualify, and gives only one per turn', () => {
    const s = newGame(2);
    s.nobles = [PAIR, TRIPLE, OTHER];
    giveBonuses(s, 0, { white: 4, blue: 4, green: 3 });
    const choosing = expectOk(s, 'p1', take);
    expect(choosing.phase).toBe('chooseNoble');
    expect(choosing.current).toBe(0);
    const legal = legalActions(choosing, 'p1');
    expect(legal).toHaveLength(2);
    expect(legal.every((a) => a.type === 'chooseNoble')).toBe(true);
    expectError(choosing, 'p1', { type: 'chooseNoble', nobleId: OTHER }, 'NOBLE_NOT_ELIGIBLE');

    const chosen = expectOk(choosing, 'p1', { type: 'chooseNoble', nobleId: TRIPLE });
    expect(chosen.players[0]!.nobles).toEqual([TRIPLE]);
    expect(chosen.nobles).toEqual([PAIR, OTHER]);
    expect(chosen.phase).toBe('action');
    expect(chosen.current).toBe(1);

    // The other noble comes at the end of p1's next turn.
    const afterP2 = expectOk(chosen, 'p2', { type: 'takeDifferent', gems: ['white', 'blue', 'green'] });
    const afterP1 = expectOk(afterP2, 'p1', { type: 'takeDifferent', gems: ['white', 'blue', 'red'] });
    expect(afterP1.players[0]!.nobles).toEqual([TRIPLE, PAIR]);
  });

  it('ignores tokens and reserved cards when checking requirements', () => {
    const s = newGame(2);
    s.nobles = [PAIR, OTHER, 'n-pair-3'];
    giveBonuses(s, 0, { white: 3, blue: 4 });
    setTokens(s, 0, { white: 4 });
    moveCard(s, 'c1-white-1', { to: 'reserved', seat: 0 });
    const next = expectOk(s, 'p1', take);
    expect(next.players[0]!.nobles).toEqual([]);
  });

  it('returns excess tokens before the noble visits', () => {
    const s = newGame(2);
    s.nobles = [PAIR, OTHER, 'n-pair-3'];
    giveBonuses(s, 0, { white: 4, blue: 4 });
    setTokens(s, 0, { white: 2, blue: 2, green: 2, red: 2, black: 2 });
    const discarding = expectOk(s, 'p1', take);
    expect(discarding.phase).toBe('discard');
    expect(discarding.players[0]!.nobles).toEqual([]);
    const done = expectOk(discarding, 'p1', { type: 'discard', tokens: { red: 3 } });
    expect(done.players[0]!.nobles).toEqual([PAIR]);
  });

  it('starts the final round when a noble brings the player to 15', () => {
    const s = newGame(2);
    s.nobles = [PAIR, OTHER, 'n-pair-3'];
    giveBonuses(s, 0, { white: 4, blue: 4 });
    // 5 + 4 + 3 = 12 points from cards.
    moveCard(s, 'c3-red-3', { to: 'purchased', seat: 0 });
    moveCard(s, 'c3-green-1', { to: 'purchased', seat: 0 });
    moveCard(s, 'c3-black-0', { to: 'purchased', seat: 0 });
    expect(getScore(s, 'p1')).toBe(12);
    const next = expectOk(s, 'p1', take);
    expect(getScore(next, 'p1')).toBe(15);
    expect(next.finalRound).toBe(true);
    expect(next.phase).toBe('action');
  });

  it('does not count reserved cards toward the score', () => {
    const s = newGame(2);
    moveCard(s, 'c3-red-3', { to: 'reserved', seat: 0 });
    expect(getScore(s, 'p1')).toBe(0);
  });
});
