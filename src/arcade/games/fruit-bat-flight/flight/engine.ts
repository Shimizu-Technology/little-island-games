/**
 * Fruit Bat Flight as pure rules (spec-fruit-bat: Lift and fall, Soft sky and soft ground, Trees,
 * Fruit, Hitting a tree, Pausing, Helper in the middle of a flight, Out of hearts, Goals, Score).
 * Seam: create, step, reduce, result, validate, the same as Crab Crossing's. No clock, no
 * Math.random: time comes in through `step` and is simulated in whole ticks of 1/240 s, so how the
 * caller cuts time into steps never changes the flight.
 */
import { configureLives, createLives, hitLives, validLives, type Lives } from "../../../lives";
import { nextRandom, validLevelId, type ArcadeEngine, type ArcadeResult, type LevelId } from "../../../types";
import { courseFor, midAt, openAt, type Course, type CourseTree, type TrailPoint, type WindMode } from "./course";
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
  MIN_TREE_SECONDS,
  POINTS_PER_TRAIL,
  POINTS_PER_TREE,
  PROTECT_TICKS,
  RISE_PULL,
  START_Y,
  TICK_SLACK,
  TICKS_PER_SECOND,
  TOP,
  TRAIL_REACH,
  TRUNK_MAX,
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
/** on: in its opening. taken: flown through, for good (it counts when the tree is passed). fading: its tree was hit or brushed first. */
export type GoldenMark = "on" | "taken" | "fading";
/** got: a bit for each small fruit taken. done: the whole line, 1 point. faded: the tree after it was hit, so what was left is gone. */
export type TrailMark = { got: number; state: "open" | "done" | "faded" };
/** A tree held in the state, from `first` on: the opening it was placed with, and what happened to it. */
export type PlacedTree = { open: number; mark: TreeMark; golden: GoldenMark; trail: TrailMark | null };
export type { WindMode };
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
  /**
   * Ticks of flying. Drift, breathing, wind and the tailwind run on this clock only, apart from
   * a course's own wind and a tree with a pace (Endless), which go by the Islander's place.
   */
  time: number;
  x: number;
  y: number;
  vy: number;
  /** Flying ticks since the last lift; the view's nose angle reads it. */
  sinceLift: number;
  /** The soft edge the body is resting on, if any: always `restingOn(y, vy)` while flying. */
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
const TRAIL_STATES: readonly TrailMark["state"][] = ["open", "done", "faded"];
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
  // The same two edges the validator asks about, so rounding can't make a touch it calls out of reach.
  if (!reachedTree(x, tree) || clearOf(x, tree)) return false;
  const dx = Math.max(tree.x - tree.width / 2 - x, 0, x - tree.x - tree.width / 2) / BODY_RX;
  if (dx >= 1) return false;
  const mid = midAt(tree, t, x),
    half = openAt(tree, open, t, x) / 2,
    // Distance up to the trunk below the opening, and down to the trunk above it.
    dy = Math.min(Math.max(0, y - (mid - half)), Math.max(0, mid + half - y)) / BODY_RY;
  return dx * dx + dy * dy < 1;
}

// What is true of a flight at a moment. The running rules and the validator both ask these, so a
// real flight is always valid.

/** The Islander has cleared a tree: the body is wholly past its trunk. */
const clearOf = (x: number, tree: CourseTree) => x >= clearX(tree);
const clearX = (tree: CourseTree) => tree.x + tree.width / 2 + BODY_RX;
/** The body has come as far as a tree's trunk. */
const reachedTree = (x: number, tree: CourseTree) => x > tree.x - tree.width / 2 - BODY_RX;
/** The soft edge a body at this height rests on. One that has just lifted rests on nothing. */
const restingOn = (y: number, vy: number): FlightState["edge"] => (vy > 0 ? null : y >= TOP ? "cloud" : y <= BOTTOM ? "leaves" : null);
/** A tree already hit or brushed: it counts for nothing more, and holds protection until the body is clear of its whole width. */
const spent = (mark: TreeMark) => mark === "hit" || mark === "brushed";
/** Tree i is let go once the last tree cleared is this far past it. Going back to a hit tree's centre never changes which trees are cleared. */
const letGo = (course: Course, i: number, lastCleared: number) => lastCleared > i && course.tree(lastCleared).x - course.tree(i).x > BEHIND;
/** How many trees not yet cleared are held: the one the Islander is at and the next seven, or all that are left. */
const heldAhead = (course: Course, firstAhead: number) => (course.total === null ? KEPT_TREES : Math.min(KEPT_TREES, course.total - firstAhead));
/** How near a small fruit the body's centre comes to take it, across and up. */
const FRUIT_RX = BODY_RX + TRAIL_REACH;
const FRUIT_RY = BODY_RY + TRAIL_REACH;
/** What the last thing heard can be in each phase (a pause keeps the one before it). */
const FLYING_CUES: readonly FlightCue[] = ["lift", "cloud", "leaves", "trail", "line", "golden", "pass", "brush", "gust"];
const PHASE_CUES: Record<Exclude<FlightPhase, "paused">, readonly FlightCue[]> = {
  start: ["ready"],
  fly: FLYING_CUES,
  ready: FLYING_CUES,
  count: FLYING_CUES,
  hover: ["bump"],
  landing: ["bump", "land"],
  cleared: ["clear"],
  over: ["over"],
  stopped: ["finish"],
};

