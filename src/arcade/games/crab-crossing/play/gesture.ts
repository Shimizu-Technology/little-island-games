/**
 * The touch layer, as pure state so it can be tested without a screen (spec: Hop). A finger going
 * down crouches; lifting it hops forward. Moving it far or fast enough hops that way at once, and
 * the lift that follows does nothing. A second finger is ignored while the first is down.
 */
import type { Direction } from '../../grid/rules';

/** Pixels of travel that always make a swipe. */
export const SWIPE_PX = 14;
/** A shorter, quick flick also counts: at least this far, at this speed (pixels per millisecond). */
export const FLICK_PX = 5;
export const FLICK_SPEED = 0.5;

export function swipeDirection(dx: number, dy: number, ms: number): Direction | null {
  const d = Math.max(Math.abs(dx), Math.abs(dy));
  if (d < SWIPE_PX && !(d >= FLICK_PX && d / Math.max(1, ms) >= FLICK_SPEED)) return null;
  return Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
}

export class HopGesture {
  private id: number | null = null;
  private x = 0;
  private y = 0;
  private t = 0;
  private swiped = false;

  /** True while a finger is down and has not swiped: the Islander crouches. */
  get held() {
    return this.id !== null && !this.swiped;
  }
  /** Returns true when this finger is now the one being followed. */
  down(id: number, x: number, y: number, time: number): boolean {
    if (this.id !== null) return false;
    this.id = id;
    this.x = x;
    this.y = y;
    this.t = time;
    this.swiped = false;
    return true;
  }
  /** A hop direction as soon as the swipe is clear; each finger swipes once. */
  move(id: number, x: number, y: number, time: number): Direction | null {
    if (id !== this.id || this.swiped) return null;
    const dir = swipeDirection(x - this.x, y - this.y, time - this.t);
    if (dir) this.swiped = true;
    return dir;
  }
  /** Lifting a finger that never swiped is a tap: hop forward. */
  up(id: number): Direction | null {
    if (id !== this.id) return null;
    const tap = !this.swiped;
    this.id = null;
    return tap ? 'up' : null;
  }
  /** The system took the touch (a second gesture, the app going away): no hop. */
  cancel(id: number | null = null) {
    if (id === null || id === this.id) this.id = null;
  }
}
