/**
 * World 1's tosses (spec-fruit-splash: "Tosses", "Helper"; design note §4). A toss is one or two fruit here (World 1
 * has no puffer fish). Each fruit is planned variant-neutral (arc.ts): Helper fixes how it flies when its toss
 * leaves, on the same launch tick, launch point and sideways speed. A toss's fruit fly as a cluster: they leave
 * within 0.15 s of each other, from launch points within 0.3 H, their highest points within 0.1 H, side by side with
 * the same sideways speed so they never bump in either variant, close enough that one unhurried stroke takes them all.
 *
 * A level's round is planned whole from its seed (`roundPlan`), so its tosses never depend on what a child cuts or
 * on Helper, and the engine and the checks read the same plan. Toss by toss:
 *
 * 1. whether it carries two fruit: at random, so that exactly the recipe's pairs come in the round;
 * 2. its sizes, apex codes, sideways speed and launch offsets, a pair redrawn until one 0.8 H/s stroke reaches both,
 *    with Helper and without;
 * 3. where it sits: inside the band with Helper's bigger, longer-flying fruit and without, never within bumping
 *    distance of a fruit still falling from the toss before (on the plain arcs, at Helper's sizes), and leaving the
 *    next toss somewhere to go.
 *
 * Fruit from back-to-back tosses may cross (spec change 1): the room kept from the toss before is the planner's own
 * choice, so a toss that would meet a falling one is placed or delayed, as before; the checks (checks.ts) need only
 * the same toss never to bump. A pair that has nowhere to go behind a pair still in the air is delayed: that toss
 * carries one fruit, and the pair comes later. Pairs are drawn so a round never needs two in a row, so the delay
 * always has somewhere to land; a toss that still has nowhere to go sends the planner back to draw the toss before it.
 *
 * Free Play's stretches (stretches.ts) draw their tosses with `drawStretchToss`.
 */
import { nextRandom } from '../../../types';
import { flown, objectAt, type PlannedObject, type SplashObject } from './arc';
import { CLUSTER_WIDTH, PUFFER_FREE_TICKS, PUFFER_ROOM, reaches, room } from './checks';
import { roundTosses, type SplashLevel } from './levels';
import { APEX, BAND_HALF, CLUSTER_TICKS, CUT_MARGIN, FIRST_TOSS_TICKS, HELPER_SIZE, PUFFER_SIZE, SIDEWAYS, SIZE, THREE_FRUIT_SIZE, TICKS_PER_SECOND } from './tuning';

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** How many island fruit the views can draw. */
export const FRUIT_LOOKS = 4;
/** A pair's apex codes are drawn this close: 0.09 H apart at most without Helper, inside the spec's 0.1 H. */
const CLUSTER_U = 0.09 / (APEX[1] - APEX[0]);
/** The room between a pair's bodies at Helper's size, side by side: never touching, close enough to take in one stroke. */
const PAIR_GAP: readonly [number, number] = [0.01, 0.04];
/** The least room between any two bodies in the air, in H, at Helper's size: they never bump. */
export const BUMP_CLEAR = 0.005;
/** Draws of one toss before it gives up; no served seed comes close. */
const REDRAWS = 16;
/** Places tried for a toss so the next one still fits. */
const PLACES = 24;

/** One planned toss: when it leaves, and its objects in launch order, before Helper fixes how they fly. */
export type Toss = { readonly tick: number; readonly objects: readonly PlannedObject[] };

/** A toss drawn but not yet placed: every fruit with the toss sitting at x = 0, and where it may sit. */
type Shape = { readonly at0: readonly PlannedObject[]; readonly lo: number; readonly hi: number; readonly pick: number };

/** The toss moved sideways to `x`. */
const placed = (s: Shape, x: number): PlannedObject[] => s.at0.map(o => ({ ...o, x0: o.x0 + x }));
/** How the planner sees a toss fly: the plain arcs (the toss's index does not matter to it). */
const plain = (objects: readonly PlannedObject[]) => objects.map(o => flown(o, false, 0));

