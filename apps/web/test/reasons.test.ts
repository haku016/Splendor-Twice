import { describe, expect, it } from 'vitest';
import { errorText } from '../src/i18n/vi';

describe('error messages', () => {
  it('has a Vietnamese reason for every engine error code', () => {
    const codes = [
      'GAME_OVER',
      'UNKNOWN_PLAYER',
      'NOT_YOUR_TURN',
      'WRONG_PHASE',
      'INVALID_ACTION',
      'GOLD_NOT_TAKEABLE',
      'DUPLICATE_GEMS',
      'WRONG_GEM_COUNT',
      'BANK_EMPTY',
      'NEED_FOUR_FOR_SAME',
      'RESERVE_LIMIT',
      'CARD_NOT_AVAILABLE',
      'DECK_EMPTY',
      'CANNOT_AFFORD',
      'WRONG_DISCARD_COUNT',
      'NOT_ENOUGH_TOKENS',
      'NOBLE_NOT_ELIGIBLE',
      'PASS_NOT_ALLOWED',
    ] as const;
    for (const code of codes) {
      const text = errorText({ code, message: '' });
      expect(text.length).toBeGreaterThan(3);
      expect(text).not.toBe(code);
    }
  });
});
