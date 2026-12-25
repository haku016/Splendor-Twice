import { describe, expect, it } from 'vitest';
import { TIERS, setupGame } from '../src/index';
import { IDS } from './helpers';

const players = (n: number) => IDS.slice(0, n).map((id) => ({ id, name: id }));

describe('setupGame', () => {
  it.each([
    [2, 4, 3],
    [3, 5, 4],
    [4, 7, 5],
  ])('%i players: %i tokens per colour, 5 gold, %i nobles', (n, perGem, nobles) => {
    const s = setupGame(players(n), 42);
    expect(s.bank).toEqual({ white: perGem, blue: perGem, green: perGem, red: perGem, black: perGem, gold: 5 });
    expect(s.nobles).toHaveLength(nobles);
    expect(new Set(s.nobles).size).toBe(nobles);
    expect(s.players).toHaveLength(n);
  });

  it('deals 4 face-up cards per tier and keeps the rest in the deck', () => {
    const s = setupGame(players(2), 7);
    for (const tier of TIERS) {
      expect(s.market[tier]).toHaveLength(4);
      expect(s.market[tier].every((id) => id?.startsWith(`c${tier}-`))).toBe(true);
    }
    expect(s.decks[1]).toHaveLength(36);
    expect(s.decks[2]).toHaveLength(26);
    expect(s.decks[3]).toHaveLength(16);
  });

  it('starts in the action phase with empty hands', () => {
    const s = setupGame(players(3), 1);
    expect(s.phase).toBe('action');
    expect(s.current).toBe(s.startPlayer);
    expect(s.finalRound).toBe(false);
    expect(s.turn).toBe(0);
    expect(s.schemaVersion).toBe(1);
    for (const p of s.players) {
      expect(Object.values(p.tokens).every((v) => v === 0)).toBe(true);
      expect(p.purchased).toEqual([]);
      expect(p.reserved).toEqual([]);
      expect(p.nobles).toEqual([]);
    }
  });

  it('is deterministic for a seed and shuffles differently for another seed', () => {
    expect(setupGame(players(4), 99)).toEqual(setupGame(players(4), 99));
    const a = setupGame(players(4), 1);
    const b = setupGame(players(4), 2);
    expect(JSON.stringify(a.decks)).not.toBe(JSON.stringify(b.decks));
  });

  it('randomises seat order across seeds', () => {
    const orders = new Set<string>();
    for (let seed = 0; seed < 30; seed++) {
      orders.add(setupGame(players(4), seed).players.map((p) => p.id).join(','));
    }
    expect(orders.size).toBeGreaterThan(5);
  });

  it('rejects fewer than 2, more than 4, or duplicate players', () => {
    expect(() => setupGame(players(1), 1)).toThrow();
    expect(() => setupGame([...players(4), { id: 'p5', name: 'p5' }], 1)).toThrow();
    expect(() => setupGame([{ id: 'a', name: 'A' }, { id: 'a', name: 'B' }], 1)).toThrow();
  });
});
