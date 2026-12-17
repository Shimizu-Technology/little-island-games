/**
 * Fruit Bat Flight as pure rules (spec-fruit-bat: Lift and fall, Soft sky and soft ground, Trees,
 * Fruit, Hitting a tree, Pausing, Helper in the middle of a flight, Out of hearts, Goals, Score).
 * Seam: create, step, reduce, result, validate, the same as Crab Crossing's. No clock, no
 * Math.random: time comes in through `step` and is simulated in whole ticks of 1/240 s, so how the
 * caller cuts time into steps never changes the flight.
 */
import { configureLives, createLives, hitLives, validLives, type Lives } from "../../../lives";
import { nextRandom, validLevelId, type ArcadeEngine, type ArcadeResult, type LevelId } from "../../../types";
import { courseFor, midAt, openAt, type Course, type CourseTree, type TrailPoint } from "./course";
import { flightLevel, type FlightLevel, type FlightRecipe, type GustPlan } from "./levels";
import {
  BEHIND,
  BODY_RX,
  BODY_RY,
  BOTTOM,
  COUNT_TICKS,
  DT,
  fallPull,
  GOLDEN_SHARE,
  GUST_MAX,
  heartsFor,
  HELPER_OPEN,
  HELPER_PACE,
  KEPT_TREES,
  LANDED_TICKS,
  LIFT,
  MAX_SCORE,
  MAX_STEP_SECONDS,
  MAX_TICKS,
  maxFall,
  MAX_FALL,
  POINTS_PER_TRAIL,
  POINTS_PER_TREE,
  PROTECT_TICKS,
  RISE_PULL,
  START_Y,
  TICK_SLACK,
  TICKS_PER_SECOND,
  TOP,
  TRAIL_REACH,
} from "./tuning";

/**
 * start: hovering before the first tap. fly: flying. hover: hovering in a hit tree's opening until
 * a tap. paused: frozen; `back` says what it returns to. ready: back from a pause, "Tap to fly".
 * count: the 3, 2, 1 count. landing: out of hearts, floating down. Then cleared, over or stopped.
 */
export type FlightPhase = "start" | "fly" | "hover" | "paused" | "ready" | "count" | "landing" | "cleared" | "over" | "stopped";
export type PauseBack = "start" | "fly" | "hover" | "landing";
/** Why a flight ended: cleared the level, out of hearts, Helper switched off out of hearts, or Finish. */
export type FlightEnd = "cleared" | "hearts" | "helper" | "finish";
/** ahead: not yet passed. passed: counted. hit: cost a heart. brushed: touched while protected. */
export type TreeMark = "ahead" | "passed" | "hit" | "brushed";
/** on: in its opening. taken: flown through (it counts when the tree is passed). fading: its tree was hit or brushed. */
export type GoldenMark = "on" | "taken" | "fading";
export type TrailMark = { got: number; state: "open" | "done" | "faded" | "missed" };
/** A tree held in the state, from `first` on: the opening it was placed with, and what happened to it. */
export type PlacedTree = { open: number; mark: TreeMark; golden: GoldenMark; trail: TrailMark | null };
export type WindMode = "calm" | "coming" | "blowing";
/** +1 pushes up, -1 pushes down. `left` is ticks until the mode changes. */
export type Wind = { dir: 1 | -1; mode: WindMode; left: number };
export type FlightCue =
  | "ready"
  | "lift"
  | "cloud"
  | "leaves"
  | "trail"
  | "line"
  | "golden"
  | "pass"
  | "brush"
  | "bump"
  | "gust"
  | "land"
  | "clear"
  | "over"
  | "finish";
export type FlightState = {
  version: 1;
  level: LevelId | "endless";
  seed: number;
  helper: boolean;
  /** Helper was on at some point this round; it stays set. */
  helped: boolean;
  phase: FlightPhase;
  back: PauseBack | null;
  end: FlightEnd | null;
  /** Seconds received but not yet simulated, always under one tick. */
  carry: number;
  /** Ticks of flying. Drift, breathing, wind and the tailwind run on this clock only. */
  time: number;
  x: number;
  y: number;
  vy: number;
  /** Flying ticks since the last lift; the view's nose angle reads it. */
  sinceLift: number;
  /** The soft edge the body is resting on, if any. */
  edge: "cloud" | "leaves" | null;
  /** Protection left, in ticks. */
  protect: number;
  /** Ticks left in the 3, 2, 1 count. */
  count: number;
  /** Ticks since landing on the leaves when out of hearts. */
  landed: number;
  lives: Lives;
  /** The index of the first tree in `trees`; trees count from 0. */
  first: number;
  trees: PlacedTree[];
  /** The last tree that cost a heart. */
  hit: number | null;
  wind: Wind | null;
  windSeed: number;
  passed: number;
  /** Golden fruit only: the one count stars and dares read. */
  golden: number;
  /** Whole fruit trails. */
  trails: number;
  score: number;
  cue: FlightCue;
  event: number;
};
export type FlightInput =
  | { type: "tick" }
  | { type: "tap" }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "helper"; value: boolean }
  | { type: "finish" };