/** Where every cue goes while a caller listens (hearing); null the rest of the time. */
let heard: FlightCue[] | null = null;
/**
 * Runs `rules` and adds every cue they emit to `into`, in order. One tick can emit several (a trail
 * fruit and its whole line, a golden fruit and a pass, a gust and a cloud), and `cue` keeps only the
 * last, so the board listens here to hear each one (play/controller.ts). Listening changes no state.
 */
export function hearing<T>(into: FlightCue[], rules: () => T): T {
  const was = heard;
  heard = into;
  try {
    return rules();
  } finally {
    heard = was;
  }
}
function emit(s: FlightState, cue: FlightCue) {
  s.cue = cue;
  s.event++;
  heard?.push(cue);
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
    windSeed: firstWindSeed(seed),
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
  const firstAhead = s.first + clearedCount(ctx, s),
    end = firstAhead + heldAhead(ctx.course, firstAhead);
  while (letGo(ctx.course, s.first, firstAhead - 1)) {
    s.trees = s.trees.slice(1);
    s.first++;
  }
  while (s.first + s.trees.length < end) {
    const i = s.first + s.trees.length,
      tree = ctx.course.tree(i),
      trail = ctx.course.trail(i);
    s.trees = [...s.trees, { open: tree.open + (s.helper ? HELPER_OPEN : 0), mark: "ahead", golden: "on", trail: trail ? { got: 0, state: "open" } : null }];
  }
}
/** The body is not yet clear of a tree it hit or brushed. */
const heldInTree = (ctx: Ctx, s: Pick<FlightState, "first" | "trees" | "x">) =>
  s.trees.some((p, k) => spent(p.mark) && reachedTree(s.x, ctx.course.tree(s.first + k)) && !clearOf(s.x, ctx.course.tree(s.first + k)));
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

const firstWindSeed = (seed: number) => (seed ^ 0x9e3779b9) >>> 0;
/** What the wind does next, and the seed after drawing it: calm, then streaks for at least a second, then the gust. */
function nextWind(wind: Wind | null, seed: number, plan: GustPlan): { wind: Wind; seed: number } {
  const [next, u] = nextRandom(seed),
    within = ([lo, hi]: readonly [number, number]) => ticksOf(lo + u * (hi - lo));
  if (wind?.mode === "calm") return { seed: next, wind: { dir: u < 0.5 ? -1 : 1, mode: "coming", left: ticksOf(plan.warn) } };
  if (wind?.mode === "coming") return { seed: next, wind: { dir: wind.dir, mode: "blowing", left: within(plan.blow) } };
  return { seed: next, wind: { dir: wind?.dir ?? 1, mode: "calm", left: within(plan.calm) } };
}
/**
 * The wind a course lays along itself, at the Islander's place: its mode, its direction, and how
 * many ticks until it changes at the speed flown now.
 */
