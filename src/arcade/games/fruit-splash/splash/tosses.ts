/**
 * World 1's tosses (spec-fruit-splash: "Tosses"; design note §4). A toss is one or two fruit here (World 1 has no
 * puffer fish). Each fruit is a plain arc inside the band. A toss's fruit fly as a cluster: they leave within 0.15 s
 * of each other, from launch points within 0.3 H, their highest points within 0.1 H, side by side with the same
 * sideways speed so they never bump, close enough that one unhurried stroke takes them all.
 *
 * A level's round is planned whole from its seed (`roundPlan`), so its tosses never depend on what a child cuts, and
 * the engine and the checks read the same plan:
 *
 * 1. which tosses carry two fruit: exactly the recipe's number, spread at random, and never two in a row where one
 *    toss's fruit can still be falling when the next leaves;
 * 2. each toss's sizes, highest points, sideways speed and launch offsets, a pair redrawn until one 0.8 H/s stroke
 *    reaches both;
 * 3. where each toss sits: inside the band, never within bumping distance of a fruit still in the air from the toss
 *    before, and leaving the next toss somewhere to go.
 *
 * Free Play draws one plain fruit at a time at W1-1's pace until its proved stretches arrive (splash p1.12). Helper's
 * higher, slower fruit arrive in splash p1.10.
 */
import { nextRandom } from '../../../types';
import { landTick, launchSpeed, objectAt, type SplashObject } from './arc';
import { reaches, room } from './checks';
import { roundTosses, type SplashLevel, type TossRecipe } from './levels';
import { APEX, BAND_HALF, FIRST_TOSS_TICKS, PULL, SIDEWAYS, SIZE, TICKS_PER_SECOND } from './tuning';

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** How many island fruit the views can draw. */
export const FRUIT_LOOKS = 4;
/** A toss's fruit leave within 0.15 s of each other. */
export const CLUSTER_TICKS = 36;
/** A pair's highest points are drawn this close, inside the spec's 0.1 H. */
const CLUSTER_APEX = 0.09;
/** The room between a pair's bodies, side by side: never touching, close enough to take in one stroke. */
const PAIR_GAP: readonly [number, number] = [0.01, 0.04];
/** The least room between any two bodies in the air, in H: they never bump. */
export const BUMP_CLEAR = 0.005;
/** Redraws of one toss before giving up on it; no served seed comes close. */
const REDRAWS = 16;
/** Places tried for a toss so the next one still fits. */
const PLACES = 24;
/** The longest a fruit is in the air, in ticks, at the highest point the table allows. */
export const LONGEST_AIR = Math.ceil(((2 * launchSpeed(APEX[1], PULL)) / PULL) * TICKS_PER_SECOND);

/** One toss: when it leaves, and its objects in launch order. */
export type Toss = { readonly tick: number; readonly objects: readonly SplashObject[] };

/** A toss drawn but not yet placed: every fruit's arc with the toss sitting at x = 0, and where it may sit. */
type Shape = { readonly at0: readonly SplashObject[]; readonly lo: number; readonly hi: number; readonly pick: number };

/** The toss moved sideways to `x`. */
const placed = (s: Shape, x: number): SplashObject[] => s.at0.map(o => ({ ...o, x0: o.x0 + x }));

