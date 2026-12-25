import { CARD_BY_ID, GEMS, bonusesOf, type Gem, type TokenCounts } from '@encore/engine';

export interface SeatLike {
  tokens: TokenCounts;
  purchased: string[];
}

export interface CostLine {
  gem: Gem;
  printed: number;
  afterBonus: number;
}

export interface CostBreakdown {
  lines: CostLine[];
  goldNeeded: number;
  /** Gems still missing after spending gold; 0 means affordable. */
  short: number;
}

/** Display-only breakdown; legality still comes from the engine's legalActions. */
export function costBreakdown(cardId: string, seat: SeatLike): CostBreakdown {
  const card = CARD_BY_ID[cardId]!;
  const bonuses = bonusesOf(seat);
  let missing = 0;
  const lines: CostLine[] = [];
  for (const gem of GEMS) {
    if (card.cost[gem] === 0) continue;
    const afterBonus = Math.max(0, card.cost[gem] - bonuses[gem]);
    lines.push({ gem, printed: card.cost[gem], afterBonus });
    missing += Math.max(0, afterBonus - seat.tokens[gem]);
  }
  const goldNeeded = Math.min(missing, seat.tokens.gold);
  return { lines, goldNeeded, short: missing - goldNeeded };
}
