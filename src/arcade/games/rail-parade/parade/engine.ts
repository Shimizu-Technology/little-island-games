/**
 * Rail Parade's arcade parade as pure rules (spec: Grid model, Speed, Pickups, Bumps, Pausing,
 * Goals). Seam: create, step, reduce, result, validate, as Crab Crossing's. No clock, no
 * Math.random: time comes in through `step` and is simulated in whole milliseconds, so how the
 * caller cuts time into steps never changes the run.
 *
 * A step: at a square, the parade picks its heading (the first queued turn, or straight on) and
 * the snake picks its move; then both glide one square together for the step time and arrive.
 * Nothing moves while the parade waits, in a grace pause, in a bonk or while held by Pause.
 */
import { configureLives, createLives, hitLives, validLives, type Lives } from "../../../lives";
import { validLevelId, type ArcadeEngine, type ArcadeResult, type LevelId } from "../../../types";
import { directions, exact, integer } from "../../grid/rules";
import {
  heading,
  holds,
  inside,
  isHedge,
  opposite,
  same,
  stepMsFor,
  toward,
  type Direction,
  type ParadeGarden,
  type Square,
} from "./garden";
import { isLearnGarden, LEARN_CUES, createLearn, learnReduce, learnResult, learnStars, learnStep, learnView, validLearn, type ParadeLearn } from "./learn";
import { endlessSeeds, gardenFor, paradeLevel, type ParadeLevel } from "./levels";
import { runway, scatter } from "./spawn";
import {
  BONK_MS,
  COUNT_MS,
  ENDING_MS,
  GRACE_MS,
  HELPER_GRACE_MS,
  MAX_COUNT,
  MAX_MS,
  MAX_STEP_SECONDS,
  MS_SLACK,
  PARADE_SLOTS,
  POINTS_PER_CHICK,
  PROTECT_MS,
  QUEUE_MAX,
  START_LENGTH,
} from "./tuning";

export type { Direction, ParadeGarden, ParadeLearn, Square };
/**
 * wait: still, until a swipe (the start, after a regroup). step: gliding one square. grace: stopped
 * at a fence, hedge or the parade, a moment for a saving swipe. bonk: the funny bump before the
 * regroup. ending: the last heart's bonk before the result.
 */
export type ParadePhase = "wait" | "step" | "grace" | "bonk" | "ending" | "over" | "cleared" | "stopped";
/** Why a round ended: the nest reached, out of hearts, Helper switched off after too many hits, or Finish in Endless. */
export type ParadeEnd = "nest" | "hearts" | "helper" | "finish";
export type ParadeCue =
  | "ready"
  | "go"
  | "turn"
  | "grace"
  | "save"
  | "mango"
  | "nest"
  | "bump"
  | "soft"
  | "regroup"
  | "over"
  | "finish"
  | "hold"
  | "count"
  | "resume"
  // Clever Chicks only (learn.ts): a soft stop, a wrong tile, an unfold, a right tile gathered.
  | "stop"
  | "wrong"
  | "unfold"
  | "tile";
export type TouchKind = "fence" | "hedge" | "parade" | "snake";
/** The last touch: where the Islander met the fence, a hedge, the parade or the snake. Soft when protected. */
export type ParadeImpact = { kind: TouchKind; col: number; row: number; soft: boolean };
/** The step under way: where the Islander is going, how far in, how long it takes, and the snake's head square, if it moves. */
export type ParadeMove = { next: Square; elapsed: number; ms: number; snake: Square | null };
/** A grace pause: ms left, the blocked heading, what blocks it, and whether protection covered it when it opened. */
export type ParadeGrace = { left: number; dir: Direction; kind: TouchKind; guarded: boolean };
/** Held by Pause: waiting for a tap ("held"), or counting 3, 2, 1 ("count"); the child's last swipe meanwhile. */
export type ParadeHold = { stage: "held" | "count"; left: number; pending: Direction | null };
export type SnakeHeading = "left" | "right";
export type ParadeSnake = { cells: Square[]; heading: SnakeHeading };
export type PickupKind = "mango" | "nest";
export type ParadePickup = { col: number; row: number; kind: PickupKind };

