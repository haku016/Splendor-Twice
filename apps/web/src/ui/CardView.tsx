import { CARD_BY_ID, GEMS, type Tier } from '@encore/engine';
import { GEM_NAME, T } from '../i18n/vi';
import { cardKey } from '../theme/keys';
import { bg, useTheme } from '../theme/ThemeContext';
import { GemIcon } from './GemIcon';

export function cardLabel(cardId: string): string {
  const c = CARD_BY_ID[cardId]!;
  const cost = GEMS.filter((g) => c.cost[g] > 0)
    .map((g) => `${c.cost[g]} ${GEM_NAME[g]}`)
    .join(', ');
  return `Thẻ ${GEM_NAME[c.bonus]} cấp ${c.tier}, ${c.points} ${T.points}, giá ${cost}`;
}

interface CardViewProps {
  cardId: string;
  /** Shown as a ribbon: "✓" when affordable without gold, "★2" when it needs 2 gold. */
  flag?: string | undefined;
  onClick?: (() => void) | undefined;
}

export function CardView({ cardId, flag, onClick }: CardViewProps) {
  const card = CARD_BY_ID[cardId]!;
  const art = useTheme().image(cardKey(card.bonus, card.tier));
  const label = cardLabel(cardId) + (flag ? `, ${flag === '✓' ? 'mua được' : `mua được với ${flag.slice(1)} vàng`}` : '');
  return (
    <button type="button" class={`card gem-${card.bonus}`} data-card={cardId} onClick={onClick} aria-label={label} disabled={!onClick}>
      <span class="card-art" aria-hidden="true" style={bg(art)} />
      <span class="card-top" aria-hidden="true">
        <span class="card-points">{card.points > 0 ? card.points : ''}</span>
        <span class="card-bonus">
          <GemIcon gem={card.bonus} />
        </span>
      </span>
      {flag && (
        <span class="card-flag" aria-hidden="true">
          {flag}
        </span>
      )}
      <span class="card-cost" aria-hidden="true">
        {GEMS.filter((g) => card.cost[g] > 0).map((g) => (
          <span key={g} class={`pip gem-${g}`}>
            {card.cost[g]}
          </span>
        ))}
      </span>
    </button>
  );
}

export function CardBack({ tier, label }: { tier: Tier; label?: string }) {
  return (
    <div class="card-back" role="img" aria-label={label ?? `${T.hiddenCard} ${T.tier(tier).toLowerCase()}`}>
      <span aria-hidden="true">{tier === 1 ? 'I' : tier === 2 ? 'II' : 'III'}</span>
    </div>
  );
}
