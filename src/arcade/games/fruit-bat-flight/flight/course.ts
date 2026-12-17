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
import { BOTTOM, FIRST_TREE_SECONDS, MID_HI, MID_LO, TOP, TRUNK_MAX, TRUNK_MIN, EXTRA_TREES } from "./tuning";

/** A wave in time: amp · sin(2π t / period + phase). */
export type Wave = { readonly amp: number; readonly period: number; readonly phase: number };
/** A tree as laid out. `open` is its opening's height with Helper off. */
export type CourseTree = {
  readonly x: number;
  readonly width: number;
  readonly mid: number;
  readonly open: number;
  readonly drift: Wave | null;
  readonly breathe: Wave | null;
};
export type TrailPoint = { readonly x: number; readonly y: number };
export type Course = {
  /** Trees in a level's seed (its number plus the extras); null for Endless, which never ends. */
  readonly total: number | null;
  /** Tree i, counting from 0 (tree number i + 1). */
  tree(i: number): CourseTree;
  /** The fruit trail between tree i and tree i + 1, if there is one: 3 to 5 points in order. */
  trail(i: number): readonly TrailPoint[] | null;
  /** The pace, wind and tailwind while the Islander is approaching tree i. */
  recipe(i: number): FlightRecipe;
};

export const waveAt = (w: Wave | null, t: number) => (w ? w.amp * Math.sin((2 * Math.PI * t) / w.period + w.phase) : 0);
/** Where an opening's middle is at `t` seconds of flying. */
export const midAt = (tree: CourseTree, t: number) => tree.mid + waveAt(tree.drift, t);
/** An opening's height at `t`, from the height it was placed with. */
export const openAt = (tree: CourseTree, open: number, t: number) => open + waveAt(tree.breathe, t);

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

/** Where a trail's fruit sit across the gap from tree a to tree b: evenly, clear of both trunks. */
export function trailXs(a: CourseTree, b: CourseTree, count: number): number[] | null {
  const x0 = a.x + a.width / 2 + TRAIL_CLEAR,
    x1 = b.x - b.width / 2 - TRAIL_CLEAR;
  if (x1 - x0 < TRAIL_ROOM) return null;
  return Array.from({ length: count }, (_, j) => x0 + ((x1 - x0) * (j + 1)) / (count + 1));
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
 * A course laid out lazily from a recipe per tree. Trees are drawn from one seeded stream in order
 * and trails from another, so the trails never change a tree. `trailYs`, when given, places each
 * trail's fruit at those heights (a path the bot flew); otherwise trails run straight between middles.
 */
export function generateCourse(recipeAt: (i: number) => FlightRecipe, total: number | null, seed: number, trailYs?: (i: number) => readonly number[] | null): Course {
  const trees: CourseTree[] = [],
    trails: (readonly TrailPoint[] | null)[] = [],
    nextTree = rng(seed ^ 0x7ee5),
    plan = trailPlan(seed);
  const grow = (i: number) => {
    if (!Number.isInteger(i) || i < 0 || (total !== null && i >= total)) throw new Error(`no tree ${i} in this course`);
    while (trees.length <= i) {
      const k = trees.length,
        r = recipeAt(k),
        prev = trees[k - 1];
      trees.push(drawTree(r, prev, nextTree, prev ? prev.x + r.spacing : FIRST_TREE_SECONDS * r.speed));
    }
    return trees[i];
  };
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
            xs = ys && trailXs(a, b, ys.length);
          trails.push(ys && xs ? ys.map((y, j) => ({ x: xs[j], y })) : null);
          continue;
        }
        const xs = trailXs(a, b, count);
        trails.push(has && xs ? xs.map((x, j) => ({ x, y: a.mid + ((b.mid - a.mid) * (j + 1)) / (count + 1) })) : null);
      }
      return trails[i];
    },
  };
  return course;
}

// Proved trails as text: per gap "." for none, or the number of fruit then one letter per fruit's height.
const LETTERS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_";
const STEPS = LETTERS.length - 1;
/** A height a trail fruit may sit at: the soft edges' range in 63 even steps. */
export const trailHeight = (code: number) => BOTTOM + ((TOP - BOTTOM) * code) / STEPS;
export const trailCode = (y: number) => Math.max(0, Math.min(STEPS, Math.round(((y - BOTTOM) / (TOP - BOTTOM)) * STEPS)));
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
    const n = Number(text[k]);
    if (!(n >= 3 && n <= 5)) throw new Error(`bad trail text at ${k}: ${text}`);
    out.push([...text.slice(k + 1, k + 1 + n)].map((c) => trailHeight(LETTERS.indexOf(c))));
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
  for (let k = 0; k < n; k++) trees.push(drawTree(r, trees[k - 1], next, k * r.spacing, k === 0 || k === n - 1 ? joinReach(step) : k >= n - 3 ? joinReach(step) * 2 : undefined));
  if (stretchCache.size >= CACHE_MAX) stretchCache.delete(stretchCache.keys().next().value!);
  stretchCache.set(key, trees);
  return trees;
}

/** The proved stretch library of a step. Endless refuses to run past a step that has none. */
export function stretchLibrary(step: number) {
  return (provedFlight.endless[step] ?? []).map(provedEntry);
}

/**
 * Endless for one seed: stretch after stretch, each picked from its step's proved library. Trails
 * come with each stretch; the gap of a join has none.
 */
function endlessCourse(seed: number): Course {
  const trees: CourseTree[] = [],
    trails: (readonly TrailPoint[] | null)[] = [],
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
  for (const entry of provedFlight.levels[levelId] ?? []) {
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