function windHere(ctx: Ctx, s: Pick<FlightState, "x" | "helper" | "time" | "first" | "trees">): Wind | null {
  const span = ctx.course.wind!(s.x);
  if (!span) return null;
  const speed = speedAt(ctx.course.recipe(approach(ctx, s)), s.helper, seconds(s.time));
  return { dir: span.dir, mode: span.mode, left: Math.max(1, Math.ceil((span.to - s.x) / (speed * DT) - 1e-9)) };
}
/** Wind runs on the flying clock, and only where the course has gusts; a course with its own wind sets it by place. */
function windTick(ctx: Ctx, s: FlightState, plan: GustPlan | null) {
  if (ctx.course.wind) {
    const was = s.wind?.mode;
    s.wind = windHere(ctx, s);
    if (s.wind?.mode === "coming" && was !== "coming") emit(s, "gust");
    return;
  }
  if (!plan) {
    s.wind = null;
    return;
  }
  if (s.wind && s.wind.left > 1) {
    s.wind = { ...s.wind, left: s.wind.left - 1 };
    return;
  }
  const next = nextWind(s.wind, s.windSeed, plan);
  s.wind = next.wind;
  s.windSeed = next.seed;
  if (next.wind.mode === "coming") emit(s, "gust");
}

function treeAt(ctx: Ctx, s: FlightState, i: number) {
  return { tree: ctx.course.tree(i), placed: s.trees[i - s.first] };
}
function mark(s: FlightState, i: number, patch: Partial<PlacedTree>) {
  s.trees = s.trees.map((p, k) => (k === i - s.first ? { ...p, ...patch } : p));
}

/** A tree hit or brushed. Golden fruit still in its opening fades; one already taken stays taken, but never counts. */
function spend(s: FlightState, i: number, as: "hit" | "brushed") {
  mark(s, i, { mark: as, golden: s.trees[i - s.first].golden === "taken" ? "taken" : "fading" });
}
/** Every end of a flight but a landing's: nothing is left running, protection included. */
function finish(s: FlightState, phase: "cleared" | "over" | "stopped", end: FlightEnd, cue: FlightCue) {
  s.phase = phase;
  s.back = null;
  s.end = end;
  s.count = 0;
  s.carry = 0;
  s.protect = 0;
  emit(s, cue);
}

