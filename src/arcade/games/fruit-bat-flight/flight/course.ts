/**
 * The forest a flight is flown through: trees with openings, and fruit trails between them.
 *
 * A course is data. Level seeds the planning bot proved carry fruit trails along the paths it
 * really flew (proved.ts), and Endless is laid out only from Endless stretches it proved, one
 * library per step (spec-fruit-bat: Fairness, Endless). A seed nobody proved still gets plain trees
 * and straight trails, for tests; it is never served (levels.ts `seeds`). Courses are pure
 * functions of their key, built lazily (Endless never ends) and cached for speed.
 */
import { endlessRecipe, endlessStep, ENDLESS_STEP_TREES, type FlightLevel, type FlightRecipe } from "./levels";
import { provedFlight } from "./proved";
import { BODY_RY, BOTTOM, FIRST_TREE_SECONDS, MID_HI, MID_LO, TOP, TRUNK_MAX, TRUNK_MIN, EXTRA_TREES } from "./tuning";

/** A wave in time: amp · sin(2π t / period + phase). */
export type Wave = { readonly amp: number; readonly period: number; readonly phase: number };
/**
 * A tree as laid out. `open` is its opening's height with Helper off. Its waves run on the flying
 * clock, unless it has a `pace`: then they run on the Islander's distance from the tree, at that
 * many H a second, so the opening is always in the same place when the Islander is in the same
 * place (Endless: "each stretch carries its own drift", spec-fruit-bat: Fairness).
 */
export type CourseTree = {
  readonly x: number;
  readonly width: number;
  readonly mid: number;
  readonly open: number;
  readonly drift: Wave | null;
  readonly breathe: Wave | null;
  readonly pace?: number;
};
export type TrailPoint = { readonly x: number; readonly y: number };
/** calm: no wind. coming: streaks show which way it will blow. blowing: it pushes the fall. */
export type WindMode = "calm" | "coming" | "blowing";
/** Wind laid along a course: from distance `from` up to `to`, in one mode and direction (+1 pushes up). */
export type WindSpan = { readonly from: number; readonly to: number; readonly mode: WindMode; readonly dir: 1 | -1 };
export type Course = {
  /** Trees in a level's seed (its number plus the extras); null for Endless, which never ends. */
  readonly total: number | null;
  /** Tree i, counting from 0 (tree number i + 1). */
  tree(i: number): CourseTree;
  /** The fruit trail between tree i and tree i + 1, if there is one: 3 to 5 points in order. */
  trail(i: number): readonly TrailPoint[] | null;
  /** The pace, wind and tailwind while the Islander is approaching tree i. */
  recipe(i: number): FlightRecipe;
  /**
   * Wind laid along the course by distance (Endless: each stretch carries its own gusts). When a
   * course has it, the wind at a place is always the same and the recipe's gust plan only gives its
   * strength; without it, gusts follow the recipe's plan on the flying clock.
   */
  wind?(x: number): WindSpan | null;
};

export const waveAt = (w: Wave | null, t: number) => (w ? w.amp * Math.sin((2 * Math.PI * t) / w.period + w.phase) : 0);
/** The moment a tree's waves are at: `t` seconds of flying, or for a tree with a pace, the Islander's distance from it. */
export const waveClock = (tree: CourseTree, t: number, x: number) => (tree.pace ? (x - tree.x) / tree.pace : t);
/** Where an opening's middle is at `t` seconds of flying, with the Islander at `x`. */
export const midAt = (tree: CourseTree, t: number, x: number) => tree.mid + waveAt(tree.drift, waveClock(tree, t, x));
/** An opening's height at `t`, with the Islander at `x`, from the height it was placed with. */
export const openAt = (tree: CourseTree, open: number, t: number, x: number) => open + waveAt(tree.breathe, waveClock(tree, t, x));
/**
 * Where a small fruit before this tree may sit: inside the band the body fits through its opening
 * (Helper off, the narrowest) wherever the opening has drifted or breathed to.
 */
export function trailBand(tree: CourseTree): readonly [number, number] {
  const swing = (tree.drift?.amp ?? 0) + (tree.breathe?.amp ?? 0) / 2,
    half = tree.open / 2 - BODY_RY - swing;
  return [tree.mid - half, tree.mid + half];
}