export type FlightResult = ArcadeResult & { helped: boolean; end: FlightEnd };

const KEYS = [
  "version", "level", "seed", "helper", "helped", "phase", "back", "end", "carry", "time", "x", "y", "vy", "sinceLift", "edge",
  "protect", "count", "landed", "lives", "first", "trees", "hit", "wind", "windSeed", "passed", "golden", "trails", "score", "cue", "event",
];
const PHASES: readonly FlightPhase[] = ["start", "fly", "hover", "paused", "ready", "count", "landing", "cleared", "over", "stopped"];
const BACKS: readonly PauseBack[] = ["start", "fly", "hover", "landing"];
const ENDS: readonly FlightEnd[] = ["cleared", "hearts", "helper", "finish"];
const MARKS: readonly TreeMark[] = ["ahead", "passed", "hit", "brushed"];
const GOLDENS: readonly GoldenMark[] = ["on", "taken", "fading"];
const TRAIL_STATES: readonly TrailMark["state"][] = ["open", "done", "faded", "missed"];
const CUES: readonly FlightCue[] = ["ready", "lift", "cloud", "leaves", "trail", "line", "golden", "pass", "brush", "bump", "gust", "land", "clear", "over", "finish"];
const TERMINAL: readonly FlightPhase[] = ["cleared", "over", "stopped"];
/** Out of hearts: the glider floats down no faster than this. */
export const LANDING_FALL = 0.4;

type Ctx = { course: Course; level: FlightLevel | null };
const levelOf = (s: Pick<FlightState, "level">) => (s.level === "endless" ? null : (flightLevel(s.level) ?? null));
function ctxOf(s: Pick<FlightState, "level" | "seed">): Ctx {
  const level = levelOf(s);
  if (s.level !== "endless" && !level) throw new Error(`${s.level} is not a flight level`);
  return { course: courseFor(level ?? "endless", s.seed), level };
}

export const seconds = (ticks: number) => ticks / TICKS_PER_SECOND;
const ticksOf = (secs: number) => Math.round(secs * TICKS_PER_SECOND);
/** The score: 1 for each tree passed and 1 for each whole fruit trail. */
export const flightScore = (s: Pick<FlightState, "passed" | "trails">) => Math.min(MAX_SCORE, s.passed * POINTS_PER_TREE + s.trails * POINTS_PER_TRAIL);
export const flightHits = (s: Pick<FlightState, "lives">) => s.lives.hit;
const trailMask = (points: readonly TrailPoint[]) => (1 << points.length) - 1;
/** Body against a trunk: the body's oval scaled to a unit circle, the trunk above and below its opening. */
export function touchesTree(x: number, y: number, tree: CourseTree, open: number, t: number): boolean {
  const dx = Math.max(tree.x - tree.width / 2 - x, 0, x - tree.x - tree.width / 2) / BODY_RX;
  if (dx >= 1) return false;
  const mid = midAt(tree, t),
    half = openAt(tree, open, t) / 2,
    // Distance up to the trunk below the opening, and down to the trunk above it.
    dy = Math.min(Math.max(0, y - (mid - half)), Math.max(0, mid + half - y)) / BODY_RY;
  return dx * dx + dy * dy < 1;
}
/** The Islander has cleared tree i: the body is wholly past its trunk. */
const clearOf = (x: number, tree: CourseTree) => x >= tree.x + tree.width / 2 + BODY_RX;

function emit(s: FlightState, cue: FlightCue) {
  s.cue = cue;
  s.event++;
}

export function createFlightIn(course: Course, level: FlightLevel | "endless", seed: number, helper = false): FlightState {
  const s: FlightState = {
    version: 1,
    level: level === "endless" ? "endless" : level.id,
    seed: seed >>> 0,
    helper,
    helped: helper,
    phase: "start",
    back: null,
    end: null,
    carry: 0,
    time: 0,
    x: 0,
    y: START_Y,
    vy: 0,
    sinceLift: 0,
    edge: null,
    protect: 0,
    count: 0,
    landed: 0,
    lives: createLives(helper),
    first: 0,
    trees: [],
    hit: null,
    wind: null,
    windSeed: (seed ^ 0x9e3779b9) >>> 0,
    passed: 0,
    golden: 0,
    trails: 0,
    score: 0,
    cue: "ready",
    event: 0,
  };
  keep({ course, level: level === "endless" ? null : level }, s);
  return s;
}
export function createFlight(level: FlightLevel | "endless", seed: number, helper = false): FlightState {
  return createFlightIn(courseFor(level, seed), level, seed, helper);
}

/** How many trees from `first` the Islander has already cleared. */
function clearedCount(ctx: Ctx, s: Pick<FlightState, "first" | "trees" | "x">) {
  let k = 0;
  while (k < s.trees.length && clearOf(s.x, ctx.course.tree(s.first + k))) k++;
  return k;
}
/**
 * The window of trees: the tree the Islander is at and the next seven are always placed, so a
 * switch of Helper never changes an opening on screen. Trees far behind are let go.
 */
