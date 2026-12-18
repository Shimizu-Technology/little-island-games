/**
 * Seat ownership and paddle movement for the new Beach Ball (spec-beach-ball: "Controls, touch
 * ownership, and return physics"). Every function is pure and marked as a worklet, so the same
 * code can run on the UI thread or in the rules.
 *
 * A finger claims a seat when it touches down: at or below the middle line it claims Seat 0, above
 * it Seat 1, and in a solo match any touch claims Seat 0. It keeps that seat until it lifts, even
 * when it is dragged across the middle line. A finger that touches down in a half another finger
 * already owns is ignored for as long as it stays down.
 */
import {
  GLIDE_SPEED,
  LOCK,
  NEAR_TOUCH,
  PVX_DECAY,
  PVX_MAX,
  SEAT_LINE,
  TICK,
  railMax,
  railMin,
} from "./constants";

export type Seat = 0 | 1;
export type Mode = "solo" | "together";
/** The finger that owns a seat, and where it is on the paddle's rail. */
export type Finger = { id: number; x: number };
/**
 * One paddle on its rail. `pvx` is its smoothed sideways speed in u/s. `glide` is true while the
 * paddle is gliding to a finger that touched down far away, and false while it follows 1:1.
 */
export type Paddle = { x: number; pvx: number; finger: Finger | null; glide: boolean };

/** The per-tick share of the paddle speed that survives a still tick: exp(-20 × dt). */
export const PVX_KEEP = Math.exp(-PVX_DECAY * TICK);
/** How far a gliding paddle moves in one tick. */
export const GLIDE_STEP = GLIDE_SPEED * TICK;

export function clampRail(x: number, width: number) {
  "worklet";
  return Math.max(railMin(width), Math.min(railMax(width), x));
}

/** The seat a touch at this court height claims, before checking whether it is free. */
export function seatAt(y: number, mode: Mode): Seat {
  "worklet";
  return mode === "solo" || y >= SEAT_LINE ? 0 : 1;
}

/** The seat a finger owns, or null when it owns none (including a finger that was ignored). */
export function seatOf(paddles: readonly [Paddle, Paddle], id: number): Seat | null {
  "worklet";
  if (paddles[0].finger !== null && paddles[0].finger.id === id) return 0;
  if (paddles[1].finger !== null && paddles[1].finger.id === id) return 1;
  return null;
}

/**
 * The seat a new touch claims, or null when that half already has its finger. A finger that is
 * already down never claims a second seat.
 */
export function claimSeat(paddles: readonly [Paddle, Paddle], id: number, y: number, mode: Mode): Seat | null {
  "worklet";
  if (seatOf(paddles, id) !== null) return null;
  const seat = seatAt(y, mode);
  return paddles[seat].finger === null ? seat : null;
}

/**
 * A finger touches down on this paddle's half. Within 48 u the paddle jumps to it and follows 1:1;
 * further away the paddle glides there. Either way the paddle starts with no speed, so a tap is
 * never a flick.
 */
export function pressPaddle(p: Paddle, id: number, x: number, width: number): Paddle {
  "worklet";
  const at = clampRail(x, width);
  if (Math.abs(at - p.x) <= NEAR_TOUCH) return { x: at, pvx: 0, finger: { id, x: at }, glide: false };
  return { x: p.x, pvx: 0, finger: { id, x: at }, glide: true };
}

/**
 * The owning finger moves. A paddle following 1:1 meets it at the next tick; a gliding paddle locks
 * onto it once it is within 18 u.
 */
export function dragPaddle(p: Paddle, x: number, width: number): Paddle {
  "worklet";
  if (p.finger === null) return p;
  const at = clampRail(x, width),
    finger = { id: p.finger.id, x: at };
  if (p.glide && Math.abs(at - p.x) <= LOCK) return { x: at, pvx: 0, finger, glide: false };
  return { x: p.x, pvx: p.pvx, finger, glide: p.glide };
}

/** The owning finger lifts: the seat is free again and the paddle stops where it is. */
export function liftPaddle(p: Paddle): Paddle {
  "worklet";
  return { x: p.x, pvx: 0, finger: null, glide: false };
}

/**
 * One tick of a human paddle (tick order step 3). A gliding paddle moves at 1,080 u/s with no
 * flick speed and locks 1:1 within 18 u. A following paddle meets its finger, and its smoothed
 * speed moves toward the speed of that move, decaying by exp(-20 × dt) when it is still.
 */
export function stepPaddle(p: Paddle): Paddle {
  "worklet";
  if (p.finger === null) return p.pvx === 0 ? p : { x: p.x, pvx: 0, finger: null, glide: false };
  const target = p.finger.x;
  if (p.glide) {
    const gap = target - p.x;
    const x = Math.abs(gap) <= GLIDE_STEP ? target : p.x + Math.sign(gap) * GLIDE_STEP;
    if (Math.abs(target - x) <= LOCK) return { x: target, pvx: 0, finger: p.finger, glide: false };
    return { x, pvx: 0, finger: p.finger, glide: true };
  }
  const speed = (target - p.x) / TICK,
    smoothed = speed + (p.pvx - speed) * PVX_KEEP;
  return { x: target, pvx: Math.max(-PVX_MAX, Math.min(PVX_MAX, smoothed)), finger: p.finger, glide: false };
}
