/**
 * The toss checks every served seed passes (spec-fruit-splash: "Tosses", "The sleepy puffer fish", "Helper", "What
 * makes each world different"; design note §4, "Tosses", as amended after spec change 1). They read only the tosses,
 * never the engine, and each returns the problems it finds, so a test can show each one failing.
 *
 * Their input is variant-neutral (arc.ts): each object carries its apex code and base size, and the checks build the
 * Helper-off and Helper-on arcs themselves. One toss is always wholly one variant; Helper's brings no puffer fish.
 *
 * - `tossProblems` holds the checks a level seed and a Free Play stretch share: the band and same-toss no-bump in
 *   both variants; the spacing, the spread and the neighbours on the Helper-off schedule (Helper never moves a toss);
 *   the clusters, the sizes by toss and the cluster reach; the puffer fish in each toss and their clearance from every
 *   other object in the air; at most two tosses in the air at once; and the objects-a-minute cap.
 * - `roundPufferProblems` holds the puffer rules that belong to a whole round: none in its first 10 s, and at most
 *   one in ten objects.
 *
 * Fruit from back-to-back tosses may cross (spec change 1): only a puffer fish keeps clear of everything.
 */
import { tossFlown, objectAt, type PlannedObject, type SplashObject } from './arc';
import { distance, segmentHits } from './cut';
import { BAND_HALF, CHAIN_TICKS, CLUSTER_TICKS, CUT_MARGIN, REST_DISTANCE, THREE_FRUIT_SIZE, THREE_FRUIT_WIDTH, TICKS_PER_SECOND } from './tuning';

/** One object as it flies in one variant, a puffer fish included. */
export type Tossed = Pick<SplashObject, 'id' | 'launch' | 'land' | 'x0' | 'vx' | 'vy' | 'pull' | 'r'> & { readonly kind: string };
/** The checks' input: planned tosses, before Helper fixes how they fly. */
export type TossList = readonly { readonly tick: number; readonly objects: readonly PlannedObject<string>[] }[];

/** A toss's objects leave within 0.3 s of each other; its fruit, as a cluster, within 0.15 s (`CLUSTER_TICKS`). */
export const TOSS_SPREAD_TICKS = 72;
/** A cluster's launch points lie within 0.3 H (0.45 H for three fruit), and its highest points within 0.1 H. */
export const CLUSTER_WIDTH = 0.3;
export const CLUSTER_APEX_SPREAD = 0.1;
/** The time between tosses, from one toss's tick to the next, is never shorter than 1.8 s. */
export const MIN_TOSS_GAP_TICKS = Math.round(1.8 * TICKS_PER_SECOND);
/** A straight stroke this fast, in H/s, takes every fruit of a cluster, each within the big-splash window of the one before. */
export const REACH_SPEED = 0.8;
/** The stroke's finger touches down this many ticks (0.125 s) before it reaches its first fruit. */
export const LEAD_TICKS = 30;
/** The longest stroke strokeCuts follows, touchdown to last landing: an hour, far past any round. */
const STROKE_MOST = TICKS_PER_SECOND * 60 * 60;
/** Start ticks tried: every third tick, from the first fruit's highest point outward, where the circles' gap can close in time; at most this many. */
const STARTS = 16, START_STEP = 3;
/** Directions tried either side of the line toward a later fruit, every 5°, and places across the first fruit. */
const TURNS = 12, ACROSS = [-0.9, -0.75, -0.6, -0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9];
/** A puffer fish's cut circle stays this far from every other object's cut circle while both are in the air. */
export const PUFFER_ROOM = 0.08;
/** No puffer fish in a round's first 10 s, and at most one in ten objects. */
export const PUFFER_FREE_TICKS = 10 * TICKS_PER_SECOND;
export const PUFFER_SHARE = 0.1;

const apexOf = (o: Pick<Tossed, 'vy' | 'pull'>) => (o.vy * o.vy) / (2 * o.pull);
const isPuffer = (o: { readonly kind: string }) => o.kind === 'puffer';
const withHelper = (helper: boolean) => (helper ? ' with Helper' : '');

/**
 * One straight stroke at a steady 0.8 H/s that takes every fruit of `order`, each within the big-splash window of the
 * one before: the finger is at `from` on tick `t0` and moves by `step` each tick. It touches down `LEAD_TICKS` before
 * `t0`, and the cuts (`cuts[i]` for `order[i]`) are worked out exactly as the engine makes them from a sample every
 * tick (see `strokeCuts`).
 */
export type ReachWitness = { order: readonly Tossed[]; t0: number; from: { x: number; y: number }; step: { x: number; y: number }; cuts: number[] };

