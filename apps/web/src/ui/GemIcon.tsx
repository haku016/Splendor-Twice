import type { Token } from '@encore/engine';

/** A distinct shape per colour so gems are never told apart by colour alone. */
const SHAPES: Record<Token, preact.JSX.Element> = {
  white: <circle cx="12" cy="12" r="7.5" />,
  blue: <path d="M12 2.5 21 12l-9 9.5L3 12z" />,
  green: <path d="M12 3.5 21.5 20h-19z" />,
  red: <path d="M12 21s-8.5-5.2-8.5-11.3A4.8 4.8 0 0 1 12 6.6a4.8 4.8 0 0 1 8.5 3.1C20.5 15.8 12 21 12 21z" />,
  black: <rect x="4.5" y="4.5" width="15" height="15" rx="2.5" />,
  gold: <path d="m12 2.5 2.9 6.1 6.6.7-4.9 4.5 1.4 6.6L12 17.1l-6 3.3 1.4-6.6-4.9-4.5 6.6-.7z" />,
};

export function GemIcon({ gem }: { gem: Token }) {
  return (
    <svg class="gem-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {SHAPES[gem]}
    </svg>
  );
}
