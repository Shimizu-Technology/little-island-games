/**
 * What it takes to prove a level seed, an Endless stretch or an Endless seed (spec-fruit-bat:
 * Fairness, Endless, Fruit). Pure: scripts/arcade/prove-flight.ts searches and saves, and the
 * tests replay what was saved through the real engine.
 */
import { encodeSteps, fly, replay, SHAKY_PATTERNS, type Engine, type FlyOptions, type Step } from "./bot";
import {
  courseFor,
  generateCourse,
  joinReach,
  stretchLayout,
  stretchRecipe,
  stretchTrees,
  trailCode,
  trailHeight,
  rng,
  TRAIL_SHARE,
  trailXs,
  type Course,
  type CourseTree,
  type TrailPoint,
  type Wave,
} from "./course";
import { flightIn, flightStars, type FlightState } from "./engine";
import { type FlightLevel, type FlightRecipe } from "./levels";
import { BODY_RX, BODY_RY, EXTRA_TREES, FIRST_TREE_SECONDS, HELPER_OPEN, LIFT, RISE_PULL, TRUNK_MAX } from "./tuning";

export const HELPERS = [false, true] as const;
/** Endless seeds are flown from the start past this tree: into the second stretch of the last step. */
export const ENDLESS_PROOF_TREES = 72;
/** A level seed's trails must cover about half its gaps. */
export const TRAIL_SHARE_RANGE = [0.35, 0.65] as const;
/** A stretch keeps at least this share of its gaps with trails (its join gap has none). */
export const STRETCH_TRAILS = 0.3;
/** How many times trails may move to other gaps before a seed is rejected. */
export const TRAIL_ROUNDS = 8;

/** The real engine over a course, with the view the bot sees. */
export function engineOn(course: Course, level: FlightLevel | null) {
  const e = flightIn(course, level);
  return { ...e, engine: { step: e.step, reduce: e.reduce, view: e.view } as Engine };
}
/** Trees cleared: the body is wholly past the tree. */
export const clearX = (t: CourseTree) => t.x + t.width / 2 + BODY_RX;
const nearX = (t: CourseTree) => t.x - t.width / 2 - BODY_RX;
const ENDED = ["cleared", "over", "stopped"];
/** Whole trails counted for the gaps before tree `upTo`. */
function trailsBefore(course: Course, upTo: number) {
  let n = 0;
  for (let i = 0; i + 1 < upTo; i++) if (course.trail(i)) n++;
  return n;
}

// Trails (spec-fruit-bat: Fruit).

/** The height of a flown path at distance x, or null where it was not flown. */
export function pathAt(path: readonly [number, number][], x: number): number | null {
  if (!path.length || x < path[0][0] || x > path[path.length - 1][0]) return null;
  let lo = 0,
    hi = path.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (path[m][0] <= x) lo = m;
    else hi = m;
  }
  const [x0, y0] = path[lo],
    [x1, y1] = path[hi];
  return x1 > x0 ? y0 + ((y1 - y0) * (x - x0)) / (x1 - x0) : y0;
}
/**
 * Trails along a path the bot flew: half the gaps, picked by a seeded shuffle, 3 to 5 fruit each,
 * evenly across the gap clear of both trunks, at the path's height there.
 */
export function placeTrails(
  trees: (i: number) => CourseTree,
  gaps: number,
  seed: number,
  path: readonly [number, number][],
  banned: ReadonlySet<number> = new Set(),
): (number[] | null)[] {
  const next = rng((seed >>> 0) ^ 0x7a12),
    order = Array.from({ length: gaps }, (_, g) => g);
  for (let g = gaps - 1; g > 0; g--) {
    const k = Math.floor(next() * (g + 1));
    [order[g], order[k]] = [order[k], order[g]];
  }
  const counts = order.map(() => 3 + Math.floor(next() * 3)),
    want = Math.round(gaps * TRAIL_SHARE),
    trails: (number[] | null)[] = Array.from({ length: gaps }, () => null);
  // Gaps in shuffled order, skipping the banned ones and any the path does not cross, until half have a trail.
  let placed = 0;
  for (const g of order) {
    if (placed === want) break;
    if (banned.has(g)) continue;
    const ys = trailXs(trees(g), trees(g + 1), counts[g])?.map((x) => pathAt(path, x));
    if (!ys || !ys.every((y) => y !== null)) continue;
    trails[g] = ys.map((y) => trailHeight(trailCode(y!)));
    placed++;
  }
  return trails;
}
/** The gaps whose trail was collected whole at some moment of a flight (trees leave the state as they fall behind). */
function trailWatch() {
  const whole = new Set<number>();
  return { whole, watch: (s: FlightState) => s.trees.forEach((p, k) => p.trail?.state === "done" && whole.add(s.first + k)) };
}
const trailCount = (trails: readonly (readonly number[] | null)[]) => trails.filter(Boolean).length;

