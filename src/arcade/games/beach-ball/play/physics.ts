/**
 * Ball physics for the new Beach Ball (spec-beach-ball: "Controls, touch ownership, and return
 * physics", "Goal boundaries", "Anti-wall-slide guarantee" and the float ring under "Actors &
 * scale"). Every function is pure and marked as a worklet.
 *
 * Wind and spin steer a ball sideways without changing its speed, so a ball under any twist keeps
 * the speed floor, the cap and its least speed along the court that every wall and ring hit keeps.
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
  RING_LEAVE,
  RING_REACH,
  RING_Y,
  SPIN_DECAY,
  TICK,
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

/**
 * The most sideways speed a ball moving at `speed` may have: it never angles past 55.1° from
 * straight along the court, and it keeps its least speed along the court.
 */
export function sidewaysLimit(speed: number, helper: boolean) {
  "worklet";
  const floor = minVy(helper);
  return Math.min(MAX_SIN * speed, Math.sqrt(Math.max(0, speed * speed - floor * floor)));
}

/**
 * One tick of wind and spin on a moving ball. The sideways push `ax` (u/s²) turns the ball within
 * its sideways limit and keeps its speed and its direction along the court.
 */
export function steer(vx: number, vy: number, ax: number, helper: boolean) {
  "worklet";
  const speed = Math.hypot(vx, vy),
    limit = sidewaysLimit(speed, helper),
    nx = clamp(vx + ax * TICK, -limit, limit);
  return { vx: nx, vy: (vy < 0 ? -1 : 1) * Math.sqrt(Math.max(0, speed * speed - nx * nx)) };
}

/** The spin a return puts on the ball: the court's full spin for the widest edge or flick return. */
export function returnSpin(sine: number, courtSpin: number) {
  "worklet";
  return (courtSpin * sine) / MAX_SIN;
}

/** How far below the least outward speed a turned ring bounce may fall through float error alone. */
const LEAVE_SLACK = 1e-9;

/** Spin after one tick: it fades by exp(−1.8 × dt). */
export const SPIN_KEEP = Math.exp(-SPIN_DECAY * TICK);

/**
 * The first moment a ball moving from (x0, y0) at (vx, vy) for `time` seconds touches the float
 * ring, whose centre starts at `cx` on y = 300 and moves sideways at `cvx`. This is a swept
 * circle-circle test in the ring's own frame, so a ball can never pass through the ring between
 * ticks. It returns the time of the touch, or null for none. A ball already touching the ring
 * touches at 0 only if it is moving into it.
 */
export function ringTime(x0: number, y0: number, vx: number, vy: number, time: number, cx: number, cvx: number): number | null {
  "worklet";
  const dx = x0 - cx,
    dy = y0 - RING_Y,
    wx = vx - cvx,
    wy = vy,
    a = wx * wx + wy * wy,
    b = 2 * (dx * wx + dy * wy),
    c = dx * dx + dy * dy - RING_REACH * RING_REACH;
  // Moving away from the ring, or alongside it, never touches it.
  if (b >= 0 || a === 0) return null;
  if (c <= 0) return 0;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t <= time ? Math.max(0, t) : null;
}

/**
 * A float ring hit. The ball sits on the ring, 44 u from its centre, and bounces off it as off a
 * wall moving at the ring's own speed. It keeps at least 0.85 of its serve speed, never goes above
 * the cap, never angles past 55.1° from straight along the court and keeps its least speed along the
 * court, and it always leaves the ring. A grazing bounce that already leaves the ring, only too
 * slowly, keeps its course and turns outward just enough to move off it at 1 u/s. When the
 * bounce would still break one of those rules, the ball leaves along the steepest allowed angle
 * that takes it furthest from the ring.
 */
export function ringBounce(x: number, y: number, vx: number, vy: number, cx: number, cvx: number, serve: number, helper: boolean) {
  "worklet";
  const gap = Math.hypot(x - cx, y - RING_Y),
    nx = gap > 0 ? (x - cx) / gap : 0,
    ny = gap > 0 ? (y - RING_Y) / gap : vy < 0 ? 1 : -1,
    // Only the part of the ball's motion into the ring, in the ring's own frame, turns around.
    into = Math.min(0, (vx - cvx) * nx + vy * ny),
    rx = vx - 2 * into * nx,
    ry = vy - 2 * into * ny,
    raw = Math.hypot(rx, ry) || 1,
    speed = clamp(raw, WALL_SPEED_FLOOR * serve, speedCap(helper)),
    limit = sidewaysLimit(speed, helper),
    along = Math.sqrt(Math.max(0, speed * speed - limit * limit)),
    away = (ax: number, ay: number) => (ax - cvx) * nx + ay * ny;
  // The plain bounce, turned within the allowed angles and kept at the allowed speed.
  const bx = clamp((rx * speed) / raw, -limit, limit),
    by = (ry === 0 ? (ny < 0 ? -1 : 1) : ry < 0 ? -1 : 1) * Math.sqrt(Math.max(0, speed * speed - bx * bx));
  let out = { vx: bx, vy: by };
  const plain = away(bx, by);
  if (plain > 0 && plain < RING_LEAVE) {
    // Turn the bounce at its own speed until its outward part, in the ring's frame, is the least
    // allowed, keeping its side along the ring. Then it is kept within the allowed angles again.
    const normal = RING_LEAVE + cvx * nx,
      tangent = (by * nx - bx * ny < 0 ? -1 : 1) * Math.sqrt(Math.max(0, speed * speed - normal * normal)),
      gx = clamp(normal * nx - tangent * ny, -limit, limit),
      gy = normal * ny + tangent * nx;
    out = { vx: gx, vy: (gy < 0 ? -1 : 1) * Math.sqrt(Math.max(0, speed * speed - gx * gx)) };
  }
  // A turned bounce may fall short of the least outward speed by float error alone.
  if (away(out.vx, out.vy) < RING_LEAVE - LEAVE_SLACK) {
    // The steepest allowed angles, up and down the court and to either side: one always leaves the ring.
    let best = -Infinity;
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        const d = away(sx * limit, sy * along);
        if (d > best) {
          best = d;
          out = { vx: sx * limit, vy: sy * along };
        }
      }
  }
  return { x: cx + nx * RING_REACH, y: RING_Y + ny * RING_REACH, vx: out.vx, vy: out.vy };
}
