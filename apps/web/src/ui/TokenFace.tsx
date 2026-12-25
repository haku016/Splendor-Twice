import type { Token } from '@encore/engine';
import { LOGO_KEY } from '../theme/keys';
import { useTheme } from '../theme/ThemeContext';
import { GemIcon } from './GemIcon';

/** Token disc: colour background, the theme logo in the middle and a small colour symbol. */
export function TokenFace({ gem }: { gem: Token }) {
  const logo = useTheme().image(LOGO_KEY);
  return (
    <>
      <img class="token-logo" src={logo.url} alt="" draggable={false} />
      <span class="token-symbol" aria-hidden="true">
        <GemIcon gem={gem} />
      </span>
    </>
  );
}
