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

/**
 * Number Canopy's keys (spec: Controls and access): Space, Up and W act like a tap away from the rings
 * and step up one ring; Down steps the other way. Both wrap around, and either picks the middle ring
 * when nothing is chosen yet. Focus works as for a lift: a focused ring button keeps its own Space.
 * 1 for up, -1 for down, 0 for a key that does nothing here.
 */
export function canopyKey(code: string, target: Focus): 1 | -1 | 0 {
  if (code === 'ArrowDown') return typeof target?.closest === 'function' && target.closest(TEXT_FIELDS) ? 0 : -1;
  return liftKey(code, target) ? 1 : 0;
}
