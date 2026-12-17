import type { RunInput } from '../track/engine';

export type SwipeTrack = { x: number; y: number; last: RunInput['type'] | null };
type Move = 'left' | 'right' | 'jump' | 'duck';

/** Finger travel (points) before the first move of a stroke fires: same-frame response. */
export const SWIPE_START = 18;
/** A second move in one stroke needs a clear, axis-dominant turn of at least this much. */
export const SWIPE_TURN = 36;

export const swipeTrack = (): SwipeTrack => ({ x: 0, y: 0, last: null });
/**
 * Start a new stroke. Resets the same object in place: gesture callbacks are compiled as worklets,
 * which copy their closures, so reassigning the tracker in onBegin never reaches onUpdate.
 */
export function swipeReset(t: SwipeTrack) { t.x = 0; t.y = 0; t.last = null; }

/**
 * One move per stroke direction. A quick flick keeps travelling well past the start distance,
 * so continuing the same way only moves the anchor along: it can never skip the middle lane.
 * A real turn (right, then up to jump) still fires once.
 */
export function swipeStep(t: SwipeTrack, tx: number, ty: number): Move | null {
  const dx = tx - t.x, dy = ty - t.y, ax = Math.abs(dx), ay = Math.abs(dy);
  const move: Move = ax > ay ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'jump' : 'duck';
  if (t.last === move) { t.x = tx; t.y = ty; return null; }
  if (Math.max(ax, ay) < (t.last ? SWIPE_TURN : SWIPE_START)) return null;
  if (t.last && Math.max(ax, ay) < 1.8 * Math.min(ax, ay)) return null;
  t.x = tx; t.y = ty; t.last = move;
  return move;
}