/** Where the stroke's finger is on `tick`. */
export const strokeAt = (w: Pick<ReachWitness, 't0' | 'from' | 'step'>, tick: number) => ({ x: w.from.x + w.step.x * (tick - w.t0), y: w.from.y + w.step.y * (tick - w.t0) });

/**
 * The ticks a stroke first cuts each of `objs` (-1 for one it misses), as the engine cuts them: the finger touches
 * down `LEAD_TICKS` before `t0`, starts cutting once 0.02 H from there along a first segment from the touchdown, then
 * cuts along each tick's segment against each fruit's circle plus 0.02 H where it is on that tick, while it is in the
 * air. It stops once the window after its latest cut has passed, as the chain would close.
 */
export function strokeCuts(w: Pick<ReachWitness, 't0' | 'from' | 'step'>, objs: readonly Tossed[], until: number): number[] {
  const cuts = objs.map(() => -1);
  if (!objs.length) return cuts;
  // Nothing is cut once every fruit has landed: the stroke is followed no further than that (or `until`, if sooner).
  let lastLand = -Infinity, firstLaunch = Infinity;
  for (const o of objs) { lastLand = Math.max(lastLand, o.land); firstLaunch = Math.min(firstLaunch, o.launch); }
  const end = Math.min(until, lastLand);
  // A stroke that is no stroke (a tick, an end or a step that is not a safe finite number) cuts nothing.
  const safe = (n: number) => Number.isFinite(n) && Math.abs(n) <= Number.MAX_SAFE_INTEGER;
  if (!safe(w.t0) || !safe(end) || !safe(firstLaunch) || ![w.step.x, w.step.y, w.from.x, w.from.y].every(Number.isFinite)) return cuts;
  const start = w.t0 - LEAD_TICKS, down = strokeAt(w, start), span = end - start;
  // So both walks below take at most `span` (at most an hour of) ticks, each tick adding a whole 1 to a safe integer-sized
  // number; a stroke longer than that is not one any round makes.
  if (!(span <= STROKE_MOST)) return cuts;
  // The first sample 0.02 H from the touchdown, measured as the engine measures it, never past `end`.
  let gate = start + 1;
  for (let k = 0; k < span && gate <= end && distance(strokeAt(w, gate), down) < REST_DISTANCE; k++) gate++;
  if (gate > end) return cuts;
  // Before the first launch nothing can be cut: start there on the same tick grid, from where the stroke was the tick
  // before (each point is worked out from the stroke, not added up, so this is the same as walking there). So the walk
  // is at most the fruit's time in the air.
  let t = gate < firstLaunch ? gate + Math.ceil(firstLaunch - gate) : gate;
  let prev = t === gate ? down : strokeAt(w, t - 1), latest = -1, left = objs.length;
  for (let k = 0; k <= span && t <= end && left; k++, t++) {
    if (latest >= 0 && t > latest + CHAIN_TICKS) break;
    const here = strokeAt(w, t);
    objs.forEach((o, i) => {
      if (cuts[i] >= 0 || t < o.launch || t >= o.land) return;
      if (segmentHits(prev, here, objectAt(o, t), o.r + CUT_MARGIN) !== null) {
        cuts[i] = t;
        latest = t;
        left--;
      }
    });
    prev = here;
  }
  return cuts;
}

/** Whether every cut landed and each, taken in order, comes within the big-splash window of the one before. */
function chained(cuts: readonly number[]): boolean {
  if (cuts.some(c => c < 0)) return false;
  const sorted = [...cuts].sort((a, b) => a - b);
  return sorted.every((c, i) => !i || c - sorted[i - 1] <= CHAIN_TICKS);
}

