/**
 * One press of an on-screen control counts once (the Deck card and the optional buttons).
 *
 * These controls act on the touch-down itself. The same press then reports a lift and an activation
 * (`onPress`): on a phone in the same moment as the lift, and in a browser as a click that can arrive in
 * a later task. A screen reader's activation sends only the activation, with no finger at all. This guard
 * tells the two apart, so a quick, normal, long or repeated press acts once and a screen reader's acts too.
 */
type PressEventLike = { readonly nativeEvent?: object | null } | null | undefined;

/** A browser sends the click of a press well inside this long after its lift (ms). */
export const CLICK_AFTER_LIFT_MS = 1000;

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
    if (this.pressed) return false;
    return !(pointerClick(e) && now - this.liftedAt < CLICK_AFTER_LIFT_MS);
  }

  private keep() {
    if (this.clearing !== null) clearTimeout(this.clearing);
    this.clearing = null;
  }
}