/** Draws one toss of `count` fruit leaving at `tick`, ids from `firstId`; null when it cannot fit the band. */
function drawShape(rng: number, firstId: number, tick: number, count: 1 | 2): { rng: number; shape: Shape | null } {
  let u: number, side: number, gap: number, pick: number;
  [rng, u] = nextRandom(rng);
  const vx = lerp(-SIDEWAYS, SIDEWAYS, u);
  let apexLo: number = APEX[0], apexHi: number = APEX[1];
  const at0: SplashObject[] = [];
  let across = 0;
  for (let i = 0; i < count; i++) {
    let a: number, b: number, k: number, d: number;
    [rng, a] = nextRandom(rng);
    [rng, b] = nextRandom(rng);
    [rng, k] = nextRandom(rng);
    [rng, d] = nextRandom(rng);
    const apex = lerp(apexLo, apexHi, b);
    if (i === 0) {
      apexLo = Math.max(APEX[0], apex - CLUSTER_APEX);
      apexHi = Math.min(APEX[1], apex + CLUSTER_APEX);
    }
    const r = lerp(SIZE[0], SIZE[1], a) / 2, vy = launchSpeed(apex, PULL), offset = i === 0 ? 0 : Math.round(d * CLUSTER_TICKS), launch = tick + offset;
    if (i === 1) {
      [rng, side] = nextRandom(rng);
      [rng, gap] = nextRandom(rng);
      across = (side < 0.5 ? -1 : 1) * (at0[0].r + r + lerp(PAIR_GAP[0], PAIR_GAP[1], gap));
    }
    // Side by side: the second fruit is `across` from the first on every tick, so its launch point allows for the
    // drift it missed by leaving later.
    at0.push({ id: firstId + i, kind: 'fruit', look: Math.min(FRUIT_LOOKS - 1, Math.floor(k * FRUIT_LOOKS)), launch, land: landTick(launch, vy, PULL), x0: across + (vx * offset) / TICKS_PER_SECOND, vx, vy, pull: PULL, r });
  }
  [rng, pick] = nextRandom(rng);
  // Every body inside the band over its whole flight, its landing tick included.
  let lo = -Infinity, hi = Infinity;
  for (const o of at0) {
    const start = o.x0, end = o.x0 + (o.vx * (o.land - o.launch)) / TICKS_PER_SECOND;
    lo = Math.max(lo, -BAND_HALF + o.r - Math.min(start, end));
    hi = Math.min(hi, BAND_HALF - o.r - Math.max(start, end));
  }
  return { rng, shape: lo <= hi ? { at0, lo, hi, pick } : null };
}

/**
 * The stretches of places in [lo, hi] where the shape keeps every body at least `BUMP_CLEAR` from every body of
 * `before` on every tick they share. Each such pair of bodies on each tick rules out one stretch: where their centres
 * would be closer than their radii and the clearance.
 */
function freeAt(s: Shape, before: readonly SplashObject[]): [number, number][] {
  const out: [number, number][] = [];
  for (const o of s.at0) for (const p of before) {
    const reach = o.r + p.r + BUMP_CLEAR;
    for (let t = Math.max(o.launch, p.launch); t < Math.min(o.land, p.land); t++) {
      const a = objectAt(o, t), b = objectAt(p, t), dy = a.y - b.y;
      if (Math.abs(dy) >= reach) continue;
      const w = Math.sqrt(reach * reach - dy * dy), c = b.x - a.x;
      out.push([c - w, c + w]);
    }
  }
  out.sort((a, b) => a[0] - b[0]);
  const free: [number, number][] = [];
  let from = s.lo;
  for (const [a, b] of out) {
    if (a > from) free.push([from, Math.min(a, s.hi)]);
    from = Math.max(from, b);
    if (from >= s.hi) break;
  }
  if (from <= s.hi) free.push([from, s.hi]);
  // A hair inside each edge, so the place chosen clears the rounding of the arcs.
  return free.map(([a, b]): [number, number] => [a + 1e-6, b - 1e-6]).filter(([a, b]) => b >= a);
}

/** Places to try in the free stretches: the drawn share of them first, then the rest spread evenly, nearest first. */
function places(free: readonly [number, number][], share: number): number[] {
  const total = free.reduce((sum, [a, b]) => sum + (b - a), 0);
  const at = (u: number) => {
    let left = u * total;
    for (const [a, b] of free) {
      if (left <= b - a) return a + left;
      left -= b - a;
    }
    return free[free.length - 1][1];
  };
  const shares = [share, ...Array.from({ length: PLACES - 1 }, (_, k) => (k + 0.5) / (PLACES - 1))];
  return shares.sort((a, b) => Math.abs(a - share) - Math.abs(b - share)).map(at);
}

const clear = (objects: readonly SplashObject[], before: readonly SplashObject[]) => objects.every(o => before.every(p => room(o, p) >= BUMP_CLEAR));

/**
 * Which tosses carry two fruit: exactly `pairs` of the round's tosses, at random. Where one toss's fruit can still be
 * falling when the next leaves, no two pairs come in a row, since a falling pair leaves no room near the water for
 * another.
 */
