import { useEffect, useState } from 'react';

/**
 * One press of an on-screen control counts once (the Deck card and the optional buttons).
 *
 * These controls act on the touch-down itself. The same press then reports a lift and an activation
 * (`onPress`): on a phone in the same moment as the lift, and in a browser as a click that can arrive in
 * a later task. A screen reader's activation sends only the activation, with no finger at all. This guard
 * tells the two apart, so a quick, normal, long or repeated press acts once and a screen reader's acts too.
 */
type PressEventLike = { readonly nativeEvent?: object | null } | null | undefined;

/**
 * A browser sends the click of a press well inside this long after its lift (ms), even on a busy page. Only one
 * click is ever taken as that press's own, so a quick second press still counts.
 */
export const CLICK_AFTER_LIFT_MS = 400;

/** A click a browser made from a mouse or a finger. One made by a key or a screen reader has a click count of 0. */
const pointerClick = (e: PressEventLike) => {
  const native = e?.nativeEvent as { readonly type?: unknown; readonly detail?: unknown } | null | undefined;
  return native?.type === 'click' && typeof native.detail === 'number' && native.detail >= 1;
};

export class PressGuard {
  private pressed = false;
  private clearing: ReturnType<typeof setTimeout> | null = null;
  private liftedAt = -Infinity;

  /** The press began, and the control acts on it now. */
  begin() {
    this.keep();
    this.pressed = true;
  }

  /**
   * The finger or key lifted, or the press was called off. The mark clears a moment later, after the
   * activation of the same release, so a press that was called off never eats the next activation.
   */
  lift(now = Date.now()) {
    if (!this.pressed) return;
    this.liftedAt = now;
    this.keep();
    this.clearing = setTimeout(() => {
      this.clearing = null;
      this.pressed = false;
    }, 0);
  }

  /** True when this activation is one of its own, which still has to act; false for the tail of a press that already did. */
  activates(e?: PressEventLike, now = Date.now()): boolean {
    const tail = pointerClick(e) && now - this.liftedAt < CLICK_AFTER_LIFT_MS;
    // The press has had its click now, so the next one is a press of its own.
    if (tail) this.liftedAt = -Infinity;
    return !this.pressed && !tail;
  }

  private keep() {
    if (this.clearing !== null) clearTimeout(this.clearing);
    this.clearing = null;
  }
}

/**
 * The guard of one control. A control turned off under a finger (Pause opening, the round ending) may never hear
 * of the lift, so being turned off counts as one: nothing stays marked as pressed when it comes back.
 */
export function usePressGuard(disabled: boolean): PressGuard {
  const [guard] = useState(() => new PressGuard());
  useEffect(() => {
    if (disabled) guard.lift();
  }, [disabled, guard]);
  return guard;
}
