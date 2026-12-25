/** Only what is needed to take the seat back: never the game itself. */
export interface StoredSession {
  roomCode: string;
  sessionToken: string;
}

const key = (code: string) => `encore.session.${code}`;

export function loadSession(code: string): string | null {
  try {
    const raw = localStorage.getItem(key(code));
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<StoredSession>;
    return s.roomCode === code && typeof s.sessionToken === 'string' ? s.sessionToken : null;
  } catch {
    return null;
  }
}

export function saveSession(code: string, token: string | null): void {
  try {
    if (token === null) localStorage.removeItem(key(code));
    else localStorage.setItem(key(code), JSON.stringify({ roomCode: code, sessionToken: token } satisfies StoredSession));
  } catch {
    // Private mode or storage full: the PIN still gets the player back in.
  }
}