export type ParadeState = {
  version: 1;
  level: LevelId | "endless";
  /** The proved seed the round was served; `rng` is its generator as it stands. */
  seed: number;
  rng: number;
  helper: boolean;
  /** Helper was on at some point this round; never set by stars or bumps. */
  helped: boolean;
  /** Milliseconds simulated while the round was live. */
  time: number;
  /** Seconds received but not yet simulated, always under one ms. */
  carry: number;
  phase: ParadePhase;
  /** Islander, Rilla, then the chicks. */
  body: Square[];
  /** The travel heading: the step under way, or the last step taken. */
  direction: Direction;
  queue: Direction[];
  move: ParadeMove | null;
  /** A chick joined: the tail holds on the next step (or this one, while stepping). */
  grow: boolean;
  grace: ParadeGrace | null;
  /** ms left in a bonk or the ending; 0 otherwise. */
  timer: number;
  hold: ParadeHold | null;
  snake: ParadeSnake | null;
  pickup: ParadePickup | null;
  collected: number;
  score: number;
  /** Chicks since the last bump, and the longest such run (the dares). */
  streak: number;
  bestStreak: number;
  lives: Lives;
  impact: ParadeImpact | null;
  cue: ParadeCue;
  event: number;
  end: ParadeEnd | null;
  /** Clever Chicks' tiles and wrong tiles (learn.ts); null in every arcade round. */
  learn: ParadeLearn | null;
};
export type ParadeInput =
  | { type: "tick" }
  | { type: "turn"; direction: Direction }
  | { type: "helper"; value: boolean }
  | { type: "finish" }
  /** Pause, rotation or leaving the app. */
  | { type: "pause" }
  /** "Tap to go" after Pause: starts the 3, 2, 1 count. */
  | { type: "resume" };
export type ParadeResult = ArcadeResult & { helped: boolean; end: ParadeEnd };

/** What the 3D view reads (shared p1.01/p1.02 contract); never the engine's state. */
export type ParadeView = {
  cols: number;
  rows: number;
  body: readonly Square[];
  next: Square | null;
  progress: number;
  tailHold: boolean;
  snake: { cells: readonly Square[]; next: Square | null } | null;
  hedges: readonly Square[];
  pickup: ParadePickup | null;
  tiles: readonly { col: number; row: number; label: string; kind: "target" | "decoy" }[];
  helper: boolean;
  learning: boolean;
};

const KEYS = [
  "version", "level", "seed", "rng", "helper", "helped", "time", "carry", "phase", "body", "direction", "queue", "move", "grow", "grace",
  "timer", "hold", "snake", "pickup", "collected", "score", "streak", "bestStreak", "lives", "impact", "cue", "event", "end", "learn",
];
const PHASES: readonly ParadePhase[] = ["wait", "step", "grace", "bonk", "ending", "over", "cleared", "stopped"];
/** The arcade's cues; Clever Chicks gives its own (learn.ts). */
const CUES: readonly ParadeCue[] = ["ready", "go", "turn", "grace", "save", "mango", "nest", "bump", "soft", "regroup", "over", "finish", "hold", "count", "resume"];
const KINDS: readonly TouchKind[] = ["fence", "hedge", "parade", "snake"];
const ENDS: readonly ParadeEnd[] = ["nest", "hearts", "helper", "finish"];

export const live = (s: Pick<ParadeState, "phase">) => s.phase === "wait" || s.phase === "step" || s.phase === "grace" || s.phase === "bonk" || s.phase === "ending";
export const graceMsFor = (helper: boolean) => (helper ? HELPER_GRACE_MS : GRACE_MS);
const protectionMs = (lives: Lives) => Math.round(lives.invulnerable * 1000);
const withProtection = (lives: Lives, ms: number): Lives => ({ ...lives, invulnerable: Math.max(0, ms) / 1000 });
const pickupKind = (g: ParadeGarden, collected: number): PickupKind => (g.target !== null && collected === g.target - 1 ? "nest" : "mango");
export const paradeBumps = (s: Pick<ParadeState, "lives">) => s.lives.hit;

function gardenOf(s: Pick<ParadeState, "level">): ParadeGarden {
  const g = gardenFor(s.level);
  if (!g) throw new Error(`${s.level} is not a parade level`);
  return g;
}

function startSnake(g: ParadeGarden): ParadeSnake | null {
  if (!g.snake) return null;
  const { row, span } = g.snake;
  return { cells: Array.from({ length: span }, (_, i) => ({ col: span - 1 - i, row })), heading: "right" };
}

/** A round in a given garden, from any seed: for proving a seed before it is served. */
export function createParadeIn(g: ParadeGarden, level: LevelId | "endless", seed: number, helper = false): ParadeState {
  if (isLearnGarden(g)) return createLearn(g, level, seed, helper);
  const body = g.start.body.map((p) => ({ ...p })),
    first = g.firstPickup ? { at: g.firstPickup, rng: seed >>> 0 } : scatter(g, body, false, seed >>> 0);
  return {
    version: 1,
    level,
    seed: seed >>> 0,
    rng: first.rng,
    helper,
    helped: helper,
    time: 0,
    carry: 0,
    phase: "wait",
    body,
    direction: g.start.direction,
    queue: [],
    move: null,
    grow: false,
    grace: null,
    timer: 0,
    hold: null,
    snake: startSnake(g),
    pickup: { ...first.at, kind: pickupKind(g, 0) },
    collected: 0,
    score: 0,
    streak: 0,
    bestStreak: 0,
    lives: createLives(helper),
    impact: null,
    cue: "ready",
    event: 0,
    end: null,
    learn: null,
  };
}
export function createParade(level: ParadeLevel | "endless", seed: number, helper = false): ParadeState {
  const pool = level === "endless" ? endlessSeeds : level.seeds;
  if (!pool.includes(seed >>> 0)) throw new Error(`${level === "endless" ? "endless" : level.id} seed ${seed} is not proved`);
  return createParadeIn(gardenOf({ level: level === "endless" ? "endless" : level.id }), level === "endless" ? "endless" : level.id, seed, helper);
}

