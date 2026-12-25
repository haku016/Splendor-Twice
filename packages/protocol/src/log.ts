import { CARD_BY_ID, TOKENS, type Action, type GameState, type Token } from '@encore/engine';

/** Vietnamese colour names, shared by client and server log lines. */
export const GEM_NAME: Record<Token, string> = {
  white: 'Trắng',
  blue: 'Lam',
  green: 'Lục',
  red: 'Đỏ',
  black: 'Đen',
  gold: 'Vàng',
};

function listTokens(tokens: Partial<Record<Token, number>>): string {
  return TOKENS.filter((t) => (tokens[t] ?? 0) > 0)
    .map((t) => (tokens[t]! > 1 ? `${tokens[t]} ${GEM_NAME[t]}` : GEM_NAME[t]))
    .join(', ');
}

/**
 * One line describing what a player just did, safe to show everyone:
 * a card reserved face down is described by its tier only.
 */
export function describeTurn(before: GameState, playerId: string, action: Action, after: GameState): string {
  const seat = before.players.findIndex((p) => p.id === playerId);
  const prev = before.players[seat]!;
  const next = after.players[seat]!;
  const name = prev.name;
  const gotGold = next.tokens.gold > prev.tokens.gold && (action.type === 'reserveDeck' || action.type === 'reserveVisible');
  const parts: string[] = [];

  switch (action.type) {
    case 'takeDifferent':
      parts.push(`${name} lấy ${listTokens(Object.fromEntries(action.gems.map((g) => [g, 1])))}`);
      break;
    case 'takeSame':
      parts.push(`${name} lấy 2 ${GEM_NAME[action.gem]}`);
      break;
    case 'reserveVisible': {
      const card = CARD_BY_ID[action.cardId]!;
      parts.push(`${name} giữ thẻ ${GEM_NAME[card.bonus]} cấp ${card.tier}${gotGold ? ' và nhận 1 vàng' : ''}`);
      break;
    }
    case 'reserveDeck':
      parts.push(`${name} giữ úp một thẻ cấp ${action.tier}${gotGold ? ' và nhận 1 vàng' : ''}`);
      break;
    case 'buy': {
      const card = CARD_BY_ID[action.cardId]!;
      const pts = card.points > 0 ? ` (${card.points} điểm)` : '';
      parts.push(`${name} mua thẻ ${GEM_NAME[card.bonus]} cấp ${card.tier}${pts}`);
      break;
    }
    case 'discard':
      parts.push(`${name} trả ${listTokens(action.tokens)}`);
      break;
    case 'chooseNoble':
      break;
    case 'pass':
      parts.push(`${name} bỏ lượt`);
      break;
  }

  if (next.nobles.length > prev.nobles.length) parts.push(`một quý tộc ghé thăm ${name}`);
  const text = parts.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