function keep(ctx: Ctx, s: FlightState) {
  const total = ctx.course.total;
  while (s.trees.length && clearOf(s.x, ctx.course.tree(s.first)) && s.x - ctx.course.tree(s.first).x > BEHIND) {
    s.trees = s.trees.slice(1);
    s.first++;
  }
  const cleared = clearedCount(ctx, s);
  while (s.trees.length - cleared < KEPT_TREES && (total === null || s.first + s.trees.length < total)) {
    const i = s.first + s.trees.length,
      tree = ctx.course.tree(i),
      trail = ctx.course.trail(i);
    s.trees = [...s.trees, { open: tree.open + (s.helper ? HELPER_OPEN : 0), mark: "ahead", golden: "on", trail: trail ? { got: 0, state: "open" } : null }];
  }
}
/** The tree being approached: the first whose centre is still ahead. It sets the pace and the wind. */
function approach(ctx: Ctx, s: Pick<FlightState, "first" | "trees" | "x">) {
  let i = s.first;
  const last = ctx.course.total === null ? Infinity : ctx.course.total - 1;
  while (i < last && ctx.course.tree(i).x <= s.x) i++;
  return i;
}
/** Forward speed in H/s while approaching tree i. */
export function speedAt(recipe: FlightRecipe, helper: boolean, t: number) {
  const pulse = recipe.tailwind ? 1 + recipe.tailwind.amp * Math.sin((2 * Math.PI * t) / recipe.tailwind.period) : 1;
  return recipe.speed * (helper ? HELPER_PACE : 1) * pulse;
}

/**
 * One tick of lift and fall, integrated exactly: the rise's pull until the top, then the fall's
 * pull up to the fastest fall. A gust, only while falling, changes both by its share.
 */
export function fall(y: number, vy: number, helper: boolean, gust: number, dt = DT): [number, number] {
  let left = dt;
  if (vy > 0) {
    const up = vy / RISE_PULL;
    if (up >= left) return [y + vy * left - 0.5 * RISE_PULL * left * left, vy - RISE_PULL * left];
    y += vy * up - 0.5 * RISE_PULL * up * up;
    vy = 0;
    left -= up;
  }
  const pull = fallPull(helper) * (1 + gust),
    max = maxFall(helper) * (1 + gust);
  // A switch to Helper or a gust that lowers the fastest fall eases down to it at the fall's pull.
  if (vy < -max) {
    const nv = Math.min(-max, vy + pull * left);
    return [y + ((vy + nv) / 2) * left, nv];
  }
  const reach = (vy + max) / pull;
  if (reach >= left) return [y + vy * left - 0.5 * pull * left * left, vy - pull * left];
  y += vy * reach - 0.5 * pull * reach * reach;
  return [y - max * (left - reach), -max];
}

function nextGust(s: FlightState, plan: GustPlan, mode: WindMode): Wind {
  let u: number;
  [s.windSeed, u] = nextRandom(s.windSeed);
  if (mode === "calm") return { dir: s.wind?.dir ?? 1, mode, left: ticksOf(plan.calm[0] + u * (plan.calm[1] - plan.calm[0])) };
  if (mode === "coming") return { dir: u < 0.5 ? -1 : 1, mode, left: ticksOf(plan.warn) };
  return { dir: s.wind!.dir, mode, left: ticksOf(plan.blow[0] + u * (plan.blow[1] - plan.blow[0])) };
}
/** Wind runs on the flying clock: calm, then streaks for at least a second, then the gust. */
function windTick(s: FlightState, plan: GustPlan | null) {
  if (!plan) {
    if (s.wind && s.wind.mode === "calm") s.wind = null;
    if (!s.wind) return;
  }
  if (!s.wind) {
    s.wind = nextGust(s, plan!, "calm");
    return;
  }
  const left = s.wind.left - 1;
  if (left > 0) {
    s.wind = { ...s.wind, left };
    return;
  }
  // A gust that ends where gusts stop is the last one.
  if (!plan) s.wind = null;
  else if (s.wind.mode === "calm") {
    s.wind = nextGust(s, plan, "coming");
    emit(s, "gust");
  } else s.wind = nextGust(s, plan, s.wind.mode === "coming" ? "blowing" : "calm");
}

function treeAt(ctx: Ctx, s: FlightState, i: number) {
  return { tree: ctx.course.tree(i), placed: s.trees[i - s.first] };
}
function mark(s: FlightState, i: number, patch: Partial<PlacedTree>) {
  s.trees = s.trees.map((p, k) => (k === i - s.first ? { ...p, ...patch } : p));
}

