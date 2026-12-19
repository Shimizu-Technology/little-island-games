/**
 * What it takes to prove a level seed, an Endless stretch or an Endless seed (spec-fruit-bat:
 * Fairness, Endless, Fruit). Pure: scripts/arcade/prove-flight.ts searches and saves, and the
 * tests replay what was saved through the real engine.
 */
import { encodeSteps, expectationFor, fly, replay, SHAKY_PATTERNS, type Engine, type FlyOptions, type Step } from "./bot";
import {
  courseFor,
  generateCourse,
  JOIN_PHASE,
  joinReach,
  midAt,
  openAt,
  rng,
  stretchLayout,
  stretchRecipe,
  stretchTrees,
  stretchWind,
  trailBand,
  trailInBand,
  TRAIL_SHARE,
  TRAIL_LEAD,
  trailXs,
  windIn,
  type Course,
  type CourseTree,
  type TrailPoint,
  type Wave,
  type WindSpan,
} from "./course";
import { flightIn, flightStars, type FlightState } from "./engine";
import { type FlightLevel, type FlightRecipe } from "./levels";
import { BODY_RX, BODY_RY, BOTTOM, DT, EXTRA_TREES, FIRST_TREE_SECONDS, HELPER_OPEN, LIFT, RISE_PULL, TOP, TRUNK_MAX } from "./tuning";

export const HELPERS = [false, true] as const;
/** Endless seeds are flown from the start past this tree: far deeper than any child flies. */
export const ENDLESS_PROOF_TREES = 200;
/** A level seed's trails must cover about half its gaps. */
export const TRAIL_SHARE_RANGE = [0.35, 0.65] as const;
/** A stretch keeps a trail in at least this many of its gaps (its join gap has none). */
export const STRETCH_TRAILS = 4;
/** How many times trails may move to other gaps before a seed is rejected. */
export const TRAIL_ROUNDS = 8;

/**
 * The real engine over a course, with the view the bot sees, and what the course's world teaches
 * about its moving openings (a level's world, from its first tree's recipe; Endless and World 1 keep
 * the expectation they were proved with).
 */
