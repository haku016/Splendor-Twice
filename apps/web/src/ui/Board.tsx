import {
  TOKENS,
  bonusesOf,
  getWinners,
  scoreOf,
  tokenTotal,
  type Action,
  type ActionError,
  type Gem,
  type PlayerView,
  type Tier,
} from '@encore/engine';
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { GEM_NAME, T } from '../i18n/vi';
import { ActionButton, isLegal, type ActionContext } from './ActionButton';
import { CardView } from './CardView';
import { costBreakdown } from './cost';
import { GemIcon } from './GemIcon';
import { TokenFace } from './TokenFace';
import { NobleView, nobleLabel } from './NobleView';
import { selectionToAction, toggleGem, type Selection } from './selection';
import {
  CardSheet,
  DeckSheet,
  DiscardDialog,
  MenuSheet,
  NobleChooser,
  NobleSheet,
  PlayerSheet,
  ReservedSheet,
  type MenuItem,
} from './Sheets';

export interface BoardProps {
  view: PlayerView;
  /** The seat this screen acts for. */
  me: string;
  legal: Action[];
  check: (action: Action) => ActionError | null;
  onAction: (action: Action) => void;
  interactive?: boolean;
  lastMove?: string | undefined;
  menuItems?: MenuItem[];
  endActions?: MenuItem[];
  /** Extra status line, e.g. connection state in online play. */
  status?: ComponentChildren;
  offlineIds?: string[];
  /** Pass-and-play: name the active player instead of saying "your turn". */
  hotSeat?: boolean;
}

type Open =
  | { kind: 'card'; cardId: string; source: 'market' | 'reserved' }
  | { kind: 'deck'; tier: Tier }
  | { kind: 'player'; id: string }
  | { kind: 'reserved' }
  | { kind: 'noble'; id: string }
  | { kind: 'menu' }
  | null;

