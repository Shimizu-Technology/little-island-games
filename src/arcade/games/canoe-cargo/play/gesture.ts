/**
 * How a finger on the play area reads (spec: "Controls, landing feel and clear choreography"). These
 * run on the UI thread inside the gesture's worklets, and the tests call them directly.
 *
 * A drag slides the bundle 1:1: one cell of finger travel is one column, at the "Standard 1.00×"
 * drag feel, scaled smoothly by the saved Gentle (0.80×) and Snappy (1.25×) stops. A slow pull downward lowers it at the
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

/** The pan ended as a tap: it barely moved, never flicked, and lifted within TAP_MS, as the still-tap recogniser requires. */
export function panTap(distance: number, flicked: boolean, ended: boolean, heldMs: number): boolean {
  'worklet';
  return ended && !flicked && distance <= TAP_SLOP && heldMs <= TAP_MS;
}

/**
 * One finger's drag so far, kept on the UI thread. Gesture-handler measures a pan from the middle point
 * of every finger down, and keeps what that point travelled as an offset when a finger lifts. `offX` and
 * `offY` collect that second-finger travel so it is taken back out: the first finger's own drag is
 * `translation - offset`. `rawX` and `rawY` are the last translation the handler reported.
 */
export type PanTrack = {
  start: number; time: number; y: number; columns: number; pull: boolean; flicked: boolean; distance: number;
  offX: number; offY: number; rawX: number; rawY: number;
  /** A second finger was down on the last update: the next one-finger update only takes in the lift's jump. */
  shared: boolean;
  /** The handler's own velocity is trusted only until a second finger has touched the play area. */
  trustVelocity: boolean;
};
export const panStart = (now: number): PanTrack => {
  'worklet';
  return { start: now, time: now, y: 0, columns: 0, pull: false, flicked: false, distance: 0, offX: 0, offY: 0, rawX: 0, rawY: 0, shared: false, trustVelocity: true };
};
/** What one pan update sends to the round: changed columns, a flick, or a changed pull (null for nothing). */
export type PanSend = { slide: number | null; flick: boolean; pull: boolean | null };
type PanEvent = { translationX: number; translationY: number; velocityY: number; numberOfPointers: number };

/**
 * One pan update. A second finger on the play area is ignored: while it is down the first finger's
 * drag holds where it was (the pan is not cancelled, so a held pull carries on), all the middle point's
 * travel in that time and the jump when a finger lifts go into the offset, and the first finger steers
 * on from where it is. So a brushing thumb or palm never slides the bundle sideways or reads as a flick.
 * Nothing after a flick moves the bundle. `feel` is the saved Drag feel's scale, applied to the first
 * finger's own drag after the second-finger offset is taken out.
 */
export function panStep(old: PanTrack, e: PanEvent, now: number, cell: number, feel = STANDARD_DRAG): { track: PanTrack; send: PanSend } {
  'worklet';
  const none: PanSend = { slide: null, flick: false, pull: null };
  if (old.flicked) return { track: old, send: none };
  const moved = { offX: old.offX + e.translationX - old.rawX, offY: old.offY + e.translationY - old.rawY, rawX: e.translationX, rawY: e.translationY };
  if (e.numberOfPointers > 1) return { track: { ...old, ...moved, shared: true, trustVelocity: false }, send: none };
  if (old.shared) {
    // The first one-finger update after a lift: take in the jump, and measure speed afresh from here.
    return { track: { ...old, ...moved, shared: false, time: now, y: e.translationY - moved.offY }, send: none };
  }
  const dx = e.translationX - old.offX, dy = e.translationY - old.offY;
  const read = readDrag(dx, dy, now - old.start, cell, flickVelocity(dy, old.y, now - old.time, old.trustVelocity ? e.velocityY : 0), feel);
  const send: PanSend = {
    slide: read.columns !== old.columns ? read.columns : null,
    flick: read.flick,
    pull: !read.flick && read.pull !== old.pull ? read.pull : null,
  };
  const track = { ...old, rawX: e.translationX, rawY: e.translationY, time: now, y: dy, columns: read.columns, pull: read.pull && !read.flick, flicked: read.flick, distance: Math.max(old.distance, Math.hypot(dx, dy)) };
  return { track, send };
}
