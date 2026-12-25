import { CARD_BY_ID, TOKENS, bonusesOf, type PlayerSeatView, type Tier, type Token } from '@encore/engine';
import { useState } from 'preact/hooks';
import { GEM_NAME, T } from '../i18n/vi';
import { ActionButton, type ActionContext } from './ActionButton';
import { CardBack, CardView } from './CardView';
import { costBreakdown } from './cost';
import { GemIcon } from './GemIcon';
import { NobleView, nobleLabel } from './NobleView';
import { Sheet } from './Sheet';

export function CardSheet({
  cardId,
  source,
  me,
  ctx,
  onClose,
}: {
  cardId: string;
  source: 'market' | 'reserved';
  me: PlayerSeatView | undefined;
  ctx: ActionContext;
  onClose: () => void;
}) {
  const card = CARD_BY_ID[cardId]!;
  const breakdown = me ? costBreakdown(cardId, me) : null;
  return (
    <Sheet title={`${GEM_NAME[card.bonus]} · ${T.tier(card.tier)}`} onClose={onClose}>
      <div class="sheet-card">
        <CardView cardId={cardId} />
        {breakdown && (
          <div class="cost-table">
            <span class="section-label">{T.costAfterBonus}</span>
            {breakdown.lines.every((l) => l.afterBonus === 0) && <span>{T.free}</span>}
            {breakdown.lines.map((l) => (
              <span key={l.gem} class={`cost-row gem-${l.gem}`}>
                <span class="pip">
                  <GemIcon gem={l.gem} />
                </span>
                {l.afterBonus !== l.printed ? (
                  <>
                    <s>{l.printed}</s> {l.afterBonus}
                  </>
                ) : (
                  l.printed
                )}{' '}
                {GEM_NAME[l.gem]}
              </span>
            ))}
            {breakdown.short === 0 && <span>{T.goldNeeded(breakdown.goldNeeded)}</span>}
          </div>
        )}
      </div>
      <div class="sheet-actions">
        <ActionButton
          ctx={ctx}
          action={{ type: 'buy', cardId }}
          label={T.buy}
          primary
          reasonOverride={breakdown && breakdown.short > 0 ? T.shortBy(breakdown.short) : undefined}
          after={onClose}
        />
        {source === 'market' && (
          <ActionButton ctx={ctx} action={{ type: 'reserveVisible', cardId }} label={T.reserve} after={onClose} />
        )}
      </div>
    </Sheet>
  );
}

export function DeckSheet({
  tier,
  count,
  ctx,
  onClose,
}: {
  tier: Tier;
  count: number;
  ctx: ActionContext;
  onClose: () => void;
}) {
  return (
    <Sheet title={`${T.tier(tier)} · ${count > 0 ? T.deckLeft(count) : T.deckEmpty}`} onClose={onClose}>
      <div class="sheet-actions">
        <ActionButton ctx={ctx} action={{ type: 'reserveDeck', tier }} label={T.reserveTop(tier)} primary after={onClose} />
      </div>
    </Sheet>
  );
}

export function DiscardDialog({ me, need, ctx }: { me: PlayerSeatView; need: number; ctx: ActionContext }) {
  const [picks, setPicks] = useState<Partial<Record<Token, number>>>({});
  const chosen = TOKENS.reduce((n, t) => n + (picks[t] ?? 0), 0);
  const left = need - chosen;
  const change = (t: Token, d: number) => setPicks((p) => ({ ...p, [t]: Math.max(0, (p[t] ?? 0) + d) }));
  return (
    <Sheet title={T.discardTitle(need)}>
      {TOKENS.filter((t) => me.tokens[t] > 0).map((t) => {
        const n = picks[t] ?? 0;
        return (
          <div key={t} class="stepper-row">
            <span class={`holding gem-${t}`}>
              <span class="chip">
                <GemIcon gem={t} />
              </span>
            </span>
            <span class="owned">
              {GEM_NAME[t]}: {me.tokens[t] - n}
            </span>
            <span class="stepper">
              <button type="button" class="icon-button" aria-label={`Bớt 1 ${GEM_NAME[t]}`} disabled={n === 0} onClick={() => change(t, -1)}>
                −
              </button>
              <span class="value" aria-label={`Trả ${n} ${GEM_NAME[t]}`}>
                {n}
              </span>
              <button
                type="button"
                class="icon-button"
                aria-label={`Trả thêm 1 ${GEM_NAME[t]}`}
                disabled={n >= me.tokens[t] || left <= 0}
                onClick={() => change(t, 1)}
              >
                +
              </button>
            </span>
          </div>
        );
      })}
      <p class="hint">{T.discardLeft(left)}</p>
      <div class="sheet-actions">
        <ActionButton
          ctx={ctx}
          action={{ type: 'discard', tokens: picks }}
          label={T.discardConfirm}
          primary
          reasonOverride={left !== 0 ? T.discardLeft(left) : undefined}
        />
      </div>
    </Sheet>
  );
}

