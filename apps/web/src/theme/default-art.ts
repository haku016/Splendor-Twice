import { NOBLES, type Gem } from '@encore/engine';
import { NOBLE_KEYS } from './keys';

/*
 * Default theme: original vector art drawn in code for this project.
 * Mood: a retro romance-movie night (love letters, rain, roses, film sets).
 * No photos, text, names or logos of real people or products.
 */

const W = 250;
const H = 350;

function svg(w: number, h: number, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice">${body}</svg>`;
}

function heart(cx: number, cy: number, s: number, fill: string, extra = ''): string {
  return `<path d="M${cx} ${cy + s * 0.9}C${cx - s * 1.4} ${cy + s * 0.1} ${cx - s * 0.9} ${cy - s * 0.95} ${cx} ${cy - s * 0.3}C${cx + s * 0.9} ${cy - s * 0.95} ${cx + s * 1.4} ${cy + s * 0.1} ${cx} ${cy + s * 0.9}Z" fill="${fill}" ${extra}/>`;
}

function sparkle(cx: number, cy: number, r: number, fill: string): string {
  const q = r * 0.28;
  return `<path d="M${cx} ${cy - r}L${cx + q} ${cy - q}L${cx + r} ${cy}L${cx + q} ${cy + q}L${cx} ${cy + r}L${cx - q} ${cy + q}L${cx - r} ${cy}L${cx - q} ${cy - q}Z" fill="${fill}"/>`;
}

