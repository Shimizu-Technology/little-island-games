/**
 * The bending tower (spec-tall-order: "The tower", L80, L113–L116, L119). A hand-written chain, with no physics library.
 *
 * Each kept fruit has a lean: its sideways offset from the fruit below it (the first from the tray). Every tick, each
 * lean springs, with lag and damping, toward a lag behind the motion of the fruit below: `linkLag(n)` seconds of that
 * fruit's speed, the other way. That is LAG_SECONDS while the tower is five fruit or fewer, then LAG_SECONDS × 5 ÷ n, so
 * the whole tower's lag stays the five-fruit tower's. While the tray moves steadily every fruit moves with it and every
 * lean settles on that lag, so at 1 H/s the top leans min(0.01 × n, 0.05) H behind it.
 *
 * The spring's pull is never clipped, only where a lean may reach. So a drag fed in fewer, larger moves (a 60 Hz finger
 * moves the tray once every four ticks) pulls the tower exactly as hard on average as the same drag fed every tick, and
 * the bend is the same at every input rate. No lean passes LINK_CAP, and if the leans together would take the top past
 * LEAN_CAP they are scaled back together, so the top never leans past LEAN_CAP however hard the tray moves, nothing
 * slides off and the tower never topples. Once the tray stops, every lean springs back to nothing, with one small
 * wobble, and the tower stands straight over the tray again.
 *
 * The engine steps this on its 240-per-second ticks (engine.ts, the tick order's second step), so the bend is part of the
 * rules, never of the drawing, and how time is cut into steps never changes it.
 *
 * A caught fruit lands where it fell. During its settle, SETTLE_SECONDS long, it moves from that place onto the middle of
 * the fruit below, so the tower never creeps sideways, and it is always between the two: both are inside the play
 * envelope, so a settling fruit stays inside it however fast the tray moves. The settle's small bounce is drawing only
 * (`settleBounce`).
 *
 * A very tall tower keeps only its top KEPT_PIECES fruit as pieces. Below them it stands straight on the tray; the
 * engine keeps their kinds and ribbons (engine.ts, MOST_TOWER) and, past those, only the count.
 */
import { DT, TICKS_PER_SECOND } from './tuning';
import { keys, real, record } from './valid';

/** The top this many fruit are separate, bending pieces. */
export const KEPT_PIECES = 120;
/** Each fruit of a short tower lags this many seconds of the fruit below's motion: at 1 H/s, 0.01 H a fruit. */
export const LAG_SECONDS = 0.01;
/** No fruit leans more than this from the fruit below it. */
export const LINK_CAP = 0.01;
/** The top never leans more than this from the tray. World 4's breeze raises it later. */
export const LEAN_CAP = 0.05;
/** The spring: its natural pace (radians a second) and damping ratio. Under 1, so the tower wobbles once as it straightens. */
export const BEND_OMEGA = 14;
export const BEND_DAMPING = 0.6;
/** A lean's speed never passes this (H/s). */
export const MOST_SWAY = 1;
/** A lean this small, still and with nothing pulling it, is straight. */
const REST_LEAN = 1e-7, REST_SWAY = 1e-6;
/** A caught fruit's settle: it moves onto the middle of the fruit below over this long, with a bounce of at most SETTLE_BOUNCE. */
export const SETTLE_SECONDS = 0.17;
/** Whole ticks, never past SETTLE_SECONDS. */
export const SETTLE_TICKS = Math.floor(SETTLE_SECONDS * TICKS_PER_SECOND);
export const SETTLE_BOUNCE = 0.01;
/** The fruit beside the Islander's face (design note order p1.01, section 6): the first two, which lean least. */
export const FACE_FRUIT = 2;

/** The top fruit's settle: the tick it was caught on, and where it landed (x from the middle of the play envelope). */
export type TowerSettle = { at: number; x: number };
export type TowerBend = {
  /** The tray's place at the end of the last tick, for the speed of the tray's motion. */
  base: number;
  /** Each kept piece's lean from the fruit below it, bottom first. */
  lean: number[];
  /** How fast each lean is changing (H/s). */
  sway: number[];
  /** The top fruit's settle. Null before a catch. */
  settle: TowerSettle | null;
};

export const createBend = (tray: number): TowerBend => ({ base: tray, lean: [], sway: [], settle: null });

/** How many seconds each fruit lags the one below, for a tower of n kept pieces: LAG_SECONDS, shared out past five fruit. */
export const linkLag = (n: number) => LAG_SECONDS * Math.min(1, LEAN_CAP / LINK_CAP / Math.max(1, n));
const clamp = (v: number, cap: number) => Math.max(-cap, Math.min(cap, v));
const smooth = (u: number) => u * u * (3 - 2 * u);
const settleU = (settle: TowerSettle | null, tick: number) => (settle ? Math.max(0, (tick - settle.at) / SETTLE_TICKS) : 1);