// Level seeds.

/** A level's course for one seed, with the given trails (null: none at all). */
export function levelCourse(level: FlightLevel, seed: number, trails: readonly (readonly number[] | null)[] | null): Course {
  return generateCourse(() => level.recipe, level.target + EXTRA_TREES, seed >>> 0, (i) => trails?.[i] ?? null);
}

export type Run = { ok: boolean; reason: string; steps: string; hits: number; state: FlightState };
const done = (state: FlightState, steps: Step[], ok: boolean, reason: string): Run => ({ ok, reason: ok ? "" : reason, steps: encodeSteps(steps), hits: state.lives.hit, state });

/** The bot clears the level with no hit and three stars. */
export function proveClear(level: FlightLevel, course: Course, seed: number, helper: boolean, opts: FlyOptions = {}): Run {
  const e = engineOn(course, level),
    { state, steps } = fly(e.engine, e.create(seed, helper), opts);
  const stars = flightStars(state, level),
    ok = state.phase === "cleared" && state.lives.hit === 0 && stars === 3;
  return done(state, steps, ok, `${state.phase}, ${state.lives.hit} hits, ${state.golden} golden fruit, ${stars} stars`);
}
/**
 * The bot flies every tree of the seed, the eight extras too, as if the level went on (no level
 * ends it): no hit, and every trail whole. This is the trail proof; `path` takes its flight.
 */
export function proveRoam(level: FlightLevel, course: Course, seed: number, helper: boolean, path?: [number, number][]): Run & { whole: Set<number> } {
  const e = engineOn(course, null),
    last = course.tree(course.total! - 1),
    trails = trailWatch(),
    { state, steps } = fly(e.engine, e.create(seed, helper), { stop: (s) => s.x >= clearX(last), path, watch: trails.watch });
  const want = trailsBefore(course, course.total!),
    ok = state.lives.hit === 0 && state.x >= clearX(last) && state.trails === want;
  return { ...done(state, steps, ok, `${state.lives.hit} hits, ${state.trails} of ${want} trails, x ${state.x.toFixed(3)}`), whole: trails.whole };
}
/** With a shaky hand: cleared with at most one hit. */
export function proveShakyRun(level: FlightLevel, course: Course, seed: number, helper: boolean, pattern: number): Run {
  const e = engineOn(course, level),
    { state, steps } = fly(e.engine, e.create(seed, helper), { shake: { seed, pattern } });
  return done(state, steps, state.phase === "cleared" && state.lives.hit <= 1, `${state.phase}, ${state.lives.hit} hits`);
}
/** All ten shaky patterns, Helper off and on: each cleared with at most one hit, at least eight of ten with none. */
export function proveShaky(level: FlightLevel, course: Course, seed: number) {
  const runs = HELPERS.map((helper) => Array.from({ length: SHAKY_PATTERNS }, (_, p) => proveShakyRun(level, course, seed, helper, p)));
  const ok = runs.every((r) => r.every((run) => run.ok) && r.filter((run) => run.hits === 0).length >= 8);
  return { ok, runs, reason: ok ? "" : runs.map((r, h) => `helper ${h}: ${r.map((run) => (run.ok ? run.hits : "x")).join("")}`).join("; ") };
}
/**
 * From a hover in tree `tree`'s opening: the bot flies into it, then on past every tree that is
 * left, the extras too, with no further hit; and the trail after the hit tree is still whole.
 */
