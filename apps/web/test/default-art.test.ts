import { describe, expect, it } from 'vitest';
import { THEME_KEYS } from '../src/theme/keys';
import { defaultArt, defaultArtUrl } from '../src/theme/default-art';

describe('default art', () => {
  it('has an original SVG for every theme key', () => {
    for (const key of THEME_KEYS) {
      const svg = defaultArt(key);
      expect(svg.startsWith('<svg'), key).toBe(true);
      expect(svg.endsWith('</svg>'), key).toBe(true);
    }
  });

  it('never loads anything from the network', () => {
    for (const key of THEME_KEYS) {
      const withoutNs = defaultArt(key).replace('xmlns="http://www.w3.org/2000/svg"', '');
      expect(withoutNs, key).not.toMatch(/https?:|<image|href=/i);
    }
  });

  it('contains no text, names or logos', () => {
    for (const key of THEME_KEYS) expect(defaultArt(key), key).not.toMatch(/<text|twice|jyp/i);
  });

  it('gives each card colour and tier a different picture', () => {
    const cards = THEME_KEYS.filter((k) => k.startsWith('cards/')).map(defaultArt);
    expect(new Set(cards).size).toBe(15);
    const nobles = THEME_KEYS.filter((k) => k.startsWith('nobles/')).map(defaultArt);
    expect(new Set(nobles).size).toBe(10);
  });

  it('returns a data URL usable as a CSS background', () => {
    expect(defaultArtUrl('cards/red-1')).toMatch(/^data:image\/svg\+xml/);
  });
});