/** What the Islander would touch stepping onto p, besides the snake: the fence, a hedge, or the parade (its tail only when it holds). */
function wallAt(g: ParadeGarden, s: ParadeState, p: Square): TouchKind | null {
  if (!inside(g, p)) return "fence";
  if (isHedge(g, p)) return "hedge";
  const n = s.grow ? s.body.length : s.body.length - 1;
  for (let i = 0; i < n; i++) if (same(s.body[i], p)) return "parade";
  return null;
}

type SnakePlan = { cells: Square[]; heading: SnakeHeading; next: Square | null };
/**
 * The snake's move for the step about to start. Rilla and the chicks (every square the line holds
 * now) are a wall to it, as is the end of its row: it turns back along the row, or waits when both
 * ends are blocked.
 */
function snakePlan(g: ParadeGarden, s: ParadeState): SnakePlan | null {
  if (!s.snake) return null;
  const { cells, heading: h } = s.snake,
    dx = h === "right" ? 1 : -1,
    blocked = (p: Square) => p.col < 0 || p.col >= g.cols || holds(s.body, p),
    ahead = { col: cells[0].col + dx, row: cells[0].row };
  if (!blocked(ahead)) return { cells, heading: h, next: ahead };
  const back = [...cells].reverse(),
    behind = { col: back[0].col - dx, row: back[0].row };
  if (!blocked(behind)) return { cells: back, heading: h === "right" ? "left" : "right", next: behind };
  return { cells, heading: h, next: null };
}
/** The Islander stepping onto p meets the snake: p is the snake's now or after its step. */
const meetsSnake = (plan: SnakePlan | null, p: Square) => !!plan && (holds(plan.cells, p) || (!!plan.next && same(plan.next, p)));

/** A swipe that can save or start the parade: not straight back into Rilla, onto a square clear of everything, the snake now and after its step. */
function clearWay(g: ParadeGarden, s: ParadeState, d: Direction): boolean {
  if (opposite(s.direction, d)) return false;
  const p = toward(s.body[0], d);
  return !wallAt(g, s, p) && !meetsSnake(snakePlan(g, s), p);
}

/** Start a step heading d; the snake starts its own move with it. */
function begin(g: ParadeGarden, s: ParadeState, d: Direction, cue: ParadeCue | null) {
  const plan = snakePlan(g, s);
  if (plan) s.snake = { cells: plan.cells, heading: plan.heading };
  if (cue) {
    s.cue = cue;
    s.event++;
  }
  s.direction = d;
  s.phase = "step";
  s.grace = null;
  s.move = { next: toward(s.body[0], d), elapsed: 0, ms: stepMsFor(g, s.collected, s.helper), snake: plan?.next ?? null };
}

/** Back to a line of three on a clear runway, waiting for a swipe; gathered chicks stay counted. */
function regroup(g: ParadeGarden, s: ParadeState) {
  const r = runway(g, s.pickup);
  s.body = r.body;
  s.direction = r.direction;
  s.phase = "wait";
  s.queue = [];
  s.move = null;
  s.grow = false;
  s.grace = null;
  s.timer = 0;
  s.hold = null;
}

/** The Islander touched something. Protected: a soft regroup that costs nothing. Otherwise a bump. */
function touch(g: ParadeGarden, s: ParadeState, kind: TouchKind, at: Square, guarded: boolean) {
  s.event++;
  s.queue = [];
  s.move = null;
  s.grace = null;
  s.impact = { kind, col: at.col, row: at.row, soft: guarded };
  if (guarded) {
    regroup(g, s);
    s.cue = "soft";
    return;
  }
  s.lives = hitLives(s.lives);
  s.streak = 0;
  s.grow = false;
  s.cue = "bump";
  s.phase = s.lives.hearts > 0 ? "bonk" : "ending";
  s.timer = s.lives.hearts > 0 ? BONK_MS : ENDING_MS;
}

