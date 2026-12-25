import { hasMainAction } from './legal';
import { eligibleNobles, paymentFor, scoreOf, tokenTotal } from './score';
import {
  GEMS,
  RESERVE_LIMIT,
  TIERS,
  TOKEN_LIMIT,
  TOKENS,
  WINNING_SCORE,
  clone,
  type Action,
  type ActionResult,
  type ErrorCode,
  type GameState,
  type Gem,
  type PlayerState,
  type Tier,
  type Token,
} from './types';

class RuleError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

function fail(code: ErrorCode, message: string): never {
  throw new RuleError(code, message);
}

const isToken = (x: unknown): x is Token => typeof x === 'string' && (TOKENS as readonly string[]).includes(x);
const isTier = (x: unknown): x is Tier => typeof x === 'number' && (TIERS as readonly number[]).includes(x);

/**
 * Apply one action for a player. Never mutates `state`; on error nothing changes.
 * The caller supplies playerId from the authenticated session, never from the client payload.
 */
export function applyAction(state: GameState, playerId: string, action: Action): ActionResult {
  try {
    return { ok: true, state: run(state, playerId, action) };
  } catch (e) {
    if (e instanceof RuleError) return { ok: false, error: { code: e.code, message: e.message } };
    throw e;
  }
}

function run(state: GameState, playerId: string, action: Action): GameState {
  if (state.phase === 'finished') fail('GAME_OVER', 'The game is over');
  const seat = state.players.findIndex((p) => p.id === playerId);
  if (seat < 0) fail('UNKNOWN_PLAYER', 'Unknown player');
  if (typeof action !== 'object' || action === null || typeof action.type !== 'string') {
    fail('INVALID_ACTION', 'Malformed action');
  }
  if (seat !== state.current) fail('NOT_YOUR_TURN', 'It is not your turn');

  const s = clone(state);
  const player = s.players[seat]!;

  switch (action.type) {
    case 'takeDifferent':
    case 'takeSame':
    case 'reserveVisible':
    case 'reserveDeck':
    case 'buy':
    case 'pass':
      if (s.phase !== 'action') fail('WRONG_PHASE', `Cannot ${action.type} during ${s.phase}`);
      doMainAction(state, s, player, action);
      s.passesInRow = action.type === 'pass' ? s.passesInRow + 1 : 0;
      continueTurn(s, player);
      return s;
    case 'discard':
      if (s.phase !== 'discard') fail('WRONG_PHASE', 'Nothing to discard');
      doDiscard(player, s, action.tokens);
      continueTurn(s, player);
      return s;
    case 'chooseNoble': {
      if (s.phase !== 'chooseNoble') fail('WRONG_PHASE', 'No noble to choose');
      if (!eligibleNobles(s, player).includes(action.nobleId)) fail('NOBLE_NOT_ELIGIBLE', 'That noble cannot visit you');
      takeNoble(s, player, action.nobleId);
      finishTurn(s, player);
      return s;
    }
    default:
      fail('INVALID_ACTION', 'Unknown action type');
  }
}

function doMainAction(original: GameState, s: GameState, player: PlayerState, action: Action): void {
  switch (action.type) {
    case 'takeDifferent':
      return takeDifferent(s, player, action.gems);
    case 'takeSame':
      return takeSame(s, player, action.gem);
    case 'reserveVisible':
      return reserveVisible(s, player, action.cardId);
    case 'reserveDeck':
      return reserveDeck(s, player, action.tier);
    case 'buy':
      return buy(s, player, action.cardId);
    case 'pass':
      if (hasMainAction(original, player.id)) fail('PASS_NOT_ALLOWED', 'You can still make a move');
      return;
  }
}

function takeDifferent(s: GameState, player: PlayerState, gems: unknown): void {
  if (!Array.isArray(gems) || !gems.every(isToken)) fail('INVALID_ACTION', 'gems must be a list of gem colours');
  if (gems.includes('gold')) fail('GOLD_NOT_TAKEABLE', 'Gold can only be gained by reserving');
  if (new Set(gems).size !== gems.length) fail('DUPLICATE_GEMS', 'Choose different colours');
  if (gems.some((g) => s.bank[g] === 0)) fail('BANK_EMPTY', 'That pile is empty');
  const available = GEMS.filter((g) => s.bank[g] > 0).length;
  const required = Math.min(3, available);
  if (required === 0) fail('BANK_EMPTY', 'No gems left to take');
  if (gems.length !== required) fail('WRONG_GEM_COUNT', `Take exactly ${required} different colours`);
  for (const g of gems as Gem[]) {
    s.bank[g]--;
    player.tokens[g]++;
  }
}

function takeSame(s: GameState, player: PlayerState, gem: unknown): void {
  if (!isToken(gem)) fail('INVALID_ACTION', 'Unknown gem colour');
  if (gem === 'gold') fail('GOLD_NOT_TAKEABLE', 'Gold can only be gained by reserving');
  if (s.bank[gem] < 4) fail('NEED_FOUR_FOR_SAME', 'Two of a colour needs at least 4 in the pile');
  s.bank[gem] -= 2;
  player.tokens[gem] += 2;
}