export function Board(props: BoardProps) {
  const { view, me } = props;
  // A selection belongs to one turn and phase; a new turn starts empty without an effect race.
  const turnKey = `${view.turn}:${view.phase}:${view.current}`;
  const [picked, setPicked] = useState<{ key: string; sel: Selection }>({ key: turnKey, sel: {} });
  const selection = picked.key === turnKey ? picked.sel : {};
  const setSelection = (next: Selection | ((s: Selection) => Selection)) =>
    setPicked((p) => {
      const base = p.key === turnKey ? p.sel : {};
      return { key: turnKey, sel: typeof next === 'function' ? next(base) : next };
    });
  const [open, setOpen] = useState<Open>(null);
  const [goldHint, setGoldHint] = useState(false);

  const n = view.players.length;
  const mySeat = view.players.findIndex((p) => p.id === me);
  const mine = view.players[mySeat];
  const active = view.players[view.current]!;
  const finished = view.phase === 'finished';
  const myTurn = !finished && active.id === me;
  const ctx: ActionContext = {
    legal: props.legal,
    check: props.check,
    onAction: (a) => {
      setSelection({});
      props.onAction(a);
    },
    interactive: props.interactive,
  };

  const opponents = view.players
    .map((_, i) => view.players[(Math.max(mySeat, 0) + i) % n]!)
    .filter((p) => p.id !== me);
  const lastSeat = view.players[(view.startPlayer - 1 + n) % n]!;

  const buyFlag = (cardId: string): string | undefined => {
    if (!myTurn || view.phase !== 'action' || !mine || !isLegal(ctx, { type: 'buy', cardId })) return undefined;
    const g = costBreakdown(cardId, mine).goldNeeded;
    return g > 0 ? `★${g}` : '✓';
  };

  const takeAction = selectionToAction(selection);
  const onlyPass = myTurn && props.legal.length === 1 && props.legal[0]!.type === 'pass';

  return (
    <>
      <main class="board">
        <header class="topbar">
          <span class="wordmark">{T.appName}</span>
          <span class="turn-label">
            {finished ? T.gameOver : myTurn && !props.hotSeat ? <strong>{T.yourTurn}</strong> : <>{T.turnOf('')}<strong>{active.name}</strong></>}
          </span>
          {props.menuItems && (
            <button type="button" class="icon-button" onClick={() => setOpen({ kind: 'menu' })}>
              {T.menu}
            </button>
          )}
        </header>
        {props.status && <div class="board-status">{props.status}</div>}
        {view.finalRound && !finished && <div class="final-banner" role="status">{T.finalRound(lastSeat.name)}</div>}

        <section aria-label={T.players} class="opponents" style={{ '--count': Math.max(1, opponents.length) }}>
          {opponents.map((p) => (
            <button
              key={p.id}
              type="button"
              class={`opponent${p.id === active.id && !finished ? ' active' : ''}`}
              aria-label={`${p.name}, ${scoreOf(p)} ${T.points}, ${tokenTotal(p.tokens)} token, giữ ${p.reserved.length} thẻ${p.id === active.id ? ', đang tới lượt' : ''}`}
              onClick={() => setOpen({ kind: 'player', id: p.id })}
            >
              <span class="opponent-name">{p.name}</span>
              <span class="opponent-stats" aria-hidden="true">
                <span>
                  <b>{scoreOf(p)}</b> {T.points}
                </span>
                <span>{tokenTotal(p.tokens)} token</span>
                <span>giữ {p.reserved.length}</span>
              </span>
              {props.offlineIds?.includes(p.id) && <span class="offline-dot">offline</span>}
            </button>
          ))}
        </section>

        <section aria-label={T.nobles} class="nobles-section">
          <div class="nobles">
            {view.nobles.map((id) => (
              <button key={id} type="button" class="noble-choice" aria-label={nobleLabel(id)} onClick={() => setOpen({ kind: 'noble', id })}>
                <NobleView nobleId={id} />
              </button>
            ))}
          </div>
        </section>

        <div class="market">
          {([3, 2, 1] as const).map((tier) => (
            <section key={tier} class="tier" aria-label={T.tier(tier)}>
              <div class="tier-head">
                <span class="tier-name">{T.tier(tier)}</span>
                <button
                  type="button"
                  class="deck-button"
                  disabled={view.deckCounts[tier] === 0}
                  onClick={() => setOpen({ kind: 'deck', tier })}
                >
                  {view.deckCounts[tier] > 0 ? T.deckLeft(view.deckCounts[tier]) : T.deckEmpty}
                </button>
              </div>
              <div class="cards">
                {view.market[tier].map((id, slot) =>
                  id ? (
                    <CardView key={id} cardId={id} flag={buyFlag(id)} onClick={() => setOpen({ kind: 'card', cardId: id, source: 'market' })} />
                  ) : (
                    <div key={`empty-${slot}`} class="card-slot" aria-label="Ô trống" />
                  ),
                )}
              </div>
            </section>
          ))}
        </div>

        <section aria-label={T.bank} class="bank-section">
          <p class="section-label">{T.bank}</p>
          <div class="bank">
            {TOKENS.map((t) => {
              const picked = t === 'gold' ? 0 : (selection[t] ?? 0);
              const canPick = myTurn && view.phase === 'action' && props.interactive !== false;
              return (
                <button
                  key={t}
                  type="button"
                  class={`token gem-${t}${view.bank[t] === 0 ? ' empty' : ''}${picked ? ' selected' : ''}`}
                  aria-label={`${GEM_NAME[t]}, còn ${view.bank[t]} viên trong kho${picked ? `, đã chọn ${picked}` : ''}`}
                  aria-pressed={t === 'gold' ? undefined : picked > 0}
                  disabled={!canPick}
                  onClick={() => {
                    if (t === 'gold') {
                      setGoldHint(true);
                      return;
                    }
                    setGoldHint(false);
                    setSelection((s) => toggleGem(s, t as Gem, view.bank));
                  }}
                >
                  <TokenFace gem={t} />
                  <span class="count" aria-hidden="true">
                    {view.bank[t]}
                  </span>
                  {picked > 0 && (
                    <span class="picked" aria-hidden="true">
                      {picked}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {goldHint && <p class="hint">{T.goldHint}</p>}
        </section>

        <p class="last-move" aria-live="polite">
          {props.lastMove ? `${T.lastMove}: ${props.lastMove}` : ''}
        </p>

        {mine && (
          <Dock active={myTurn}>
            <div class="dock-head">
              <span class="dock-name">{mine.name}</span>
              <button type="button" class="icon-button" onClick={() => setOpen({ kind: 'reserved' })}>
                {T.reservedCount(mine.reserved.length)}
              </button>
              <span class="dock-score" aria-label={`${scoreOf(mine)} ${T.points}`}>
                {scoreOf(mine)}
                <small>{T.points}</small>
              </span>
            </div>
            <MyHoldings seat={mine} />
            {myTurn && view.phase === 'action' && (
              <div class="dock-actions">
                {onlyPass ? (
                  <ActionButton ctx={ctx} action={{ type: 'pass' }} label={T.pass} primary />
                ) : takeAction ? (
                  <>
                    <button type="button" class="btn" onClick={() => setSelection({})}>
                      {T.clear}
                    </button>
                    <ActionButton ctx={ctx} action={takeAction} label={T.confirmTake} primary />
                  </>
                ) : (
                  <span class="reason">{T.pickTokens}</span>
                )}
              </div>
            )}
            {takeAction?.type === 'takeDifferent' && takeAction.gems.length === 1 && view.bank[takeAction.gems[0]!] >= 4 && (
              <span class="reason">{T.tapAgainForTwo}</span>
            )}
          </Dock>
        )}
      </main>

      {open?.kind === 'card' && (
        <CardSheet cardId={open.cardId} source={open.source} me={mine} ctx={ctx} onClose={() => setOpen(null)} />
      )}
      {open?.kind === 'deck' && (
        <DeckSheet tier={open.tier} count={view.deckCounts[open.tier]} ctx={ctx} onClose={() => setOpen(null)} />
      )}
      {open?.kind === 'player' &&
        (() => {
          const seat = view.players.find((p) => p.id === open.id)!;
          return <PlayerSheet seat={seat} title={`${seat.name} · ${scoreOf(seat)} ${T.points}`} onClose={() => setOpen(null)} />;
        })()}
      {open?.kind === 'reserved' && mine && <ReservedSheet me={mine} ctx={ctx} onClose={() => setOpen(null)} />}
      {open?.kind === 'noble' && <NobleSheet nobleId={open.id} onClose={() => setOpen(null)} />}
      {open?.kind === 'menu' && props.menuItems && <MenuSheet items={props.menuItems} onClose={() => setOpen(null)} />}

      {myTurn && view.phase === 'discard' && mine && (
        <DiscardDialog key={view.turn} me={mine} need={tokenTotal(mine.tokens) - 10} ctx={ctx} />
      )}
      {myTurn && view.phase === 'chooseNoble' && (
        <NobleChooser
          options={props.legal.flatMap((a) => (a.type === 'chooseNoble' ? [a.nobleId] : []))}
          ctx={ctx}
        />
      )}
      {finished && <EndScreen view={view} actions={props.endActions ?? []} />}
    </>
  );
}

function MyHoldings({ seat }: { seat: PlayerView['players'][number] }) {
  const bonuses = bonusesOf(seat);
  return (
    <div class="dock-holdings">
      {TOKENS.map((t) => (
        <span key={t} class={`holding gem-${t}`}>
          <span class="chip" aria-label={`${seat.tokens[t]} token ${GEM_NAME[t]}`}>
            {seat.tokens[t]}
            <span class="chip-symbol" aria-hidden="true">
              <GemIcon gem={t} />
            </span>
          </span>
          <span class="bonus" aria-label={t === 'gold' ? undefined : `${bonuses[t as Gem]} bonus ${GEM_NAME[t]}`}>
            {t === 'gold' ? '' : <>+{bonuses[t as Gem]}</>}
          </span>
        </span>
      ))}
    </div>
  );
}

/** Fixed bottom bar; publishes its height so the board never hides content under it. */
function Dock({ active, children }: { active: boolean; children: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      document.documentElement.style.setProperty('--dock-h', `${el.offsetHeight}px`);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div class={`dock${active ? ' active' : ''}`} ref={ref}>
      <div class="dock-inner">{children}</div>
    </div>
  );
}

function EndScreen({ view, actions }: { view: PlayerView; actions: MenuItem[] }) {
  const winners = getWinners(view);
  const ranked = [...view.players].sort(
    (a, b) => scoreOf(b) - scoreOf(a) || a.purchased.length - b.purchased.length,
  );
  const names = view.players.filter((p) => winners.includes(p.id)).map((p) => p.name);
  const tieOnPoints = ranked.length > 1 && scoreOf(ranked[0]!) === scoreOf(ranked[1]!);
  return (
    <div class="end-screen" role="dialog" aria-modal="true" aria-labelledby="end-title">
      <h1 id="end-title">{names.length > 1 ? T.winners(names.join(', ')) : T.winner(names[0] ?? '')}</h1>
      {tieOnPoints && <p class="hint">{T.tieBreakNote}</p>}
      <ol class="ranking">
        {ranked.map((p) => (
          <li key={p.id} class={winners.includes(p.id) ? 'win' : ''}>
            <span class="rank-name">{p.name}</span>
            <span class="reason">{T.cardsBought(p.purchased.length)}</span>
            <span class="rank-points">{scoreOf(p)}</span>
          </li>
        ))}
      </ol>
      {actions.map((a) => (
        <button key={a.label} type="button" class="btn primary" onClick={a.onClick}>
          {a.label}
        </button>
      ))}
    </div>
  );
}
