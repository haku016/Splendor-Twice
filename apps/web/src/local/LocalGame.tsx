import { applyAction, legalActions, playerView, type Action } from '@encore/engine';
import { useState } from 'preact/hooks';
import { T } from '../i18n/vi';
import { Board } from '../ui/Board';
import { describeTurn } from '../ui/log';
import { appendLog, clearLocal, saveLocal, type LocalSave } from './storage';

/** Pass-and-play: everyone shares one device, the curtain hides hidden cards between turns. */
export function LocalGame({ initial, onExit }: { initial: LocalSave; onExit: () => void }) {
  const [save, setSave] = useState<LocalSave>(initial);
  const { state } = save;
  const current = state.players[state.current]!;
  const viewer = current.id;

  const update = (next: LocalSave) => {
    setSave(next);
    saveLocal(next);
  };

  const onAction = (action: Action) => {
    const res = applyAction(state, viewer, action);
    if (!res.ok) return;
    update({ ...save, state: res.state, log: appendLog(save.log, describeTurn(state, viewer, action, res.state)) });
  };

  const showCurtain = save.curtain && state.phase !== 'finished' && save.revealedFor !== viewer;

  if (showCurtain) {
    return (
      <div class="curtain">
        <h1>{T.curtainTitle(current.name)}</h1>
        <p class="hint">{T.curtainHintTap}</p>
        {save.log.length > 0 && <p class="hint">{save.log[save.log.length - 1]}</p>}
        <button type="button" class="btn primary" onClick={() => update({ ...save, revealedFor: viewer })}>
          {T.curtainButton}
        </button>
      </div>
    );
  }

  const leave = () => {
    clearLocal();
    onExit();
  };

  return (
    <Board
      view={playerView(state, viewer)}
      me={viewer}
      legal={legalActions(state, viewer)}
      check={(a) => {
        const r = applyAction(state, viewer, a);
        return r.ok ? null : r.error;
      }}
      onAction={onAction}
      hotSeat
      lastMove={save.log[save.log.length - 1]}
      menuItems={[
        { label: T.backHome, onClick: onExit },
        { label: T.openTheme, onClick: () => (location.hash = '#/theme') },
        { label: T.abandonGame, onClick: leave, confirm: T.abandonConfirm },
      ]}
      endActions={[{ label: T.newGame, onClick: leave }]}
    />
  );
}