/** At a square: take the first queued turn or go straight; a wall ahead opens the grace pause. */
function decide(g: ParadeGarden, s: ParadeState) {
  const queued = s.queue.length > 0,
    d = queued ? s.queue[0] : s.direction,
    p = toward(s.body[0], d),
    wall = wallAt(g, s, p);
  if (wall) {
    // A blocked queued turn gives way to a saving second turn before any grace opens.
    const second = s.queue[1];
    s.queue = [];
    if (queued && second && clearWay(g, s, second)) return begin(g, s, second, "save");
    s.phase = "grace";
    s.grace = { left: graceMsFor(s.helper), dir: d, kind: wall, guarded: protectionMs(s.lives) > 0 };
    s.cue = "grace";
    s.event++;
    return;
  }
  s.queue = queued ? s.queue.slice(1) : s.queue;
  if (meetsSnake(snakePlan(g, s), p)) return touch(g, s, "snake", p, protectionMs(s.lives) > 0);
  begin(g, s, d, d === s.direction ? null : "turn");
}

function collect(g: ParadeGarden, s: ParadeState) {
  s.collected = Math.min(MAX_COUNT, s.collected + 1);
  s.score = Math.min(MAX_COUNT, s.collected * POINTS_PER_CHICK);
  s.streak = Math.min(MAX_COUNT, s.streak + 1);
  s.bestStreak = Math.max(s.bestStreak, s.streak);
  s.event++;
  if (g.target !== null && s.collected >= g.target) {
    s.phase = "cleared";
    s.end = "nest";
    s.cue = "nest";
    s.pickup = null;
    s.queue = [];
    s.carry = 0;
    return;
  }
  s.cue = "mango";
  s.grow = s.body.length < PARADE_SLOTS;
  const next = scatter(g, s.body, s.grow, s.rng);
  s.rng = next.rng;
  s.pickup = { ...next.at, kind: pickupKind(g, s.collected) };
}

/** The step is done: everyone moves up one square (the tail holds when a chick joins), then the next step is decided. */
function arrive(g: ParadeGarden, s: ParadeState) {
  const m = s.move!,
    body = [m.next, ...s.body];
  if (!s.grow) body.pop();
  s.body = body;
  s.grow = false;
  if (s.snake && m.snake) s.snake = { cells: [m.snake, ...s.snake.cells.slice(0, -1)], heading: s.snake.heading };
  s.move = null;
  if (s.pickup && same(m.next, s.pickup)) collect(g, s);
  if (s.phase === "step") decide(g, s);
}

function endCount(g: ParadeGarden, s: ParadeState) {
  const pending = s.hold!.pending;
  s.hold = null;
  s.cue = "resume";
  s.event++;
  if (!pending) return;
  if (s.phase === "grace") {
    // Judged as a fresh saving swipe; one that cannot save is ignored and the grace runs on.
    if (clearWay(g, s, pending)) begin(g, s, pending, "save");
    s.queue = [];
    return;
  }
  // The child's choice replaces the queue; their current heading means "keep going straight".
  s.queue = pending === s.direction ? [] : [pending];
}

function over(s: ParadeState, end: ParadeEnd) {
  s.phase = "over";
  s.grow = false;
  s.end = end;
  s.cue = "over";
  s.event++;
  s.queue = [];
  s.move = null;
  s.grace = null;
  s.hold = null;
  s.timer = 0;
  s.carry = 0;
}

/** Simulate whole milliseconds. */
function advance(g: ParadeGarden, s: ParadeState, ms: number) {
  while (ms > 0 && live(s) && s.time < MAX_MS) {
    ms = Math.min(ms, MAX_MS - s.time);
    let d = ms;
    if (s.hold) {
      if (s.hold.stage === "count") {
        d = Math.min(ms, s.hold.left);
        s.hold = { ...s.hold, left: s.hold.left - d };
      }
    } else if (s.phase === "step") {
      const m = s.move!;
      d = Math.min(ms, m.ms - m.elapsed);
      s.move = { ...m, elapsed: m.elapsed + d };
      // Protection counts down only while the parade moves.
      if (s.lives.invulnerable > 0) s.lives = withProtection(s.lives, protectionMs(s.lives) - d);
    } else if (s.phase === "grace") {
      d = Math.min(ms, s.grace!.left);
      s.grace = { ...s.grace!, left: s.grace!.left - d };
    } else if (s.phase === "bonk" || s.phase === "ending") {
      d = Math.min(ms, s.timer);
      s.timer -= d;
    }
    s.time += d;
    ms -= d;
    if (s.hold) {
      if (s.hold.stage === "count" && s.hold.left === 0) endCount(g, s);
    } else if (s.phase === "step" && s.move!.elapsed === s.move!.ms) arrive(g, s);
    else if (s.phase === "grace" && s.grace!.left === 0) {
      const gr = s.grace!;
      touch(g, s, gr.kind, toward(s.body[0], gr.dir), gr.guarded);
    } else if (s.phase === "bonk" && s.timer === 0) {
      regroup(g, s);
      s.cue = "regroup";
      s.event++;
    } else if (s.phase === "ending" && s.timer === 0) over(s, "hearts");
  }
}

