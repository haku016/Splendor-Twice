import { setupGame } from '@encore/engine';
import { useState } from 'preact/hooks';
import { T } from '../i18n/vi';
import { newLocalSave, type LocalSave } from './storage';

export const MAX_NAME = 24;

/** Trim, fill blanks and make names unique ignoring case, e.g. "lan" -> "lan (2)". */
export function cleanNames(raw: string[]): string[] {
  const seen = new Map<string, number>();
  return raw.map((r, i) => {
    const base = r.normalize('NFC').trim().slice(0, MAX_NAME) || `Người chơi ${i + 1}`;
    const key = base.toLocaleLowerCase('vi');
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    return count === 1 ? base : `${base} (${count})`;
  });
}

function randomSeed(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0]!;
}

export function LocalSetup({ onStart }: { onStart: (save: LocalSave) => void }) {
  const [names, setNames] = useState<string[]>(['', '']);
  const [curtain, setCurtain] = useState(true);

  const start = () => {
    const players = cleanNames(names).map((name, i) => ({ id: `p${i + 1}`, name }));
    onStart(newLocalSave(setupGame(players, randomSeed()), curtain));
  };

  return (
    <section class="panel">
      <h2>{T.newLocalGame}</h2>
      {names.map((name, i) => (
        <div class="field" key={i}>
          <input
            type="text"
            aria-label={T.playerName(i + 1)}
            placeholder={T.playerName(i + 1)}
            value={name}
            maxLength={MAX_NAME}
            autoComplete="off"
            onInput={(e) => {
              const v = (e.target as HTMLInputElement).value;
              setNames((ns) => ns.map((x, j) => (j === i ? v : x)));
            }}
          />
          {names.length > 2 && (
            <button
              type="button"
              class="icon-button"
              aria-label={`${T.removePlayer} ${i + 1}`}
              onClick={() => setNames((ns) => ns.filter((_, j) => j !== i))}
            >
              ✕
            </button>
          )}
        </div>
      ))}
      <button type="button" class="btn" disabled={names.length >= 4} onClick={() => setNames((ns) => [...ns, ''])}>
        {T.addPlayer}
      </button>
      <label class="check">
        <input type="checkbox" checked={curtain} onChange={(e) => setCurtain((e.target as HTMLInputElement).checked)} />
        <span>
          {T.curtainOption}
          <small>{T.curtainHint}</small>
        </span>
      </label>
      <button type="button" class="btn primary" onClick={start}>
        {T.start}
      </button>
    </section>
  );
}
