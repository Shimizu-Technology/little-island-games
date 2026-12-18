/**
 * How a finger on the play area reads (spec: "Controls, landing feel and clear choreography"). These
 * run on the UI thread inside the gesture's worklets, and the tests call them directly.
 *
 * A drag slides the bundle 1:1: one cell of finger travel is one column, at the "Standard 1.00×"
 * drag feel (CC1.19 adds the saved Gentle and Snappy stops). A slow pull downward lowers it at the
 * fixed soft-drop speed while the finger stays down. A quick flick downward lands it at once, and
 * only when all four flick tests pass, so a long slow pull never lands a bundle by mistake.
 */

/** Finger travel (pt) a tap may wander and still turn the bundle. */
export const TAP_SLOP = 8;
/** Longest press (ms) that still counts as a tap. */
export const TAP_MS = 300;
/** A pull lowers the bundle once the finger is this far down (pt), and more down than sideways. */
export const PULL_SLOP = 14;
export const PULL_RATIO = 0.7;
/** A flick: more than 44 pt down, 1.25 times more down than sideways, 0.95 pt/ms on average and 800 pt/s now. */
export const FLICK_DISTANCE = 44;
export const FLICK_RATIO = 1.25;
export const FLICK_AVERAGE = 0.95;
export const FLICK_VELOCITY = 800;
/** The default drag feel: one cell of travel is one column. */
export const STANDARD_DRAG = 1;

export type DragReading = { columns: number; pull: boolean; flick: boolean };

/** One gesture update: columns slid from the touch's start, whether it pulls down, and whether it flicks. */
export function readDrag(dx: number, dy: number, elapsedMs: number, cell: number, velocityY: number, feel = STANDARD_DRAG): DragReading {
  'worklet';
  return {
    columns: cell > 0 ? Math.round((dx * feel) / cell) : 0,
    pull: dy > PULL_SLOP && dy > Math.abs(dx) * PULL_RATIO,
    flick: dy > FLICK_DISTANCE && dy > Math.abs(dx) * FLICK_RATIO && dy / Math.max(1, elapsedMs) > FLICK_AVERAGE && velocityY > FLICK_VELOCITY,
  };
}

/** Short flicks can have too few samples for the reported velocity (notably on the web): take the faster of the two. */
export function flickVelocity(dy: number, previousY: number, elapsedMs: number, reported: number): number {
  'worklet';
  return Math.max(Number.isFinite(reported) ? reported : 0, ((dy - previousY) * 1000) / Math.max(1, elapsedMs));
}

/** The pan ended as a tap: it barely moved and never flicked. */
export function panTap(distance: number, flicked: boolean, ended: boolean): boolean {
  'worklet';
  return ended && !flicked && distance <= TAP_SLOP;
}
