import { GEMS, TOKENS, type Action, type Gem, type Token, type TokenCounts } from '@encore/engine';

export type Selection = Partial<Record<Gem, number>>;

/**
 * Tap behaviour for the token bank:
 * - tap a new colour to add it (up to 3 colours);
 * - tap the only selected colour again to take two of it (pile must hold 4);
 * - otherwise a second tap removes the colour.
 */
export function toggleGem(sel: Selection, gem: Gem, bank: TokenCounts): Selection {
  const picked = GEMS.filter((g) => (sel[g] ?? 0) > 0);
  const current = sel[gem] ?? 0;

  if (current === 2) return {};
  if (current === 1) {
    if (picked.length === 1 && bank[gem] >= 4) return { [gem]: 2 };
    const next = { ...sel };
    delete next[gem];
    return next;
  }
  if (bank[gem] === 0) return sel;
  if (picked.some((g) => sel[g] === 2)) return { [gem]: 1 };
  if (picked.length >= 3) return sel;
  return { ...sel, [gem]: 1 };
}

export function selectionToAction(sel: Selection): Action | null {
  const picked = GEMS.filter((g) => (sel[g] ?? 0) > 0);
  if (picked.length === 0) return null;
  const double = picked.find((g) => sel[g] === 2);
  if (double) return { type: 'takeSame', gem: double };
  return { type: 'takeDifferent', gems: picked };
}

export function sameAction(a: Action, b: Action): boolean {
  return JSON.stringify(normalise(a)) === JSON.stringify(normalise(b));
}

function normalise(a: Action): Action {
  if (a.type === 'takeDifferent') return { type: a.type, gems: [...a.gems].sort() };
  if (a.type === 'discard') {
    const tokens: Partial<Record<Token, number>> = {};
    for (const t of TOKENS) if ((a.tokens[t] ?? 0) > 0) tokens[t] = a.tokens[t];
    return { type: a.type, tokens };
  }
  return a;
}