/** Draws one toss of `count` fruit leaving at `tick`, ids from `firstId`; null when it cannot fit the band or the cluster. */
function drawShape(rng: number, firstId: number, tick: number, count: 1 | 2): { rng: number; shape: Shape | null } {
  let v: number, side: number, gap: number, pick: number;
  [rng, v] = nextRandom(rng);
  const vx = lerp(-SIDEWAYS, SIDEWAYS, v);
  let uLo = 0, uHi = 1;
  const at0: PlannedObject[] = [];
  let across = 0;
  for (let i = 0; i < count; i++) {
    let a: number, b: number, k: number, d: number;
    [rng, a] = nextRandom(rng);
    [rng, b] = nextRandom(rng);
    [rng, k] = nextRandom(rng);
    [rng, d] = nextRandom(rng);
    const u = lerp(uLo, uHi, b);
    if (i === 0) {
      uLo = Math.max(0, u - CLUSTER_U);
      uHi = Math.min(1, u + CLUSTER_U);
    }
    const r = lerp(SIZE[0], SIZE[1], a) / 2, offset = i === 0 ? 0 : Math.round(d * CLUSTER_TICKS), launch = tick + offset;
    if (i === 1) {
      [rng, side] = nextRandom(rng);
      [rng, gap] = nextRandom(rng);
      across = (side < 0.5 ? -1 : 1) * (HELPER_SIZE * (at0[0].r + r) + lerp(PAIR_GAP[0], PAIR_GAP[1], gap));
    }
    // Side by side: the second fruit is `across` from the first on every tick, in either variant (both share the
    // sideways speed), so its launch point allows for the drift it missed by leaving later.
    at0.push({ id: firstId + i, kind: 'fruit', look: Math.min(FRUIT_LOOKS - 1, Math.floor(k * FRUIT_LOOKS)), launch, x0: across + (vx * offset) / TICKS_PER_SECOND, vx, u, r });
  }
  [rng, pick] = nextRandom(rng);
  // A pair's launch points within 0.3 H.
  if (count === 2 && Math.abs(at0[1].x0 - at0[0].x0) > CLUSTER_WIDTH) return { rng, shape: null };
  // Every body inside the band over its whole flight, its landing tick included, with Helper and without.
  let lo = -Infinity, hi = Infinity;
  for (const helper of [false, true]) for (const o of at0.map(p => flown(p, helper, 0))) {
    const start = o.x0, end = o.x0 + (o.vx * (o.land - o.launch)) / TICKS_PER_SECOND;
    lo = Math.max(lo, -BAND_HALF + o.r - Math.min(start, end));
    hi = Math.min(hi, BAND_HALF - o.r - Math.max(start, end));
  }
  return { rng, shape: lo <= hi ? { at0, lo, hi, pick } : null };
}

/** Both fruit of a pair taken by one straight 0.8 H/s stroke, with Helper and without. */
const pairReaches = (at0: readonly PlannedObject[]) => [false, true].every(helper => reaches(at0.map(p => flown(p, helper, 0))));

/**
 * The stretches of places in [lo, hi] where the shape keeps every body at least `BUMP_CLEAR` from every body of
 * `before` on every tick they share, both at Helper's size. Each such pair of bodies on each tick rules out one
 * stretch: where their centres would be closer than their radii and the clearance.
 */