function turn(g: ParadeGarden, s: ParadeState, d: Direction): ParadeState {
  if (s.hold) {
    // Only the count takes a swipe, and only the last is kept; a reversal is ignored at once and keeps the earlier choice.
    if (s.hold.stage !== "count" || opposite(s.direction, d) || s.hold.pending === d) return s;
    return { ...s, hold: { ...s.hold, pending: d } };
  }
  if (s.phase === "wait") {
    // A start into something is ignored: nothing moves until a swipe that can go.
    if (!clearWay(g, s, d)) return s;
    const next = { ...s };
    begin(g, next, d, "go");
    return next;
  }
  if (s.phase === "grace") {
    if (!clearWay(g, s, d)) return s;
    const next = { ...s, queue: [] };
    begin(g, next, d, "save");
    return next;
  }
  if (s.phase !== "step") return s;
  const last = s.queue.at(-1) ?? s.direction;
  if (s.queue.length >= QUEUE_MAX || d === last || opposite(last, d)) return s;
  return { ...s, queue: [...s.queue, d] };
}

function reduceIn(g: ParadeGarden, s: ParadeState, input: ParadeInput): ParadeState {
  if (isLearnGarden(g)) return learnReduce(g, s, input);
  if (!live(s)) return s;
  switch (input.type) {
    case "turn":
      return directions.includes(input.direction) ? turn(g, s, input.direction) : s;
    case "helper": {
      if (typeof input.value !== "boolean" || input.value === s.helper || s.phase === "ending") return s;
      // Hits taken still count (src/arcade/lives.ts): switching Helper off after three ends the round.
      const next = { ...s, helper: input.value, helped: s.helped || input.value, lives: configureLives(s.lives, input.value) };
      if (next.lives.hearts === 0) over(next, "helper");
      return next;
    }
    case "finish": {
      if (s.level !== "endless" || s.phase === "ending") return s;
      return { ...s, phase: "stopped", end: "finish", cue: "finish", event: s.event + 1, queue: [], move: null, grow: false, grace: null, hold: null, timer: 0, carry: 0 };
    }
    case "pause": {
      const next = { ...s };
      if (s.phase === "step" || s.phase === "grace") {
        if (s.hold?.stage === "held") return s;
        next.hold = { stage: "held", left: 0, pending: s.hold?.pending ?? null };
        next.cue = "hold";
        next.event++;
      } else if (s.phase === "bonk") {
        regroup(g, next);
        next.cue = "regroup";
        next.event++;
      } else if (s.phase === "ending") over(next, "hearts");
      else return s;
      return next;
    }
    case "resume":
      if (s.hold?.stage !== "held") return s;
      return { ...s, hold: { ...s.hold, stage: "count", left: COUNT_MS }, cue: "count", event: s.event + 1 };
    default:
      return s;
  }
}

function stepIn(g: ParadeGarden, s: ParadeState, input: ParadeInput, dt: number): ParadeState {
  if (isLearnGarden(g)) return learnStep(g, s, input, dt);
  if (input.type !== "tick") return reduceIn(g, s, input);
  if (!live(s) || !Number.isFinite(dt) || dt <= 0) return s;
  const total = s.carry + Math.min(MAX_STEP_SECONDS, dt),
    // The remainder is kept with its sign, so no time is ever thrown away.
    ms = Math.max(0, Math.floor(total * 1000 + MS_SLACK)),
    next = { ...s, carry: total - ms / 1000 };
  advance(g, next, ms);
  if (!live(next)) next.carry = 0;
  return next;
}

export const paradeReduce = (s: ParadeState, input: ParadeInput) => reduceIn(gardenOf(s), s, input);
export const paradeStep = (s: ParadeState, input: ParadeInput, dt: number) => stepIn(gardenOf(s), s, input, dt);

export function paradeStars(s: ParadeState): 0 | 1 | 2 | 3 {
  if (s.learn) return learnStars(s);
  // Only a garden with a nest can be cleared, and Endless never earns stars.
  if (s.phase !== "cleared" || s.level === "endless") return 0;
  const bumps = paradeBumps(s);
  return bumps === 0 ? 3 : bumps <= 1 ? 2 : 1;
}
export function paradeResult(s: ParadeState): ParadeResult | null {
  if (s.learn) return learnResult(s);
  if (live(s) || !s.end) return null;
  const cleared = s.phase === "cleared",
    bumps = paradeBumps(s);
  return {
    cleared,
    outcome: cleared ? "cleared" : s.phase === "stopped" ? "stopped" : "game-over",
    stars: paradeStars(s),
    score: s.score,
    detail: `${s.collected} chick${s.collected === 1 ? "" : "s"} · ${bumps} bump${bumps === 1 ? "" : "s"}`,
    facts: { streak: s.bestStreak },
    helped: s.helped,
    end: s.end,
  };
}

