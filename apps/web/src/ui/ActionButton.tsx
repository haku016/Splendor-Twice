import type { Action, ActionError } from '@encore/engine';
import { errorText } from '../i18n/vi';
import { sameAction } from './selection';

export interface ActionContext {
  legal: Action[];
  /** Dry-run validation used only to explain why a button is off. */
  check: (action: Action) => ActionError | null;
  onAction: (action: Action) => void;
  /** False while offline or when it is not this viewer's device. */
  interactive?: boolean | undefined;
}

export function isLegal(ctx: ActionContext, action: Action): boolean {
  return ctx.legal.some((a) => sameAction(a, action));
}

/** A button that is enabled only for a legal action and otherwise says why. */
export function ActionButton({
  ctx,
  action,
  label,
  primary = false,
  reasonOverride,
  after,
}: {
  ctx: ActionContext;
  action: Action;
  label: string;
  primary?: boolean;
  reasonOverride?: string | undefined;
  after?: (() => void) | undefined;
}) {
  const interactive = ctx.interactive !== false;
  const legal = interactive && isLegal(ctx, action);
  const error = legal ? null : ctx.check(action);
  const reason = legal ? null : (reasonOverride ?? (error ? errorText(error) : null));
  return (
    <div class="action-with-reason">
      <button
        type="button"
        class={`btn grow${primary ? ' primary' : ''}`}
        disabled={!legal}
        onClick={() => {
          ctx.onAction(action);
          after?.();
        }}
      >
        {label}
      </button>
      {reason && <span class="reason">{reason}</span>}
    </div>
  );
}
