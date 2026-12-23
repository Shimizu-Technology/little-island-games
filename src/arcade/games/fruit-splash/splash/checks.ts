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
import { BAND_HALF, CHAIN_TICKS, CUT_MARGIN, TICKS_PER_SECOND } from './tuning';

/** The shape the checks read: any object a toss can carry, a puffer fish included. */
export type Tossed = Pick<SplashObject, 'id' | 'launch' | 'land' | 'x0' | 'vx' | 'vy' | 'pull' | 'r'> & { readonly kind: string };
export type TossList = readonly { readonly tick: number; readonly objects: readonly Tossed[] }[];

/** A toss's objects leave within 0.3 s of each other; its fruit, as a cluster, within 0.15 s. */
export const TOSS_SPREAD_TICKS = 72;
export const CLUSTER_SPREAD_TICKS = 36;
/** A cluster's launch points lie within 0.3 H, and its highest points within 0.1 H. */
export const CLUSTER_WIDTH = 0.3;
export const CLUSTER_APEX_SPREAD = 0.1;
/** The time between tosses is never shorter than 1.8 s. */
export const MIN_TOSS_GAP_TICKS = Math.round(1.8 * TICKS_PER_SECOND);
/** A straight stroke this fast, in H/s, takes every fruit of a cluster within the big-splash window. */
export const REACH_SPEED = 0.8;
/**
 * The reach is proved with room to spare, so the engine replay of the found stroke (sampled every tick) makes the
 * same big splash: each cut circle is taken this much smaller, and the stroke has this many ticks less than 0.3 s.
 */
export const REACH_INSET = 0.005;
export const REACH_SLACK_TICKS = 8;
/** A puffer fish's cut circle stays this far from every fruit's cut circle while both are in the air. */
export const PUFFER_ROOM = 0.08;
/** No puffer fish in a round's first 10 s, and at most one in ten objects. */
export const PUFFER_FREE_TICKS = 10 * TICKS_PER_SECOND;
export const PUFFER_SHARE = 0.1;

const apexOf = (o: Pick<Tossed, 'vy' | 'pull'>) => (o.vy * o.vy) / (2 * o.pull);
const isPuffer = (o: Tossed) => o.kind === 'puffer';

/**
 * Where one straight stroke at 0.8 H/s takes `a` on tick `t0` and `b` on tick `t1`, within the big-splash window,
 * found exactly over every pair of ticks both are in the air. The stroke runs from `from`, on a's cut circle, to `to`,
 * on b's, at no more than 0.8 H/s; when the two circles meet on the same tick, `from` and `to` are both in each.
 */
export type ReachWitness = { first: Tossed; second: Tossed; t0: number; t1: number; from: { x: number; y: number }; to: { x: number; y: number } };

function witness(a: Tossed, b: Tossed): ReachWitness | null {
  const ra = a.r + CUT_MARGIN - REACH_INSET, rb = b.r + CUT_MARGIN - REACH_INSET, window = CHAIN_TICKS - REACH_SLACK_TICKS;
  for (let t0 = a.launch; t0 < a.land; t0++) {
    const p = objectAt(a, t0);
    for (let tau = 0; tau <= window; tau++) {
      const t1 = t0 + tau;
      if (t1 < b.launch) continue;
      if (t1 >= b.land) break;
      const q = objectAt(b, t1), d = Math.hypot(q.x - p.x, q.y - p.y), gap = d - ra - rb;
      if (gap > (REACH_SPEED * tau) / TICKS_PER_SECOND) continue;
      const ux = d ? (q.x - p.x) / d : 1, uy = d ? (q.y - p.y) / d : 0;
      const from = { x: p.x + ux * ra, y: p.y + uy * ra }, to = { x: q.x - ux * rb, y: q.y - uy * rb };
      // Overlapping circles on one tick: a point inside both is where the stroke passes.
      if (gap <= 0 && tau === 0) {
        const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
        return { first: a, second: b, t0, t1, from: mid, to: mid };
      }
      return { first: a, second: b, t0, t1, from, to };
    }
  }
  return null;
}

/** The earliest way one straight 0.8 H/s stroke takes both fruit within 0.3 s, either one first, or null. */
export function reachWitness(a: Tossed, b: Tossed): ReachWitness | null {
  const ab = witness(a, b), ba = witness(b, a);
  if (!ab || !ba) return ab ?? ba;
  return ab.t0 <= ba.t0 ? ab : ba;
}
export const reaches = (a: Tossed, b: Tossed) => reachWitness(a, b) !== null;

/** The least distance between two bodies in the air at once, less their radii (and `margin` each), or Infinity. */
export function room(a: Tossed, b: Tossed, margin = 0): number {
  let least = Infinity;
  for (let t = Math.max(a.launch, b.launch); t < Math.min(a.land, b.land); t++) {
    const p = objectAt(a, t), q = objectAt(b, t);
    least = Math.min(least, Math.hypot(p.x - q.x, p.y - q.y) - a.r - b.r - 2 * margin);
  }
  return least;
}

/** The checks shared by level seeds and Free Play stretches. `perMinute` is the world's objects-a-minute cap. */
export function tossProblems(tosses: TossList, { perMinute = 50 }: { perMinute?: number } = {}): string[] {
  const out: string[] = [];
  const all = tosses.flatMap(t => t.objects);
  for (const o of all) {
    for (let t = o.launch; t <= o.land; t++) {
      if (Math.abs(objectAt(o, t).x) + o.r > BAND_HALF + 1e-12) {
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
      const prevLast = Math.max(...prev.objects.map(o => o.launch));
      if (toss.tick - prevLast < MIN_TOSS_GAP_TICKS) out.push(`toss ${i} leaves under 1.8 s after the last object of the one before`);
    }
    const fruit = objs.filter(o => !isPuffer(o)), puffers = objs.filter(isPuffer);
    if (fruit.length > 1) {
      const fl = fruit.map(o => o.launch), xs = fruit.map(o => o.x0), apexes = fruit.map(apexOf);
      if (Math.max(...fl) - Math.min(...fl) > CLUSTER_SPREAD_TICKS) out.push(`toss ${i}'s fruit leave more than 0.15 s apart`);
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
    if (room(a, b) <= 0) out.push(`objects ${a.id} and ${b.id} bump`);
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