function gradient(id: string, top: string, bottom: string): string {
  return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs>`;
}

/** Marquee bulbs around the edge: the tier-3 "premiere" frame. */
function marquee(w: number, h: number, inset: number, fill: string): string {
  const bulbs: string[] = [];
  const step = 22;
  for (let x = inset; x <= w - inset; x += step) bulbs.push(`<circle cx="${x}" cy="${inset}" r="4"/><circle cx="${x}" cy="${h - inset}" r="4"/>`);
  for (let y = inset + step; y < h - inset; y += step) bulbs.push(`<circle cx="${inset}" cy="${y}" r="4"/><circle cx="${w - inset}" cy="${y}" r="4"/>`);
  return `<g fill="${fill}" opacity="0.9">${bulbs.join('')}</g>`;
}

// ---------------------------------------------------------------- card motifs

const MOTIF: Record<Gem, (tier: number) => string> = {
  white: (tier) => {
    const accents =
      tier >= 2
        ? heart(70, 105, 12, '#ff8fb8', 'opacity="0.85"') + heart(190, 95, 9, '#ff6fa3', 'opacity="0.8"') + heart(200, 250, 8, '#ffb3cf')
        : '';
    return (
      gradient('g', '#fbeef7', '#d8c6f0') +
      `<rect width="${W}" height="${H}" fill="url(#g)"/>` +
      `<circle cx="125" cy="175" r="88" fill="#ffffff" opacity="0.45"/>` +
      accents +
      `<g transform="rotate(-8 125 175)">` +
      `<rect x="55" y="128" width="140" height="94" rx="8" fill="#ffffff" stroke="#e7b8cf" stroke-width="4"/>` +
      `<path d="M58 132L125 186L192 132" fill="none" stroke="#e7b8cf" stroke-width="4" stroke-linejoin="round"/>` +
      heart(125, 182, 16, '#e0344d') +
      `</g>`
    );
  },
  blue: (tier) => {
    const rain = Array.from({ length: 14 }, (_, i) => {
      const x = 20 + ((i * 37) % 220);
      const y = 70 + ((i * 53) % 200);
      return `<line x1="${x}" y1="${y}" x2="${x - 8}" y2="${y + 22}"/>`;
    }).join('');
    const accents =
      tier >= 2
        ? `<path d="M195 70a26 26 0 1 0 18 44a20 20 0 1 1 -18 -44z" fill="#fff4c9"/>` + sparkle(60, 80, 8, '#fff4c9') + sparkle(90, 60, 5, '#fff4c9')
        : '';
    return (
      gradient('g', '#2a4a9a', '#0d1736') +
      `<rect width="${W}" height="${H}" fill="url(#g)"/>` +
      accents +
      `<g stroke="#9cc0ff" stroke-width="3" stroke-linecap="round" opacity="0.55">${rain}</g>` +
      `<path d="M50 180Q125 85 200 180Q181 164 162 180Q144 164 125 180Q106 164 88 180Q69 164 50 180Z" fill="#ff6fa3"/>` +
      `<path d="M125 98Q104 140 88 180M125 98Q146 140 162 180" fill="none" stroke="#ffb3cf" stroke-width="3"/>` +
      `<path d="M125 180V250q0 16 -14 16q-12 0 -12 -12" fill="none" stroke="#f5f1fa" stroke-width="6" stroke-linecap="round"/>`
    );
  },
  green: (tier) => {
    const accents =
      tier >= 2
        ? `<circle cx="60" cy="88" r="22" fill="#fff4c9"/>` +
          [70, 110, 190, 215].map((x, i) => `<circle cx="${x}" cy="${262 + (i % 2) * 6}" r="5" fill="${i % 2 ? '#ff8fb8' : '#ffffff'}"/>`).join('')
        : '';
    return (
      gradient('g', '#dff8ee', '#78cfae') +
      `<rect width="${W}" height="${H}" fill="url(#g)"/>` +
      accents +
      `<ellipse cx="125" cy="268" rx="120" ry="22" fill="#4fae86"/>` +
      `<rect x="160" y="150" width="14" height="110" rx="4" fill="#7a4e3a"/>` +
      `<circle cx="167" cy="132" r="44" fill="#1f8f5f"/><circle cx="138" cy="150" r="30" fill="#2aa36e"/><circle cx="196" cy="150" r="30" fill="#2aa36e"/>` +
      `<rect x="52" y="200" width="92" height="7" rx="3" fill="#f5f1fa"/><rect x="52" y="222" width="92" height="9" rx="3" fill="#f5f1fa"/>` +
      `<path d="M60 231V258M136 231V258M60 207V222M136 207V222" stroke="#f5f1fa" stroke-width="5" stroke-linecap="round"/>`
    );
  },
  red: (tier) => {
    const petals =
      tier >= 2
        ? [
            [55, 95, 20],
            [195, 120, -30],
            [70, 250, 45],
            [190, 235, 10],
          ]
            .map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="9" ry="5" fill="#ffd0dc" transform="rotate(${r} ${x} ${y})"/>`)
            .join('')
        : '';
    return (
      gradient('g', '#ff9cbc', '#b31e48') +
      `<rect width="${W}" height="${H}" fill="url(#g)"/>` +
      petals +
      `<path d="M125 190C122 220 128 245 124 275" stroke="#1f8f5f" stroke-width="7" fill="none" stroke-linecap="round"/>` +
      `<ellipse cx="104" cy="232" rx="20" ry="9" fill="#2aa36e" transform="rotate(-30 104 232)"/>` +
      `<ellipse cx="146" cy="250" rx="20" ry="9" fill="#2aa36e" transform="rotate(30 146 250)"/>` +
      `<circle cx="125" cy="160" r="40" fill="#e0344d"/>` +
      `<path d="M125 128c-22 4 -30 30 -10 40c18 9 34 -8 26 -24c-6 -12 -24 -10 -24 2c0 8 10 10 14 4" fill="none" stroke="#8f1232" stroke-width="5" stroke-linecap="round"/>` +
      `<path d="M88 168c4 22 24 34 37 32M162 168c-4 22 -24 34 -37 32" fill="none" stroke="#a8173b" stroke-width="5" stroke-linecap="round"/>`
    );
  },
  black: (tier) => {
    const accents =
      tier >= 2
        ? `<path d="M0 70L120 160L0 250Z" fill="#fff4c9" opacity="0.12"/>` +
          `<g fill="#f5f1fa" opacity="0.5">${Array.from({ length: 8 }, (_, i) => `<rect x="${8 + i * 31}" y="282" width="16" height="10" rx="2"/>`).join('')}</g>`
        : '';
    const stripes = [0, 1, 2, 3].map((i) => `<path d="M${78 + i * 26} 132h14l-12 22h-14z" fill="#f5f1fa"/>`).join('');
    return (
      gradient('g', '#463c50', '#120d18') +
      `<rect width="${W}" height="${H}" fill="url(#g)"/>` +
      accents +
      `<rect x="66" y="162" width="118" height="86" rx="8" fill="#241e2b" stroke="#f5f1fa" stroke-width="4"/>` +
      `<g transform="rotate(-12 70 160)"><rect x="66" y="132" width="118" height="22" rx="4" fill="#241e2b" stroke="#f5f1fa" stroke-width="4"/>${stripes}</g>` +
      heart(125, 205, 18, '#ff6fa3')
    );
  },
};