export function proveHover(course: Course, seed: number, helper: boolean, tree: number): Run {
  const e = engineOn(course, null),
    last = course.tree(course.total! - 1),
    trails = trailWatch(),
    { state, steps } = fly(e.engine, e.create(seed, helper), { crash: tree, stop: (s) => s.x >= clearX(last), watch: trails.watch });
  const trailOk = !course.trail(tree) || trails.whole.has(tree),
    ok = state.lives.hit === 1 && state.hit === tree && state.x >= clearX(last) && trailOk;
  return done(state, steps, ok, `hits ${state.lives.hit} (last ${state.hit}), trail after ${trailOk ? "whole" : "not whole"}, x ${state.x.toFixed(3)}`);
}

/** The moments Helper is switched (spec: Helper in the middle of a flight, Fairness). */
export const SWITCH_MOMENTS = ["hover", "before", "inside", "after"] as const;
export type SwitchMoment = (typeof SWITCH_MOMENTS)[number];
/** Near the start, the middle and the end of a level: trees counted from 0. */
export const levelSwitchTrees = (level: FlightLevel) => [1, Math.floor(level.target / 2), level.target - 2];
/** Near the start, tree 20, tree 40 and tree 60 of Endless (counted from 1). */
export const ENDLESS_SWITCH_TREES = [2, 20, 40, 60].map((n) => n - 1);
export const switchKey = (tree: number, moment: SwitchMoment, from: boolean) => `${tree}:${moment}:${from ? "on" : "off"}`;

/** Where the harness pauses for a switch at tree `t`: in its hover, or just before, inside or just after it on the bot's flight. */
function switchWhen(t: CourseTree, index: number, moment: SwitchMoment) {
  return (s: FlightState) =>
    moment === "hover" ? s.phase === "hover" && s.hit === index : s.phase === "fly" && s.x >= (moment === "before" ? nearX(t) - 0.05 : moment === "inside" ? t.x : clearX(t) + 0.02);
}
/**
 * Helper switched at `moment` of tree `index`, starting `from` and switching to the other. The flight
 * then carries on: a level is cleared, Endless flies `beyond` more trees, with no hit but the one
 * the hover needs, and the openings already placed keep their size.
 */
export function proveSwitch(course: Course, level: FlightLevel | null, seed: number, index: number, moment: SwitchMoment, from: boolean, beyond = 12): Run {
  const e = engineOn(course, level),
    start = e.create(seed, from),
    { state, steps } = fly(e.engine, start, {
      crash: moment === "hover" ? index : null,
      interrupt: { when: switchWhen(course.tree(index), index, moment), helper: !from },
      stop: level ? undefined : (s) => s.passed >= index + 1 + beyond,
    });
  const hits = moment === "hover" ? 1 : 0,
    switched = steps.some((s) => s.input === (from ? "off" : "on")),
    kept = keepsOpenings(e.engine, start, steps, course),
    finished = level ? state.phase === "cleared" : state.passed >= index + 1 + beyond;
  return done(state, steps, finished && switched && state.lives.hit === hits && kept, `${state.phase}, ${state.lives.hit} hits, switched ${switched}, kept ${kept}, passed ${state.passed}`);
}
/**
 * Replays a run with a Helper switch and checks that every opening placed before the switch keeps
 * its size until it is let go, and every one placed after has the new Helper's size.
 */
export function keepsOpenings(engine: Engine, start: FlightState, steps: readonly Step[], course: Course): boolean {
  let kept: Map<number, number> | null = null,
    before = start,
    ok = true;
  replay(engine, start, steps, 0, (s) => {
    // The openings on screen the moment before the switch are the ones that must keep their size.
    if (!kept && s.helper !== start.helper) kept = new Map(before.trees.map((p, k) => [before.first + k, p.open]));
    before = s;
    if (!kept) return;
    s.trees.forEach((p, k) => {
      const i = s.first + k,
        want = kept!.get(i) ?? course.tree(i).open + (s.helper ? HELPER_OPEN : 0);
      if (Math.abs(p.open - want) > 1e-12) ok = false;
    });
  });
  return ok && kept !== null;
}

