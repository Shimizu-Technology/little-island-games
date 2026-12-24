/**
 * The toss checks every served seed passes (spec-fruit-splash: "Tosses", "The sleepy puffer fish", "What makes each
 * world different"; design note §4, "Tosses"). They read only the tosses, never the engine, and each returns the
 * problems it finds, so a test can show each one failing.
 *
 * - `tossProblems` holds the checks a level seed and a Free Play stretch share: the band, the spacing, the clusters,
 *   the cluster reach, no bumps, the puffer fish in each toss and the objects-a-minute cap.
 * - `roundPufferProblems` holds the puffer rules that belong to a whole round: none in its first 10 s, and at most
 *   one in ten objects.
 *
 * World 1 has no puffer fish, so its rounds pass the puffer checks trivially; the checks still run on every seed.
 */
import { objectAt, type SplashObject } from './arc';
import { distance, segmentHits } from './cut';
import { BAND_HALF, CHAIN_TICKS, CLUSTER_TICKS, CUT_MARGIN, REST_DISTANCE, TICKS_PER_SECOND } from './tuning';

/** The shape the checks read: any object a toss can carry, a puffer fish included. */
export type Tossed = Pick<SplashObject, 'id' | 'launch' | 'land' | 'x0' | 'vx' | 'vy' | 'pull' | 'r'> & { readonly kind: string };
export type TossList = readonly { readonly tick: number; readonly objects: readonly Tossed[] }[];

/** A toss's objects leave within 0.3 s of each other; its fruit, as a cluster, within 0.15 s (`CLUSTER_TICKS`). */
export const TOSS_SPREAD_TICKS = 72;
/** A cluster's launch points lie within 0.3 H, and its highest points within 0.1 H. */
export const CLUSTER_WIDTH = 0.3;
export const CLUSTER_APEX_SPREAD = 0.1;
/** The time between tosses, from one toss's tick to the next, is never shorter than 1.8 s. */
export const MIN_TOSS_GAP_TICKS = Math.round(1.8 * TICKS_PER_SECOND);
/** A straight stroke this fast, in H/s, takes every fruit of a cluster within the big-splash window. */
export const REACH_SPEED = 0.8;
/** The stroke's finger touches down this many ticks (0.125 s) before it reaches its first fruit. */
export const LEAD_TICKS = 30;
/** Start ticks tried: every third tick, from the first fruit's highest point outward, where the circles' gap can close in time; at most this many. */
const STARTS = 16, START_STEP = 3;
/** Directions tried either side of the line between the two fruit, every 5°, and places across the first fruit. */
const TURNS = 12, ACROSS = [-0.9, -0.75, -0.6, -0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9];
/** A puffer fish's cut circle stays this far from every fruit's cut circle while both are in the air. */
export const PUFFER_ROOM = 0.08;
/** No puffer fish in a round's first 10 s, and at most one in ten objects. */
export const PUFFER_FREE_TICKS = 10 * TICKS_PER_SECOND;
export const PUFFER_SHARE = 0.1;

const apexOf = (o: Pick<Tossed, 'vy' | 'pull'>) => (o.vy * o.vy) / (2 * o.pull);
const isPuffer = (o: Tossed) => o.kind === 'puffer';

/**
 * One straight stroke at a steady 0.8 H/s that takes `first` and `second` within the big-splash window: the finger is
 * at `from` on tick `t0` and moves by `step` each tick. It touches down `LEAD_TICKS` before `t0`, and the cuts are
 * worked out exactly as the engine makes them from a sample every tick (see `strokeCuts`).
 */
export type ReachWitness = { first: Tossed; second: Tossed; t0: number; from: { x: number; y: number }; step: { x: number; y: number }; cuts: [number, number] };

/** Where the stroke's finger is on `tick`. */
export const strokeAt = (w: Pick<ReachWitness, 't0' | 'from' | 'step'>, tick: number) => ({ x: w.from.x + w.step.x * (tick - w.t0), y: w.from.y + w.step.y * (tick - w.t0) });

/**
 * The ticks a stroke first cuts `a` and `b`, as the engine cuts them: the finger touches down `LEAD_TICKS` before
 * `t0`, starts cutting once 0.02 H from there along a first segment from the touchdown, then cuts along each tick's
 * segment against each fruit's circle plus 0.02 H where it is on that tick, while it is in the air.
 */