/** A tree costs a heart; then a hover in its opening, or out of hearts, the landing. */
function hitTree(ctx: Ctx, s: FlightState, i: number, t: number) {
  const { tree } = treeAt(ctx, s, i),
    lives = hitLives(s.lives);
  s.lives = { ...lives, invulnerable: 0 };
  s.hit = i;
  spend(s, i, "hit");
  // A hit ends the line the child was on, the trail before this tree: what is left of it fades,
  // whether or not one was missed. The one after it stays, with any of its fruit already taken.
  const before = s.trees[i - 1 - s.first];
  if (before?.trail && before.trail.state === "open") mark(s, i - 1, { trail: { ...before.trail, state: "faded" } });
  s.edge = null;
  emit(s, "bump");
  if (s.lives.hearts > 0) {
    s.phase = "hover";
    s.x = tree.x;
    s.y = midAt(tree, t, s.x);
    s.vy = 0;
    // Wind laid by place is the wind at the hover's place.
    if (ctx.course.wind) s.wind = windHere(ctx, s);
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
  } else if (s.y <= BOTTOM) {
    s.y = BOTTOM;
    s.vy = Math.max(0, s.vy);
  }
  const edge = restingOn(s.y, s.vy);
  if (edge && edge !== s.edge) emit(s, edge);
  s.edge = edge;
  windTick(ctx, s, recipe.gust);

  // Fruit trails: every small fruit the body touches is taken; a line counts only when whole.
  for (let k = 0; k < s.trees.length; k++) {
    const trail = s.trees[k].trail,
      points = trail && trail.state === "open" ? ctx.course.trail(s.first + k)! : null;
    if (!trail || !points) continue;
    let got = trail.got;
    points.forEach((p, j) => {
      if (got & (1 << j) || ((p.x - s.x) / FRUIT_RX) ** 2 + ((p.y - s.y) / FRUIT_RY) ** 2 > 1) return;
      got |= 1 << j;
      emit(s, "trail");
    });
    if (got === trail.got) continue;
    const whole = got === trailMask(points);
    mark(s, s.first + k, { trail: { got, state: whole ? "done" : "open" } });
    if (whole) {
      s.trails++;
      s.score = flightScore(s);
      emit(s, "line");
    }
  }

  // Golden fruit: flown through near the middle of the opening, as the Islander crosses the trunk's centre.
  for (let k = 0; k < s.trees.length; k++) {
    const p = s.trees[k],
      tree = ctx.course.tree(s.first + k);
    if (p.mark !== "ahead" || p.golden !== "on" || !(x0 < tree.x && s.x >= tree.x)) continue;
    if (Math.abs(s.y - midAt(tree, t, s.x)) <= GOLDEN_SHARE * openAt(tree, p.open, t, s.x)) {
      mark(s, s.first + k, { golden: "taken" });
      emit(s, "golden");
    }
  }

  // Trees: protection covers every touch. Once it has, it lasts until clear of that tree's whole width.
  for (let k = 0; k < s.trees.length; k++) {
    const i = s.first + k,
      p = s.trees[k];
    if (p.mark !== "ahead" || !touchesTree(s.x, s.y, ctx.course.tree(i), p.open, t)) continue;
    if (s.protect === 0) {
      hitTree(ctx, s, i, t);
      keep(ctx, s);
      return;
    }
    spend(s, i, "brushed");
    emit(s, "brush");
  }
  if (s.protect > 0) s.protect = Math.max(heldInTree(ctx, s) ? 1 : 0, s.protect - 1);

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
      finish(s, "cleared", "cleared", "clear");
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
  s.edge = null;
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
      // Wind laid by place changes in as many ticks as the new speed takes to get there.
      if (ctx.course.wind && s.wind) next.wind = windHere(ctx, next);
      if (lives.hearts > 0) return next;
      finish(next, "over", "helper", "over");
      return next;
    }
    case "finish":
      // Finish ends an Endless flight and keeps the score. A landing is already ending.
      if (ctx.level || s.phase === "landing" || s.back === "landing") return s;
      {
        const next = { ...s };
        finish(next, "stopped", "finish", "finish");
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
      mid = midAt(tree, t, s.x);
    trees.push({ index: i, x: tree.x, width: tree.width, mid, open: openAt(tree, p.open, t, s.x), mark: p.mark });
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
  const ctx: Ctx = { course: given ? given.course : courseFor(level ?? "endless", v.seed), level };
  // The fields' kinds and ranges, then each part of the flight against the rest.
  if (typeof v.helper !== "boolean" || typeof v.helped !== "boolean") return false;
  if (!PHASES.includes(v.phase as FlightPhase) || !(v.back === null || BACKS.includes(v.back as PauseBack)) || !(v.end === null || ENDS.includes(v.end as FlightEnd))) return false;
  if (!CUES.includes(v.cue as FlightCue) || ![v.event, v.passed, v.golden, v.trails, v.score].every((n) => integer(n))) return false;
  if (!integer(v.time, MAX_TICKS) || !integer(v.sinceLift, v.time) || !integer(v.protect, PROTECT_TICKS) || !integer(v.count, COUNT_TICKS) || !integer(v.landed, LANDED_TICKS)) return false;
  if (!num(v.carry, -TICK_SLACK / TICKS_PER_SECOND, 1 / TICKS_PER_SECOND) || v.carry >= 1 / TICKS_PER_SECOND) return false;
  if (!num(v.x, 0, MAX_TICKS) || !num(v.y, BOTTOM, TOP) || !num(v.vy, -MAX_FALL * (1 + GUST_MAX), LIFT)) return false;
  if (!validLives(v.lives) || !validWindShape(v.wind) || !integer(v.windSeed, 0xffffffff)) return false;
  // Trees are at least 1.15 s apart (a hit's hover skips less than a second of them), so this bounds the course looked at.
  if (!integer(v.first, seconds(v.time) / MIN_TREE_SECONDS + v.lives.hit) || !Array.isArray(v.trees) || v.trees.length === 0 || !v.trees.every(validPlaced)) return false;
  if (ctx.course.total !== null && v.first + v.trees.length > ctx.course.total) return false;
  if (!(v.hit === null || integer(v.hit, v.first + v.trees.length - 1))) return false;
  const s = v as FlightState;
  return validPhase(s, level) && validTrees(ctx, s) && validCounts(ctx, s) && validMotion(ctx, s) && validWind(ctx, s);
}

const validWindShape = (w: unknown): w is Wind | null =>
  w === null || (exact(w, ["dir", "mode", "left"]) && (w.dir === 1 || w.dir === -1) && ["calm", "coming", "blowing"].includes(w.mode as string) && integer(w.left) && w.left > 0);
const validPlaced = (p: unknown): p is PlacedTree =>
  exact(p, ["open", "mark", "golden", "trail"]) &&
  num(p.open, 0, 1) &&
  MARKS.includes(p.mark as TreeMark) &&
  GOLDENS.includes(p.golden as GoldenMark) &&
  (p.trail === null || (exact(p.trail, ["got", "state"]) && integer(p.trail.got) && TRAIL_STATES.includes(p.trail.state as TrailMark["state"])));