function witness(order: readonly Tossed[]): ReachWitness | null {
  const a = order[0], ra = a.r + CUT_MARGIN, speed = REACH_SPEED / TICKS_PER_SECOND, window = CHAIN_TICKS * (order.length - 1);
  // Start ticks from the first fruit's highest point outward, where the fruit hang slowest beside each other.
  const top = a.launch + Math.round((a.vy / a.pull) * TICKS_PER_SECOND), starts: number[] = [];
  for (let k = 0; top - k >= a.launch || top + k < a.land; k += START_STEP) {
    if (top + k < a.land) starts.push(top + k);
    if (k && top - k >= a.launch) starts.push(top - k);
  }
  let tried = 0;
  for (const t0 of starts) {
    if (tried >= STARTS) break;
    const p = objectAt(a, t0);
    // Each later fruit's place once the circles' gap can close at 0.8 H/s: only then can any stroke from here take it.
    const toward: number[] = [];
    for (const b of order.slice(1)) {
      const rb = b.r + CUT_MARGIN;
      for (let tau = 0; tau <= window; tau++) {
        const t1 = t0 + tau;
        if (t1 < b.launch) continue;
        if (t1 >= b.land) break;
        const q = objectAt(b, t1);
        if (Math.hypot(q.x - p.x, q.y - p.y) - ra - rb <= speed * tau) {
          toward.push(Math.atan2(q.y - p.y, q.x - p.x));
          break;
        }
      }
    }
    if (toward.length < order.length - 1) continue;
    tried++;
    for (const aim of toward.slice(0, order.length === 2 ? 1 : 2)) for (let k = 0; k <= 2 * TURNS; k++) {
      const turn = aim + (((k % 2 ? 1 : -1) * Math.ceil(k / 2) * 5) * Math.PI) / 180;
      const ux = Math.cos(turn), uy = Math.sin(turn);
      for (const h of ACROSS) {
        // The line crosses the first fruit's circle `h` of its radius off centre; the finger enters it on tick t0.
        const back = Math.sqrt(1 - h * h) * ra, from = { x: p.x - uy * h * ra - ux * back, y: p.y + ux * h * ra - uy * back };
        const stroke = { t0, from, step: { x: ux * speed, y: uy * speed } };
        const cuts = strokeCuts(stroke, order, t0 + window + 8);
        if (chained(cuts)) return { order, ...stroke, cuts };
      }
    }
  }
  return null;
}

const orders = (fruit: readonly Tossed[]): Tossed[][] => fruit.length <= 1 ? [[...fruit]] : fruit.flatMap((f, i) => orders(fruit.filter((_, j) => j !== i)).map(rest => [f, ...rest]));

/**
 * The earliest straight 0.8 H/s stroke found that takes every one of `fruit` (two or three), each within 0.3 s of the
 * one before, in any order, or null. Start ticks are searched around the first fruit's highest point and directions
 * every 5° around the line toward each later fruit.
 */
export function reachWitness(fruit: readonly Tossed[]): ReachWitness | null {
  for (const order of orders(fruit)) {
    const w = witness(order);
    if (w) return w;
  }
  return null;
}
export const reaches = (fruit: readonly Tossed[]) => reachWitness(fruit) !== null;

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
 * The checks shared by level seeds and Free Play stretches, over the whole ordered list, so the cross-toss checks see
 * every toss in the air together. `perMinute` is the objects-a-minute cap: 50 for World 1, 60 for Free Play.
 */