/** One tick of the chain, the tray having moved to `tray`. */
export function bendStep(b: TowerBend, tray: number): TowerBend {
  const n = b.lean.length, lag = linkLag(n), w = BEND_OMEGA, z = BEND_DAMPING, lean = [...b.lean], sway = [...b.sway];
  // The speed of the fruit below: the tray's for the first, then each fruit's = the one below's + its own lean's.
  let below = (tray - b.base) / DT;
  for (let i = 0; i < n; i++) {
    const target = -lag * below;
    let v = clamp(sway[i] + (w * w * (target - lean[i]) - 2 * z * w * sway[i]) * DT, MOST_SWAY);
    let x = lean[i] + v * DT;
    if (Math.abs(x) > LINK_CAP) {
      x = Math.sign(x) * LINK_CAP;
      if (v * x > 0) v = 0;
    }
    if (target === 0 && Math.abs(x) < REST_LEAN && Math.abs(v) < REST_SWAY) { x = 0; v = 0; }
    lean[i] = x;
    sway[i] = v;
    below += v;
  }
  return { ...b, base: tray, lean: held(lean, sway), sway };
}

/** The leans, scaled back together if the top would pass LEAN_CAP; a lean still moving outward then stops. */
function held(lean: number[], sway: number[]): number[] {
  const top = lean.reduce((sum, x) => sum + x, 0);
  if (Math.abs(top) <= LEAN_CAP) return lean;
  const k = LEAN_CAP / Math.abs(top);
  for (let i = 0; i < sway.length; i++) if (sway[i] * top > 0) sway[i] = 0;
  return lean.map(x => x * k);
}

/** The top's lean from the tray: every kept piece's lean together. */
export const topLean = (b: Pick<TowerBend, 'lean'>) => b.lean.reduce((sum, x) => sum + x, 0);

/** How much of the settle is still to go, from 1 as the fruit lands to 0 once it has settled. */
export const settleLeft = (settle: TowerSettle | null, tick: number) => { const u = settleU(settle, tick); return settle && u < 1 ? 1 - smooth(u) : 0; };

/** The settle's bounce, drawing only: up to SETTLE_BOUNCE H at its middle, nothing once the settle is over. */
export const settleBounce = (b: Pick<TowerBend, 'settle'>, tick: number) => {
  const u = settleU(b.settle, tick);
  return u < 1 ? SETTLE_BOUNCE * Math.sin(Math.PI * u) : 0;
};

/**
 * The top fruit's middle from the tray's middle, on a tick, the tray at `tray`: on the fruit below with its lean, or,
 * while it settles, between there and where it landed.
 */
export function topOffset(b: TowerBend, tick: number, tray: number): number {
  const settled = topLean(b), left = settleLeft(b.settle, tick);
  return left ? settled + (b.settle!.x - tray - settled) * left : settled;
}

/** Every kept piece's middle from the tray's middle on a tick, the tray at `tray`, bottom first. */
export function pieceOffsets(b: TowerBend, tick: number, tray: number): number[] {
  let x = 0;
  const out = b.lean.map(l => (x += l));
  if (out.length) out[out.length - 1] = topOffset(b, tick, tray);
  return out;
}

/**
 * The greatest lean, toward either side, of the fruit beside the Islander's face: the first FACE_FRUIT fruit. Design note
 * order p1.01 section 6 budgets it at 0.02 H, and LINK_CAP holds it there by construction.
 */
export function faceLean(b: Pick<TowerBend, 'lean'>): number {
  let x = 0, most = 0;
  for (let i = 0; i < Math.min(FACE_FRUIT, b.lean.length); i++) most = Math.max(most, Math.abs((x += b.lean[i])));
  return most;
}

/**
 * A fruit caught on a tick, landing at `x` (from the middle of the play envelope). It becomes the top piece, straight on
 * the one below, and settles onto its middle. Past KEPT_PIECES, the lowest piece joins the straight column below; its
 * lean passes to the piece above it, so no fruit moves.
 */
export function catchPiece(b: TowerBend, x: number, tick: number): TowerBend {
  const lean = [...b.lean, 0], sway = [...b.sway, 0];
  if (lean.length > KEPT_PIECES) {
    lean[1] = clamp(lean[1] + lean[0], LINK_CAP);
    lean.shift();
    sway.shift();
  }
  return { ...b, lean, sway, settle: { at: tick, x } };
}

/**
 * Refuses a bend no round reaches: `height` fruit caught, on tick `tick`, the tray within `range` of the middle and every
 * fruit landing within `landing` of it.
 */
export function validBend(v: unknown, height: number, tick: number, range: number, landing: number): v is TowerBend {
  if (!record(v) || !keys(v, ['base', 'lean', 'sway', 'settle'])) return false;
  const n = Math.min(height, KEPT_PIECES);
  if (!real(v.base) || Math.abs(v.base) > range || !Array.isArray(v.lean) || !Array.isArray(v.sway) || v.lean.length !== n || v.sway.length !== n) return false;
  if (!v.lean.every(x => real(x) && Math.abs(x) <= LINK_CAP) || !v.sway.every(x => real(x) && Math.abs(x) <= MOST_SWAY)) return false;
  // No fruit, the top or any below it, leans past LEAN_CAP from the tray: an S-curve whose top comes back is refused too.
  let lean = 0;
  for (const x of v.lean as number[]) if (Math.abs((lean += x)) > LEAN_CAP + 1e-9) return false;
  const settle = v.settle;
  if (height === 0) return settle === null;
  return record(settle) && keys(settle, ['at', 'x']) && Number.isInteger(settle.at) && (settle.at as number) >= 0 && (settle.at as number) <= tick && real(settle.x) && Math.abs(settle.x) <= landing;
}