/** mulberry32: a small seeded generator; rules never call Math.random. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Share of the gaps between trees that carry a fruit trail. */
export const TRAIL_SHARE = 0.5;
/** Trail fruit keep this far clear of the trunks on either side, so none is ever inside a tree. */
export const TRAIL_CLEAR = 0.07;
/** A gap narrower than this between the clear lines has no trail. */
const TRAIL_ROOM = 0.05;

/** A wave that moves at most `speed` (H/s) at its fastest, with amplitude `amp`. */
const waveOf = (amp: number, speed: number, phase: number): Wave => ({ amp, period: (2 * Math.PI * amp) / speed, phase });

/**
 * How far Worlds 2 to 6 move a trail toward the next tree, in spaces between its fruit: there the
 * last fruit sits on the clear line before the next trunk, so the line leads into the opening.
 */
export const TRAIL_LEAD = 1;
/**
 * Where a trail's fruit sit across the gap from tree a to tree b: evenly, clear of both trunks,
 * moved `lead` spaces toward b (World 1 and Endless: none).
 */
export function trailXs(a: CourseTree, b: CourseTree, count: number, lead = 0): number[] | null {
  const x0 = a.x + a.width / 2 + TRAIL_CLEAR,
    x1 = b.x - b.width / 2 - TRAIL_CLEAR;
  if (x1 - x0 < TRAIL_ROOM) return null;
  return Array.from({ length: count }, (_, j) => x0 + ((x1 - x0) * (j + 1 + lead)) / (count + 1));
}
/** Which gaps would carry a trail, and how many fruit: the same seeded draw for plain and proved trails. */
export function trailPlan(seed: number) {
  const next = rng(seed ^ 0x7a11);
  return () => ({ has: next() < TRAIL_SHARE, count: 3 + Math.floor(next() * 3) });
}

/**
 * One tree drawn after `prev` (or after a start at the middle), from a seeded stream. `home`, when
 * given, turns the change back toward the middle and keeps the middle within that reach of it.
 */
function drawTree(r: FlightRecipe, prev: CourseTree | undefined, next: () => number, x: number, home?: number): CourseTree {
  const width = TRUNK_MIN + next() * (TRUNK_MAX - TRUNK_MIN),
    driftAmp = r.drift ? r.drift.amp[0] + next() * (r.drift.amp[1] - r.drift.amp[0]) : 0,
    drift = r.drift ? waveOf(driftAmp, r.drift.speed, next() * 2 * Math.PI) : null,
    breathe = r.breathe ? waveOf(r.breathe.amp, r.breathe.speed, next() * 2 * Math.PI) : null,
    lo = MID_LO + driftAmp,
    hi = MID_HI - driftAmp,
    from = prev ? prev.mid : 0.5;
  // About `typical` on average, never more than `biggest`; turned back from an edge.
  const size = Math.min(r.biggest, next() * 2 * r.typical);
  let sign = next() < 0.5 ? -1 : 1;
  if (from + sign * size > hi || from + sign * size < lo) sign = -sign;
  if (home !== undefined && Math.abs(from + sign * size - 0.5) > home) sign = from > 0.5 ? -1 : 1;
  let mid = Math.max(lo, Math.min(hi, from + sign * size));
  if (home !== undefined) mid = Math.max(0.5 - home, Math.min(0.5 + home, mid));
  return { x, width, mid, open: r.open, drift, breathe };
}

/**
 * The sizes of a seed's `n` changes in height for a recipe with `heights` (levels.ts): every size
 * from none to twice the typical change once, evenly spaced, in an order shuffled from the seed.
 * Their mean is the typical change, so every seed has it, not just the average of many.
 */
export function evenSizes(r: FlightRecipe, n: number, seed: number): number[] {
  const next = rng((seed >>> 0) ^ 0x5e7e),
    sizes = Array.from({ length: n }, (_, k) => Math.min(r.biggest, (2 * r.typical * (k + 0.5)) / n));
  for (let k = n - 1; k > 0; k--) {
    const j = Math.floor(next() * (k + 1));
    [sizes[k], sizes[j]] = [sizes[j], sizes[k]];
  }
  return sizes;
}
/**
 * One tree for a recipe with `heights`: its change in height is `size`. "turns" goes the other way
 * from the change before; "even" picks a way at random. Either turns back from an edge, and where
 * neither way fits, it goes toward the side with more room, as far as that side's edge.
 */