/** The phase it is in, or that a pause returns to. */
const phaseUnder = (s: FlightState) => (s.phase === "paused" ? s.back! : s.phase);
/** Flying, or a flight held by a pause or its count. */
const isFlying = (s: FlightState) => ["fly", "ready", "count"].includes(phaseUnder(s));

/** The phase, why the flight ended, the hearts and the cue all tell the same story. */
function validPhase(s: FlightState, level: FlightLevel | null): boolean {
  const { phase, end, lives } = s,
    under = phaseUnder(s),
    terminal = TERMINAL.includes(phase),
    landing = under === "landing";
  if ((phase === "paused") !== (s.back !== null)) return false;
  const ends: readonly (FlightEnd | null)[] = phase === "cleared" ? ["cleared"] : phase === "stopped" ? ["finish"] : phase === "over" ? ["hearts", "helper"] : landing ? ["hearts"] : [null];
  if (!ends.includes(end) || (phase === "stopped" && level) || (phase === "cleared" && !level)) return false;
  if (s.carry !== 0 && phase !== "fly" && phase !== "count" && phase !== "landing") return false;
  if (s.count > 0 !== (phase === "count")) return false;
  // Out of hearts: down to the leaves, then about a second there.
  if (s.landed > 0 && (end !== "hearts" || s.y !== BOTTOM || s.vy !== 0)) return false;
  if (phase === "over" ? s.landed !== (end === "hearts" ? LANDED_TICKS : 0) : s.landed === LANDED_TICKS) return false;
  // Hearts: the hits taken always count, whichever way Helper was switched.
  if (s.helper && !s.helped) return false;
  if (lives.maxHearts !== heartsFor(s.helper) || lives.invulnerable !== 0 || lives.hearts !== Math.max(0, lives.maxHearts - lives.hit)) return false;
  if ((lives.hearts === 0) !== (end === "hearts" || end === "helper")) return false;
  if (end === "hearts" && lives.hit !== lives.maxHearts) return false;
  if (end === "helper" && (s.helper || !s.helped || lives.hit >= heartsFor(true))) return false;
  // Protection follows a hit, while flying: none in a hover or a landing, or once the flight has ended.
  if (s.protect > 0 && (lives.hit === 0 || !isFlying(s))) return false;
  // Before the first tap nothing has moved.
  if (under === "start" && (s.time !== 0 || s.x !== 0 || s.y !== START_Y || s.vy !== 0 || s.event !== 0)) return false;
  if ((s.event === 0) !== (under === "start") || (s.time === 0 && lives.hit > 0)) return false;
  if (!PHASE_CUES[under].includes(s.cue) || (s.cue === "land" && s.y !== BOTTOM)) return false;
  // Nothing is heard before it has happened.
  if ((s.cue === "brush" && lives.hit === 0) || (s.cue === "pass" && s.passed === 0) || (s.cue === "line" && s.trails === 0)) return false;
  return !terminal || s.back === null;
}

