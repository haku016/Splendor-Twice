import { describe, expect, it } from 'vitest';
import { getBonuses, legalActions, paymentFor } from '../src/index';
import { drainBank, expectError, expectOk, giveBonuses, moveCard, newGame, setTokens } from './helpers';

// c1-white-0 costs blue 1, green 1, red 1, black 1.
const CHEAP = 'c1-white-0';

describe('reserve', () => {
  it('reserves a face-up card, takes a gold and refills the slot from the same tier', () => {
    const s = newGame(2);
    const cardId = s.market[2][1]!;
    const deckTop = s.decks[2][0]!;
    const next = expectOk(s, 'p1', { type: 'reserveVisible', cardId });
    expect(next.players[0]!.reserved).toEqual([{ cardId, fromDeck: false }]);
    expect(next.players[0]!.tokens.gold).toBe(1);
    expect(next.bank.gold).toBe(4);
    expect(next.market[2][1]).toBe(deckTop);
    expect(next.decks[2]).toHaveLength(25);
  });

  it('reserves the top of a deck face down without touching the market', () => {
    const s = newGame(2);
    const top = s.decks[3][0]!;
    const next = expectOk(s, 'p1', { type: 'reserveDeck', tier: 3 });
    expect(next.players[0]!.reserved).toEqual([{ cardId: top, fromDeck: true }]);
    expect(next.market[3]).toEqual(s.market[3]);
  });

  it('still reserves when no gold is left', () => {
    const s = newGame(2);
    drainBank(s, 1, { gold: 5 });
    const next = expectOk(s, 'p1', { type: 'reserveDeck', tier: 1 });
    expect(next.players[0]!.reserved).toHaveLength(1);
    expect(next.players[0]!.tokens.gold).toBe(0);
  });

  it('rejects a fourth reserved card', () => {
    const s = newGame(2);
    for (const id of s.decks[1].slice(0, 3)) moveCard(s, id, { to: 'reserved', seat: 0, fromDeck: true });
    expectError(s, 'p1', { type: 'reserveDeck', tier: 1 }, 'RESERVE_LIMIT');
    expectError(s, 'p1', { type: 'reserveVisible', cardId: s.market[1][0]! }, 'RESERVE_LIMIT');
  });

  it('asks for one token back when the gold pushes the player over 10', () => {
    const s = newGame(2);
    setTokens(s, 0, { white: 2, blue: 2, green: 2, red: 2, black: 2 });
    const next = expectOk(s, 'p1', { type: 'reserveDeck', tier: 1 });
    expect(next.phase).toBe('discard');
    expectError(next, 'p1', { type: 'discard', tokens: { white: 2 } }, 'WRONG_DISCARD_COUNT');
    const done = expectOk(next, 'p1', { type: 'discard', tokens: { gold: 1 } });
    expect(done.phase).toBe('action');
    expect(done.current).toBe(1);
  });

  it('rejects an empty deck and a card that is not face up', () => {
    const s = newGame(2);
    for (const id of [...s.decks[3]]) moveCard(s, id, { to: 'purchased', seat: 1 });
    expectError(s, 'p1', { type: 'reserveDeck', tier: 3 }, 'DECK_EMPTY');
    expectError(s, 'p1', { type: 'reserveVisible', cardId: s.decks[1][0]! }, 'CARD_NOT_AVAILABLE');
    expectError(s, 'p1', { type: 'reserveVisible', cardId: 'nope' }, 'CARD_NOT_AVAILABLE');
  });
});

