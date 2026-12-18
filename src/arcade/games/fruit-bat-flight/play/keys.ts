/**
 * Keys on the web (spec: Controls and access): Space, Up and W lift, wherever focus is, unless it is
 * in a text field. On a focused button Space and Enter belong to the button; on the flight's own
 * surface, or with nothing focused, Space lifts.
 */
export const LIFT_KEYS: ReadonlySet<string> = new Set(['Space', 'ArrowUp', 'KeyW']);
export const TEXT_FIELDS = 'input, textarea, select, [contenteditable="true"], [contenteditable=""]';
export const BUTTONS = 'button, a[href], [role="button"]:not([data-flight-surface]), [role="link"], [role="checkbox"], [role="switch"], [role="tab"], [role="menuitem"]';

type Focus = { closest?: (selector: string) => unknown } | null | undefined;

/** True when this key lifts with `target` focused. */
export function liftKey(code: string, target: Focus): boolean {
  if (!LIFT_KEYS.has(code)) return false;
  if (typeof target?.closest !== 'function') return true;
  if (target.closest(TEXT_FIELDS)) return false;
  return !(code === 'Space' && target.closest(BUTTONS));
}