/** Everything one level seed must pass, with the trails it ends with. */
export type LevelProof = {
  ok: boolean;
  reason: string;
  trails: (number[] | null)[];
  clear: Run[];
  roam: Run[];
  shaky: Run[][];
  hovers: Run[][];
  switches: Record<string, Run>;
};
export function proveLevelSeed(level: FlightLevel, seed: number, opts: { full?: boolean } = {}): LevelProof {
  const total = level.target + EXTRA_TREES,
    fail = (reason: string, trails: (number[] | null)[] = []): LevelProof => ({ ok: false, reason, trails, clear: [], roam: [], shaky: [], hovers: [], switches: {} });
  // The path: the bot flies every tree with no trails, Helper off.
  const bare = levelCourse(level, seed, null),
    path: [number, number][] = [],
    first = proveRoam(level, bare, seed, false, path);
  if (!first.ok) return fail(`no clean flight: ${first.reason}`);
  const banned = new Set<number>();
  let trails = placeTrails(bare.tree, total - 1, seed, path);
  // Trails the bot cannot collect whole, Helper off or on, or after a hit tree, move to other gaps; then everything is proved again.
  for (let round = 0; round < TRAIL_ROUNDS; round++) {
    const course = levelCourse(level, seed, trails),
      roam = HELPERS.map((h) => proveRoam(level, course, seed, h)),
      missed = new Set<number>();
    roam.forEach((r) => trails.forEach((t, g) => t && !r.whole.has(g) && missed.add(g)));
    if (roam.some((r) => r.state.lives.hit > 0)) return fail(`roam: ${roam.map((r) => r.reason).join(" / ")}`, trails);
    const hovers = opts.full === false ? [] : HELPERS.map((h) => Array.from({ length: total }, (_, i) => proveHover(course, seed, h, i)));
    hovers.forEach((byTree) =>
      byTree.forEach((r, i) => {
        if (!r.ok && r.state.lives.hit === 1 && r.state.x >= clearX(course.tree(total - 1)) && trails[i]) missed.add(i);
      }),
    );
    if (missed.size) {
      missed.forEach((g) => banned.add(g));
      trails = placeTrails(bare.tree, total - 1, seed, path, banned);
      continue;
    }
    const share = trailCount(trails) / (total - 1);
    if (share < TRAIL_SHARE_RANGE[0] || share > TRAIL_SHARE_RANGE[1]) return fail(`trail share ${share.toFixed(2)}`, trails);
    const badHover = hovers.flatMap((byTree, h) => byTree.map((r, i) => (r.ok ? null : `hover ${i} helper ${h}: ${r.reason}`))).find(Boolean);
    if (badHover) return fail(badHover, trails);
    const clear = HELPERS.map((h) => proveClear(level, course, seed, h));
    if (!clear.every((r) => r.ok)) return fail(`clear: ${clear.map((r) => r.reason).join(" / ")}`, trails);
    if (opts.full === false) return { ok: true, reason: "", trails, clear, roam, shaky: [], hovers, switches: {} };
    const shaky = proveShaky(level, course, seed);
    if (!shaky.ok) return fail(`shaky: ${shaky.reason}`, trails);
    const switches: Record<string, Run> = {};
    for (const tree of levelSwitchTrees(level))
      for (const moment of SWITCH_MOMENTS)
        for (const from of HELPERS) {
          const r = proveSwitch(course, level, seed, tree, moment, from);
          if (!r.ok) return fail(`switch ${switchKey(tree, moment, from)}: ${r.reason}`, trails);
          switches[switchKey(tree, moment, from)] = r;
        }
    return { ok: true, reason: "", trails, clear, roam, shaky: shaky.runs, hovers, switches };
  }
  return fail("trails never settled", trails);
}

// Endless stretches.

/** Lowest, middle and highest: where the opening before a stretch may sit, and where in it the glider comes through. */
export const ENTRY_HEIGHTS = [-1, 0, 1] as const;
export type EntryHeight = (typeof ENTRY_HEIGHTS)[number];
/**
 * Seconds added before the stretch, so moving openings and gusts meet the glider at other moments.
 * They run 0.35 s apart over the longest swing an opening has (2π · 0.03 / 0.06 ≈ 3.14 s), so any
 * moment of arrival is within 0.175 s of a proved one, when no opening has moved more than about 0.01 H.
 */