export function cardArt(gem: Gem, tier: number): string {
  let body = MOTIF[gem](tier);
  if (tier >= 3) {
    body += marquee(W, H, 14, '#ffe08a');
    body += sparkle(48, 300, 9, '#fff4c9') + sparkle(205, 62, 7, '#fff4c9') + sparkle(215, 300, 5, '#ffffff');
  }
  return svg(W, H, body);
}

// ---------------------------------------------------------------- nobles

const PASTEL: Record<Gem, string> = {
  white: '#f4ecfa',
  blue: '#8fb3ff',
  green: '#86dcb8',
  red: '#ff9cb6',
  black: '#6e6279',
};

const NOBLE_SCENES: ((ink: string) => string)[] = [
  // spotlight beams on a heart
  (ink) => `<path d="M30 0L95 150H65Z M170 0L105 150H135Z" fill="#fff4c9" opacity="0.5"/>${heart(100, 125, 34, ink)}`,
  // film reel
  (ink) =>
    `<circle cx="100" cy="105" r="52" fill="${ink}"/>` +
    [0, 72, 144, 216, 288].map((a) => `<circle cx="${100 + 28 * Math.cos((a * Math.PI) / 180)}" cy="${105 + 28 * Math.sin((a * Math.PI) / 180)}" r="11" fill="#fff4f8"/>`).join('') +
    `<circle cx="100" cy="105" r="7" fill="#fff4f8"/>`,
  // ticket stub
  (ink) =>
    `<g transform="rotate(-10 100 105)"><path d="M40 70h120v22a13 13 0 0 0 0 26v22H40v-22a13 13 0 0 0 0-26z" fill="${ink}"/><path d="M118 74v62" stroke="#fff4f8" stroke-width="3" stroke-dasharray="6 5"/>${heart(80, 105, 14, '#fff4f8')}</g>`,
  // popcorn box
  (ink) =>
    `<circle cx="78" cy="70" r="16" fill="#fff8e1"/><circle cx="100" cy="62" r="18" fill="#fff8e1"/><circle cx="122" cy="70" r="16" fill="#fff8e1"/>` +
    `<path d="M62 78h76l-10 82H72z" fill="#fff4f8"/><path d="M80 78l4 82M100 78v82M120 78l-4 82" stroke="${ink}" stroke-width="8"/>`,
  // ferris wheel
  (ink) =>
    `<circle cx="100" cy="95" r="50" fill="none" stroke="${ink}" stroke-width="6"/>` +
    [0, 45, 90, 135].map((a) => `<line x1="${100 - 50 * Math.cos((a * Math.PI) / 180)}" y1="${95 - 50 * Math.sin((a * Math.PI) / 180)}" x2="${100 + 50 * Math.cos((a * Math.PI) / 180)}" y2="${95 + 50 * Math.sin((a * Math.PI) / 180)}" stroke="${ink}" stroke-width="3"/>`).join('') +
    `<path d="M100 95L72 165M100 95L128 165" stroke="${ink}" stroke-width="6"/>` +
    heart(100, 98, 10, '#fff4f8'),
  // heart balloons
  (ink) =>
    heart(78, 80, 26, ink) + heart(125, 65, 22, '#fff4f8') +
    `<path d="M78 103Q90 140 100 170M125 85Q115 130 100 170" stroke="#fff4f8" stroke-width="2" fill="none"/>`,
  // moon over a skyline
  (ink) =>
    `<path d="M140 35a30 30 0 1 0 22 50a24 24 0 1 1 -22 -50z" fill="#fff4c9"/>` +
    `<path d="M20 170V120h22v-20h18v35h20V95h24v45h16v-25h22v25h18V110h20v60z" fill="${ink}"/>` +
    heart(110, 60, 8, '#fff4f8'),
  // milkshake with two straws
  (ink) =>
    `<path d="M88 30l10 50M118 26l-6 54" stroke="${ink}" stroke-width="5" stroke-linecap="round"/>` +
    `<path d="M66 78h68l-12 88H78z" fill="#fff4f8"/><circle cx="100" cy="76" r="22" fill="#fff4f8"/>` +
    heart(100, 125, 16, ink),
  // vinyl record
  (ink) =>
    `<circle cx="100" cy="100" r="56" fill="#241e2b"/><circle cx="100" cy="100" r="40" fill="none" stroke="#3d3346" stroke-width="2"/>` +
    `<circle cx="100" cy="100" r="22" fill="${ink}"/>${heart(100, 100, 9, '#fff4f8')}`,
  // marquee sign without lettering
  (ink) =>
    `<rect x="35" y="55" width="130" height="80" rx="10" fill="${ink}"/>${marquee(200, 200, 0, '#ffe08a').replace('<g ', '<g transform="translate(35 55) scale(0.65 0.4)" ')}` +
    heart(100, 98, 22, '#fff4f8') +
    `<path d="M70 135v40M130 135v40" stroke="${ink}" stroke-width="6"/>`,
];