/** The window of trees, what happened to each, and the hover in a hit one. */
function validTrees({ course }: Ctx, s: FlightState): boolean {
  const { x, y, first, trees } = s,
    t = seconds(s.time),
    cleared = clearedCount({ course, level: null }, s),
    firstAhead = first + cleared,
    under = phaseUnder(s);
  // Exactly the trees `keep` holds.
  if (letGo(course, first, firstAhead - 1) || (first > 0 && !letGo(course, first - 1, firstAhead - 1))) return false;
  if (trees.length - cleared !== heldAhead(course, firstAhead)) return false;
  // A hit on the back half of a tree takes the Islander back to its centre, so fruit up to its far side may be taken already.
  const back = s.hit !== null && under !== "landing" && s.end !== "hearts" && x >= course.tree(s.hit).x && !clearOf(x, course.tree(s.hit)),
    furthest = back ? clearX(course.tree(s.hit!)) : x;
  let lastHit: number | null = null,
    bonus: boolean | null = null;
  for (let k = 0; k < trees.length; k++) {
    const p = trees[k],
      i = first + k,
      tree = course.tree(i),
      wide = !near(p.open, tree.open);
    // An opening keeps the size it was placed with; Helper's size only if Helper was ever on. The first eight were placed together.
    if (wide && !(s.helped && near(p.open, tree.open + HELPER_OPEN))) return false;
    if (i < KEPT_TREES) {
      if (bonus !== null && bonus !== wide) return false;
      bonus = wide;
    }
    // Cleared trees were passed, hit or brushed; the rest are ahead unless touched, and a touch always leaves its mark.
    if (p.mark === "passed" ? k >= cleared : p.mark === "ahead" ? k < cleared || touchesTree(x, y, tree, p.open, t) : !reachedTree(x, tree)) return false;
    if (p.mark === "hit") lastHit = i;
    // Protection, and so a brush, only ever follows a hit on the tree before: trees are further apart than it lasts.
    if (p.mark === "brushed" && (k > 0 ? trees[k - 1].mark !== "hit" : s.hit !== i - 1 && !(s.hit !== null && s.hit > i && s.lives.hit > 1))) return false;
    if (p.golden === "taken" ? x < tree.x : spent(p.mark) !== (p.golden === "fading")) return false;
    const points = course.trail(i),
      trail = p.trail;
    if ((trail === null) !== (points === null)) return false;
    if (!trail || !points) continue;
    const whole = trailMask(points);
    if (trail.got > whole) return false;
    // A line is done when whole; otherwise it fades exactly when the tree after it is hit.
    if (trail.state !== (trail.got === whole ? "done" : trees[k + 1]?.mark === "hit" ? "faded" : "open")) return false;
    if (points.some((q, j) => trail.got & (1 << j) && q.x > furthest + FRUIT_RX)) return false;
  }
  // The last tree that cost a heart.
  if ((s.hit === null) !== (s.lives.hit === 0) || (lastHit === null ? s.hit !== null && s.hit >= first : s.hit !== lastHit)) return false;
  // A hover is in the middle of the hit tree's opening.
  if (under === "hover" && (s.hit !== firstAhead || x !== course.tree(s.hit).x || !near(y, midAt(course.tree(s.hit), t, x)) || s.vy !== 0)) return false;
  return (under !== "landing" && s.end !== "hearts") || s.hit === firstAhead;
}

/** Hits, trees passed, fruit and the score: what the window shows plus what the trees let go can have given. */
function validCounts({ course, level }: Ctx, s: FlightState): boolean {
  const { first, trees } = s,
    seen = (is: (p: PlacedTree) => boolean) => trees.filter(is).length,
    hits = s.lives.hit - seen((p) => p.mark === "hit"),
    passed = s.passed - seen((p) => p.mark === "passed"),
    golden = s.golden - seen((p) => p.mark === "passed" && p.golden === "taken"),
    trails = s.trails - seen((p) => p.trail?.state === "done");
  if (hits < 0 || (hits > 0 && first === 0) || (s.hit !== null && s.hit < first && hits === 0)) return false;
  // Each tree let go was passed, hit, or brushed right after a hit.
  const brushed = first - passed - hits;
  if (brushed < 0 || brushed > hits - (trees[0].mark === "brushed" ? 1 : 0)) return false;
  if (golden < 0 || golden > passed) return false;
  if (trails < 0 || trails > first) return false;
  for (let i = 0, left = trails; left > 0; i++) {
    if (i >= first) return false;
    if (course.trail(i)) left--;
  }
  if (s.score !== flightScore(s)) return false;
  if (level && (s.passed > level.target || (s.phase === "cleared") !== (s.passed === level.target))) return false;
  // Each of these was heard, and so was the lift between one hit and the next.
  return s.event >= s.lives.hit + Math.max(0, s.lives.hit - 1) + s.passed + s.golden + 2 * s.trails;
}

