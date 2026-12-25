import { GEMS, NOBLE_BY_ID } from '@encore/engine';
import { GEM_NAME } from '../i18n/vi';
import { nobleKey } from '../theme/keys';
import { bg, useTheme } from '../theme/ThemeContext';

export function nobleLabel(nobleId: string): string {
  const n = NOBLE_BY_ID[nobleId]!;
  const req = GEMS.filter((g) => n.requires[g] > 0)
    .map((g) => `${n.requires[g]} ${GEM_NAME[g]}`)
    .join(', ');
  return `Quý tộc ${n.points} điểm, cần bonus ${req}`;
}

export function NobleView({ nobleId, big = false }: { nobleId: string; big?: boolean }) {
  const n = NOBLE_BY_ID[nobleId]!;
  const art = useTheme().image(nobleKey(nobleId));
  return (
    <div class={`noble${big ? ' big' : ''}`} role="img" aria-label={nobleLabel(nobleId)}>
      <span class="noble-art" aria-hidden="true" style={bg(art)} />
      <span class="noble-points" aria-hidden="true">
        {n.points}
      </span>
      <span class="noble-reqs" aria-hidden="true">
        {GEMS.filter((g) => n.requires[g] > 0).map((g) => (
          <span key={g} class={`pip gem-${g}`}>
            {n.requires[g]}
          </span>
        ))}
      </span>
    </div>
  );
}