function drawWorldTree(r: FlightRecipe, prev: CourseTree | undefined, before: CourseTree | undefined, next: () => number, x: number, size: number): CourseTree {
  const width = TRUNK_MIN + next() * (TRUNK_MAX - TRUNK_MIN),
    driftAmp = r.drift ? r.drift.amp[0] + next() * (r.drift.amp[1] - r.drift.amp[0]) : 0,
    drift = r.drift ? waveOf(driftAmp, r.drift.speed, next() * 2 * Math.PI) : null,
    breathe = r.breathe ? waveOf(r.breathe.amp, r.breathe.speed, next() * 2 * Math.PI) : null,
    lo = MID_LO + driftAmp,
    hi = MID_HI - driftAmp,
    from = prev ? prev.mid : 0.5,
    was = prev ? prev.mid - (before ? before.mid : 0.5) : 0,
    coin = next() < 0.5 ? -1 : 1;
  let sign = r.heights === "turns" && was !== 0 ? (was > 0 ? -1 : 1) : coin;
  const fits = (to: number) => to >= lo && to <= hi;
  if (!fits(from + sign * size)) sign = -sign;
  // Neither way fits (a big change, or the last opening just outside this one's band): toward the side with more room, kept inside the band.
  if (!fits(from + sign * size)) sign = hi - from > from - lo ? 1 : -1;
  const mid = Math.max(lo, Math.min(hi, from + sign * size));
  // Openings move by the Islander's place, not the clock, so a level plays the same wherever and however it is flown.
  return { x, width, mid, open: r.open, drift, breathe, ...(drift || breathe ? { pace: r.speed } : {}) };
}

/**
 * A level's gusts, laid along it by distance from the start (Worlds 4 to 6), like an Endless
 * stretch's: calm, streaks, wind, again and again, past `to`. Times are seconds at the level's speed
 * with Helper off; with Helper the same places take longer to reach, so a gust starts at most
 * calm + streaks + wind after the one before (8.7 s; 9.9 s with Helper), and the streaks always
 * show for at least 1.2 s (1.16 s at the top of Dawn Canopy's tailwind pulse).
 */
export function levelWind(r: FlightRecipe, seed: number, to: number): WindSpan[] {
  const plan = r.gust;
  if (!plan) return [];
  const next = rng((seed >>> 0) ^ 0x9058),
    within = ([least, most]: readonly [number, number]) => least + next() * (most - least),
    spans: WindSpan[] = [];
  for (let at = 0; at <= to; ) {
    const calm = within(plan.calm) * r.speed,
      dir: 1 | -1 = next() < 0.5 ? -1 : 1,
      blow = within(plan.blow) * r.speed;
    for (const [length, mode, d] of [
      [calm, "calm", 1],
      [plan.warn * r.speed, "coming", dir],
      [blow, "blowing", dir],
    ] as const) {
      spans.push({ from: at, to: at + length, mode, dir: d });
      at += length;
    }
  }
  return spans;
}

/**
 * A course laid out lazily from a recipe per tree. Trees are drawn from one seeded stream in order
 * and trails from another, so the trails never change a tree. `trailYs`, when given, places each
 * trail's fruit at those heights (a path the bot flew); otherwise trails run straight between middles.
 */
export function generateCourse(recipeAt: (i: number) => FlightRecipe, total: number | null, seed: number, trailYs?: (i: number) => readonly number[] | null): Course {
  const trees: CourseTree[] = [],
    trails: (readonly TrailPoint[] | null)[] = [],
    nextTree = rng(seed ^ 0x7ee5),
    plan = trailPlan(seed),
    // A level whose heights are drawn evenly knows its sizes from the start (World 1 and Endless draw each at random).
    even = total !== null && recipeAt(0).heights ? evenSizes(recipeAt(0), total, seed) : null;
  const grow = (i: number) => {
    if (!Number.isInteger(i) || i < 0 || (total !== null && i >= total)) throw new Error(`no tree ${i} in this course`);
    while (trees.length <= i) {
      const k = trees.length,
        r = recipeAt(k),
        prev = trees[k - 1],
        x = prev ? prev.x + r.spacing : FIRST_TREE_SECONDS * r.speed;
      trees.push(even && r.heights ? drawWorldTree(r, prev, trees[k - 2], nextTree, x, even[k]) : drawTree(r, prev, nextTree, x));
    }
    return trees[i];
  };
  // Worlds 4 to 6 lay their gusts along the level, past its last tree (World 1 and Endless keep their own).
  const first = recipeAt(0),
    spans = even && first.heights && first.gust ? levelWind(first, seed, grow(total! - 1).x + first.spacing) : null,
    lead = even && first.heights ? TRAIL_LEAD : 0;
  const course: Course = {
    total,
    tree: grow,
    recipe: (i) => recipeAt(Math.max(0, i)),
    trail(i) {
      if (total !== null && i >= total - 1) return null;
      while (trails.length <= i) {
        const k = trails.length,
          a = grow(k),
          b = grow(k + 1),
          { has, count } = plan();
        if (trailYs) {
          const ys = trailYs(k),
            xs = ys && trailXs(a, b, ys.length, lead);
          trails.push(ys && xs ? ys.map((y, j) => ({ x: xs[j], y })) : null);
          continue;
        }
        const xs = trailXs(a, b, count, lead);
        trails.push(has && xs ? xs.map((x, j) => ({ x, y: a.mid + ((b.mid - a.mid) * (j + 1)) / (count + 1) })) : null);
      }
      return trails[i];
    },
    ...(spans ? { wind: (x: number) => windIn(spans, x) } : {}),
  };
  return course;
}