/** A tree costs a heart; then a hover in its opening, or out of hearts, the landing. */
function hitTree(ctx: Ctx, s: FlightState, i: number, t: number) {
  const { tree } = treeAt(ctx, s, i),
    lives = hitLives(s.lives);
  s.lives = { ...lives, invulnerable: 0 };
  s.hit = i;
  mark(s, i, { mark: "hit", golden: "fading" });
  // A hit ends the line the child was on: the trail before this tree. The one after it stays.
  const before = s.trees[i - 1 - s.first];
  if (before?.trail && before.trail.state === "open") mark(s, i - 1, { trail: { ...before.trail, state: "faded" } });
  s.edge = null;
  emit(s, "bump");
  if (s.lives.hearts > 0) {
    s.phase = "hover";
    s.x = tree.x;
    s.y = midAt(tree, t);
    s.vy = 0;
  } else {
    s.phase = "landing";
    s.end = "hearts";
    s.vy = Math.min(0, s.vy);
    s.landed = 0;
  }
}

function flyTick(ctx: Ctx, s: FlightState) {
  const at = approach(ctx, s),
    recipe = ctx.course.recipe(at),
    gust = s.wind && s.wind.mode === "blowing" ? (recipe.gust?.strength ?? 0) : 0,
    x0 = s.x;
  // +1 pushes up: a lighter, slower fall.
  [s.y, s.vy] = fall(s.y, s.vy, s.helper, s.wind ? -s.wind.dir * gust : 0);
  s.x += speedAt(recipe, s.helper, seconds(s.time)) * DT;
  s.time++;
  s.sinceLift = Math.min(s.time, s.sinceLift + 1);
  const t = seconds(s.time);
  // Soft sky and soft ground: never a hit, never a heart.
  if (s.y >= TOP) {
    s.y = TOP;
    s.vy = Math.min(0, s.vy);
    if (s.edge !== "cloud") emit(s, "cloud");
    s.edge = "cloud";
  } else if (s.y <= BOTTOM) {
    s.y = BOTTOM;
    s.vy = Math.max(0, s.vy);
    if (s.edge !== "leaves") emit(s, "leaves");
    s.edge = "leaves";
  } else s.edge = null;
  windTick(s, recipe.gust);

  // Fruit trails: a small fruit is taken by the body; a line counts only when whole.
  for (let k = 0; k < s.trees.length; k++) {
    const trail = s.trees[k].trail,
      points = trail && trail.state === "open" ? ctx.course.trail(s.first + k)! : null;
    if (!trail || !points) continue;
    let got = trail.got,
      state: TrailMark["state"] = "open";
    points.forEach((p, j) => {
      if (got & (1 << j)) return;
      const dx = (p.x - s.x) / (BODY_RX + TRAIL_REACH),
        dy = (p.y - s.y) / (BODY_RY + TRAIL_REACH);
      if (dx * dx + dy * dy <= 1) {
        got |= 1 << j;
        emit(s, "trail");
      } else if (p.x < s.x - BODY_RX - TRAIL_REACH) state = "missed";
    });
    if (got === trailMask(points)) {
      state = "done";
      s.trails++;
      s.score = flightScore(s);
      emit(s, "line");
    }
    if (got !== trail.got || state !== "open") mark(s, s.first + k, { trail: { got, state } });
  }

  // Golden fruit: flown through near the middle of the opening, as the Islander crosses the trunk's centre.
  for (let k = 0; k < s.trees.length; k++) {
    const p = s.trees[k],
      tree = ctx.course.tree(s.first + k);
    if (p.mark !== "ahead" || p.golden !== "on" || !(x0 < tree.x && s.x >= tree.x)) continue;
    if (Math.abs(s.y - midAt(tree, t)) <= GOLDEN_SHARE * openAt(tree, p.open, t)) {
      mark(s, s.first + k, { golden: "taken" });
      emit(s, "golden");
    }
  }

  // Trees: protection covers every touch and never runs out inside a tree.
  let touching = false;
  for (let k = 0; k < s.trees.length; k++) {
    const i = s.first + k,
      p = s.trees[k],
      tree = ctx.course.tree(i);
    if (!touchesTree(s.x, s.y, tree, p.open, t)) continue;
    touching = true;
    if (s.protect > 0) {
      if (p.mark === "ahead") {
        mark(s, i, { mark: "brushed", golden: "fading" });
        emit(s, "brush");
      }
    } else if (p.mark === "ahead") {
      hitTree(ctx, s, i, t);
      keep(ctx, s);
      return;
    }
  }
  if (s.protect > 0) s.protect = touching ? Math.max(1, s.protect - 1) : s.protect - 1;

  // A tree is passed once the body is wholly past it. Hit and brushed trees add nothing.
  for (let k = 0; k < s.trees.length; k++) {
    const i = s.first + k,
      p = s.trees[k];
    if (p.mark !== "ahead" || !clearOf(s.x, ctx.course.tree(i))) continue;
    mark(s, i, { mark: "passed" });
    s.passed++;
    if (p.golden === "taken") s.golden++;
    s.score = flightScore(s);
    emit(s, "pass");
    if (ctx.level && s.passed >= ctx.level.target) {
      s.phase = "cleared";
      s.end = "cleared";
      emit(s, "clear");
      break;
    }
  }
  keep(ctx, s);
}

