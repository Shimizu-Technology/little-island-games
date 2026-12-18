/**
 * The forest a flight is flown through: trees with openings, and fruit trails between them.
 *
 * A course is data. Here it comes from a plain seeded generator; the planning bot (p2.02) will give
 * the engine proved seeds and trails along paths it really flew, through the same type. Courses are
 * pure functions of their key, built lazily (Endless never ends) and cached for speed.
 */
import { endlessRecipe, type FlightLevel, type FlightRecipe } from "./levels";
import { FIRST_TREE_SECONDS, MID_HI, MID_LO, TRUNK_MAX, TRUNK_MIN, EXTRA_TREES } from "./tuning";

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
/** Trail fruit keep this far clear of the trunks on either side. */
const TRAIL_CLEAR = 0.07;

/** A wave that moves at most `speed` (H/s) at its fastest, with amplitude `amp`. */
const waveOf = (amp: number, speed: number, phase: number): Wave => ({ amp, period: (2 * Math.PI * amp) / speed, phase });

/**
 * A course laid out lazily from a recipe per tree. Trees are drawn from one seeded stream in order
 * and trails from another, so the trails never change a tree.
 */
export function generateCourse(recipeAt: (i: number) => FlightRecipe, total: number | null, seed: number): Course {
  const trees: CourseTree[] = [],
    trails: (readonly TrailPoint[] | null)[] = [],
    nextTree = rng(seed ^ 0x7ee5),
    nextTrail = rng(seed ^ 0x7a11);
  const grow = (i: number) => {
    if (!Number.isInteger(i) || i < 0 || (total !== null && i >= total)) throw new Error(`no tree ${i} in this course`);
    while (trees.length <= i) {
      const k = trees.length,
        r = recipeAt(k),
        prev = trees[k - 1],
        width = TRUNK_MIN + nextTree() * (TRUNK_MAX - TRUNK_MIN),
        driftAmp = r.drift ? r.drift.amp[0] + nextTree() * (r.drift.amp[1] - r.drift.amp[0]) : 0,
        drift = r.drift ? waveOf(driftAmp, r.drift.speed, nextTree() * 2 * Math.PI) : null,
        breathe = r.breathe ? waveOf(r.breathe.amp, r.breathe.speed, nextTree() * 2 * Math.PI) : null,
        lo = MID_LO + driftAmp,
        hi = MID_HI - driftAmp,
        from = prev ? prev.mid : 0.5;
      // About `typical` on average, never more than `biggest`; turned back from an edge.
      const size = Math.min(r.biggest, nextTree() * 2 * r.typical);
      let sign = nextTree() < 0.5 ? -1 : 1;
      if (from + sign * size > hi || from + sign * size < lo) sign = -sign;
      const mid = Math.max(lo, Math.min(hi, from + sign * size)),
        x = prev ? prev.x + r.spacing : FIRST_TREE_SECONDS * r.speed;
      trees.push({ x, width, mid, open: r.open, drift, breathe });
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
          has = nextTrail() < TRAIL_SHARE,
          count = 3 + Math.floor(nextTrail() * 3),
          x0 = a.x + a.width / 2 + TRAIL_CLEAR,
          x1 = b.x - b.width / 2 - TRAIL_CLEAR;
        if (!has || x1 - x0 < 0.05) {
          trails.push(null);
          continue;
        }
        trails.push(
          Array.from({ length: count }, (_, j) => {
            const t = (j + 1) / (count + 1);
            return { x: x0 + (x1 - x0) * t, y: a.mid + (b.mid - a.mid) * t };
          }),
        );
      }
      return trails[i];
    },
  };
  return course;
}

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

/** Courses are pure functions of their key; the cache keeps at most this many. */
const CACHE_MAX = 64;
const courses = new Map<string, Course>();
/** The course a level seed, or an Endless seed, is flown on. */
export function courseFor(level: FlightLevel | "endless", seed: number): Course {
  const key = `${level === "endless" ? "endless" : level.id}:${seed >>> 0}`,
    known = courses.get(key);
  if (known) return known;
  const course =
    level === "endless"
      ? generateCourse((i) => endlessRecipe(i + 1), null, seed >>> 0)
      : generateCourse(() => level.recipe, level.target + EXTRA_TREES, seed >>> 0);
  if (courses.size >= CACHE_MAX) courses.delete(courses.keys().next().value!);
  courses.set(key, course);
  return course;
}