export function tossProblems(tosses: TossList, { perMinute = 50 }: { perMinute?: number } = {}): string[] {
  const out: string[] = [];
  const all = tosses.flatMap(t => t.objects);
  // How each toss flies in each variant: [Helper off, Helper on].
  const flights = [false, true].map(helper => tosses.map((t, i) => tossFlown(t.objects, helper, i)));
  flights.forEach((list, v) => {
    for (const o of list.flat()) {
      for (let t = o.launch; t <= o.land; t++) {
        if (Math.abs(objectAt(o, t).x) + o.r > BAND_HALF + 1e-12) {
          out.push(`object ${o.id} leaves the band on tick ${t}${withHelper(!!v)}`);
          break;
        }
      }
    }
  });
  tosses.forEach((toss, i) => {
    const objs = toss.objects, launches = objs.map(o => o.launch);
    if (objs.length < 1 || objs.length > 3) out.push(`toss ${i} has ${objs.length} objects`);
    if (!objs.length) return;
    // The schedule is Helper-off's: Helper's leaving out a puffer fish never moves a toss's tick.
    if (Math.min(...launches) !== toss.tick) out.push(`toss ${i} does not leave on its own tick`);
    if (Math.max(...launches) - Math.min(...launches) > TOSS_SPREAD_TICKS) out.push(`toss ${i}'s objects leave more than 0.3 s apart`);
    if (i > 0 && toss.tick - tosses[i - 1].tick < MIN_TOSS_GAP_TICKS) out.push(`toss ${i} leaves under 1.8 s after the one before`);
    const fruit = objs.filter(o => !isPuffer(o)), puffers = objs.filter(isPuffer);
    // A toss of more than three is refused above; its cluster is never searched (the reach search tries every order).
    if (fruit.length > 1 && objs.length <= 3) {
      const fl = fruit.map(o => o.launch), xs = fruit.map(o => o.x0), width = fruit.length === 3 ? THREE_FRUIT_WIDTH : CLUSTER_WIDTH;
      if (Math.max(...fl) - Math.min(...fl) > CLUSTER_TICKS) out.push(`toss ${i}'s fruit leave more than 0.15 s apart`);
      if (Math.max(...xs) - Math.min(...xs) > width + 1e-12) out.push(`toss ${i}'s fruit leave from points more than ${width} H apart`);
      flights.forEach((list, v) => {
        const flying = list[i].filter(o => !isPuffer(o)), apexes = flying.map(apexOf);
        if (Math.max(...apexes) - Math.min(...apexes) > CLUSTER_APEX_SPREAD + 1e-12) out.push(`toss ${i}'s highest points are more than 0.1 H apart${withHelper(!!v)}`);
        if (!reaches(flying)) out.push(`toss ${i}: no straight 0.8 H/s stroke takes every fruit, each within 0.3 s of the one before${withHelper(!!v)}`);
      });
    }
    // Sizes by toss, measured without Helper (its fruit are 10% more on the same plan).
    if (fruit.length === 3 && fruit.some(o => 2 * o.r > THREE_FRUIT_SIZE + 1e-12)) out.push(`toss ${i} has three fruit, one over 0.235 H across`);
    else if (fruit.some(o => 2 * o.r > THREE_FRUIT_SIZE + 1e-12) && puffers.length) out.push(`toss ${i} has a fruit over 0.235 H across beside a puffer fish`);
    if (puffers.length > 1) out.push(`toss ${i} has more than one puffer fish`);
    if (puffers.length && !fruit.length) out.push(`toss ${i} has a puffer fish alone`);
    // A toss of three fruit is never next to a toss with a puffer fish, in either order.
    const hasPuffer = (k: number) => k >= 0 && k < tosses.length && tosses[k].objects.some(isPuffer);
    if (fruit.length === 3 && (hasPuffer(i - 1) || hasPuffer(i + 1))) out.push(`toss ${i} has three fruit next to a toss with a puffer fish`);
    // At most two tosses have whole objects above the water at once, whichever variant each flies.
    const down = Math.max(...flights.flatMap(list => list[i].map(o => o.land)));
    if (i + 2 < tosses.length && tosses[i + 2].tick < down) out.push(`toss ${i} is still in the air when toss ${i + 2} leaves`);
  });
  // The same toss never bumps, in either variant: its bodies never touch over their whole arcs.
  flights.forEach((list, v) => list.forEach(objs => {
    for (let a = 0; a < objs.length; a++) for (let b = a + 1; b < objs.length; b++) {
      if (room(objs[a], objs[b]) <= 0) out.push(`objects ${objs[a].id} and ${objs[b].id} bump${withHelper(!!v)}`);
    }
  }));
  // A puffer fish keeps 0.08 H between its cut circle and every other object's, from its own toss or any other: one
  // toss is wholly one variant, so mixed pairs come only from different tosses.
  const flying = flights.flatMap((list, v) => list.flatMap((objs, toss) => objs.map(o => ({ o, toss, helper: !!v }))));
  const near = new Set<string>();
  for (let a = 0; a < flying.length; a++) for (let b = a + 1; b < flying.length; b++) {
    const x = flying[a], y = flying[b];
    if (x.o.id === y.o.id || (!isPuffer(x.o) && !isPuffer(y.o)) || (x.toss === y.toss && x.helper !== y.helper)) continue;
    if (y.o.launch >= x.o.land || x.o.launch >= y.o.land) continue;
    const [p, q] = isPuffer(x.o) ? [x, y] : [y, x], key = `${p.o.id} ${q.o.id}`;
    if (near.has(key) || room(p.o, q.o, CUT_MARGIN) >= PUFFER_ROOM) continue;
    near.add(key);
    const variants = p.helper === q.helper ? withHelper(p.helper) : q.helper ? ' (that one with Helper)' : '';
    out.push(`puffer fish ${p.o.id} passes under 0.08 H from ${isPuffer(q.o) ? 'puffer fish' : 'fruit'} ${q.o.id}${variants}`);
  }
  if (tosses.length > 1) {
    const perToss = all.length / tosses.length, gap = (tosses[tosses.length - 1].tick - tosses[0].tick) / (tosses.length - 1) / TICKS_PER_SECOND;
    if ((perToss / gap) * 60 > perMinute + 1e-9) out.push(`${Number(((perToss / gap) * 60).toFixed(2))} objects a minute, over ${perMinute}`);
  }
  return out;
}

/** The puffer rules for a whole round: none in its first 10 s, and at most one in ten objects (Helper-off's plan). */
export function roundPufferProblems(tosses: TossList): string[] {
  const out: string[] = [];
  const all = tosses.flatMap(t => t.objects), puffers = all.filter(isPuffer);
  for (const p of puffers) if (p.launch < PUFFER_FREE_TICKS) out.push(`puffer fish ${p.id} in the round's first 10 s`);
  if (puffers.length > PUFFER_SHARE * all.length + 1e-9) out.push(`${puffers.length} puffer fish in ${all.length} objects`);
  return out;
}