function landingTick(s: FlightState) {
  if (s.y > BOTTOM) {
    const vy = Math.max(-LANDING_FALL, s.vy - fallPull(s.helper) * DT);
    s.y = Math.max(BOTTOM, s.y + ((s.vy + vy) / 2) * DT);
    s.vy = vy;
    if (s.y <= BOTTOM) {
      s.y = BOTTOM;
      s.vy = 0;
      emit(s, "land");
    }
    return;
  }
  s.landed++;
  if (s.landed >= LANDED_TICKS) {
    s.phase = "over";
    emit(s, "over");
  }
}

function tick(ctx: Ctx, s: FlightState) {
  if (s.phase === "count") {
    s.count--;
    if (s.count <= 0) {
      s.count = 0;
      s.phase = "fly";
    }
  } else if (s.phase === "fly") {
    if (s.time < MAX_TICKS) flyTick(ctx, s);
  } else if (s.phase === "landing") landingTick(s);
}

function lift(s: FlightState) {
  s.vy = LIFT;
  s.sinceLift = 0;
  emit(s, "lift");
}

function reduceIn(ctx: Ctx, s: FlightState, input: FlightInput): FlightState {
  if (TERMINAL.includes(s.phase) || !input || typeof input !== "object") return s;
  switch (input.type) {
    case "tap": {
      // A tap made while flying always lifts. From a hover it lifts too, and after a hit protects.
      if (s.phase === "fly" || s.phase === "start" || s.phase === "hover") {
        const next = { ...s, phase: "fly" as const };
        if (s.phase === "hover") next.protect = PROTECT_TICKS;
        lift(next);
        return next;
      }
      // Back from a pause, a tap starts the count and does not lift. Taps during the count do nothing.
      if (s.phase === "ready") return { ...s, phase: "count", count: COUNT_TICKS };
      return s;
    }
    case "pause":
      if (s.phase === "paused") return s;
      return { ...s, phase: "paused", back: s.phase === "ready" || s.phase === "count" ? "fly" : (s.phase as PauseBack), count: 0, carry: 0 };
    case "resume":
      // A hover or a landing comes back as it was; a flight comes back to "Tap to fly".
      if (s.phase !== "paused") return s;
      return { ...s, phase: s.back === "fly" ? "ready" : s.back!, back: null };
    case "helper": {
      // A landing out of hearts has already ended the flight: Helper changes nothing in it.
      if (typeof input.value !== "boolean" || input.value === s.helper || s.phase === "landing" || s.back === "landing") return s;
      // Hits already taken still count: switching Helper off after three or more ends the flight.
      const lives = configureLives(s.lives, input.value),
        next: FlightState = { ...s, helper: input.value, helped: s.helped || input.value, lives };
      if (lives.hearts > 0) return next;
      next.phase = "over";
      next.back = null;
      next.end = "helper";
      next.count = 0;
      next.carry = 0;
      emit(next, "over");
      return next;
    }
    case "finish":
      // Finish ends an Endless flight and keeps the score. A landing is already ending.
      if (ctx.level || s.phase === "landing" || s.back === "landing") return s;
      {
        const next: FlightState = { ...s, phase: "stopped", back: null, end: "finish", count: 0, carry: 0 };
        emit(next, "finish");
        return next;
      }
    default:
      return s;
  }
}

function stepIn(ctx: Ctx, s: FlightState, input: FlightInput, dt: number): FlightState {
  if (!input || input.type !== "tick") return reduceIn(ctx, s, input);
  if ((s.phase !== "fly" && s.phase !== "count" && s.phase !== "landing") || !Number.isFinite(dt) || dt <= 0) return s;
  const total = s.carry + Math.min(MAX_STEP_SECONDS, dt),
    ticks = Math.max(0, Math.floor(total * TICKS_PER_SECOND + TICK_SLACK)),
    next: FlightState = { ...s, carry: total - ticks / TICKS_PER_SECOND };
  for (let i = 0; i < ticks && (next.phase === "fly" || next.phase === "count" || next.phase === "landing"); i++) tick(ctx, next);
  // Time after the world stopped (a hit's hover, or the end) is not kept.
  if (next.phase !== "fly" && next.phase !== "count" && next.phase !== "landing") next.carry = 0;
  return next;
}

export const flightReduce = (s: FlightState, input: FlightInput) => reduceIn(ctxOf(s), s, input);
export const flightStep = (s: FlightState, input: FlightInput, dt: number) => stepIn(ctxOf(s), s, input, dt);
/** The same rules over a given course: for a course given as data, or a stretch on its own (level null: nothing is ever cleared). */
export function flightIn(course: Course, level: FlightLevel | null = null) {
  const ctx: Ctx = { course, level };
  return {
    create: (seed: number, helper = false) => createFlightIn(course, level ?? "endless", seed, helper),
    step: (s: FlightState, input: FlightInput, dt: number) => stepIn(ctx, s, input, dt),
    reduce: (s: FlightState, input: FlightInput) => reduceIn(ctx, s, input),
    view: (s: FlightState) => viewIn(ctx, s),
    result: (s: FlightState) => resultIn(level, s),
    validate: (v: unknown): v is FlightState => guarded(() => validState(v, ctx)),
  };
}