// Proved trails as text: per gap "." for none, or the number of fruit then one letter per fruit's height.
const LETTERS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_";
const STEPS = LETTERS.length - 1;
/** A height a trail fruit may sit at: the soft edges' range in 63 even steps. */
export const trailHeight = (code: number) => BOTTOM + ((TOP - BOTTOM) * code) / STEPS;
export const trailCode = (y: number) => Math.max(0, Math.min(STEPS, Math.round(((y - BOTTOM) / (TOP - BOTTOM)) * STEPS)));
/** A trail fruit's height as saved: the step nearest `y` inside `band`. */
export function trailInBand(y: number, [lo, hi]: readonly [number, number]) {
  let code = trailCode(Math.max(lo, Math.min(hi, y)));
  while (code < STEPS && trailHeight(code) < lo) code++;
  while (code > 0 && trailHeight(code) > hi) code--;
  return trailHeight(code);
}
export function encodeTrails(trails: readonly (readonly number[] | null)[]): string {
  return trails.map((ys) => (ys ? `${ys.length}${ys.map((y) => LETTERS[trailCode(y)]).join("")}` : ".")).join("");
}
export function decodeTrails(text: string): (number[] | null)[] {
  const out: (number[] | null)[] = [];
  for (let k = 0; k < text.length; ) {
    if (text[k] === ".") {
      out.push(null);
      k++;
      continue;
    }
    const n = Number(text[k]),
      codes = [...text.slice(k + 1, k + 1 + n)].map((c) => LETTERS.indexOf(c));
    if (!(n >= 3 && n <= 5) || codes.length !== n || codes.some((c) => c < 0)) throw new Error(`bad trail text at ${k}: ${text}`);
    out.push(codes.map(trailHeight));
    k += 1 + n;
  }
  return out;
}
/** A proved entry: "seed:trails". */
export function provedEntry(entry: string): { seed: number; trails: (number[] | null)[] } {
  const [seed, trails = ""] = entry.split(":");
  return { seed: Number(seed) >>> 0, trails: decodeTrails(trails) };
}

// Endless stretches (spec-fruit-bat: Endless, Fairness).

/** Endless steps 0 to 6; a new stretch starts at each step, and the last step repeats. */
export const STRETCH_STEPS = 7;
/** The tree number (from 1) a stretch at `step` begins on, and how many trees it has: 9 in the first, 10 after. */
export const stretchFirst = (step: number) => (step === 0 ? 1 : step * ENDLESS_STEP_TREES);
export const stretchTrees = (step: number) => (step === 0 ? ENDLESS_STEP_TREES - 1 : ENDLESS_STEP_TREES);
export const stretchRecipe = (step: number) => endlessRecipe(stretchFirst(step));
/**
 * Joins: every stretch's first and last openings have middles within half the step's biggest
 * change of the middle height, so any stretch may follow any other within the biggest change.
 */
export const joinReach = (step: number) => stretchRecipe(step).biggest / 2;

/**
 * The last opening of every stretch where openings drift swings as far as any (the most each way)
 * and meets the Islander at this point of its swing, so the tree a stretch joins on is always one
 * of the trees its proof joins on.
 */
