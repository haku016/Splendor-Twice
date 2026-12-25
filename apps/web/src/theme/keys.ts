import { GEMS, NOBLES } from '@encore/engine';

/** Image slots a theme pack can fill. Names follow the zip layout players use. */
export const NOBLE_KEYS = Array.from({ length: 10 }, (_, i) => `nobles/${String(i + 1).padStart(2, '0')}`);
export const CARD_KEYS = GEMS.flatMap((g) => [1, 2, 3].map((t) => `cards/${g}-${t}`));
export const LOGO_KEY = 'token/logo';
export const THEME_KEYS: readonly string[] = [...NOBLE_KEYS, ...CARD_KEYS, LOGO_KEY];

const PATTERN = /^(?:[^/]+\/)?(nobles\/(?:0[1-9]|10)|cards\/(?:white|blue|green|red|black)-[123]|token\/logo)\.(?:png|jpe?g|webp)$/i;

/** Theme key for a path inside the zip, or null when the name is not part of the layout. */
export function keyForPath(path: string): string | null {
  if (path.startsWith('__MACOSX/') || path.split('/').some((p) => p.startsWith('._'))) return null;
  const m = PATTERN.exec(path);
  return m ? m[1]!.toLowerCase() : null;
}

/** nobles/01..10 follow the engine's fixed noble order. */
export function nobleKey(nobleId: string): string {
  const i = NOBLES.findIndex((n) => n.id === nobleId);
  return NOBLE_KEYS[i] ?? NOBLE_KEYS[0]!;
}

export function cardKey(bonus: string, tier: number): string {
  return `cards/${bonus}-${tier}`;
}
