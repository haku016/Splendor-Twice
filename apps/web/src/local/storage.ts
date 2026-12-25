import { SCHEMA_VERSION, type GameState } from '@encore/engine';

/** A same-device game. Stored locally because there is no server in this mode. */
export interface LocalSave {
  version: 1;
  state: GameState;
  curtain: boolean;
  log: string[];
  /** Seat the curtain was last lifted for. */
  revealedFor: string | null;
}

const KEY = 'encore.local.v1';
const MAX_LOG = 30;

export function newLocalSave(state: GameState, curtain: boolean): LocalSave {
  return { version: 1, state, curtain, log: [], revealedFor: null };
}

export function appendLog(log: string[], line: string): string[] {
  return [...log, line].slice(-MAX_LOG);
}

export function loadLocal(): LocalSave | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const save = JSON.parse(raw) as LocalSave;
    if (save?.version !== 1 || save.state?.schemaVersion !== SCHEMA_VERSION) return null;
    return save;
  } catch {
    return null;
  }
}

export function saveLocal(save: LocalSave): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // Storage can be blocked (private mode, in-app browsers); the game still runs in memory.
  }
}

export function clearLocal(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
