import { eligibleNobles, findPlayer, paymentFor, tokenTotal } from './score';
import { GEMS, RESERVE_LIMIT, TIERS, TOKEN_LIMIT, TOKENS, type Action, type GameState, type Gem, type PlayerState, type Token } from './types';

function combinations<T>(items: readonly T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (items.length < k) return [];
  const [first, ...rest] = items;
  return [...combinations(rest, k - 1).map((c) => [first!, ...c]), ...combinations(rest, k)];
}

function mainActions(state: GameState, player: PlayerState): Action[] {
  const actions: Action[] = [];
  const available = GEMS.filter((g) => state.bank[g] > 0);
  const k = Math.min(3, available.length);
  if (k > 0) for (const gems of combinations<Gem>(available, k)) actions.push({ type: 'takeDifferent', gems });
  for (const gem of GEMS) if (state.bank[gem] >= 4) actions.push({ type: 'takeSame', gem });

  if (player.reserved.length < RESERVE_LIMIT) {
    for (const tier of TIERS) {
      for (const cardId of state.market[tier]) if (cardId) actions.push({ type: 'reserveVisible', cardId });
    }
    for (const tier of TIERS) if (state.decks[tier].length > 0) actions.push({ type: 'reserveDeck', tier });
  }

  const buyable = [
    ...TIERS.flatMap((tier) => state.market[tier].filter((id): id is string => id !== null)),
    ...player.reserved.map((r) => r.cardId),
  ];
  for (const cardId of buyable) if (paymentFor(state, player.id, cardId)) actions.push({ type: 'buy', cardId });
  return actions;
}

/** Every way to hand back exactly `count` tokens from what the player holds. */
function discardOptions(player: PlayerState, count: number): Action[] {
  const out: Action[] = [];
  const walk = (i: number, left: number, acc: Partial<Record<Token, number>>) => {
    if (left === 0) {
      out.push({ type: 'discard', tokens: { ...acc } });
      return;
    }
    if (i >= TOKENS.length) return;
    const t = TOKENS[i]!;
    for (let n = Math.min(left, player.tokens[t]); n >= 0; n--) {
      const next = { ...acc };
      if (n > 0) next[t] = n;
      walk(i + 1, left - n, next);
    }
  };
  walk(0, count, {});
  return out;
}

/** True when the player has any of the four main actions (take, take two, reserve, buy). */
export function hasMainAction(state: GameState, playerId: string): boolean {
  const player = findPlayer(state, playerId);
  return player ? mainActions(state, player).length > 0 : false;
}

/** The single source of truth for which actions the UI enables and bots may choose. */
export function legalActions(state: GameState, playerId: string): Action[] {
  if (state.phase === 'finished') return [];
  const seat = state.players.findIndex((p) => p.id === playerId);
  if (seat < 0 || seat !== state.current) return [];
  const player = state.players[seat]!;

  switch (state.phase) {
    case 'discard':
      return discardOptions(player, tokenTotal(player.tokens) - TOKEN_LIMIT);
    case 'chooseNoble':
      return eligibleNobles(state, player).map((nobleId) => ({ type: 'chooseNoble', nobleId }));
    case 'action': {
      const actions = mainActions(state, player);
      return actions.length > 0 ? actions : [{ type: 'pass' }];
    }
  }
}