export const LEAD_GAP = 0.35;
export const ENTRY_LEADS = Array.from({ length: 9 }, (_, k) => Math.round(k * LEAD_GAP * 100) / 100);
/**
 * How a stretch is entered. `prev` is the step of the stretch before it (null for the first, which
 * starts from the hover before the first tap); the join tree is that stretch's last tree.
 */
export type StretchEntry = { prev: number | null; height: EntryHeight; how: "fly" | "hover"; lead: number; helper: boolean };
/** The steps that can come before a stretch at `step`: the step before, and the last step after itself. */
export const prevSteps = (step: number) => (step === 0 ? [null] : step === 6 ? [5, 6] : [step - 1]);
/** Every entry a stretch is proved from. Where openings move or wind blows, it is met at every lead. */
export function stretchEntries(step: number): StretchEntry[] {
  const leads = stretchRecipe(step).drift || stretchRecipe(step).gust ? ENTRY_LEADS : [0];
  return HELPERS.flatMap((helper) =>
    prevSteps(step).flatMap((prev): StretchEntry[] =>
      prev === null
        ? [{ prev, height: 0 as EntryHeight, how: "fly" as const, lead: 0, helper }]
        : ENTRY_HEIGHTS.flatMap((height) => [
            ...leads.map((lead) => ({ prev, height, how: "fly" as const, lead, helper })),
            { prev, height, how: "hover" as const, lead: 0, helper },
          ]),
    ),
  );
}
export const entryKey = (e: StretchEntry) => `${e.prev ?? "start"}:${e.height}:${e.how}:${e.lead}:${e.helper ? "on" : "off"}`;

/** A course from a list of trees, recipes and trails. */
function listCourse(trees: readonly CourseTree[], recipes: readonly FlightRecipe[], trails: readonly (readonly TrailPoint[] | null)[]): Course {
  return {
    total: trees.length,
    tree: (i) => {
      if (!trees[i]) throw new Error(`no tree ${i} in this course`);
      return trees[i];
    },
    trail: (i) => trails[i] ?? null,
    recipe: (i) => recipes[Math.max(0, Math.min(recipes.length - 1, i))],
  };
}
/**
 * The world a stretch is proved in: the open sky of a start, the last tree of the stretch before
 * (the join tree, at the lowest, middle or highest height a stretch may end at, and swinging as far
 * as any opening does when that step's openings move), then the stretch at its step, with its own
 * drift and the step's wind.
 */
export function stretchWorld(step: number, seed: number, trails: readonly (readonly number[] | null)[], entry: Pick<StretchEntry, "prev" | "height" | "lead">): { course: Course; join: number } {
  const r = stretchRecipe(step),
    layout = stretchLayout(step, seed),
    trees: CourseTree[] = [],
    recipes: FlightRecipe[] = [];
  if (entry.prev !== null) {
    const p = stretchRecipe(entry.prev);
    trees.push({ x: (FIRST_TREE_SECONDS + entry.lead) * p.speed, width: TRUNK_MAX, mid: 0.5 + entry.height * joinReach(entry.prev), open: p.open, drift: joinDrift(entry), breathe: null });
    recipes.push(p);
  }
  const x0 = trees.length ? trees[0].x + r.spacing : FIRST_TREE_SECONDS * r.speed,
    join = trees.length;
  layout.forEach((t) => {
    trees.push({ ...t, x: x0 + t.x });
    recipes.push(r);
  });
  const placed: (TrailPoint[] | null)[] = trees.map(() => null);
  trails.forEach((ys, g) => {
    const xs = ys && trailXs(trees[join + g], trees[join + g + 1], ys.length);
    if (ys && xs) placed[join + g] = ys.map((y, j) => ({ x: xs[j], y }));
  });
  return { course: listCourse(trees, recipes, placed), join };
}
/** The join tree's swing when the step before has moving openings: the widest, a third of a turn apart for each height. */
function joinDrift(entry: Pick<StretchEntry, "prev" | "height">): Wave | null {
  const d = entry.prev === null ? null : stretchRecipe(entry.prev).drift;
  if (!d) return null;
  const amp = d.amp[1];
  return { amp, period: (2 * Math.PI * amp) / d.speed, phase: ((entry.height + 1) * 2 * Math.PI) / 3 };
}
/** The flight seed of one entry case: it sets the wind's schedule, so each case meets the gusts differently. */
export const caseSeed = (seed: number, k: number) => (Math.imul((seed >>> 0) ^ 0x51e7, 0x9e3779b1) + Math.imul(k + 1, 0x85ebca6b)) >>> 0;
const HALF_LIFT = (LIFT * LIFT) / (4 * RISE_PULL);
/** The run-up of a flying entry: holds the glider at the lowest, middle or highest band through the join tree's opening. */
function runUp(join: CourseTree, height: EntryHeight) {
  const edge = join.open / 2 - BODY_RY - 0.02 - (join.drift?.amp ?? 0),
    floor = height < 0 ? join.mid - edge : height > 0 ? join.mid + edge - 2 * HALF_LIFT : join.mid - HALF_LIFT;
  return { wants: (s: FlightState) => s.vy <= 0 && s.y <= floor, until: (s: FlightState) => s.x >= clearX(join) };
}