export function NobleChooser({ options, ctx }: { options: string[]; ctx: ActionContext }) {
  return (
    <Sheet title={T.chooseNobleTitle}>
      <p class="hint">{T.chooseNobleHint}</p>
      <div class="noble-choices">
        {options.map((id) => (
          <button
            key={id}
            type="button"
            class="noble-choice"
            data-noble={id}
            aria-label={nobleLabel(id)}
            onClick={() => ctx.onAction({ type: 'chooseNoble', nobleId: id })}
          >
            <NobleView nobleId={id} big />
          </button>
        ))}
      </div>
    </Sheet>
  );
}

export function NobleSheet({ nobleId, onClose }: { nobleId: string; onClose: () => void }) {
  return (
    <Sheet title={T.nobles} onClose={onClose}>
      <NobleView nobleId={nobleId} big />
      <p class="hint">{nobleLabel(nobleId)}</p>
    </Sheet>
  );
}

function Holdings({ seat }: { seat: PlayerSeatView }) {
  const bonuses = bonusesOf(seat);
  return (
    <div class="player-detail-grid">
      {TOKENS.map((t) => (
        <span key={t} class={`holding gem-${t}`}>
          <span class="chip" aria-label={`${seat.tokens[t]} token ${GEM_NAME[t]}`}>
            {seat.tokens[t]}
          </span>
          {t !== 'gold' && (
            <span class="bonus" aria-label={`${bonuses[t]} bonus ${GEM_NAME[t]}`}>
              +{bonuses[t]}
            </span>
          )}
        </span>
      ))}
    </div>
  );
}

export function PlayerSheet({ seat, title, onClose }: { seat: PlayerSeatView; title: string; onClose: () => void }) {
  return (
    <Sheet title={title} onClose={onClose}>
      <Holdings seat={seat} />
      {seat.nobles.length > 0 && (
        <>
          <p class="section-label">{T.nobles}</p>
          <div class="nobles">
            {seat.nobles.map((id) => (
              <NobleView key={id} nobleId={id} />
            ))}
          </div>
        </>
      )}
      <p class="section-label">{T.reservedCards}</p>
      {seat.reserved.length === 0 ? (
        <p class="hint">—</p>
      ) : (
        <div class="reserved-list">
          {seat.reserved.map((r, i) => (
            <div key={r.cardId ?? `hidden-${i}`}>
              {r.cardId ? <CardView cardId={r.cardId} /> : <CardBack tier={r.tier} />}
              {!r.cardId && <span class="reason">{T.hiddenCard}</span>}
            </div>
          ))}
        </div>
      )}
    </Sheet>
  );
}

export function ReservedSheet({ me, ctx, onClose }: { me: PlayerSeatView; ctx: ActionContext; onClose: () => void }) {
  return (
    <Sheet title={T.reservedCards} onClose={onClose}>
      {me.reserved.length === 0 && <p class="hint">{T.noReserved}</p>}
      <div class="reserved-list">
        {me.reserved.map((r) =>
          r.cardId ? (
            <div key={r.cardId} class="sheet-actions">
              <CardView cardId={r.cardId} />
              <ActionButton
                ctx={ctx}
                action={{ type: 'buy', cardId: r.cardId }}
                label={T.buy}
                primary
                reasonOverride={(() => {
                  const b = costBreakdown(r.cardId, me);
                  return b.short > 0 ? T.shortBy(b.short) : undefined;
                })()}
                after={onClose}
              />
            </div>
          ) : null,
        )}
      </div>
    </Sheet>
  );
}

export function MenuSheet({ items, onClose }: { items: MenuItem[]; onClose: () => void }) {
  const [confirming, setConfirming] = useState<string | null>(null);
  return (
    <Sheet title={T.menu} onClose={onClose}>
      <div class="sheet-actions">
        {items.map((item) =>
          confirming === item.label ? (
            <div key={item.label} class="action-with-reason">
              <span class="reason">{item.confirm}</span>
              <button type="button" class="btn primary" onClick={item.onClick}>
                {item.label}
              </button>
              <button type="button" class="btn" onClick={() => setConfirming(null)}>
                {T.close}
              </button>
            </div>
          ) : (
            <button
              key={item.label}
              type="button"
              class="btn"
              onClick={() => (item.confirm ? setConfirming(item.label) : item.onClick())}
            >
              {item.label}
            </button>
          ),
        )}
      </div>
    </Sheet>
  );
}

export interface MenuItem {
  label: string;
  onClick: () => void;
  /** When set, a second confirming tap is required. */
  confirm?: string;
}
