/**
 * Keys on the web. Arrows and WASD hop wherever focus is, unless it is in a text field: clicking an
 * on-screen arrow focuses it, and keys must keep working after that. On a focused button only Space
 * and Enter belong to the button (it hops once itself if it is an arrow); on the game surface, or
 * with nothing focused, Space and Enter hop forward too. Every key the game takes is kept from the
 * page, so nothing scrolls.
 */
import type { Direction } from '../../grid/rules';

export const KEYS: Readonly<Record<string, Direction>> = { ArrowUp: 'up', KeyW: 'up', Space: 'up', Enter: 'up', NumpadEnter: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
/** Fields that take typing: every key is theirs. */
export const TEXT_FIELDS = 'input, textarea, select, [contenteditable="true"], [contenteditable=""]';
/** Buttons and links other than the game surface: Space and Enter are theirs. */
export const BUTTONS = 'button, a[href], [role="button"]:not([data-crossing-surface]), [role="link"], [role="checkbox"], [role="switch"], [role="tab"], [role="menuitem"]';

type Focus = { closest?: (selector: string) => unknown } | null | undefined;

/** The hop a key asks for with `target` focused, or null when the key is not the game's. */
export function keyHop(code: string, target: Focus): Direction | null {
  const d = KEYS[code];
  if (!d || typeof target?.closest !== 'function') return d ?? null;
  if (target.closest(TEXT_FIELDS)) return null;
  if ((code === 'Space' || code === 'Enter' || code === 'NumpadEnter') && target.closest(BUTTONS)) return null;
  return d;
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
 * One on-screen arrow. Its press-in hops: a touch, a mouse, or Space and Enter on the focused arrow.
 * The click that may follow hops only when no press-in began it, which is a screen reader's
 * activation, so nothing ever hops twice.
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