export const paradeGarden = (s: Pick<ParadeState, "level">) => gardenOf(s);
/**
 * Not moving (waiting, grace, bonk): progress 0 and no next square. A step held by Pause or the
 * count keeps its frozen pose, so the garden stops exactly where it is.
 */
function viewIn(g: ParadeGarden, s: ParadeState): ParadeView {
  if (isLearnGarden(g)) return learnView(g, s);
  const moving = s.phase === "step" && s.move !== null;
  return {
    cols: g.cols,
    rows: g.rows,
    body: s.body,
    next: moving ? s.move!.next : null,
    progress: moving ? s.move!.elapsed / s.move!.ms : 0,
    tailHold: moving && s.grow,
    snake: s.snake ? { cells: s.snake.cells, next: moving ? s.move!.snake : null } : null,
    hedges: g.hedges,
    pickup: s.pickup,
    tiles: [],
    helper: s.helper,
    learning: false,
  };
}
export const paradeView = (s: ParadeState) => viewIn(gardenOf(s), s);

/**
 * The way the parade will take at the square it is stepping into, when that is the first queued turn
 * and the rules will take it if nothing else is swiped: the step is run to its end on a copy, so
 * `decide()` itself says whether the way is clear (no wall, hedge, the parade or the snake; a blocked
 * turn opens a grace or gives way to a saving second turn, and is not certain). Null otherwise, in
 * Clever Chicks, and for a straight step. A held step answers as if it ran on, so a paused frame draws
 * what it drew; only a swipe in the count can still change the answer. Changes nothing.
 */
export function paradeAhead(s: ParadeState): Direction | null {
  if (s.learn || s.phase !== "step" || !s.move || s.queue.length === 0) return null;
  const g = gardenOf(s);
  if (isLearnGarden(g)) return null;
  const want = s.queue[0],
    next: ParadeState = { ...s, hold: null };
  advance(g, next, s.move.ms - s.move.elapsed);
  return next.phase === "step" && next.direction === want && next.move !== null && next.move.elapsed === 0 && next.cue === "turn" ? want : null;
}

/**
 * The same rules over a given garden: for proving a seed before it is served, and for tests that
 * need a garden of their own. Validation there takes any seed.
 */
export function paradeIn(g: ParadeGarden, level: LevelId | "endless" = "endless") {
  return {
    garden: g,
    create: (seed: number, helper = false) => createParadeIn(g, level, seed, helper),
    step: (s: ParadeState, input: ParadeInput, dt: number) => stepIn(g, s, input, dt),
    reduce: (s: ParadeState, input: ParadeInput) => reduceIn(g, s, input),
    view: (s: ParadeState) => viewIn(g, s),
    validate: (v: unknown): v is ParadeState => guarded(() => validState(v, g)),
  };
}

const guarded = (check: () => boolean) => {
  try {
    return check();
  } catch {
    return false;
  }
};
const square = (v: unknown, g: ParadeGarden): v is Square => exact(v, ["col", "row"]) && integer(v.col, g.cols - 1) && integer(v.row, g.rows - 1);
const sameShape = (a: unknown, b: Square) => exact(a, ["col", "row"]) && a.col === b.col && a.row === b.row;