export function pairPattern(rng: number, recipe: TossRecipe): { rng: number; pattern: boolean[] } {
  const n = roundTosses(recipe.tossTicks), spaced = recipe.tossTicks < LONGEST_AIR + CLUSTER_TICKS;
  const choose = (m: number, j: number) => {
    if (j < 0 || m < j) return 0;
    let c = 1;
    for (let i = 1; i <= j; i++) c = (c * (m - j + i)) / i;
    return c;
  };
  // Ways to place j pairs over m tosses with none in a row.
  const ways = (m: number, j: number) => (j === 0 ? 1 : m < 0 ? 0 : choose(m - j + 1, j));
  const pattern: boolean[] = [];
  let left = recipe.pairs;
  for (let i = 0; i < n; i++) {
    const m = n - i;
    let u: number;
    [rng, u] = nextRandom(rng);
    let pair: boolean;
    if (!left) pair = false;
    else if (!spaced) pair = u * m < left;
    else if (pattern[i - 1]) pair = false;
    else pair = u * ways(m, left) < ways(m - 2, left - 1);
    pattern.push(pair);
    if (pair) left--;
  }
  if (left) throw new Error(`no way to spread ${recipe.pairs} pairs over ${n} tosses`);
  return { rng, pattern };
}

/** Every toss a level's round makes from `seed`: the round's fixed plan, whatever a child cuts. */
function planRound(level: SplashLevel, seed: number): Toss[] {
  const recipe = level.recipe, n = roundTosses(recipe.tossTicks);
  let rng = seed >>> 0;
  const p = pairPattern(rng, recipe);
  rng = p.rng;
  const ticks = Array.from({ length: n }, (_, i) => FIRST_TOSS_TICKS + i * recipe.tossTicks);
  // A toss's shape, redrawn until it fits the band and, for a pair, one stroke reaches both fruit.
  const draw = (i: number, first: number): Shape => {
    const count = p.pattern[i] ? 2 : 1;
    for (let k = 0; k < REDRAWS; k++) {
      const d = drawShape(rng, first, ticks[i], count);
      rng = d.rng;
      if (d.shape && (count === 1 || reaches(d.shape.at0[0], d.shape.at0[1]))) return d.shape;
    }
    throw new Error(`${level.id} seed ${seed}: toss ${i} never fits`);
  };
  const shapes: Shape[] = [];
  for (let i = 0, id = 0; i < n; i++) {
    shapes.push(draw(i, id));
    id += shapes[i].at0.length;
  }
  const out: Toss[] = [];
  let before: readonly SplashObject[] = [];
  for (let i = 0; i < n; i++) {
    let done: SplashObject[] | null = null;
    for (let k = 0; k <= REDRAWS && !done; k++) {
      const free = freeAt(shapes[i], before);
      // Of the places this toss may sit, the first that leaves the next toss somewhere to go.
      for (const x of free.length ? places(free, shapes[i].pick) : []) {
        const here = placed(shapes[i], x);
        if (!clear(here, before) || (i + 1 < n && !freeAt(shapes[i + 1], here).length)) continue;
        done = here;
        break;
      }
      if (done || i + 1 >= n) break;
      // Nowhere leaves room: draw the next toss again, with the same number of fruit.
      shapes[i + 1] = draw(i + 1, shapes[i + 1].at0[0].id);
    }
    if (!done) throw new Error(`${level.id} seed ${seed}: toss ${i} has nowhere to go`);
    before = done;
    out.push({ tick: ticks[i], objects: done });
  }
  return out;
}

const plans = new Map<string, readonly Toss[]>();
/** The plan for a level's round from `seed`, kept for the few rounds in play or under test. */
export function roundPlan(level: SplashLevel, seed: number): readonly Toss[] {
  const key = `${level.id} ${seed >>> 0}`;
  let plan = plans.get(key);
  if (!plan) {
    plan = planRound(level, seed);
    if (plans.size >= 32) plans.delete(plans.keys().next().value!);
    plans.set(key, plan);
  }
  return plan;
}

/** Free Play's next toss: one plain fruit at W1-1's pace, clear of the toss before. */
export function freePlayToss(rng: number, id: number, tick: number, before: readonly SplashObject[]): { rng: number; objects: SplashObject[] } {
  for (let k = 0; k < REDRAWS; k++) {
    const d = drawShape(rng, id, tick, 1);
    rng = d.rng;
    if (!d.shape) continue;
    const free = freeAt(d.shape, before);
    if (!free.length) continue;
    const here = placed(d.shape, places(free, d.shape.pick)[0]);
    if (clear(here, before)) return { rng, objects: here };
  }
  // W1-1's pace leaves every fruit down before the next toss, so this is never reached.
  const vy = launchSpeed(APEX[0], PULL);
  return { rng, objects: [{ id, kind: 'fruit', look: 0, launch: tick, land: landTick(tick, vy, PULL), x0: 0, vx: 0, vy, pull: PULL, r: SIZE[0] / 2 }] };
}