/** One entry of a stretch: through to the end of its last tree, with no hit but the hover's. `trailsWhole` asks for every trail too. */
export function proveStretchEntry(
  step: number,
  seed: number,
  trails: readonly (readonly number[] | null)[],
  entry: StretchEntry,
  k: number,
  opts: { trailsWhole?: boolean; path?: [number, number][] } = {},
): Run & { whole: Set<number> } {
  const { course, join } = stretchWorld(step, seed, trails, entry),
    e = engineOn(course, null),
    last = course.tree(course.total! - 1),
    start = e.create(caseSeed(seed, k), entry.helper),
    joinTree = join ? course.tree(0) : null,
    watched = trailWatch(),
    { state, steps } = fly(e.engine, start, {
      watch: watched.watch,
      crash: entry.how === "hover" ? 0 : null,
      driver: entry.how === "fly" && joinTree ? runUp(joinTree, entry.height) : null,
      stop: (s) => s.x >= clearX(last),
      path: opts.path,
    });
  const hits = entry.how === "hover" ? 1 : 0,
    whole = !opts.trailsWhole || state.trails === trailCount(trails),
    ok = state.lives.hit === hits && state.x >= clearX(last) && whole;
  return { ...done(state, steps, ok, `${entryKey(entry)}: ${state.lives.hit} hits (tree ${state.hit}), trails ${state.trails}/${trailCount(trails)}, x ${state.x.toFixed(3)}`), whole: new Set([...watched.whole].map((i) => i - join)) };
}
/** From a hover in stretch tree `tree` (0 is its first): on to its end with no further hit, the trail after it whole. */
export function proveStretchHover(step: number, seed: number, trails: readonly (readonly number[] | null)[], tree: number, helper: boolean): Run {
  const entry: StretchEntry = { prev: step === 0 ? null : step - 1, height: 0, how: "fly", lead: 0, helper },
    { course, join } = stretchWorld(step, seed, trails, entry),
    e = engineOn(course, null),
    last = course.tree(course.total! - 1),
    index = join + tree,
    watched = trailWatch(),
    { state, steps } = fly(e.engine, e.create(caseSeed(seed, 1000 + tree), helper), { crash: index, stop: (s) => s.x >= clearX(last), watch: watched.watch });
  const trailOk = !trails[tree] || watched.whole.has(index),
    ok = state.lives.hit === 1 && state.hit === index && state.x >= clearX(last) && trailOk;
  return done(state, steps, ok, `hover ${tree} helper ${helper}: ${state.lives.hit} hits (tree ${state.hit}), trail after ${trailOk ? "whole" : "not whole"}`);
}

/** The shape every stretch keeps: it starts and ends near the middle (so joins hold), and its gaps keep the step's limits. */
export function stretchProblems(step: number, seed: number): string[] {
  const layout = stretchLayout(step, seed),
    r = stretchRecipe(step),
    reach = joinReach(step),
    out: string[] = [];
  if (layout.length !== stretchTrees(step)) out.push(`${layout.length} trees`);
  if (Math.abs(layout[0].mid - 0.5) > reach + 1e-9) out.push(`starts at ${layout[0].mid.toFixed(3)}`);
  if (Math.abs(layout[layout.length - 1].mid - 0.5) > reach + 1e-9) out.push(`ends at ${layout[layout.length - 1].mid.toFixed(3)}`);
  layout.forEach((t, k) => k && Math.abs(t.mid - layout[k - 1].mid) > r.biggest + 1e-9 && out.push(`change ${k}`));
  return out;
}