export function nobleArt(index: number): string {
  const noble = NOBLES[index]!;
  const colors = (Object.keys(noble.requires) as Gem[]).filter((g) => noble.requires[g] > 0);
  const stops = colors.map((g, i) => `<stop offset="${i / Math.max(1, colors.length - 1)}" stop-color="${PASTEL[g]}"/>`).join('');
  const ink = '#5a1d4f';
  return svg(
    200,
    200,
    `<defs><linearGradient id="n" x1="0" y1="0" x2="1" y2="1">${stops}</linearGradient></defs>` +
      `<rect width="200" height="200" fill="url(#n)"/>` +
      `<rect width="200" height="200" fill="#2b0f2e" opacity="0.18"/>` +
      NOBLE_SCENES[index]!(ink),
  );
}

// ---------------------------------------------------------------- token logo

/** A heart with a question mark: an original mark for this game. */
export function logoArt(): string {
  return svg(
    200,
    200,
    heart(100, 108, 78, '#ffffff', 'stroke="#5a1d4f" stroke-width="10" stroke-linejoin="round"') +
      `<path d="M100 62c-20 0-33 12-33 29h20c0-7 5-12 13-12s13 5 13 11c0 13-22 14-22 36v6h19v-4c0-15 23-17 23-39 0-16-14-27-33-27z" fill="#5a1d4f"/>` +
      `<circle cx="100" cy="150" r="11" fill="#5a1d4f"/>`,
  );
}

// ---------------------------------------------------------------- lookup

export function defaultArt(key: string): string {
  if (key === 'token/logo') return logoArt();
  const noble = NOBLE_KEYS.indexOf(key);
  if (noble >= 0) return nobleArt(noble);
  const m = /^cards\/(white|blue|green|red|black)-([123])$/.exec(key);
  if (m) return cardArt(m[1] as Gem, Number(m[2]));
  throw new Error(`unknown theme key ${key}`);
}

const cache = new Map<string, string>();

export function defaultArtUrl(key: string): string {
  let url = cache.get(key);
  if (!url) {
    url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(defaultArt(key))}`;
    cache.set(key, url);
  }
  return url;
}
