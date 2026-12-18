/**
 * The touch layer as pure state, testable without a screen (spec: Touch). A swipe anywhere turns
 * the parade as soon as the finger has moved 18 points one way, before it lifts. A finger that
 * keeps going can turn again: each turn starts a new swipe from where it fired, so a quick hook
 * queues two turns. A finger that lifts without swiping is a tap ("Tap to go" after Pause). A
 * second finger is ignored while the first is down.
 */
import type { Direction } from '../../grid/rules';

/** Points of travel that make a swipe (spec: 18 px on move, as Lagoon Run). */
export const SWIPE_PX = 18;

export function swipeDirection(dx: number, dy: number): Direction | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return null;
  return Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
}

export type SwipeEvent = { kind: 'turn'; direction: Direction } | { kind: 'tap' };

export class SwipeGesture {
  private id: number | null = null;
  private x = 0;
  private y = 0;
  private last: Direction | null = null;

  get down() {
    return this.id !== null;
  }
  /** Returns true when this finger is now the one being followed. */
  start(id: number, x: number, y: number): boolean {
    if (this.id !== null) return false;
    this.id = id;
    this.x = x;
    this.y = y;
    this.last = null;
    return true;
  }
  /** A turn as soon as the swipe is clear; the same way again needs a new finger. */
  move(id: number, x: number, y: number): Direction | null {
    if (id !== this.id) return null;
    const dir = swipeDirection(x - this.x, y - this.y);
    if (!dir) return null;
    this.x = x;
    this.y = y;
    if (dir === this.last) return null;
    this.last = dir;
    return dir;
  }
  /** Lifting a finger that never swiped is a tap. */
  end(id: number): 'tap' | null {
    if (id !== this.id) return null;
    const tap = this.last === null;
    this.id = null;
    return tap ? 'tap' : null;
  }
  /** The system took the touch: nothing happens. */
  cancel(id: number | null = null) {
    if (id === null || id === this.id) this.id = null;
  }
}
