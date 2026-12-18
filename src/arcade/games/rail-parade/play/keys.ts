/**
 * Keys on the web (spec: Keyboard). Arrows and WASD turn the parade wherever focus is, unless it is
 * in a text field. Space and Enter are "Tap to go" after Pause, except on a focused button, whose
 * own they are.
 */
import type { Direction } from '../../grid/rules';

export const TURN_KEYS: Readonly<Record<string, Direction>> = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
export const GO_KEYS: readonly string[] = ['Space', 'Enter'];
/** Fields that take typing: every key is theirs. */
export const TEXT_FIELDS = 'input, textarea, select, [contenteditable="true"], [contenteditable=""]';
/** Buttons and links other than the garden itself: Space and Enter are theirs. */
export const BUTTONS = 'button, a[href], [role="button"]:not([data-parade-surface]), [role="link"], [role="checkbox"], [role="switch"], [role="tab"], [role="menuitem"]';

type Focus = { closest?: (selector: string) => unknown } | null | undefined;
export type KeyAction = { kind: 'turn'; direction: Direction } | { kind: 'go' };

/** What a key asks of the parade with `target` focused, or null when the key is not the game's. */
export function paradeKey(code: string, target: Focus): KeyAction | null {
  const d = TURN_KEYS[code],
    go = GO_KEYS.includes(code);
  if (!d && !go) return null;
  if (typeof target?.closest === 'function') {
    if (target.closest(TEXT_FIELDS)) return null;
    if (go && target.closest(BUTTONS)) return null;
  }
  return d ? { kind: 'turn', direction: d } : { kind: 'go' };
}

/**
 * A click with no pointer behind it. On the web that is VoiceOver's activation: a pointer's own
 * click counts one or more (`detail`). On Android, TalkBack and Switch Access press with a bare
 * event, which has no DOM type and none of the touches a finger's release carries.
 */
export const assistiveClick = (e: { nativeEvent?: unknown } | null | undefined) => {
  if (!e) return false;
  const n = (e.nativeEvent ?? {}) as { type?: unknown; detail?: unknown; touches?: unknown };
  if (n.type === undefined) return n.touches === undefined;
  return n.type === 'click' && n.detail === 0;
};

/** A click this long after a press-in belongs to a new press. */
export const PRESS_SPAN_MS = 1000;

/**
 * One on-screen arrow, as Crab Crossing's: its press-in turns (a touch, a mouse, or Space and Enter
 * on the focused arrow). The click that may follow turns only when no press-in began it, which is a
 * screen reader's activation, so nothing ever turns twice.
 */
export class ArrowPresses {
  private at = -Infinity;
  pressIn(now: number) {
    this.at = now;
    return true;
  }
  press(e: { nativeEvent?: unknown } | null | undefined, now: number) {
    const began = now - this.at < PRESS_SPAN_MS;
    this.at = -Infinity;
    return !began && assistiveClick(e);
  }
}