export function strokeCuts(w: Pick<ReachWitness, 't0' | 'from' | 'step'>, a: Tossed, b: Tossed, until: number): [number, number] {
  const start = w.t0 - LEAD_TICKS, down = strokeAt(w, start);
  // The first sample 0.02 H from the touchdown, measured as the engine measures it.
  let gate = start + 1;
  while (distance(strokeAt(w, gate), down) < REST_DISTANCE) gate++;
  const cuts: [number, number] = [-1, -1];
  let prev = down;
  for (let t = gate; t <= until && (cuts[0] < 0 || cuts[1] < 0); t++) {
    // Past the window after one cut, the other can no longer join it.
    if ((cuts[0] >= 0 && t > cuts[0] + CHAIN_TICKS) || (cuts[1] >= 0 && t > cuts[1] + CHAIN_TICKS)) break;
    const here = strokeAt(w, t);
    [a, b].forEach((o, i) => {
      if (cuts[i] >= 0 || t < o.launch || t >= o.land) return;
      if (segmentHits(prev, here, objectAt(o, t), o.r + CUT_MARGIN) !== null) cuts[i] = t;
    });
    prev = here;
  }
  return cuts;
}

function witness(a: Tossed, b: Tossed): ReachWitness | null {
  const ra = a.r + CUT_MARGIN, rb = b.r + CUT_MARGIN, speed = REACH_SPEED / TICKS_PER_SECOND;
  // Start ticks from the first fruit's highest point outward, where the two hang slowest beside each other.
  const top = a.launch + Math.round((a.vy / a.pull) * TICKS_PER_SECOND), starts: number[] = [];
  for (let k = 0; top - k >= a.launch || top + k < a.land; k += START_STEP) {
    if (top + k < a.land) starts.push(top + k);
    if (k && top - k >= a.launch) starts.push(top - k);
  }
  let tried = 0;
  for (const t0 of starts) {
    if (tried >= STARTS) break;
    const p = objectAt(a, t0);
    // The circles' gap closes within 0.3 s at 0.8 H/s: only then can any stroke from here take both.
    let near: { x: number; y: number } | null = null;
    for (let tau = 0; tau <= CHAIN_TICKS && !near; tau++) {
      const t1 = t0 + tau;
      if (t1 < b.launch) continue;
      if (t1 >= b.land) break;
      const q = objectAt(b, t1);
      if (Math.hypot(q.x - p.x, q.y - p.y) - ra - rb <= speed * tau) near = q;
    }
    if (!near) continue;
    tried++;
    const toward = Math.atan2(near.y - p.y, near.x - p.x);
    for (let k = 0; k <= 2 * TURNS; k++) {
      const turn = toward + (((k % 2 ? 1 : -1) * Math.ceil(k / 2) * 5) * Math.PI) / 180;
      const ux = Math.cos(turn), uy = Math.sin(turn);
      for (const h of ACROSS) {
        // The line crosses the first fruit's circle `h` of its radius off centre; the finger enters it on tick t0.
        const back = Math.sqrt(1 - h * h) * ra, from = { x: p.x - uy * h * ra - ux * back, y: p.y + ux * h * ra - uy * back };
        const stroke = { t0, from, step: { x: ux * speed, y: uy * speed } };
        const cuts = strokeCuts(stroke, a, b, t0 + CHAIN_TICKS + 8);
        if (cuts[0] >= 0 && cuts[1] >= 0 && Math.abs(cuts[1] - cuts[0]) <= CHAIN_TICKS) return { first: a, second: b, ...stroke, cuts };
      }
    }
  }
  return null;
}

/** The earliest straight 0.8 H/s stroke found that takes both fruit within 0.3 s, either one first, or null. */
export function reachWitness(a: Tossed, b: Tossed): ReachWitness | null {
  return witness(a, b) ?? witness(b, a);
}
export const reaches = (a: Tossed, b: Tossed) => reachWitness(a, b) !== null;

/**
 * The least distance between two bodies in the air at once, less their radii grown `size` times (and `margin` each),
 * or Infinity.
 */
export function room(a: Tossed, b: Tossed, margin = 0, size = 1): number {
  let least = Infinity;
  for (let t = Math.max(a.launch, b.launch); t < Math.min(a.land, b.land); t++) {
    const p = objectAt(a, t), q = objectAt(b, t);
    least = Math.min(least, Math.hypot(p.x - q.x, p.y - q.y) - size * (a.r + b.r) - 2 * margin);
  }
  return least;
}