export function engineOn(course: Course, level: FlightLevel | null) {
  const e = flightIn(course, level);
  return { ...e, engine: { step: e.step, reduce: e.reduce, view: e.view, expect: expectationFor(level ? level.recipe : course.recipe(0)) } as Engine };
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
/** Samples across a trunk for `crossingBand`, and how far an opening's edge can move between two of them. */
const CROSSING_SAMPLES = 128;
const CROSSING_SLACK = 0.001;
/**
 * The heights the body fits through a tree's opening all the way past its trunk, Helper off. An
 * opening that moves by the Islander's place (`pace`) is exactly where it will be as they pass it, so
 * this is its true band, not the band for wherever it might have drifted; a still opening's is its own.
 */
export function crossingBand(t: CourseTree): [number, number] {
  if ((t.drift || t.breathe) && !t.pace) return [...trailBand(t)];
  const zone = t.width / 2 + BODY_RX;
  let lo = -Infinity,
    hi = Infinity;
  for (let k = 0; k <= CROSSING_SAMPLES; k++) {
    const x = t.x - zone + (2 * zone * k) / CROSSING_SAMPLES,
      mid = midAt(t, 0, x),
      open = openAt(t, t.open, 0, x);
    lo = Math.max(lo, mid - open / 2 + BODY_RY + CROSSING_SLACK);
    hi = Math.min(hi, mid + open / 2 - BODY_RY - CROSSING_SLACK);
  }
  return [lo, hi];
}
/**
 * How Worlds 2 to 6 place trails: every fruit exactly on the path the bot flew, and a trail's last
 * fruit inside `last(gap)`, the band the body fits through the next opening as it is passed, so a
 * line always leads to where the glider fits. (World 1 and Endless keep every fruit inside the next
 * opening's band wherever it drifts, as they were proved.)
 */
export type TrailRule = { last: (gap: number) => readonly [number, number]; short?: ReadonlySet<number> };
/** Worlds 2 to 6's rule for a course's trees. */
export const pathRule = (trees: (i: number) => CourseTree): TrailRule => ({ last: (g) => crossingBand(trees(g + 1)) });
/**
 * Trails along a path the bot flew: half the gaps (or `most`), picked by a seeded shuffle, 3 to 5 fruit each,
 * evenly across the gap clear of both trunks, at the path's height there, kept inside the band the
 * body fits through the next opening wherever it has drifted (`trailBand`). With a `rule` (Worlds 2
 * to 6), a gap whose flown path puts the last fruit outside the rule's band gets no trail, and no
 * fruit is moved off the path, beyond the step its height is saved to; the rule's `short` gaps
 * carry 3 fruit.
 */
export function placeTrails(
  trees: (i: number) => CourseTree,
  gaps: number,
  seed: number,
  path: readonly [number, number][],
  banned: ReadonlySet<number> = new Set(),
  rule?: TrailRule,
  most = Math.round(gaps * TRAIL_SHARE),
): (number[] | null)[] {
  const next = rng((seed >>> 0) ^ 0x7a12),
    order = Array.from({ length: gaps }, (_, g) => g);
  for (let g = gaps - 1; g > 0; g--) {
    const k = Math.floor(next() * (g + 1));
    [order[g], order[k]] = [order[k], order[g]];
  }
  const counts = order.map(() => 3 + Math.floor(next() * 3)),
    want = most,
    trails: (number[] | null)[] = Array.from({ length: gaps }, () => null);
  // Gaps in shuffled order, skipping the banned ones and any the path does not cross, until half have a trail.
  let placed = 0;
  for (const g of order) {
    if (placed === want) break;
    if (banned.has(g)) continue;
    const xs = trailXs(trees(g), trees(g + 1), rule?.short?.has(g) ? 3 : counts[g], rule ? TRAIL_LEAD : 0),
      ys = xs?.map((x) => pathAt(path, x));
    if (!xs || !ys || !ys.every((y) => y !== null)) continue;
    if (rule) {
      const last = rule.last(g),
        bands = ys.map((_, j): readonly [number, number] => (j === ys.length - 1 ? last : [BOTTOM, TOP]));
      if (!ys.every((y, j) => y! >= bands[j][0] && y! <= bands[j][1])) continue;
      trails[g] = ys.map((y, j) => trailInBand(y!, bands[j]));
    } else {
      const band = trailBand(trees(g + 1));
      trails[g] = ys.map((y) => trailInBand(y!, band));
    }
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

/**
 * Worlds 2 to 6: whether, after flying into tree `tree` and hovering in its opening, the bot collects
 * the trail just after it whole. After a hit the glider always waits in the middle of that opening,
 * so this depends on that trail, not on the trails before it.
 */
export function hoverTakesTrail(course: Course, seed: number, helper: boolean, tree: number): boolean {
  const e = engineOn(course, null),
    trails = trailWatch(),
    after = course.tree(tree + 1),
    { state } = fly(e.engine, e.create(seed, helper), { crash: tree, stop: (s) => s.x >= clearX(after) || s.lives.hit > 1, watch: trails.watch });
  return state.lives.hit === 1 && trails.whole.has(tree);
}

/** The moments Helper is switched (spec: Helper in the middle of a flight, Fairness). */
export const SWITCH_MOMENTS = ["hover", "before", "inside", "after"] as const;
export type SwitchMoment = (typeof SWITCH_MOMENTS)[number];
/** Near the start, the middle and the end of a level: trees counted from 0. */
export const levelSwitchTrees = (level: FlightLevel) => [1, Math.floor(level.target / 2), level.target - 2];
/**
 * Near the start, tree 20, tree 40 and tree 60 of Endless (counted from 1). "Near the start" is the
 * first tree, so each switch, and the eight trees that keep their openings, sit in one stretch.
 */
export const ENDLESS_SWITCH_TREES = [1, 20, 40, 60].map((n) => n - 1);
export const switchKey = (tree: number, moment: SwitchMoment, from: boolean) => `${tree}:${moment}:${from ? "on" : "off"}`;

/** Where the harness pauses for a switch at tree `index`: in its hover, or just before, inside or just after it on the bot's flight. */
export function switchWhen(t: CourseTree, index: number, moment: SwitchMoment) {
  return (s: FlightState) =>
    moment === "hover" ? s.phase === "hover" && s.hit === index : s.phase === "fly" && s.x >= (moment === "before" ? nearX(t) - 0.05 : moment === "inside" ? t.x : clearX(t) + 0.02);
}
/**
 * Replays a run with a Helper switch and checks it was made where it was meant to be: the moment
 * the pause came, that place was just reached (a tick earlier it was not), and only one switch.
 */
export function switchedAt(engine: Engine, start: FlightState, steps: readonly Step[], course: Course, index: number, moment: SwitchMoment): boolean {
  const k = steps.findIndex((x) => x.input === "pause"),
    when = switchWhen(course.tree(index), index, moment);
  if (k < 0 || steps.filter((x) => x.input === "pause").length !== 1 || steps.filter((x) => x.input === "on" || x.input === "off").length !== 1) return false;
  let s = replay(engine, start, steps.slice(0, k), 0),
    before: FlightState | null = null;
  while (s.phase === "fly" && s.time < steps[k].time) {
    before = s;
    s = engine.step(s, { type: "tick" }, DT);
  }
  if (s.time !== steps[k].time || !when(s)) return false;
  return moment === "hover" || (before !== null && !when(before));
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
    switched = steps.some((s) => s.input === (from ? "off" : "on")) && switchedAt(e.engine, start, steps, course, index, moment),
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
  let rule = level.recipe.heights ? pathRule(bare.tree) : undefined;
  if (rule) {
    // Worlds 2 to 6, Helper off: with no hit the bot flies the same line, trails or not, so the
    // shaky runs with no hit are the same on the bare course. Too few of them, and nothing else matters.
    const clean = Array.from({ length: SHAKY_PATTERNS }, (_, p) => proveShakyRun(level, bare, seed, false, p)).filter((r) => r.hits === 0).length;
    if (clean < 8) return fail(`shaky: ${clean} of ${SHAKY_PATTERNS} with no hit, Helper off`);
    // A trail on every gap the rule allows; each one the bot cannot collect after a hit in the tree
    // before it, Helper off or on, gets 3 fruit, and if it still cannot, none. The rounds below
    // prove the chosen trails again in full.
    const takes = (rule: TrailRule) => {
      const every = placeTrails(bare.tree, total - 1, seed, path, banned, rule, total - 1),
        probe = levelCourse(level, seed, every);
      return every.map((t, g) => (t ? HELPERS.every((h) => hoverTakesTrail(probe, seed, h, g)) : null));
    };
    const long = takes(rule),
      short = new Set(long.flatMap((ok, g) => (ok === false ? [g] : []))),
      again = takes({ ...rule, short });
    long.forEach((ok, g) => ok === null && banned.add(g));
    short.forEach((g) => again[g] !== true && banned.add(g));
    rule = { ...rule, short: new Set([...short].filter((g) => again[g] === true)) };
  }
  let trails = placeTrails(bare.tree, total - 1, seed, path, banned, rule);
  // Trails the bot cannot collect whole, Helper off or on, or after a hit tree, move to other gaps; then everything is proved again.
  // Worlds 2 to 6 spend a round on each set of trails the roams turn down, so they may take more.
  for (let round = 0; round < (rule ? 2 * TRAIL_ROUNDS : TRAIL_ROUNDS); round++) {
    // Worlds 2 to 6: trails only ever move away from gaps, so too few placed can never become enough.
    if (rule && trailCount(trails) / (total - 1) < TRAIL_SHARE_RANGE[0]) return fail(`trail share ${(trailCount(trails) / (total - 1)).toFixed(2)}`, trails);
    const course = levelCourse(level, seed, trails),
      roam = HELPERS.map((h) => proveRoam(level, course, seed, h)),
      missed = new Set<number>();
    roam.forEach((r) => trails.forEach((t, g) => t && !r.whole.has(g) && missed.add(g)));
    if (roam.some((r) => r.state.lives.hit > 0)) return fail(`roam: ${roam.map((r) => r.reason).join(" / ")}`, trails);
    // Worlds 2 to 6 fly the hovers only once both roams take every trail: the same proof, done once.
    if (rule && missed.size) {
      missed.forEach((g) => banned.add(g));
      trails = placeTrails(bare.tree, total - 1, seed, path, banned, rule);
      continue;
    }
    const hovers = opts.full === false ? [] : HELPERS.map((h) => Array.from({ length: total }, (_, i) => proveHover(course, seed, h, i)));
    hovers.forEach((byTree) =>
      byTree.forEach((r, i) => {
        if (!r.ok && r.state.lives.hit === 1 && r.state.x >= clearX(course.tree(total - 1)) && trails[i]) missed.add(i);
      }),
    );
    if (missed.size) {
      missed.forEach((g) => banned.add(g));
      trails = placeTrails(bare.tree, total - 1, seed, path, banned, rule);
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
 * How a stretch is entered. `prev` is the step of the stretch before it (null for the first, which
 * starts from the hover before the first tap); the join tree is that stretch's last tree. Drift and
 * wind go by place, so how long the flight took to get here changes nothing.
 */
export type StretchEntry = { prev: number | null; height: EntryHeight; how: "fly" | "hover"; helper: boolean };
/** The steps that can come before a stretch at `step`: the step before, and the last step after itself. */
export const prevSteps = (step: number) => (step === 0 ? [null] : step === 6 ? [5, 6] : [step - 1]);
/** Every entry a stretch is proved from: each step before it, each height, flown through or from a hover in the join tree, Helper off and on. */
export function stretchEntries(step: number): StretchEntry[] {
  return HELPERS.flatMap((helper) =>
    prevSteps(step).flatMap((prev): StretchEntry[] =>
      prev === null
        ? [{ prev, height: 0, how: "fly", helper }]
        : ENTRY_HEIGHTS.flatMap((height): StretchEntry[] => [
            { prev, height, how: "fly", helper },
            { prev, height, how: "hover", helper },
          ]),
    ),
  );
}
export const entryKey = (e: StretchEntry) => `${e.prev ?? "start"}:${e.height}:${e.how}:${e.helper ? "on" : "off"}`;
/** The stretch tree a Helper switch is proved at, for the steps where Endless lists one (trees 1, 20, 40 and 60). */
export const stretchSwitchTree = (step: number) => (step % 2 === 0 ? 0 : null);

/**
 * One way through a stretch: an entry (flown through the join tree, or from a hover in it); a hover
 * in one of its own trees after a flown entry; or Helper switched at one of its trees after a flown
 * entry, Helper `entry.helper` before the switch.
 */
export type StretchCase =
  | { kind: "entry"; entry: StretchEntry }
  | { kind: "hover"; entry: StretchEntry; tree: number }
  | { kind: "switch"; entry: StretchEntry; tree: number; moment: SwitchMoment };
export const caseKey = (c: StretchCase) =>
  c.kind === "entry" ? `entry ${entryKey(c.entry)}` : c.kind === "hover" ? `hover ${c.tree} ${entryKey(c.entry)}` : `switch ${c.tree} ${c.moment} ${entryKey(c.entry)}`;
/** Every case a stretch is proved in: every entry, a hover in every tree from every flown entry, and the switches. */
export function stretchCases(step: number): StretchCase[] {
  const entries = stretchEntries(step),
    flown = entries.filter((e) => e.how === "fly"),
    at = stretchSwitchTree(step);
  return [
    ...entries.map((entry): StretchCase => ({ kind: "entry", entry })),
    ...flown.flatMap((entry) => Array.from({ length: stretchTrees(step) }, (_, tree): StretchCase => ({ kind: "hover", entry, tree }))),
    ...(at === null ? [] : flown.flatMap((entry) => SWITCH_MOMENTS.map((moment): StretchCase => ({ kind: "switch", entry, tree: at, moment })))),
  ];
}

/** A course from a list of trees, recipes, trails and wind. */
function listCourse(trees: readonly CourseTree[], recipes: readonly FlightRecipe[], trails: readonly (readonly TrailPoint[] | null)[], wind: readonly WindSpan[]): Course {
  return {
    total: trees.length,
    tree: (i) => {
      if (!trees[i]) throw new Error(`no tree ${i} in this course`);
      return trees[i];
    },
    trail: (i) => trails[i] ?? null,
    recipe: (i) => recipes[Math.max(0, Math.min(recipes.length - 1, i))],
    // Like Endless, a stretch's world lays its wind by place, even where it has none.
    wind: (x) => windIn(wind, x),
  };
}
/** The join tree a stretch at a step after `prev` is entered through, at the lowest, middle or highest height a stretch may end at. */
export function joinTree(prev: number, height: EntryHeight, x: number): CourseTree {
  const p = stretchRecipe(prev),
    d = p.drift;
  return {
    x,
    width: TRUNK_MAX,
    mid: 0.5 + height * joinReach(prev),
    open: p.open,
    // A stretch's last opening, where openings drift: the widest swing, at the join's phase (course.ts).
    drift: d ? ({ amp: d.amp[1], period: (2 * Math.PI * d.amp[1]) / d.speed, phase: JOIN_PHASE } satisfies Wave) : null,
    breathe: null,
    ...(d ? { pace: p.speed } : {}),
  };
}
/**
 * The world a stretch is proved in: the open sky of a start, or the last tree of the stretch before
 * (the join tree), then the stretch at its step with its own drift, trails and wind, all laid by place
 * exactly as Endless lays them.
 */
export function stretchWorld(step: number, seed: number, trails: readonly (readonly number[] | null)[], entry: Pick<StretchEntry, "prev" | "height">): { course: Course; join: number } {
  const r = stretchRecipe(step),
    layout = stretchLayout(step, seed),
    trees: CourseTree[] = [],
    recipes: FlightRecipe[] = [];
  if (entry.prev !== null) {
    trees.push(joinTree(entry.prev, entry.height, FIRST_TREE_SECONDS * stretchRecipe(entry.prev).speed));
    recipes.push(stretchRecipe(entry.prev));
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
  const wind = stretchWind(step, seed).map((w) => ({ ...w, from: x0 + w.from, to: x0 + w.to }));
  return { course: listCourse(trees, recipes, placed, wind), join };
}
const HALF_LIFT = (LIFT * LIFT) / (4 * RISE_PULL);
/**
 * The run-up of a flown entry: holds the glider at the lowest, middle or highest band through the
 * join tree's opening, as near its lips as a child keeps, wherever the opening has drifted to while
 * the glider is inside the trunk.
 */
function runUp(join: CourseTree, height: EntryHeight) {
  let lo = Infinity,
    hi = -Infinity;
  for (let x = nearX(join); x <= clearX(join); x += 0.002) {
    lo = Math.min(lo, midAt(join, 0, x));
    hi = Math.max(hi, midAt(join, 0, x));
  }
  const edge = join.open / 2 - BODY_RY - 0.02,
    floor = height < 0 ? hi - edge : height > 0 ? lo + edge - 2 * HALF_LIFT : (lo + hi) / 2 - HALF_LIFT;
  return { wants: (s: FlightState) => s.vy <= 0 && s.y <= floor, until: (s: FlightState) => s.x >= clearX(join) };
}

/** A stretch case's result, with the gaps (from the stretch's first tree) whose trail was collected whole. */
export type CaseRun = Run & { whole: Set<number> };
/** The gaps (from a stretch's first tree) whose trails a case collects whole: all of them flown through, the line after a hover's tree. */
export const trailsOf = (c: StretchCase, trails: readonly (readonly number[] | null)[]) =>
  trails.flatMap((t, g) => (t && (c.kind === "hover" ? g === c.tree : true) ? [g] : []));
/**
 * One case of a stretch, flown to the end of its last tree: no hit but the hover's, a switch made
 * where it was meant, the openings kept, and (`trailsWhole`) the trails it collects whole (`trailsOf`).
 */
export function proveStretchCase(
  step: number,
  seed: number,
  trails: readonly (readonly number[] | null)[],
  c: StretchCase,
  opts: { trailsWhole?: boolean; path?: [number, number][]; watch?: (s: FlightState) => void; trace?: FlyOptions["trace"] } = {},
): CaseRun {
  const { course, join } = stretchWorld(step, seed, trails, c.entry),
    e = engineOn(course, null),
    last = course.tree(course.total! - 1),
    start = e.create(seed, c.entry.helper),
    // The tree flown into on purpose, if any: the join tree for a hover entry.
    crash = c.kind === "entry" ? (c.entry.how === "hover" ? 0 : null) : c.kind === "hover" || c.moment === "hover" ? join + c.tree : null,
    switchAt = c.kind === "switch" ? join + c.tree : null,
    watched = trailWatch(),
    { state, steps } = fly(e.engine, start, {
      watch: (s) => {
        watched.watch(s);
        opts.watch?.(s);
      },
      crash,
      driver: c.entry.how === "fly" && join ? runUp(course.tree(0), c.entry.height) : null,
      interrupt: c.kind === "switch" ? { when: switchWhen(course.tree(switchAt!), switchAt!, c.moment), helper: !c.entry.helper } : null,
      stop: (s) => s.x >= clearX(last),
      path: opts.path,
      trace: opts.trace,
    });
  const whole = new Set([...watched.whole].map((i) => i - join)),
    missed = trailsOf(c, trails).filter((g) => !whole.has(g)),
    trailsOk = !opts.trailsWhole || !missed.length,
    switched = c.kind !== "switch" || (switchedAt(e.engine, start, steps, course, switchAt!, c.moment) && keepsOpenings(e.engine, start, steps, course)),
    hitOk = crash === null ? state.lives.hit === 0 : state.lives.hit === 1 && state.hit === crash,
    ok = hitOk && state.x >= clearX(last) && trailsOk && switched;
  return {
    ...done(state, steps, ok, `${step}:${seed} ${caseKey(c)}: ${state.lives.hit} hits (tree ${state.hit}), trails missed [${missed}], switched ${switched}, x ${state.x.toFixed(3)}`),
    whole,
  };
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

/**
 * The cases that must collect a stretch's trails whole: flown through the middle of the join, and a
 * hover in each tree after it (the line after the hit tree). Trails are reachable without a hit and
 * after one; every other case only has to fly on with no hit.
 */
export const collectsTrails = (c: StretchCase) => c.kind !== "switch" && c.entry.how === "fly" && c.entry.height === 0;
export type StretchProof = { ok: boolean; reason: string; trails: (number[] | null)[]; runs: { c: StretchCase; run: Run }[] };
/**
 * A stretch is proved in every case (`stretchCases`): its trails come from the plain flown entry,
 * and any trail a case that must collect it misses moves to another gap until none is missed.
 */
export function proveStretch(step: number, seed: number): StretchProof {
  const fail = (reason: string, trails: (number[] | null)[] = []): StretchProof => ({ ok: false, reason, trails, runs: [] });
  const problems = stretchProblems(step, seed);
  if (problems.length) return fail(problems.join(", "));
  const n = stretchTrees(step),
    cases = stretchCases(step),
    plain = cases.find((c) => c.kind === "entry" && !c.entry.helper && c.entry.height === 0 && c.entry.how === "fly")!,
    path: [number, number][] = [],
    first = proveStretchCase(step, seed, [], plain, { path });
  if (!first.ok) return fail(`no clean flight: ${first.reason}`);
  const { course: bare, join } = stretchWorld(step, seed, [], plain.entry);
  const banned = new Set<number>();
  let trails = placeTrails((i) => bare.tree(join + i), n - 1, seed, path);
  for (let round = 0; round < TRAIL_ROUNDS; round++) {
    if (trailCount(trails) < STRETCH_TRAILS) return fail(`only ${trailCount(trails)} trails`, trails);
    const runs = cases.map((c) => ({ c, run: proveStretchCase(step, seed, trails, c, { trailsWhole: collectsTrails(c) }) })),
      missed = new Set<number>();
    for (const { c, run } of runs) {
      // A hit where none was meant is the stretch's fault; a trail missed is the trail's.
      const hitOk = run.state.lives.hit === (c.kind === "hover" || (c.kind === "entry" && c.entry.how === "hover") || (c.kind === "switch" && c.moment === "hover") ? 1 : 0);
      if (!hitOk || run.state.x < clearX(stretchWorld(step, seed, trails, c.entry).course.tree(join + n - 1))) return fail(run.reason, trails);
      if (collectsTrails(c)) trailsOf(c, trails).forEach((g) => !run.whole.has(g) && missed.add(g));
      else if (!run.ok) return fail(run.reason, trails);
    }
    if (missed.size) {
      missed.forEach((g) => banned.add(g));
      trails = placeTrails((i) => bare.tree(join + i), n - 1, seed, path, banned);
      continue;
    }
    const bad = runs.find((r) => !r.run.ok);
    if (bad) return fail(bad.run.reason, trails);
    return { ok: true, reason: "", trails, runs };
  }
  return fail("trails never settled", trails);
}

// Endless seeds, as served.

/** The bot flies an Endless seed from the start past ENDLESS_PROOF_TREES trees with no hit. It notes how many trails it collected whole of how many it passed. */
export function proveEndlessSeed(seed: number, helper: boolean): Run & { trails: number; want: number } {
  const course = courseFor("endless", seed),
    e = engineOn(course, null),
    { state, steps } = fly(e.engine, e.create(seed, helper), { stop: (s) => s.passed >= ENDLESS_PROOF_TREES });
  const want = trailsBefore(course, ENDLESS_PROOF_TREES),
    ok = state.lives.hit === 0 && state.passed >= ENDLESS_PROOF_TREES && !ENDED.includes(state.phase);
  return { ...done(state, steps, ok, `${state.lives.hit} hits (tree ${state.hit}), passed ${state.passed}, trails ${state.trails} of ${want}`), trails: state.trails, want };
}
/** Helper switched in Endless, at its first tree and at trees 20, 40 and 60. */
export function proveEndlessSwitch(seed: number, index: number, moment: SwitchMoment, from: boolean): Run {
  return proveSwitch(courseFor("endless", seed), null, seed, index, moment, from);
}
