/** Public server address, set at build time. Never put secrets in VITE_* variables. */
export const SERVER_URL: string = (import.meta.env.VITE_SERVER_URL as string | undefined) ?? 'http://localhost:8787';

export function roomSocketUrl(code: string, base = SERVER_URL): string {
  const u = new URL(`/api/rooms/${encodeURIComponent(code)}/ws`, base);
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  return u.toString();
}

export async function createRoom(base = SERVER_URL): Promise<string> {
  const res = await fetch(new URL('/api/rooms', base), { method: 'POST' });
  if (!res.ok) throw new Error(`create room failed: ${res.status}`);
  const body = (await res.json()) as { code?: unknown };
  if (typeof body.code !== 'string') throw new Error('bad response');
  return body.code;
}

/** Link others can open to land in this room. */
export function roomLink(code: string): string {
  return `${location.origin}${location.pathname}#/room/${code}`;
}