function freeAt(s: Shape, before: readonly SplashObject[]): [number, number][] {
  const out: [number, number][] = [];
  for (const o of plain(s.at0)) for (const p of before) {
    const reach = HELPER_SIZE * (o.r + p.r) + BUMP_CLEAR;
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

const clear = (objects: readonly PlannedObject[], before: readonly SplashObject[]) => plain(objects).every(o => before.every(p => room(o, p, 0, HELPER_SIZE) >= BUMP_CLEAR));

/** The most pairs `m` tosses can carry with none in a row, after a single toss. */
export const mostPairs = (m: number) => Math.ceil(m / 2);

/**
 * A stand-in for the toss that comes next, to keep it somewhere to go: one of the biggest fruit thrown straight at
 * the middle height, or two side by side when the next toss must be a pair.
 */
function nextOne(tick: number, pair: boolean): Shape {
  const r = SIZE[1] / 2, across = pair ? 2 * HELPER_SIZE * r + PAIR_GAP[0] : 0;
  const fruit = (id: number, x0: number): PlannedObject => ({ id, kind: 'fruit', look: 0, launch: tick, x0, vx: 0, u: 0.5, r });
  return { at0: pair ? [fruit(-2, 0), fruit(-1, across)] : [fruit(-1, 0)], lo: -BAND_HALF + HELPER_SIZE * r, hi: BAND_HALF - HELPER_SIZE * r - across, pick: 0.5 };
}

/** Every toss a level's round makes from `seed`: the round's fixed plan, whatever a child cuts. */
function planRound(level: SplashLevel, seed: number): Toss[] {
  const recipe = level.recipe, n = roundTosses(recipe.tossTicks);
  if (recipe.pairs > mostPairs(n)) throw new Error(`${level.id}: ${recipe.pairs} pairs in ${n} tosses need two in a row`);
  let rng = seed >>> 0, left = recipe.pairs, id = 0, backs = 0;
  const out: Toss[] = [];
  for (let i = 0; i < n; ) {
    const tick = FIRST_TOSS_TICKS + i * recipe.tossTicks, before = i ? plain(out[i - 1].objects) : [];
    // One fruit here would leave the pairs still to come no room without two in a row: this toss must be a pair.
    const must = left > mostPairs(n - i - 1);
    /** The toss drawn and placed with `count` fruit, or null when it has nowhere to go. */
    const fit = (count: 1 | 2): PlannedObject[] | null => {
      const after = left - (count === 2 ? 1 : 0), next = i + 1 < n ? nextOne(tick + recipe.tossTicks, after > mostPairs(n - i - 2)) : null;
      for (let k = 0; k < REDRAWS; k++) {
        const d = drawShape(rng, id, tick, count);
        rng = d.rng;
        if (!d.shape || (count === 2 && !pairReaches(d.shape.at0))) continue;
        const free = freeAt(d.shape, before);
        // Of the places this toss may sit, the first that leaves the next toss somewhere to go.
        for (const x of free.length ? places(free, d.shape.pick) : []) {
          const here = placed(d.shape, x);
          if (clear(here, before) && (!next || freeAt(next, plain(here)).length)) return here;
        }
      }
      return null;
    };
    let u: number;
    [rng, u] = nextRandom(rng);
    let here = left && (must || u * (n - i) < left) ? fit(2) : null;
    if (!here && !must) here = fit(1);
    if (!here) {
      // Nowhere to go: draw the toss before again, once more each time, and carry on from there.
      if (!i || ++backs > REDRAWS) throw new Error(`${level.id} seed ${seed}: toss ${i} has nowhere to go`);
      const undone = out.pop()!;
      if (undone.objects.length === 2) left++;
      id -= undone.objects.length;
      i--;
      continue;
    }
    if (here.length === 2) left--;
    id += here.length;
    out.push({ tick, objects: here });
    i++;
  }
  return out;
}

// ---- World 2 on: rounds with sleepy puffer fish (splash p2.01) ----

/** How one toss of a round with puffer fish is drawn: one fruit, two, or one fruit and a puffer fish. */
export type TossShape = 1 | 2 | 'puffer';
/** The room the planner keeps past a puffer fish's 0.08 H, so the arcs' rounding never matters. */
const PUFFER_SPARE = 0.005;
/** A puffer fish sits this much further from its toss's fruit at most, past its room: drawn from the seed. */
const PUFFER_EXTRA = 0.04;
/** Whole rounds drawn again before a seed gives up; no served seed comes close. */
const ROUND_ATTEMPTS = 32;
/** Draws of a round's shapes before `roundShapes` gives up: World 2's recipes take a few at most. */
export const SHAPE_DRAWS = 256;

const isPuffer = (o: { readonly kind: string }) => o.kind === 'puffer';

/**
 * Which tosses of a round carry two objects, and which of those carry a puffer fish: the two-object tosses (pairs and
 * puffer tosses alike) never come two in a row, as World 1's pairs never do, so each has room beside the toss before;
 * a puffer fish comes only in a toss that leaves 10 s or more into the round.
 */
export function roundShapes(rng: number, n: number, tossTicks: number, pairs: number, puffers: number): { rng: number; shapes: TossShape[] } {
  const wide = pairs + puffers;
  if (wide > mostPairs(n)) throw new Error(`${wide} two-object tosses in ${n} need two in a row`);
  for (let draw = 0; draw < SHAPE_DRAWS; draw++) {
    // `wide` places of the n − wide + 1 a round with none in a row has, each moved on by the ones before it.
    const slots = Array.from({ length: n - wide + 1 }, (_, i) => i);
    for (let i = slots.length - 1; i > 0; i--) {
      let v: number;
      [rng, v] = nextRandom(rng);
      const j = Math.floor(v * (i + 1));
      [slots[i], slots[j]] = [slots[j], slots[i]];
    }
    const at = slots.slice(0, wide).sort((a, b) => a - b).map((c, j) => c + j);
    const late = at.filter(i => FIRST_TOSS_TICKS + i * tossTicks >= PUFFER_FREE_TICKS);
    if (late.length < puffers) continue;
    for (let i = late.length - 1; i > 0; i--) {
      let v: number;
      [rng, v] = nextRandom(rng);
      const j = Math.floor(v * (i + 1));
      [late[i], late[j]] = [late[j], late[i]];
    }
    const puffed = new Set(late.slice(0, puffers)), paired = new Set(at);
    return { rng, shapes: Array.from({ length: n }, (_, i): TossShape => (puffed.has(i) ? 'puffer' : paired.has(i) ? 2 : 1)) };
  }
  throw new Error(`${SHAPE_DRAWS} draws put fewer than ${puffers} two-object tosses after the first ${PUFFER_FREE_TICKS} ticks`);
}

/**
 * A toss of one fruit and a puffer fish, at x = 0: the fruit no more than 0.235 H across (spec: a fruit above that
 * never comes beside a puffer fish), the puffer fish leaving within 0.15 s after it with the same sideways speed, so
 * the two stay the same distance apart sideways all the way, at least 0.08 H between their cut circles. Helper's toss
 * flies the fruit alone (arc.ts), so the puffer fish's band is checked without Helper only.
 */
function drawPufferShape(rng: number, firstId: number, tick: number): { rng: number; shape: Shape | null } {
  const d = drawShape(rng, firstId, tick, 1);
  rng = d.rng;
  let u: number, side: number, late: number, extra: number;
  [rng, u] = nextRandom(rng);
  [rng, side] = nextRandom(rng);
  [rng, late] = nextRandom(rng);
  [rng, extra] = nextRandom(rng);
  if (!d.shape || 2 * d.shape.at0[0].r > THREE_FRUIT_SIZE) return { rng, shape: null };
  const fruit = d.shape.at0[0], r = PUFFER_SIZE / 2, offset = Math.round(late * CLUSTER_TICKS);
  const apart = fruit.r + r + 2 * CUT_MARGIN + PUFFER_ROOM + PUFFER_SPARE + extra * PUFFER_EXTRA;
  const puffer: PlannedObject = { id: firstId + 1, kind: 'puffer', look: 0, launch: tick + offset, x0: fruit.x0 + (side < 0.5 ? -1 : 1) * apart + (fruit.vx * offset) / TICKS_PER_SECOND, vx: fruit.vx, u, r };
  const o = flown(puffer, false, 0), end = o.x0 + (o.vx * (o.land - o.launch)) / TICKS_PER_SECOND;
  const lo = Math.max(d.shape.lo, -BAND_HALF + r - Math.min(o.x0, end)), hi = Math.min(d.shape.hi, BAND_HALF - r - Math.max(o.x0, end));
  return { rng, shape: lo <= hi ? { at0: [fruit, puffer], lo, hi, pick: d.shape.pick } : null };
}

/** How an object can fly: a fruit with Helper and without, a puffer fish only without (Helper's toss has none). */
const variants = (o: PlannedObject) => (isPuffer(o) ? [flown(o, false, 0)] : [flown(o, false, 0), flown(o, true, 0)]);

/** Rules out the places where `o`, moved sideways, would come within `reach` of `p`'s centre on any tick they share. */
function ruleOut(o: SplashObject, p: SplashObject, reach: number, out: [number, number][]) {
  for (let t = Math.max(o.launch, p.launch); t < Math.min(o.land, p.land); t++) {
    const a = objectAt(o, t), b = objectAt(p, t), dy = a.y - b.y;
    if (Math.abs(dy) >= reach) continue;
    const w = Math.sqrt(reach * reach - dy * dy), c = b.x - a.x;
    out.push([c - w, c + w]);
  }
}

/**
 * The places, as a shape at x = 0 would sit, where some body would come too close to a body of `before`: fruit as
 * World 1's planner keeps them (`BUMP_CLEAR` apart on the plain arcs at Helper's size), and a puffer fish 0.08 H
 * between its cut circle and every other object's, with either toss flown either way. Sorted by where each starts.
 * Moving `before` sideways by x moves every one of them by x.
 */
function blocked(at0: readonly PlannedObject[], before: readonly PlannedObject[]): [number, number][] {
  const out: [number, number][] = [];
  for (const o of at0) for (const p of before) {
    ruleOut(flown(o, false, 0), flown(p, false, 0), HELPER_SIZE * (o.r + p.r) + BUMP_CLEAR, out);
    if (!isPuffer(o) && !isPuffer(p)) continue;
    for (const a of variants(o)) for (const b of variants(p)) ruleOut(a, b, a.r + b.r + 2 * CUT_MARGIN + PUFFER_ROOM + PUFFER_SPARE, out);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

/** The stretches of [lo, hi] free of every blocked stretch, each moved by `shift`, a hair inside each edge. */
function freeOf(lo: number, hi: number, blocks: readonly [number, number][], shift = 0): [number, number][] {
  const free: [number, number][] = [];
  let from = lo;
  for (const [a, b] of blocks) {
    if (a + shift > from) free.push([from, Math.min(a + shift, hi)]);
    from = Math.max(from, b + shift);
    if (from >= hi) break;
  }
  if (from <= hi) free.push([from, hi]);
  return free.map(([a, b]): [number, number] => [a + 1e-6, b - 1e-6]).filter(([a, b]) => b >= a);
}

/** The places in the shape's [lo, hi] where every body keeps clear of the toss before (`blocked`). */
const freeBeside = (s: Shape, before: readonly PlannedObject[]) => freeOf(s.lo, s.hi, blocked(s.at0, before));

/** The placed toss keeps clear of the toss before, measured on every tick: the bump room, and each puffer fish's room. */
function clearBeside(here: readonly PlannedObject[], before: readonly PlannedObject[]): boolean {
  for (const o of here) for (const p of before) {
    if (room(flown(o, false, 0), flown(p, false, 0), 0, HELPER_SIZE) < BUMP_CLEAR) return false;
    if ((isPuffer(o) || isPuffer(p)) && variants(o).some(a => variants(p).some(b => room(a, b, CUT_MARGIN) < PUFFER_ROOM))) return false;
  }
  return true;
}

/** A stand-in for the next toss, to keep it somewhere to go: as World 1's, or the biggest fruit a puffer fish may sit beside, with one. */
function standIn(tick: number, shape: TossShape): Shape {
  if (shape !== 'puffer') return nextOne(tick, shape === 2);
  const r = THREE_FRUIT_SIZE / 2, p = PUFFER_SIZE / 2, apart = r + p + 2 * CUT_MARGIN + PUFFER_ROOM + PUFFER_SPARE;
  const at0: PlannedObject[] = [
    { id: -2, kind: 'fruit', look: 0, launch: tick, x0: 0, vx: 0, u: 0.5, r },
    { id: -1, kind: 'puffer', look: 0, launch: tick, x0: apart, vx: 0, u: 0.5, r: p },
  ];
  return { at0, lo: -BAND_HALF + HELPER_SIZE * r, hi: BAND_HALF - p - apart, pick: 0.5 };
}

/**
 * Every toss of a level's round with puffer fish (World 2 on), from `seed`. The round's shape comes first
 * (`roundShapes`): which tosses carry two fruit and which one fruit and a puffer fish, exactly the recipe's. Then each
 * toss is drawn and placed as World 1's are, beside the toss before and leaving the next somewhere to go, with each
 * puffer fish kept 0.08 H from every cut circle in the air, either toss flown either way. A toss with nowhere to go
 * sends the planner back to draw the toss before it again, and a round that still has nowhere to go is drawn again.
 */
function planPufferRound(level: SplashLevel, seed: number): Toss[] {
  const recipe = level.recipe, n = roundTosses(recipe.tossTicks);
  let rng = seed >>> 0;
  for (let attempt = 0; attempt < ROUND_ATTEMPTS; attempt++) {
    const drawn = roundShapes(rng, n, recipe.tossTicks, recipe.pairs, recipe.puffers ?? 0), shapes = drawn.shapes;
    rng = drawn.rng;
    const out: Toss[] = [];
    let id = 0, backs = 0, ok = true;
    for (let i = 0; i < n; ) {
      const tick = FIRST_TOSS_TICKS + i * recipe.tossTicks, before = i ? out[i - 1].objects : [], shape = shapes[i];
      const next = i + 1 < n ? standIn(tick + recipe.tossTicks, shapes[i + 1]) : null;
      let here: PlannedObject[] | null = null;
      for (let k = 0; k < REDRAWS && !here; k++) {
        const d = shape === 'puffer' ? drawPufferShape(rng, id, tick) : drawShape(rng, id, tick, shape);
        rng = d.rng;
        if (!d.shape || (shape === 2 && !pairReaches(d.shape.at0))) continue;
        const free = freeBeside(d.shape, before);
        // Where the next toss could not go beside this one at x = 0; at each place tried they move with it.
        const ahead = next && free.length ? blocked(next.at0, d.shape.at0) : null;
        for (const x of free.length ? places(free, d.shape.pick) : []) {
          const p = placed(d.shape, x);
          if ((!next || freeOf(next.lo, next.hi, ahead!, x).length) && clearBeside(p, before)) {
            here = p;
            break;
          }
        }
      }
      if (!here) {
        if (!i || ++backs > REDRAWS) {
          ok = false;
          break;
        }
        id -= out.pop()!.objects.length;
        i--;
        continue;
      }
      id += here.length;
      out.push({ tick, objects: here });
      i++;
    }
    if (ok) return out;
  }
  throw new Error(`${level.id} seed ${seed}: no round fits`);
}

const plans = new Map<string, readonly Toss[]>();
/** Plans kept: a round in play needs one, and a test over every served seed of a world (64) needs them all. */
const KEPT_PLANS = 96;
/** The plan for a level's round from `seed`, kept for the few rounds in play or under test. */
export function roundPlan(level: SplashLevel, seed: number): readonly Toss[] {
  const key = `${level.id} ${seed >>> 0}`;
  let plan = plans.get(key);
  if (!plan) {
    plan = level.recipe.puffers ? planPufferRound(level, seed) : planRound(level, seed);
    if (plans.size >= KEPT_PLANS) plans.delete(plans.keys().next().value!);
    plans.set(key, plan);
  }
  return plan;
}

/**
 * One toss of `count` fruit for a Free Play stretch (stretches.ts), ids from `firstId`, leaving at `tick`: inside the
 * band with Helper and without, a pair side by side and reached by one 0.8 H/s stroke both ways. It is placed anywhere
 * its band allows (fruit from back-to-back tosses may cross; only a puffer fish keeps clear, which the stretch planner
 * checks). Null when no draw fits.
 */
export function drawStretchToss(rng: number, firstId: number, tick: number, count: 1 | 2): { rng: number; objects: PlannedObject[] | null } {
  for (let k = 0; k < REDRAWS; k++) {
    const d = drawShape(rng, firstId, tick, count);
    rng = d.rng;
    if (!d.shape || (count === 2 && !pairReaches(d.shape.at0))) continue;
    return { rng, objects: placed(d.shape, lerp(d.shape.lo, d.shape.hi, d.shape.pick)) };
  }
  return { rng, objects: null };
}