export type StretchProof = { ok: boolean; reason: string; trails: (number[] | null)[]; entries: { entry: StretchEntry; run: Run }[]; hovers: Run[][] };
export function proveStretch(step: number, seed: number): StretchProof {
  const fail = (reason: string, trails: (number[] | null)[] = []): StretchProof => ({ ok: false, reason, trails, entries: [], hovers: [] });
  const problems = stretchProblems(step, seed);
  if (problems.length) return fail(problems.join(", "));
  const n = stretchTrees(step),
    entries = stretchEntries(step),
    plain = entries.findIndex((e) => !e.helper && e.height === 0 && e.how === "fly" && e.lead === 0),
    path: [number, number][] = [],
    first = proveStretchEntry(step, seed, [], entries[plain], plain, { path });
  if (!first.ok) return fail(`no clean flight: ${first.reason}`);
  const { course: bare, join } = stretchWorld(step, seed, [], entries[plain]);
  const banned = new Set<number>();
  let trails = placeTrails((i) => bare.tree(join + i), n - 1, seed, path);
  for (let round = 0; round < TRAIL_ROUNDS; round++) {
    const missed = new Set<number>(),
      whole = HELPERS.map((helper) => {
        const k = entries.findIndex((e) => e.helper === helper && e.height === 0 && e.how === "fly" && e.lead === 0);
        return proveStretchEntry(step, seed, trails, entries[k], k, { trailsWhole: true });
      });
    whole.forEach((r) => trails.forEach((t, g) => t && !r.whole.has(g) && missed.add(g)));
    if (whole.some((r) => r.state.lives.hit > 0)) return fail(whole.map((r) => r.reason).join(" / "), trails);
    const hovers = HELPERS.map((helper) => Array.from({ length: n }, (_, t) => proveStretchHover(step, seed, trails, t, helper)));
    hovers.forEach((byTree) => byTree.forEach((r, t) => !r.ok && r.state.lives.hit === 1 && trails[t] && missed.add(t)));
    if (missed.size) {
      missed.forEach((g) => banned.add(g));
      trails = placeTrails((i) => bare.tree(join + i), n - 1, seed, path, banned);
      continue;
    }
    const badHover = hovers.flat().find((r) => !r.ok);
    if (badHover) return fail(badHover.reason, trails);
    if (trailCount(trails) < Math.ceil((n - 1) * STRETCH_TRAILS)) return fail(`only ${trailCount(trails)} trails`, trails);
    const runs: { entry: StretchEntry; run: Run }[] = [];
    for (const [k, entry] of entries.entries()) {
      const run = proveStretchEntry(step, seed, trails, entry, k);
      if (!run.ok) return fail(run.reason, trails);
      runs.push({ entry, run });
    }
    return { ok: true, reason: "", trails, entries: runs, hovers };
  }
  return fail("trails never settled", trails);
}

// Endless seeds, as served.

/** The bot flies an Endless seed from the start past ENDLESS_PROOF_TREES trees with no hit. */
export function proveEndlessSeed(seed: number, helper: boolean): Run {
  const course = courseFor("endless", seed),
    e = engineOn(course, null),
    { state, steps } = fly(e.engine, e.create(seed, helper), { stop: (s) => s.passed >= ENDLESS_PROOF_TREES });
  return done(state, steps, state.lives.hit === 0 && state.passed >= ENDLESS_PROOF_TREES && !ENDED.includes(state.phase), `${state.lives.hit} hits (tree ${state.hit}), passed ${state.passed}`);
}
/** Helper switched in Endless, near the start, at trees 20, 40 and 60. */
export function proveEndlessSwitch(seed: number, index: number, moment: SwitchMoment, from: boolean): Run {
  return proveSwitch(courseFor("endless", seed), null, seed, index, moment, from);
}