/** Refuses anything a real run cannot reach. */
export const validParade = (v: unknown): v is ParadeState => guarded(() => validState(v));
function validState(v: unknown, given?: ParadeGarden): v is ParadeState {
  if (!exact(v, KEYS) || v.version !== 1) return false;
  if (!(v.level === "endless" || (validLevelId(v.level) && paradeLevel(v.level)))) return false;
  const g = given ?? gardenOf(v as Pick<ParadeState, "level">);
  if (!integer(v.seed, 0xffffffff) || !integer(v.rng, 0xffffffff)) return false;
  if (!given && !(v.level === "endless" ? endlessSeeds : paradeLevel(v.level as LevelId)!.seeds).includes(v.seed)) return false;
  // A learning garden plays Clever Chicks' rules, and only there; an arcade round has no tiles.
  if (isLearnGarden(g)) return validLearn(v, g);
  if (v.learn !== null || LEARN_CUES.includes(v.cue as ParadeCue) && !CUES.includes(v.cue as ParadeCue)) return false;
  if (typeof v.helper !== "boolean" || typeof v.helped !== "boolean" || (v.helper && !v.helped)) return false;
  if (!PHASES.includes(v.phase as ParadePhase) || !CUES.includes(v.cue as ParadeCue) || !integer(v.event)) return false;
  if (!integer(v.time, MAX_MS) || typeof v.carry !== "number" || !Number.isFinite(v.carry)) return false;
  const phase = v.phase as ParadePhase,
    alive = live({ phase });
  if (alive ? v.carry <= -2 * MS_SLACK / 1000 || v.carry >= 1 / 1000 : v.carry !== 0) return false;
  if ((v.cue === "ready") !== (v.event === 0) || (v.cue === "ready" && phase !== "wait")) return false;

  // Counts: 40 points a chick; the streak is chicks since the last bump.
  if (![v.collected, v.score, v.streak, v.bestStreak].every((n) => integer(n))) return false;
  const collected = v.collected as number;
  if (v.score !== Math.min(MAX_COUNT, collected * POINTS_PER_CHICK) || (v.streak as number) > (v.bestStreak as number) || (v.bestStreak as number) > collected) return false;
  if (g.target !== null && (phase === "cleared" ? collected !== g.target : collected >= g.target)) return false;
  // Only a garden with a nest is cleared; only Endless is stopped.
  if (g.target === null ? phase === "cleared" : phase === "stopped") return false;

  // Hearts: hits taken always count, whichever way Helper was switched; protection only after a hit.
  if (!validLives(v.lives) || v.lives.maxHearts !== (v.helper ? 5 : 3)) return false;
  const lives = v.lives as Lives,
    shield = protectionMs(lives);
  if (Math.abs(lives.invulnerable * 1000 - shield) > 1e-6 || shield > PROTECT_MS || lives.hit > (v.helped ? 5 : 3)) return false;
  if (lives.hearts !== Math.max(0, lives.maxHearts - lives.hit)) return false;
  if ((lives.hearts === 0) !== (phase === "ending" || phase === "over")) return false;
  if (lives.hit === 0 && shield > 0) return false;

  // Ending: why, and only once the round is over.
  if (alive ? v.end !== null : !ENDS.includes(v.end as ParadeEnd)) return false;
  const end = v.end as ParadeEnd | null;
  if (phase === "cleared" && end !== "nest") return false;
  if (phase === "stopped" && end !== "finish") return false;
  if (phase === "over" && end !== "hearts" && end !== "helper") return false;
  // Out of hearts means every heart was lost to a hit; Helper ends a round only by being switched off.
  if ((end === "hearts" || phase === "ending") && lives.hit !== lives.maxHearts) return false;
  if (end === "helper" && (v.helper || !v.helped)) return false;
  if ((v.cue === "over") !== (phase === "over") || (v.cue === "finish") !== (phase === "stopped") || (v.cue === "nest") !== (phase === "cleared")) return false;

  // The line: three to forty squares, in the garden, off hedges, one square apart, never overlapping.
  if (!Array.isArray(v.body) || v.body.length < START_LENGTH || v.body.length > PARADE_SLOTS) return false;
  const body = v.body as Square[];
  if (!body.every((p) => square(p, g) && !isHedge(g, p))) return false;
  if (new Set(body.map((p) => p.row * g.cols + p.col)).size !== body.length) return false;
  for (let i = 1; i < body.length; i++) if (!heading(body[i], body[i - 1])) return false;
  if (body.length > START_LENGTH + collected) return false;
  if (!directions.includes(v.direction as Direction)) return false;
  const dir = v.direction as Direction,
    came = heading(body[1], body[0])!;

  // The queue: at most two turns, each a real turn from the one before, only while stepping.
  if (!Array.isArray(v.queue) || v.queue.length > QUEUE_MAX || !v.queue.every((d) => directions.includes(d))) return false;
  let last = dir;
  for (const d of v.queue as Direction[]) {
    if (d === last || opposite(last, d)) return false;
    last = d;
  }
  if (v.queue.length && phase !== "step") return false;
  if (typeof v.grow !== "boolean") return false;
  if (v.grow && (body.length >= PARADE_SLOTS || collected === 0 || !(phase === "step" || phase === "grace"))) return false;

  // The snake: its whole length on its row, head first along its heading, never on the line.
  const snake = v.snake as ParadeSnake | null;
  if (!g.snake ? snake !== null : !exact(snake, ["cells", "heading"])) return false;
  if (snake) {
    if (snake.heading !== "left" && snake.heading !== "right") return false;
    const dx = snake.heading === "right" ? 1 : -1;
    if (!Array.isArray(snake.cells) || snake.cells.length !== g.snake!.span) return false;
    if (!snake.cells.every((c, i) => square(c, g) && c.row === g.snake!.row && c.col === snake.cells[0].col - i * dx)) return false;
    if (snake.cells.some((c) => holds(body, c))) return false;
  }

  // The pickup: open, off the line and the patrol row, a nest only for the last chick.
  if (phase === "cleared" ? v.pickup !== null : !exact(v.pickup, ["col", "row", "kind"])) return false;
  const pickup = v.pickup as ParadePickup | null;
  if (pickup) {
    if (!square({ col: pickup.col, row: pickup.row }, g) || isHedge(g, pickup) || holds(body, pickup) || pickup.row === g.snake?.row) return false;
    if (pickup.kind !== pickupKind(g, collected)) return false;
  }

  // The last touch: one exists exactly when a hit was taken (protection comes only from a hit).
  if (v.impact !== null) {
    if (!exact(v.impact, ["kind", "col", "row", "soft"]) || !KINDS.includes(v.impact.kind as TouchKind) || typeof v.impact.soft !== "boolean") return false;
    if (!integer((v.impact.col as number) + 1, g.cols + 1) || !integer((v.impact.row as number) + 1, g.rows + 1)) return false;
  }
  if ((v.impact === null) !== (lives.hit === 0)) return false;
  const impact = v.impact as ParadeImpact | null;

  // Hold: only over a moving parade or its grace pause.
  if (v.hold !== null) {
    if (!(phase === "step" || phase === "grace") || !exact(v.hold, ["stage", "left", "pending"])) return false;
    const h = v.hold as ParadeHold;
    if (h.stage === "held" ? h.left !== 0 : h.stage !== "count" || !integer(h.left, COUNT_MS) || h.left === 0) return false;
    if (h.pending !== null && (!directions.includes(h.pending) || opposite(dir, h.pending))) return false;
  }
  if (!integer(v.timer, ENDING_MS)) return false;
  if (phase === "bonk" ? !(v.timer > 0 && v.timer <= BONK_MS) : phase === "ending" ? v.timer === 0 : v.timer !== 0) return false;

  // Phase by phase.
  const move = v.move as ParadeMove | null,
    grace = v.grace as ParadeGrace | null;
  if ((phase === "step") !== (move !== null) || (phase === "grace") !== (grace !== null)) return false;
  // At rest the heading is the way the Islander came; a round that ended mid-step keeps that step's heading.
  if (phase === "over" || phase === "stopped" ? opposite(came, dir) : phase !== "step" && dir !== came) return false;
  if (phase === "wait") {
    if (body.length !== START_LENGTH || heading(body[2], body[1]) !== dir) return false;
    if (v.cue !== "ready" && v.cue !== "regroup" && v.cue !== "soft") return false;
    if (v.cue === "ready" && collected !== 0) return false;
  }
  if (v.cue === "soft" && (!impact || !impact.soft)) return false;
  if (v.cue === "regroup" && lives.hit === 0) return false;
  if ((phase === "bonk" || phase === "ending") && (!impact || impact.soft || v.streak !== 0 || shield !== PROTECT_MS || v.cue !== "bump")) return false;
  if (phase === "grace") {
    if (!exact(grace, ["left", "dir", "kind", "guarded"]) || !directions.includes(grace!.dir) || !KINDS.includes(grace!.kind) || grace!.kind === "snake") return false;
    if (!integer(grace!.left, HELPER_GRACE_MS) || grace!.left === 0 || typeof grace!.guarded !== "boolean") return false;
    if (grace!.left > (v.helped ? HELPER_GRACE_MS : GRACE_MS) || grace!.guarded !== shield > 0 || opposite(dir, grace!.dir)) return false;
    const s = v as unknown as ParadeState;
    if (wallAt(g, s, toward(body[0], grace!.dir)) !== grace!.kind) return false;
  }
  if (phase === "step") {
    if (!exact(move, ["next", "elapsed", "ms", "snake"]) || !square(move!.next, g)) return false;
    const m = move!,
      normal = stepMsFor(g, collected, false),
      slow = stepMsFor(g, collected, true);
    if (!(m.ms === normal || (v.helped && m.ms === slow)) || !integer(m.elapsed, m.ms - 1)) return false;
    if (!sameShape(m.next, toward(body[0], dir)) || same(m.next, body[1])) return false;
    const s = v as unknown as ParadeState;
    if (wallAt(g, s, m.next)) return false;
    if (snake) {
      // The snake's planned move never meets the line, and the Islander's square is clear of it now and after.
      if (m.snake !== null) {
        if (!square(m.snake, g) || !sameShape(m.snake, { col: snake.cells[0].col + (snake.heading === "right" ? 1 : -1), row: g.snake!.row })) return false;
        if (holds(body, m.snake)) return false;
      } else if (snakePlan(g, v as unknown as ParadeState)!.next !== null) return false; // A snake waits only when both ends are blocked.
      if (holds(snake.cells, m.next) || (m.snake && same(m.snake, m.next))) return false;
    } else if (m.snake !== null) return false;
  }
  return true;
}

export const paradeEngine: ArcadeEngine<ParadeState, ParadeInput, ParadeLevel> = {
  create: createParade,
  step: paradeStep,
  reduce: paradeReduce,
  result: paradeResult,
  validate: validParade,
};