export const JOIN_PHASE = 0;
/** A stretch's trees as drawn from its seed: the first at x = 0, the rest at the step's spacing. */
const stretchCache = new Map<string, CourseTree[]>();
export function stretchLayout(step: number, seed: number): CourseTree[] {
  const key = `${step}:${seed >>> 0}`,
    known = stretchCache.get(key);
  if (known) return known;
  const r = stretchRecipe(step),
    next = rng((seed >>> 0) ^ 0x57e7),
    trees: CourseTree[] = [];
  // It starts near the middle, and its last three openings head back there, so that any two stretches join.
  const n = stretchTrees(step);
  for (let k = 0; k < n; k++) {
    const tree = drawTree(r, trees[k - 1], next, k * r.spacing, k === 0 || k === n - 1 ? joinReach(step) : k >= n - 3 ? joinReach(step) * 2 : undefined);
    // Drift runs on the Islander's place, not the clock: the stretch plays the same wherever it is.
    if (!tree.drift || !r.drift) trees.push(tree);
    else trees.push({ ...tree, pace: r.speed, drift: k === n - 1 ? waveOf(r.drift.amp[1], r.drift.speed, JOIN_PHASE) : tree.drift });
  }
  if (stretchCache.size >= CACHE_MAX) stretchCache.delete(stretchCache.keys().next().value!);
  stretchCache.set(key, trees);
  return trees;
}

/**
 * The calm every stretch's wind ends on, in seconds of flying with Helper off. The calm the next
 * stretch starts on is shorter by this much, so a calm across a join is one of the plan's calms.
 */
export const JOIN_CALM = 1;
/**
 * A stretch's own gusts, laid along it by distance from its first tree, from the join before it
 * (one spacing back) to its last tree: calm, streaks, wind, twice, then the join's calm. Times are
 * seconds with Helper off at the step's speed; with Helper the same places take longer to reach.
 * Every calm, streak and gust keeps the step's plan, across a join too, so a gust starts at most
 * calm + streaks + wind after the one before (8.7 s; 9.9 s with Helper).
 */
const windCache = new Map<string, WindSpan[]>();
export function stretchWind(step: number, seed: number): WindSpan[] {
  const r = stretchRecipe(step),
    plan = r.gust;
  if (!plan) return [];
  const key = `${step}:${seed >>> 0}`,
    known = windCache.get(key);
  if (known) return known;
  const next = rng((seed >>> 0) ^ 0x9057),
    length = (stretchTrees(step) * r.spacing) / r.speed,
    // The first calm, the second, and the two gusts: each at least its least, sharing what is left.
    least = [plan.calm[0] - JOIN_CALM, plan.calm[0], plan.blow[0], plan.blow[0]],
    room = [plan.calm[1] - plan.calm[0], plan.calm[1] - plan.calm[0], plan.blow[1] - plan.blow[0], plan.blow[1] - plan.blow[0]],
    left = length - 2 * plan.warn - JOIN_CALM - least.reduce((a, b) => a + b, 0),
    share = room.map((c) => c * (0.5 + next())),
    total = share.reduce((a, b) => a + b, 0),
    [calm1, calm2, blow1, blow2] = least.map((l, k) => l + (left * share[k]) / total);
  if (left < 0 || least.some((l, k) => (left * share[k]) / total > room[k] + 1e-9 || l < 0)) throw new Error(`step ${step}: its gusts cannot fit its stretch`);
  const dirs = [next() < 0.5 ? -1 : 1, next() < 0.5 ? -1 : 1] as const,
    parts: [number, WindMode, 1 | -1][] = [
      [calm1, "calm", 1],
      [plan.warn, "coming", dirs[0]],
      [blow1, "blowing", dirs[0]],
      [calm2, "calm", 1],
      [plan.warn, "coming", dirs[1]],
      [blow2, "blowing", dirs[1]],
      [JOIN_CALM, "calm", 1],
    ];
  const spans: WindSpan[] = [];
  let at = -r.spacing;
  parts.forEach(([secs, mode, dir], k) => {
    const to = k === parts.length - 1 ? (stretchTrees(step) - 1) * r.spacing : at + secs * r.speed;
    spans.push({ from: at, to, mode, dir });
    at = to;
  });
  if (windCache.size >= CACHE_MAX) windCache.delete(windCache.keys().next().value!);
  windCache.set(key, spans);
  return spans;
}
/** The span of wind at x, from spans in order. */
export function windIn(spans: readonly WindSpan[], x: number): WindSpan | null {
  let lo = 0,
    hi = spans.length - 1;
  if (hi < 0 || x < spans[0].from || x >= spans[hi].to) return null;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (spans[m].from <= x) lo = m;
    else hi = m - 1;
  }
  return x < spans[lo].to ? spans[lo] : null;
}