export function flightStars(s: FlightState, level: FlightLevel | null = levelOf(s)): 0 | 1 | 2 | 3 {
  if (s.phase !== "cleared" || !level) return 0;
  const hits = flightHits(s);
  return hits === 0 && s.golden >= level.fruitGoal ? 3 : hits <= 1 ? 2 : 1;
}
export const flightResult = (s: FlightState) => resultIn(levelOf(s), s);
function resultIn(level: FlightLevel | null, s: FlightState): FlightResult | null {
  if (!TERMINAL.includes(s.phase) || !s.end) return null;
  const cleared = s.phase === "cleared";
  return {
    cleared,
    outcome: cleared ? "cleared" : s.phase === "stopped" ? "stopped" : "game-over",
    stars: flightStars(s, level),
    score: s.score,
    detail: `${s.passed} palms passed · ${s.golden} golden fruit · ${flightHits(s)} hits`,
    facts: { fruit: s.golden },
    helped: s.helped,
    end: s.end,
  };
}

/** What the view reads (shared p2.01/p2.03 contract); never the engine's internals. */
export type FlightTreeView = { index: number; x: number; width: number; mid: number; open: number; mark: TreeMark };
export type FruitView = { x: number; y: number; kind: "golden" | "trail"; taken: boolean; fading: boolean };
export type FlightView = {
  phase: FlightPhase;
  end: FlightEnd | null;
  /** Hovering before the first tap or after a hit, also while paused there. */
  hovering: boolean;
  x: number;
  y: number;
  vy: number;
  body: { rx: number; ry: number };
  /** Seconds of flying since the last lift. */
  sinceLift: number;
  trees: FlightTreeView[];
  fruit: FruitView[];
  /** The next opening to fly through. */
  next: FlightTreeView | null;
  wind: { dir: 1 | -1; state: "coming" | "blowing"; seconds: number } | null;
  /** Seconds of protection left, counting the time held inside a tree. */
  protection: number;
  /** The count's number, 3, 2 or 1, while counting. */
  count: 3 | 2 | 1 | null;
  hearts: number;
  maxHearts: number;
  passed: number;
  target: number | null;
  golden: number;
  score: number;
  helper: boolean;
  helped: boolean;
};
export const flightView = (s: FlightState) => viewIn(ctxOf(s), s);
function viewIn(ctx: Ctx, s: FlightState): FlightView {
  const t = seconds(s.time),
    trees: FlightTreeView[] = [],
    fruit: FruitView[] = [];
  s.trees.forEach((p, k) => {
    const i = s.first + k,
      tree = ctx.course.tree(i),
      mid = midAt(tree, t);
    trees.push({ index: i, x: tree.x, width: tree.width, mid, open: openAt(tree, p.open, t), mark: p.mark });
    fruit.push({ x: tree.x, y: mid, kind: "golden", taken: p.golden === "taken", fading: p.golden === "fading" });
    const points = p.trail && ctx.course.trail(i);
    if (p.trail && points)
      points.forEach((q, j) => {
        const taken = (p.trail!.got & (1 << j)) !== 0;
        fruit.push({ x: q.x, y: q.y, kind: "trail", taken, fading: !taken && p.trail!.state === "faded" });
      });
  });
  const cleared = clearedCount(ctx, s),
    hovering = s.phase === "start" || s.phase === "hover" || (s.phase === "paused" && (s.back === "start" || s.back === "hover"));
  return {
    phase: s.phase,
    end: s.end,
    hovering,
    x: s.x,
    y: s.y,
    vy: s.vy,
    body: { rx: BODY_RX, ry: BODY_RY },
    sinceLift: seconds(s.sinceLift),
    trees,
    fruit,
    next: TERMINAL.includes(s.phase) ? null : (trees[cleared] ?? null),
    wind: s.wind && s.wind.mode !== "calm" ? { dir: s.wind.dir, state: s.wind.mode, seconds: seconds(s.wind.left) } : null,
    protection: seconds(s.protect),
    count: s.phase === "count" ? (Math.min(3, Math.ceil((s.count / COUNT_TICKS) * 3)) as 3 | 2 | 1) : null,
    hearts: s.lives.hearts,
    maxHearts: s.lives.maxHearts,
    passed: s.passed,
    target: ctx.level?.target ?? null,
    golden: s.golden,
    score: s.score,
    helper: s.helper,
    helped: s.helped,
  };
}

// Validation: refuses anything a real flight cannot reach. The course is rebuilt from the level and seed to check it.
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const exact = (v: unknown, keys: readonly string[]): v is Record<string, unknown> =>
  record(v) && Object.keys(v).length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(v, k));