/** Height, speed, the clock, the distance flown and protection agree. */
function validMotion(ctx: Ctx, s: FlightState): boolean {
  const { x, y, vy, sinceLift, hit } = s,
    under = phaseUnder(s),
    since = seconds(sinceLift);
  if (s.edge !== (under === "landing" || s.end === "hearts" ? null : restingOn(y, vy))) return false;
  // Every rise is one lift, slowed by the same pull. An edge stops it.
  if (vy > 0 && (under === "landing" || !near(vy, LIFT - RISE_PULL * since))) return false;
  if ((y === BOTTOM || y === TOP) && vy !== 0 && vy !== LIFT && (y === BOTTOM || vy > 0)) return false;
  if (y === BOTTOM && vy < 0) return false;
  const gust = s.wind ? GUST_MAX : 0;
  // At the top, a fall has had one tick at most: the one in which the rise ended.
  if (y === TOP && -vy > fallPull(false) * (1 + gust) * DT + 1e-9) return false;
  if (isFlying(s) && vy <= 0 && y !== BOTTOM) {
    // A fall began at the top of the lift, or sooner under the cloud.
    const least = Math.min(maxFall(s.helped), fallPull(s.helped) * (since - LIFT / RISE_PULL - DT)) * (1 - gust);
    if (-vy > fallPull(false) * since * (1 + gust) + 1e-9 || -vy < least - 1e-9) return false;
  }
  // The distance flown took this long: up to 12% longer with Helper, and each hit moved the Islander to its tree's centre.
  const at = approach(ctx, s),
    pace = (recipe: FlightRecipe) => recipe.speed * DT,
    slow = (r: FlightRecipe) => pace(r) * (s.helped ? HELPER_PACE : 1) * (1 - (r.tailwind?.amp ?? 0)),
    fast = (r: FlightRecipe) => pace(r) * (1 + (r.tailwind?.amp ?? 0));
  /** The fewest and most ticks from one place to a later one. */
  const ticksBetween = (from: number, firstTree: number): [number, number] => {
    let few = 0,
      many = 0;
    for (let i = firstTree, left = from; i <= at; i++) {
      const to = i === at ? x : ctx.course.tree(i).x,
        recipe = ctx.course.recipe(i);
      few += (to - left) / fast(recipe);
      many += (to - left) / slow(recipe);
      left = to;
    }
    return [few, many];
  };
  const [few, many] = ticksBetween(0, 0),
    jump = (s.lives.hit * (TRUNK_MAX / 2 + BODY_RX)) / slow(ctx.course.recipe(0));
  if (s.time < few - jump - 2 || s.time > many + jump + 2) return false;
  // Protection counts down from the tap that left the last hover, and waits at its end inside a tree.
  if (isFlying(s) && hit !== null) {
    const [least, most] = ticksBetween(ctx.course.tree(hit).x, Math.min(hit + 1, at)),
      floor = heldInTree(ctx, s) ? 1 : 0;
    if (sinceLift > most + 1) return false;
    if (s.protect < Math.max(floor, Math.floor(PROTECT_TICKS - most - 1e-6)) || s.protect > Math.max(floor, Math.ceil(PROTECT_TICKS - least + 1e-6))) return false;
  }
  return true;
}

/** Wind blows only where the course has gusts, on the schedule its seed draws, or where the course lays it. */
function validWind(ctx: Ctx, s: FlightState): boolean {
  if (ctx.course.wind) {
    const want = windHere(ctx, s);
    if (s.windSeed !== firstWindSeed(s.seed) || (!s.wind && s.cue === "gust")) return false;
    // Before the first tap nothing has blown, and a landing out of hearts keeps the wind it fell in.
    if (s.time === 0) return s.wind === null;
    return want === null ? s.wind === null : !!s.wind && s.wind.dir === want.dir && s.wind.mode === want.mode && s.wind.left === want.left;
  }
  const at = approach(ctx, s),
    here = ctx.course.recipe(at).gust,
    before = at > 0 ? ctx.course.recipe(at - 1) : null;
  // The wind moves before the tree is passed, so on the tick a centre is crossed it is still the last tree's.
  const crossing = before !== null && s.x - ctx.course.tree(at - 1).x < before.speed * (1 + (before.tailwind?.amp ?? 0)) * DT,
    plans = s.time === 0 ? [null] : crossing ? [here, before.gust] : [here];
  if (!s.wind) return plans.includes(null) && s.windSeed === firstWindSeed(s.seed) && s.cue !== "gust";
  const { dir, mode, left } = s.wind;
  return plans.some((plan) => {
    if (!plan) return false;
    let next = nextWind(null, firstWindSeed(s.seed), plan);
    for (let flown = 0; flown < s.time; next = nextWind(next.wind, next.seed, plan)) {
      if (next.seed === s.windSeed) return next.wind.mode === mode && next.wind.dir === dir && left <= next.wind.left && flown + next.wind.left - left < s.time;
      flown += next.wind.left;
    }
    return false;
  });
}

export const flightEngine: ArcadeEngine<FlightState, FlightInput, FlightLevel> = {
  create: createFlight,
  step: flightStep,
  reduce: flightReduce,
  result: flightResult,
  validate: validFlight,
};