describe('buy', () => {
  it('buys with bonuses alone and pays no tokens', () => {
    const s = newGame(2);
    moveCard(s, CHEAP, { to: 'market', tier: 1, slot: 0 });
    giveBonuses(s, 0, { blue: 1, green: 1, red: 1, black: 1 });
    setTokens(s, 0, { blue: 1 });
    const next = expectOk(s, 'p1', { type: 'buy', cardId: CHEAP });
    expect(next.players[0]!.purchased).toContain(CHEAP);
    expect(next.players[0]!.tokens.blue).toBe(1);
  });

  it('uses gold for the missing gem and returns spent tokens to the bank', () => {
    const s = newGame(2);
    moveCard(s, CHEAP, { to: 'market', tier: 1, slot: 0 });
    setTokens(s, 0, { blue: 1, green: 1, red: 1, gold: 1 });
    expect(paymentFor(s, 'p1', CHEAP)).toEqual({
      tokens: { white: 0, blue: 1, green: 1, red: 1, black: 0, gold: 1 },
      gold: 1,
    });
    const next = expectOk(s, 'p1', { type: 'buy', cardId: CHEAP });
    expect(next.players[0]!.tokens).toEqual({ white: 0, blue: 0, green: 0, red: 0, black: 0, gold: 0 });
    expect(next.bank).toMatchObject({ blue: 4, green: 4, red: 4, black: 4, gold: 5 });
  });

  it('rejects a buy that is one gem short', () => {
    const s = newGame(2);
    moveCard(s, CHEAP, { to: 'market', tier: 1, slot: 0 });
    setTokens(s, 0, { blue: 1, green: 1, red: 1 });
    expect(paymentFor(s, 'p1', CHEAP)).toBeNull();
    expectError(s, 'p1', { type: 'buy', cardId: CHEAP }, 'CANNOT_AFFORD');
  });

  it('spends coloured gems before gold', () => {
    const s = newGame(2);
    moveCard(s, CHEAP, { to: 'market', tier: 1, slot: 0 });
    setTokens(s, 0, { blue: 1, green: 1, red: 1, black: 1, gold: 2 });
    const next = expectOk(s, 'p1', { type: 'buy', cardId: CHEAP });
    expect(next.players[0]!.tokens.gold).toBe(2);
  });

  it('does not let surplus bonus in one colour make a price negative or cover another colour', () => {
    const s = newGame(2);
    moveCard(s, CHEAP, { to: 'market', tier: 1, slot: 0 });
    giveBonuses(s, 0, { blue: 5 });
    setTokens(s, 0, { blue: 2, green: 1, red: 1 });
    expectError(s, 'p1', { type: 'buy', cardId: CHEAP }, 'CANNOT_AFFORD');
    setTokens(s, 0, { blue: 2, green: 1, red: 1, black: 1 });
    const next = expectOk(s, 'p1', { type: 'buy', cardId: CHEAP });
    expect(next.players[0]!.tokens).toMatchObject({ blue: 2, green: 0, red: 0, black: 0 });
  });

  it('refills the market slot from the same tier', () => {
    const s = newGame(2);
    moveCard(s, CHEAP, { to: 'market', tier: 1, slot: 2 });
    setTokens(s, 0, { blue: 1, green: 1, red: 1, black: 1 });
    const top = s.decks[1][0]!;
    const next = expectOk(s, 'p1', { type: 'buy', cardId: CHEAP });
    expect(next.market[1][2]).toBe(top);
  });

  it('buying a reserved card does not flip a new market card', () => {
    const s = newGame(2);
    moveCard(s, CHEAP, { to: 'reserved', seat: 0 });
    setTokens(s, 0, { blue: 1, green: 1, red: 1, black: 1 });
    const next = expectOk(s, 'p1', { type: 'buy', cardId: CHEAP });
    expect(next.players[0]!.reserved).toEqual([]);
    expect(next.market).toEqual(s.market);
    expect(next.decks).toEqual(s.decks);
  });

  it('leaves the slot empty when the deck has run out', () => {
    const s = newGame(2);
    moveCard(s, CHEAP, { to: 'market', tier: 1, slot: 3 });
    for (const id of [...s.decks[1]]) moveCard(s, id, { to: 'purchased', seat: 1 });
    setTokens(s, 0, { blue: 1, green: 1, red: 1, black: 1 });
    const next = expectOk(s, 'p1', { type: 'buy', cardId: CHEAP });
    expect(next.market[1][3]).toBeNull();
    expect(legalActions(next, 'p2').some((a) => a.type === 'reserveDeck' && a.tier === 1)).toBe(false);
  });

  it('rejects buying a card another player reserved', () => {
    const s = newGame(2);
    moveCard(s, CHEAP, { to: 'reserved', seat: 1 });
    setTokens(s, 0, { blue: 1, green: 1, red: 1, black: 1 });
    expectError(s, 'p1', { type: 'buy', cardId: CHEAP }, 'CARD_NOT_AVAILABLE');
  });

  it('counts bonuses from purchased cards only, not reserved ones', () => {
    const s = newGame(2);
    giveBonuses(s, 0, { red: 2 });
    moveCard(s, 'c1-green-0', { to: 'reserved', seat: 0 });
    expect(getBonuses(s, 'p1')).toEqual({ white: 0, blue: 0, green: 0, red: 2, black: 0 });
  });
});