const integer = (v: unknown, max = MAX_SCORE): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const guarded = (check: () => boolean) => {
  try {
    return check();
  } catch {
    return false;
  }
};
export const validFlight = (v: unknown): v is FlightState => guarded(() => validState(v));
function validState(v: unknown, given?: Ctx): v is FlightState {
  if (!exact(v, KEYS) || v.version !== 1) return false;
  if (!(v.level === "endless" || (validLevelId(v.level) && flightLevel(v.level)))) return false;
  if (!integer(v.seed, 0xffffffff)) return false;
  const level = given ? given.level : v.level === "endless" ? null : flightLevel(v.level as LevelId)!;
  if (given && v.level !== (level ? level.id : "endless")) return false;
  const course = given ? given.course : courseFor(level ?? "endless", v.seed),
    ctx: Ctx = { course, level };
  if (typeof v.helper !== "boolean" || typeof v.helped !== "boolean" || (v.helper && !v.helped)) return false;
  if (!PHASES.includes(v.phase as FlightPhase) || !CUES.includes(v.cue as FlightCue) || !integer(v.event)) return false;
  const phase = v.phase as FlightPhase,
    back = v.back as PauseBack | null,
    end = v.end as FlightEnd | null,
    terminal = TERMINAL.includes(phase);
  if ((phase === "paused") !== (back !== null) || (back !== null && !BACKS.includes(back))) return false;
  if (end !== null && !ENDS.includes(end)) return false;
  const landing = phase === "landing" || back === "landing";
  // Why a flight ended, and only once it has ended (or is landing out of hearts).
  if ((end === null) !== (!terminal && !landing)) return false;
  if (landing && end !== "hearts") return false;
  if (phase === "cleared" ? end !== "cleared" : phase === "stopped" ? end !== "finish" : phase === "over" ? end !== "hearts" && end !== "helper" : false) return false;
  if (phase === "stopped" && level) return false;
  const running = phase === "fly" || phase === "count" || phase === "landing";
  if (!num(v.carry, -TICK_SLACK / TICKS_PER_SECOND, 1 / TICKS_PER_SECOND) || v.carry >= 1 / TICKS_PER_SECOND || (!running && v.carry !== 0)) return false;
  if (!integer(v.time, MAX_TICKS) || !integer(v.sinceLift, MAX_TICKS) || v.sinceLift > v.time) return false;
  if (!integer(v.protect, PROTECT_TICKS) || !integer(v.count, COUNT_TICKS) || !integer(v.landed, LANDED_TICKS)) return false;
  if ((v.count > 0) !== (phase === "count")) return false;
  if (v.landed > 0 && !landing && !(phase === "over" && end === "hearts")) return false;
  if (phase === "over" && end === "hearts" && v.landed !== LANDED_TICKS) return false;
  // Hearts: the hits taken always count, whichever way Helper was switched.
  if (!validLives(v.lives)) return false;
  const lives = v.lives as Lives;
  if (lives.maxHearts !== heartsFor(v.helper) || lives.invulnerable !== 0 || lives.hearts !== Math.max(0, lives.maxHearts - lives.hit)) return false;
  if ((lives.hearts === 0) !== (landing || phase === "over")) return false;
  if (end === "helper" && (v.helper || lives.hit < lives.maxHearts)) return false;
  if (end === "hearts" && lives.hit > heartsFor(true)) return false;
  if (v.protect > 0 && (lives.hit === 0 || landing || phase === "start" || phase === "hover")) return false;
  if (!num(v.y, BOTTOM, TOP) || !num(v.vy, -MAX_FALL * (1 + GUST_MAX), LIFT) || !num(v.x, 0, 1e7)) return false;
  if (!(v.edge === null || v.edge === "cloud" || v.edge === "leaves")) return false;
  if ((v.edge === "cloud" && (v.y !== TOP || v.vy > 0)) || (v.edge === "leaves" && v.y !== BOTTOM)) return false;
  if (v.y === TOP && v.vy > 0 && v.vy !== LIFT) return false;
  if (v.y === BOTTOM && v.vy < 0) return false;
  if (landing && v.vy > 0) return false;
  if (v.landed > 0 && (v.y !== BOTTOM || v.vy !== 0)) return false;
  // Counts: the score is trees passed and whole trails; golden fruit come only from passed trees.
  if (![v.passed, v.golden, v.trails, v.score].every((n) => integer(n))) return false;
  const passed = v.passed as number;
  if ((v.golden as number) > passed || v.score !== flightScore({ passed, trails: v.trails as number })) return false;
  if (level ? passed > level.target || (phase === "cleared") !== (passed === level.target) : phase === "cleared") return false;
  // Before the first tap nothing has moved.
  if (phase === "start" || back === "start") {
    if (v.time !== 0 || v.x !== 0 || v.y !== START_Y || v.vy !== 0 || v.event !== 0 || v.wind !== null || lives.hit !== 0) return false;
  }
  if ((v.cue === "ready") !== (v.event === 0)) return false;
  if (v.event < passed + lives.hit) return false;
  // The window of trees: from `first`, the tree the Islander is at and the next seven, no gaps.
  if (!integer(v.first, 1e7) || !Array.isArray(v.trees) || v.trees.length === 0) return false;
  const first = v.first,
    total = course.total;
  if (total !== null && first + v.trees.length > total) return false;
  const t = seconds(v.time),
    x = v.x,
    y = v.y,
    held = v.trees as unknown[];
  let hitsSeen = 0,
    passedSeen = 0,
    goldenSeen = 0,
    clearSeen = 0,
    touching = false;
  for (let k = 0; k < held.length; k++) {
    const p = held[k];
    if (!exact(p, ["open", "mark", "golden", "trail"]) || !MARKS.includes(p.mark as TreeMark) || !GOLDENS.includes(p.golden as GoldenMark)) return false;
    const i = first + k,
      tree = course.tree(i),
      mark = p.mark as TreeMark,
      golden = p.golden as GoldenMark,
      cleared = clearOf(x, tree);
    // An opening keeps the size it was placed with; Helper's size only if Helper was ever on.
    if (!num(p.open, 0, 1) || !(near(p.open, tree.open) || (v.helped && near(p.open, tree.open + HELPER_OPEN)))) return false;
    if (cleared ? k !== clearSeen : false) return false;
    if (cleared) clearSeen++;
    if (cleared && mark === "ahead") return false;
    if (!cleared && mark === "passed") return false;
    if ((mark === "hit" || mark === "brushed") !== (golden === "fading")) return false;
    if (golden === "taken" && x < tree.x) return false;
    if (mark === "hit") hitsSeen++;
    if (mark === "passed") {
      passedSeen++;
      if (golden === "taken") goldenSeen++;
    }
    if (touchesTree(x, y, tree, p.open as number, t)) {
      touching = true;
    }
    const points = course.trail(i);
    if ((p.trail === null) !== (points === null)) return false;
    if (p.trail !== null) {
      const tr = p.trail;
      if (!exact(tr, ["got", "state"]) || !TRAIL_STATES.includes(tr.state as TrailMark["state"])) return false;
      const all = trailMask(points!);
      if (!integer(tr.got, all) || (tr.state === "done") !== (tr.got === all)) return false;
      if (tr.state === "faded" && v.hit === null) return false;
      for (let j = 0; j < points!.length; j++) if (tr.got & (1 << j) && points![j].x > x + BODY_RX + TRAIL_REACH) return false;
    }
  }
  // Trees let go are wholly behind; the window holds every tree not yet cleared, up to eight.
  if (first > 0 && !(clearOf(x, course.tree(first - 1)) && x - course.tree(first - 1).x > BEHIND)) return false;
  if (clearOf(x, course.tree(first)) && x - course.tree(first).x > BEHIND) return false;
  const ahead = held.length - clearSeen,
    want = total === null ? KEPT_TREES : Math.min(KEPT_TREES, total - first - clearSeen);
  if (ahead !== want) return false;
  if (passedSeen > passed || goldenSeen > (v.golden as number) || hitsSeen > lives.hit) return false;
  // Protection runs out only once clear of every tree, and nothing touches a tree unprotected.
  if (v.protect === 0 && touching && !landing && !terminal) return false;
  // The last tree that cost a heart; a hover is in the middle of its opening.
  if (v.hit !== null && !integer(v.hit, 1e7)) return false;
  if ((v.hit === null) !== (lives.hit === 0)) return false;
  if (phase === "hover" || back === "hover") {
    const k = (v.hit as number) - first,
      p = held[k] as PlacedTree | undefined;
    if (!p || p.mark !== "hit" || v.protect !== 0) return false;
    const tree = course.tree(v.hit as number);
    if (x !== tree.x || !near(y, midAt(tree, t)) || v.vy !== 0 || v.edge !== null) return false;
  }
  // Wind: only where the course has gusts, with at least a second of streaks before each.
  if (!integer(v.windSeed, 0xffffffff)) return false;
  if (v.wind !== null) {
    const w = v.wind;
    if (!exact(w, ["dir", "mode", "left"]) || (w.dir !== 1 && w.dir !== -1) || !["calm", "coming", "blowing"].includes(w.mode as string)) return false;
    const plan = course.recipe(approach(ctx, { first, trees: held as PlacedTree[], x })).gust,
      most = plan ? ticksOf(w.mode === "calm" ? plan.calm[1] : w.mode === "coming" ? plan.warn : plan.blow[1]) : ticksOf(10);
    if (!integer(w.left, most) || w.left === 0) return false;
  }
  return true;
}

export const flightEngine: ArcadeEngine<FlightState, FlightInput, FlightLevel> = {
  create: createFlight,
  step: flightStep,
  reduce: flightReduce,
  result: flightResult,
  validate: validFlight,
};