/** The proved stretch library of a step. Endless refuses to run past a step that has none. */
export function stretchLibrary(step: number) {
  return (provedFlight().endless[step] ?? []).map(provedEntry);
}

/**
 * Endless for one seed: stretch after stretch, each picked from its step's proved library. Trails
 * and wind come with each stretch; the gap of a join has no trail.
 */
function endlessCourse(seed: number): Course {
  const trees: CourseTree[] = [],
    trails: (readonly TrailPoint[] | null)[] = [],
    wind: WindSpan[] = [],
    pick = rng((seed >>> 0) ^ 0xe0d1e55);
  const grow = (i: number) => {
    if (!Number.isInteger(i) || i < 0) throw new Error(`no tree ${i} in this course`);
    while (trees.length <= i) {
      const number = trees.length + 1,
        step = endlessStep(number),
        library = stretchLibrary(step);
      if (!library.length) throw new Error(`Endless step ${step} has no proved stretches`);
      const { seed: chosen, trails: ys } = library[Math.floor(pick() * library.length)],
        layout = stretchLayout(step, chosen),
        r = stretchRecipe(step),
        prev = trees[trees.length - 1],
        x0 = prev ? prev.x + r.spacing : FIRST_TREE_SECONDS * r.speed;
      layout.forEach((t) => {
        trees.push({ ...t, x: x0 + t.x });
        trails.push(null);
      });
      stretchWind(step, chosen).forEach((w) => wind.push({ ...w, from: x0 + w.from, to: x0 + w.to }));
      // Trails inside the stretch, on the paths the bot flew; filled once both trees exist.
      const first = trees.length - layout.length;
      ys.forEach((y, g) => {
        if (!y || g >= layout.length - 1) return;
        const xs = trailXs(trees[first + g], trees[first + g + 1], y.length);
        trails[first + g] = xs ? y.map((h, j) => ({ x: xs[j], y: h })) : null;
      });
    }
    return trees[i];
  };
  return {
    total: null,
    tree: grow,
    recipe: (i) => endlessRecipe(Math.max(0, i) + 1),
    trail(i) {
      grow(i + 1);
      return trails[i];
    },
    wind(x) {
      // Laid as far as the tree beyond x, so a stretch's wind is there before the Islander is.
      for (let i = trees.length; !trees.length || trees[trees.length - 1].x <= x; i++) grow(i);
      return windIn(wind, x);
    },
  };
}

/** Courses are pure functions of their key; each cache keeps at most this many. */
const CACHE_MAX = 64;
/** A course from fixed data: for tests and for proved seeds given as data. */
export function fixedCourse(trees: readonly CourseTree[], recipe: FlightRecipe, trails: readonly (readonly TrailPoint[] | null)[] = []): Course {
  return {
    total: trees.length,
    tree: (i) => {
      if (!trees[i]) throw new Error(`no tree ${i} in this course`);
      return trees[i];
    },
    trail: (i) => trails[i] ?? null,
    recipe: () => recipe,
  };
}

const courses = new Map<string, Course>();
/** The proved trails of a level seed, if the bot proved it. */
export function provedTrails(levelId: string, seed: number) {
  for (const entry of provedFlight().levels[levelId] ?? []) {
    const proved = provedEntry(entry);
    if (proved.seed === seed >>> 0) return proved.trails;
  }
  return null;
}
/** The course a level seed, or an Endless seed, is flown on. */
export function courseFor(level: FlightLevel | "endless", seed: number): Course {
  const key = `${level === "endless" ? "endless" : level.id}:${seed >>> 0}`,
    known = courses.get(key);
  if (known) return known;
  const trails = level === "endless" ? null : provedTrails(level.id, seed),
    course =
      level === "endless"
        ? endlessCourse(seed >>> 0)
        : generateCourse(() => level.recipe, level.target + EXTRA_TREES, seed >>> 0, trails ? (i) => trails[i] ?? null : undefined);
  if (courses.size >= CACHE_MAX) courses.delete(courses.keys().next().value!);
  courses.set(key, course);
  return course;
}