/**
 * The checks shared by level seeds and Free Play stretches. `perMinute` is the world's objects-a-minute cap; `size`
 * grows every body for the band and bump checks, so the same tosses can be checked at Helper's sizes.
 */
export function tossProblems(tosses: TossList, { perMinute = 50, size = 1 }: { perMinute?: number; size?: number } = {}): string[] {
  const out: string[] = [];
  const all = tosses.flatMap(t => t.objects);
  for (const o of all) {
    for (let t = o.launch; t <= o.land; t++) {
      if (Math.abs(objectAt(o, t).x) + size * o.r > BAND_HALF + 1e-12) {
        out.push(`object ${o.id} leaves the band on tick ${t}`);
        break;
      }
    }
  }
  tosses.forEach((toss, i) => {
    const objs = toss.objects, launches = objs.map(o => o.launch);
    if (objs.length < 1 || objs.length > 3) out.push(`toss ${i} has ${objs.length} objects`);
    if (!objs.length) return;
    if (Math.min(...launches) !== toss.tick) out.push(`toss ${i} does not leave on its own tick`);
    if (Math.max(...launches) - Math.min(...launches) > TOSS_SPREAD_TICKS) out.push(`toss ${i}'s objects leave more than 0.3 s apart`);
    if (i > 0) {
      const prev = tosses[i - 1];
      if (toss.tick - prev.tick < MIN_TOSS_GAP_TICKS) out.push(`toss ${i} leaves under 1.8 s after the one before`);
    }
    const fruit = objs.filter(o => !isPuffer(o)), puffers = objs.filter(isPuffer);
    if (fruit.length > 1) {
      const fl = fruit.map(o => o.launch), xs = fruit.map(o => o.x0), apexes = fruit.map(apexOf);
      if (Math.max(...fl) - Math.min(...fl) > CLUSTER_TICKS) out.push(`toss ${i}'s fruit leave more than 0.15 s apart`);
      if (Math.max(...xs) - Math.min(...xs) > CLUSTER_WIDTH + 1e-12) out.push(`toss ${i}'s fruit leave from points more than 0.3 H apart`);
      if (Math.max(...apexes) - Math.min(...apexes) > CLUSTER_APEX_SPREAD + 1e-12) out.push(`toss ${i}'s highest points are more than 0.1 H apart`);
      if (fruit.length === 2) {
        if (!reaches(fruit[0], fruit[1])) out.push(`toss ${i}: no straight 0.8 H/s stroke takes both fruit within 0.3 s`);
      } else out.push(`toss ${i}: a three-fruit cluster's reach is not checked yet`);
    }
    if (puffers.length > 1) out.push(`toss ${i} has more than one puffer fish`);
    if (puffers.length && !fruit.length) out.push(`toss ${i} has a puffer fish alone`);
  });
  // No two bodies in the air at once ever bump; a puffer fish keeps its room from every fruit in the air with it.
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], b = all[j];
    if (b.launch >= a.land || a.launch >= b.land) continue;
    if (room(a, b, 0, size) <= 0) out.push(`objects ${a.id} and ${b.id} bump`);
    if (isPuffer(a) !== isPuffer(b) && room(a, b, CUT_MARGIN) < PUFFER_ROOM) out.push(`puffer fish ${isPuffer(a) ? a.id : b.id} passes under 0.08 H from fruit ${isPuffer(a) ? b.id : a.id}`);
  }
  if (tosses.length > 1) {
    const perToss = all.length / tosses.length, gap = (tosses[tosses.length - 1].tick - tosses[0].tick) / (tosses.length - 1) / TICKS_PER_SECOND;
    if ((perToss / gap) * 60 > perMinute + 1e-9) out.push(`${Number(((perToss / gap) * 60).toFixed(2))} objects a minute, over ${perMinute}`);
  }
  return out;
}

/** The puffer rules for a whole round: none in its first 10 s, and at most one in ten objects. */
export function roundPufferProblems(tosses: TossList): string[] {
  const out: string[] = [];
  const all = tosses.flatMap(t => t.objects), puffers = all.filter(isPuffer);
  for (const p of puffers) if (p.launch < PUFFER_FREE_TICKS) out.push(`puffer fish ${p.id} in the round's first 10 s`);
  if (puffers.length > PUFFER_SHARE * all.length + 1e-9) out.push(`${puffers.length} puffer fish in ${all.length} objects`);
  return out;
}
