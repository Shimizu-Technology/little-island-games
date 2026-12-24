/**
 * Tall Order's keys on the web (spec-tall-order: "Controls and access"). The left and right arrows, and A and D, move
 * the tray at 1 H/s while held; Escape opens Pause; Space and Enter are the tap that starts the 3, 2, 1 count after
 * Pause. A key typed into a text field, a browser shortcut, and Space or Enter on a focused control are left alone.
 *
 * Escape opens Pause as it comes up, not as it goes down: the web's sheet closes on Escape's keyup, so a sheet opened on
 * the way down would close again on the same press (as Canoe Cargo's keys do).
 */
import type { OrderKey } from '../order/engine';

export type OrderKeyAction = 'left' | 'right' | 'pause' | 'tap';

/** Fields that take typing: every key is theirs. */
export const TEXT_FIELDS = 'input, textarea, select, [contenteditable="true"], [contenteditable=""]';
/** Controls Space and Enter press themselves; the board's own play surface is the game's. */
export const BUTTONS = 'button, a[href], [role="button"]:not([data-play-surface]), [role="link"], [role="checkbox"], [role="switch"], [role="tab"], [role="menuitem"]';

type Focus = { closest?: (selector: string) => unknown } | null | undefined;
export type KeyLike = { key: string; code: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; target?: unknown };

/** What a key asks of the round, or null for a key the game leaves alone. Letters are read by place and by character. */
export function orderKeyAction(e: KeyLike): OrderKeyAction | null {
  const action = byCode(e.code) ?? byKey(e.key);
  if (!action || e.ctrlKey || e.metaKey || e.altKey) return null;
  const target = e.target as Focus;
  if (typeof target?.closest === 'function') {
    if (target.closest(TEXT_FIELDS)) return null;
    if (action === 'tap' && target.closest(BUTTONS)) return null;
  }
  return action;
}

function byCode(code: string): OrderKeyAction | null {
  switch (code) {
    case 'ArrowLeft': case 'KeyA': return 'left';
    case 'ArrowRight': case 'KeyD': return 'right';
    case 'Escape': return 'pause';
    case 'Space': case 'Enter': case 'NumpadEnter': return 'tap';
  }
  return null;
}

function byKey(key: string): OrderKeyAction | null {
  switch (key) {
    case 'ArrowLeft': return 'left';
    case 'ArrowRight': return 'right';
    case 'Escape': return 'pause';
    case ' ': case 'Enter': return 'tap';
  }
  const k = key.toLowerCase();
  return k === 'a' ? 'left' : k === 'd' ? 'right' : null;
}

/** Which way the held keys move the tray: the one pressed last wins while both are held. */
export function heldDirection(held: readonly ('left' | 'right')[]): OrderKey {
  const last = held.at(-1);
  return last === 'left' ? -1 : last === 'right' ? 1 : 0;
}
