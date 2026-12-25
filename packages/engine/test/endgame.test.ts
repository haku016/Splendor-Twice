import { describe, expect, it } from 'vitest';
import { getWinners, legalActions, type GameState } from '../src/index';
import { expectError, expectOk, moveCard, newGame } from './helpers';

// Tier 3 cards worth 5 points each (template 3), one per colour.
const FIVES = ['c3-white-3', 'c3-blue-3', 'c3-green-3', 'c3-red-3', 'c3-black-3'];

function givePoints15(s: GameState, seat: number, cards = FIVES.slice(0, 3)): void {
  for (const id of cards) moveCard(s, id, { to: 'purchased', seat });
}

/** Play a harmless move for whoever is current, choosing a take that is still legal. */
function step(s: GameState): GameState {
  const id = s.players[s.current]!.id;
  const legal = legalActions(s, id);
  const take = legal.find((a) => a.type === 'takeDifferent') ?? legal.find((a) => a.type === 'reserveDeck') ?? legal[0]!;
  let next = expectOk(s, id, take);
  if (next.phase === 'discard') next = expectOk(next, id, legalActions(next, id)[0]!);
  return next;
}

describe('final round', () => {
  it('when the first player reaches 15, everyone else still plays once', () => {
    let s = newGame(3);
    givePoints15(s, 0);
    s = step(s);
    expect(s.finalRound).toBe(true);
    expect(s.phase).toBe('action');
    s = step(s);
    expect(s.phase).toBe('action');
    s = step(s);
    expect(s.phase).toBe('finished');
    expect(s.turn % 3).toBe(0);
  });

  it('when a middle player reaches 15, the round still completes', () => {
    let s = newGame(3);
    s = step(s);
    givePoints15(s, 1);
    s = step(s);
    expect(s.finalRound).toBe(true);
    expect(s.phase).toBe('action');
    s = step(s);
    expect(s.phase).toBe('finished');
    expect(s.turn).toBe(3);
  });

  it('when the last player reaches 15, the game ends right after that turn', () => {
    let s = newGame(3);
    s = step(s);
    s = step(s);
    givePoints15(s, 2);
    s = step(s);
    expect(s.phase).toBe('finished');
    expect(s.turn).toBe(3);
  });

  it('rejects any action once the game is over', () => {
    let s = newGame(2);
    s = step(s);
    givePoints15(s, 1);
    s = step(s);
    expect(s.phase).toBe('finished');
    expectError(s, 'p1', { type: 'takeSame', gem: 'red' }, 'GAME_OVER');
    expect(legalActions(s, 'p1')).toEqual([]);
  });
});

describe('winners', () => {
  it('a later player with more points beats the player who reached 15 first', () => {
    let s = newGame(2);
    givePoints15(s, 0);
    givePoints15(s, 1, ['c3-red-3', 'c3-black-3', 'c3-white-2', 'c3-blue-2']); // 18
    s = step(s);
    s = step(s);
    expect(s.phase).toBe('finished');
    expect(getWinners(s)).toEqual(['p2']);
  });

  it('breaks a points tie by fewer purchased cards', () => {
    let s = newGame(2);
    givePoints15(s, 0); // p1: 5 + 5 + 5
    moveCard(s, 'c1-white-7', { to: 'purchased', seat: 0 }); // p1: 16 points from 4 cards
    givePoints15(s, 1, ['c3-red-3', 'c3-black-3', 'c3-white-0', 'c3-blue-0']); // p2: 5 + 5 + 3 + 3
    moveCard(s, 'c1-blue-0', { to: 'purchased', seat: 1 }); // p2: 16 points from 5 cards
    s = step(s);
    s = step(s);
    expect(getWinners(s)).toEqual(['p1']);
  });

  it('shares the win when points and card counts tie', () => {
    let s = newGame(2);
    givePoints15(s, 0, ['c3-white-3', 'c3-blue-3', 'c3-green-3']);
    givePoints15(s, 1, ['c3-red-3', 'c3-black-3', 'c3-white-2']); // 5 + 5 + 4 = 14
    moveCard(s, 'c1-red-7', { to: 'purchased', seat: 1 }); // 15 from 4 cards
    moveCard(s, 'c1-black-0', { to: 'purchased', seat: 0 }); // 15 from 4 cards
    s = step(s);
    s = step(s);
    expect(getWinners(s).sort()).toEqual(['p1', 'p2']);
  });

  it('has no winners while the game is running', () => {
    expect(getWinners(newGame(2))).toEqual([]);
  });
});

describe('pass', () => {
  /** Both players stuck: empty gem bank, 3 unaffordable reserved cards each, no tokens. */
  function stuck(): GameState {
    const s = newGame(2);
    for (const id of s.decks[3].slice(0, 3)) moveCard(s, id, { to: 'reserved', seat: 0 });
    for (const id of s.decks[3].slice(0, 3)) moveCard(s, id, { to: 'reserved', seat: 1 });
    // Deliberately break token conservation: this test is only about the pass rule.
    s.bank = { white: 0, blue: 0, green: 0, red: 0, black: 0, gold: 5 };
    return s;
  }

  it('is not allowed while another action is possible', () => {
    expectError(newGame(2), 'p1', { type: 'pass' }, 'PASS_NOT_ALLOWED');
  });

  it('is the only legal action when nothing else is possible', () => {
    expect(legalActions(stuck(), 'p1')).toEqual([{ type: 'pass' }]);
  });

  it('ends the game after a full round of passes', () => {
    let s = stuck();
    s = expectOk(s, 'p1', { type: 'pass' });
    expect(s.phase).toBe('action');
    s = expectOk(s, 'p2', { type: 'pass' });
    expect(s.phase).toBe('finished');
  });
});
