/**
 * Ball physics for the new Beach Ball (spec-beach-ball: "Controls, touch ownership, and return
 * physics", "Goal boundaries" and "Anti-wall-slide guarantee"). Every function is pure and marked
 * as a worklet.
 */
import {
  BEACH_CAP,
  BLOCK_RETURN,
  CAP_R,
  CAP_REACH,
  FLICK_BEND,
  FLICK_BOOST,
  FLICK_DEADZONE,
  FLICK_RANGE,
  FLICK_RETURN,
  HELPER_CAP,
  HELPER_MIN_VY,
  MAX_SIN,
  MIN_VY,
  MIN_WALL_VX,
  OFFSET_BEND,
  PADDLE_Y,
  WALL_HI,
  WALL_INSET,
  WALL_LO,
  WALL_SPEED_FLOOR,
} from "./constants";
import type { Seat } from "./controls";

const clamp = (n: number, lo: number, hi: number) => {
  "worklet";
  return Math.max(lo, Math.min(hi, n));
};

/** The fastest a ball may go, slower with Helper on. */
export function speedCap(helper: boolean) {
  "worklet";
  return helper ? HELPER_CAP : BEACH_CAP;
}
/** The slowest a ball may move along the court after a wall hit, slower with Helper on. */
export function minVy(helper: boolean) {
  "worklet";
  return helper ? HELPER_MIN_VY : MIN_VY;
}

/** Where on the paddle the ball struck, from -1 at its left end to 1 at its right end. */
export function contactOffset(contactX: number, paddleX: number, width: number) {
  "worklet";
  return clamp((contactX - paddleX) / (width / 2), -1, 1);
}

/** A human paddle's flick, from -1 to 1. Below 40 u/s it is 0: a still block. */
export function flickOf(pvx: number) {
  "worklet";
  const speed = Math.abs(pvx);
  return speed < FLICK_DEADZONE ? 0 : Math.sign(pvx) * clamp((speed - FLICK_DEADZONE) / FLICK_RANGE, 0, 1);
}

/** The return's sideways share, the sine of its angle from straight along the court. */
export function returnSine(offset: number, flick: number) {
  "worklet";
  return clamp(offset * OFFSET_BEND + flick * FLICK_BEND, -MAX_SIN, MAX_SIN);
}

/** A human paddle's return speed multiplier: 1.00× for a still block, 1.04× to 1.22× for a flick. */
export function humanReturn(pvx: number) {
  "worklet";
  const speed = Math.abs(pvx);
  return speed < FLICK_DEADZONE ? BLOCK_RETURN : FLICK_RETURN + FLICK_BOOST * clamp((speed - FLICK_DEADZONE) / FLICK_RANGE, 0, 1);
}

/**
 * The ball's velocity after a paddle sends it back. `sine` is the return's sideways share and
 * `multiplier` scales the incoming speed, up to the cap. Seat 0 sends the ball up the court and
 * Seat 1 sends it down.
 */
export function returned(seat: Seat, incoming: number, sine: number, multiplier: number, cap: number) {
  "worklet";
  const speed = Math.min(cap, incoming * multiplier),
    vx = sine * speed;
  return { vx, vy: (seat === 0 ? -1 : 1) * Math.sqrt(Math.max(0, speed * speed - vx * vx)) };
}

/**
 * The first moment the ball, moving from (x0, y0) to (x1, y1), touches the capsule paddle centred
 * at `centre` on its seat's rail. It returns the fraction of the move, or null for no touch.
 *
 * The capsule is the segment between the two cap centres, `width / 2 - 10` either side of the
 * paddle centre, grown by the cap and ball radii (24 u). Only the front half counts: the ball's
 * centre must touch at or in front of the paddle's centre line. A ball already touching the front
 * half when the move starts, because the paddle stepped onto it, touches at 0.
 */
