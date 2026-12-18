/**
 * Keys on the web (spec: "Keyboard (web)"). ArrowLeft, ArrowRight, A and D slide the Islander; Space,
 * ArrowUp and W toss while held. Keys in a text field are the field's, and Space on a focused button is
 * the button's.
 */
export const SLIDE_KEYS: Readonly<Record<string, -1 | 1>> = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };
export const TOSS_KEYS: readonly string[] = ['Space', 'ArrowUp', 'KeyW'];
/** How fast a held key slides the Islander, in logical units a second. */
export const KEY_SLIDE_SPEED = 300;
export const TEXT_FIELDS = 'input, textarea, select, [contenteditable="true"], [contenteditable=""]';
export const BUTTONS = 'button, a[href], [role="button"]:not([data-patrol-surface]), [role="link"], [role="checkbox"], [role="switch"], [role="tab"], [role="menuitem"]';

type Focus = { closest?: (selector: string) => unknown } | null | undefined;
export type PatrolKey = { kind: 'slide'; dir: -1 | 1 } | { kind: 'toss' };

/** What a key asks of the patrol with `target` focused, or null when the key is not the game's. */
export function patrolKey(code: string, target: Focus): PatrolKey | null {
  const dir = SLIDE_KEYS[code],
    toss = TOSS_KEYS.includes(code);
  if (!dir && !toss) return null;
  if (typeof target?.closest === 'function') {
    if (target.closest(TEXT_FIELDS)) return null;
    if (code === 'Space' && target.closest(BUTTONS)) return null;
  }
  return dir ? { kind: 'slide', dir } : { kind: 'toss' };
}

/** The game's key that `code` lets go of, wherever focus is now: a key held for play is released even from a field. */
export function patrolKeyUp(code: string): PatrolKey | null {
  const dir = SLIDE_KEYS[code];
  if (dir) return { kind: 'slide', dir };
  return TOSS_KEYS.includes(code) ? { kind: 'toss' } : null;
}