function locateInMarket(s: GameState, cardId: unknown): { tier: Tier; slot: number } | null {
  if (typeof cardId !== 'string') return null;
  for (const tier of TIERS) {
    const slot = s.market[tier].indexOf(cardId);
    if (slot >= 0) return { tier, slot };
  }
  return null;
}

/** Replace a taken face-up card from the same tier's deck, or leave the slot empty. */
function refill(s: GameState, tier: Tier, slot: number): void {
  s.market[tier][slot] = s.decks[tier].shift() ?? null;
}

function gainGoldForReserve(s: GameState, player: PlayerState): void {
  if (s.bank.gold > 0) {
    s.bank.gold--;
    player.tokens.gold++;
  }
}

function reserveVisible(s: GameState, player: PlayerState, cardId: unknown): void {
  if (player.reserved.length >= RESERVE_LIMIT) fail('RESERVE_LIMIT', 'You already hold 3 reserved cards');
  const at = locateInMarket(s, cardId);
  if (!at) fail('CARD_NOT_AVAILABLE', 'That card is not on the table');
  player.reserved.push({ cardId: cardId as string, fromDeck: false });
  refill(s, at.tier, at.slot);
  gainGoldForReserve(s, player);
}

function reserveDeck(s: GameState, player: PlayerState, tier: unknown): void {
  if (!isTier(tier)) fail('INVALID_ACTION', 'Unknown tier');
  if (player.reserved.length >= RESERVE_LIMIT) fail('RESERVE_LIMIT', 'You already hold 3 reserved cards');
  const cardId = s.decks[tier].shift();
  if (cardId === undefined) fail('DECK_EMPTY', 'That deck is empty');
  player.reserved.push({ cardId, fromDeck: true });
  gainGoldForReserve(s, player);
}

function buy(s: GameState, player: PlayerState, cardId: unknown): void {
  const at = locateInMarket(s, cardId);
  const reservedIndex = typeof cardId === 'string' ? player.reserved.findIndex((r) => r.cardId === cardId) : -1;
  if (!at && reservedIndex < 0) fail('CARD_NOT_AVAILABLE', 'You can only buy a face-up card or one you reserved');
  const id = cardId as string;
  const payment = paymentFor(s, player.id, id);
  if (!payment) fail('CANNOT_AFFORD', 'Not enough gems for that card');
  for (const t of TOKENS) {
    player.tokens[t] -= payment.tokens[t];
    s.bank[t] += payment.tokens[t];
  }
  player.purchased.push(id);
  if (at) refill(s, at.tier, at.slot);
  else player.reserved.splice(reservedIndex, 1);
}

function doDiscard(player: PlayerState, s: GameState, tokens: unknown): void {
  if (typeof tokens !== 'object' || tokens === null) fail('INVALID_ACTION', 'tokens must be an object');
  const entries = Object.entries(tokens);
  if (!entries.every(([t, n]) => isToken(t) && Number.isInteger(n) && (n as number) >= 0)) {
    fail('INVALID_ACTION', 'Discard counts must be whole, non-negative numbers');
  }
  const excess = tokenTotal(player.tokens) - TOKEN_LIMIT;
  const total = entries.reduce((sum, [, n]) => sum + (n as number), 0);
  if (total !== excess) fail('WRONG_DISCARD_COUNT', `Return exactly ${excess} tokens`);
  for (const [t, n] of entries as [Token, number][]) {
    if (player.tokens[t] < n) fail('NOT_ENOUGH_TOKENS', `You do not have ${n} ${t}`);
  }
  for (const [t, n] of entries as [Token, number][]) {
    player.tokens[t] -= n;
    s.bank[t] += n;
  }
}

function takeNoble(s: GameState, player: PlayerState, nobleId: string): void {
  s.nobles = s.nobles.filter((id) => id !== nobleId);
  player.nobles.push(nobleId);
}

/** End-of-turn steps in order: return tokens, noble visit, then score check. */
function continueTurn(s: GameState, player: PlayerState): void {
  if (tokenTotal(player.tokens) > TOKEN_LIMIT) {
    s.phase = 'discard';
    return;
  }
  const eligible = eligibleNobles(s, player);
  if (eligible.length >= 2) {
    s.phase = 'chooseNoble';
    return;
  }
  if (eligible.length === 1) takeNoble(s, player, eligible[0]!);
  finishTurn(s, player);
}

function finishTurn(s: GameState, player: PlayerState): void {
  if (scoreOf(player) >= WINNING_SCORE) s.finalRound = true;
  s.turn++;
  const next = (s.current + 1) % s.players.length;
  const roundComplete = next === s.startPlayer;
  if ((s.finalRound && roundComplete) || s.passesInRow >= s.players.length) {
    s.phase = 'finished';
    return;
  }
  s.current = next;
  s.phase = 'action';
}