export function sweptCapsule(x0: number, y0: number, x1: number, y1: number, centre: number, seat: Seat, width: number): number | null {
  "worklet";
  const y = PADDLE_Y[seat],
    half = width / 2 - CAP_R,
    front = (cy: number) => (seat === 0 ? cy <= y : cy >= y),
    left = centre - half,
    right = centre + half;
  const nearX = clamp(x0, left, right);
  if (front(y0) && (x0 - nearX) * (x0 - nearX) + (y0 - y) * (y0 - y) <= CAP_REACH * CAP_REACH) return 0;
  const dx = x1 - x0,
    dy = y1 - y0;
  let first = 2;
  // The flat front face: the ball's centre crosses the contact plane between the cap centres.
  if (dy !== 0) {
    const plane = seat === 0 ? y - CAP_REACH : y + CAP_REACH,
      t = (plane - y0) / dy,
      x = x0 + dx * t;
    if (t >= 0 && t <= 1 && x >= left && x <= right) first = t;
  }
  // The round caps: the ball's centre reaches 24 u from a cap centre, outside the flat face.
  const a = dx * dx + dy * dy;
  if (a > 0)
    for (let side = -1; side <= 1; side += 2) {
      const cx = side < 0 ? left : right,
        ox = x0 - cx,
        oy = y0 - y,
        b = 2 * (ox * dx + oy * dy),
        c = ox * ox + oy * oy - CAP_REACH * CAP_REACH,
        disc = b * b - 4 * a * c;
      if (disc < 0) continue;
      const t = (-b - Math.sqrt(disc)) / (2 * a);
      if (t < 0 || t > 1) continue;
      const x = x0 + dx * t,
        cy = y0 + dy * t;
      if ((x - cx) * side >= 0 && front(cy)) first = Math.min(first, t);
    }
  return first <= 1 ? first : null;
}

/**
 * The fraction of a move from x0 to x1 at which the ball's centre reaches a side wall, or null.
 * Touching a wall counts as hitting it (`x ≤ 14` or `x ≥ 346`), so a ball that ends a move exactly on
 * a wall bounces on that move. A ball that starts within float error outside a wall hits it at 0,
 * never at a negative fraction.
 */
export function wallTime(x0: number, x1: number): number | null {
  "worklet";
  if (x1 <= WALL_LO && x1 < x0) return clamp((WALL_LO - x0) / (x1 - x0), 0, 1);
  if (x1 >= WALL_HI && x1 > x0) return clamp((WALL_HI - x0) / (x1 - x0), 0, 1);
  return null;
}

/**
 * A side-wall hit. The ball steps 0.5 u inside the wall and moves inward at least 24 u/s, along
 * the court at least 110 u/s (92 u/s with Helper on), at least 0.85 of its serve speed overall,
 * and never above the cap. `wall` is -1 for the left wall and 1 for the right wall.
 */
export function wallBounce(wall: -1 | 1, vx: number, vy: number, serve: number, helper: boolean) {
  "worklet";
  const x = wall < 0 ? WALL_LO + WALL_INSET : WALL_HI - WALL_INSET,
    inward = -wall,
    along = vy < 0 ? -1 : 1,
    floorVy = minVy(helper);
  let nx = Math.max(Math.abs(vx), MIN_WALL_VX),
    ny = Math.max(Math.abs(vy), floorVy);
  // Keep the speed between the floor and the cap, then restore whichever minimum the scaling took away.
  // Every serve is at least 176 u/s, so the floor leaves room for both minimums at once.
  const raw = Math.hypot(nx, ny),
    speed = clamp(raw, WALL_SPEED_FLOOR * serve, speedCap(helper));
  nx *= speed / raw;
  ny *= speed / raw;
  if (ny < floorVy) {
    ny = floorVy;
    nx = Math.sqrt(Math.max(0, speed * speed - ny * ny));
  } else if (nx < MIN_WALL_VX) {
    nx = MIN_WALL_VX;
    ny = Math.sqrt(Math.max(0, speed * speed - nx * nx));
  }
  return { x, vx: inward * nx, vy: along * ny };
}
