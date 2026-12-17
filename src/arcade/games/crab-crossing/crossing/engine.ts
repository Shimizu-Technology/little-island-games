/**
 * The crossing game as pure rules (spec: Hop, World, Hits, Helper, Goals, Endless, Score, Dares).
 * Seam: create, step, reduce, result, validate, the same as Lagoon Run's. No clock, no Math.random:
 * time comes in through `step` and is simulated in whole ticks of 1/240 s, so how the caller cuts
 * time into steps never changes the run.
 */
import { configureLives, createLives, hitLives, validLives, type Lives } from "../../../lives";
import { validLevelId, type ArcadeEngine, type ArcadeResult, type LevelId } from "../../../types";
import { directions, exact, integer, type Direction } from "../../grid/rules";
import { worldFor } from "./course";
import { backLimit, hopCarry, hopPoint, hopTick, planHop, standTick, type CrossingHop, type HitKind, type Moment } from "./hop";
import { crossingLevel, type CrossingLevel } from "./levels";
import {
  BACK_ROWS,
  COLS,
  EDGE_HI,
  EDGE_LO,
  ENDING_TICKS,
  heartsFor,
  HELPER_PACE,
  HOP_SWITCH_TICKS,
  HOP_TICKS,
  MAX_ROW,
  MAX_TICKS,
  MID,
  PACE,
  POINTS_PER_ROW,
  PROTECT_TICKS,
  QUEUE_MAX,
  STRETCH_ROWS,
  TICK_SLACK,
  TICKS_PER_SECOND,
} from "./tuning";
import { hitAt, isSolid, onField, rideAt, rideX, rideSlots, stoneAt, travelSeconds, type Ride, type Row, type World } from "./world";

export { backLimit, hopPoint, planHop, type CrossingHop, type HitKind };
export type CrossingImpact = { kind: HitKind; row: number; x: number; tick: number };
export type CrossingCue = "ready" | "hop" | "land" | "blocked" | "shell" | "stretch" | "car" | "tram" | "splash" | "safe" | "correct" | "wrong" | "finish" | "over";
export type CrossingPhase = "play" | "ending" | "over" | "cleared" | "stopped";
export type CrossingState = {
  version: 1;
  level: LevelId | "endless";
  seed: number;
  helper: boolean;
  /** Helper was on at some point this round (or any wrong stone in Number Lagoon); never set by stars. */
  helped: boolean;
  tick: number;
  /** Seconds received but not yet simulated, always under one tick. */
  carry: number;
  /** Lane travel in 1/1200 s: 5 a tick, 4 with Helper; always 0 in Number Lagoon. */
  travel: number;
  row: number;
  /** Centre column as a decimal; whole on land, moving with the ride on water. */
  x: number;
  ride: Ride | null;
  facing: Direction;
  hop: CrossingHop | null;
  queue: Direction[];
  furthest: number;
  /** The last rest strip the Islander stood on; a hit returns them here. */
  lastRest: number;
  lives: Lives;
  /** New rows since the last bump, toward the next clean stretch of 10. */
  stretch: number;
  clean: number;
  shells: number;
  /** Shells taken on rows a child can still reach, as row × 9 + column. */
  taken: number[];
  /** Wrong stones stepped on in Number Lagoon; always 0 on crossing and Endless levels. */
  wrong: number;
  impact: CrossingImpact | null;
  cue: CrossingCue;
  event: number;
  ending: number;
  phase: CrossingPhase;
};
export type CrossingInput = { type: "tick" } | { type: "hop"; direction: Direction } | { type: "helper"; value: boolean } | { type: "finish" };
export type CrossingResult = ArcadeResult & { helped: boolean };

const KEYS = [
  "version", "level", "seed", "helper", "helped", "tick", "carry", "travel", "row", "x", "ride", "facing", "hop", "queue",
  "furthest", "lastRest", "lives", "stretch", "clean", "shells", "taken", "wrong", "impact", "cue", "event", "ending", "phase",
];
const CUES: readonly CrossingCue[] = ["ready", "hop", "land", "blocked", "shell", "stretch", "car", "tram", "splash", "safe", "correct", "wrong", "finish", "over"];
const PHASES: readonly CrossingPhase[] = ["play", "ending", "over", "cleared", "stopped"];
/** The longest step taken at once; a hidden app pauses instead of catching up. */
export const MAX_STEP_SECONDS = 1;

type Ctx = { world: World; level: CrossingLevel | null };
const levelOf = (s: Pick<CrossingState, "level">) => (s.level === "endless" ? null : (crossingLevel(s.level) ?? null));
function ctxOf(s: Pick<CrossingState, "level" | "seed">): Ctx {
  const level = levelOf(s);
  if (s.level !== "endless" && !level) throw new Error(`${s.level} is not a crossing level`);
  return { world: worldFor(level ?? "endless", s.seed), level };
}

export const tau = (s: Pick<CrossingState, "travel">) => travelSeconds(s.travel);
/** Runtime lane speed multiplier: 1 normally, 0.8 with Helper. */
export const crossingPace = (s: Pick<CrossingState, "helper">) => (s.helper ? HELPER_PACE : PACE) / PACE;
export const crossingScore = (s: Pick<CrossingState, "furthest"> & Partial<Pick<CrossingState, "level" | "phase">>) => {
  if (s.level && s.level !== "endless" && crossingLevel(s.level)?.counting) return s.phase === "cleared" ? 100 : 0;
  return Math.min(99999999, s.furthest * POINTS_PER_ROW);
};
export const crossingBumps = (s: Pick<CrossingState, "lives">) => s.lives.hit;

/** The open square on a rest strip nearest to x, ties toward the middle. */
export function openNear(row: Row, x: number): number {
  const c = Math.max(0, Math.min(COLS - 1, Math.round(x)));
  for (let d = 0; d < COLS; d++)
    for (const col of c >= MID ? [c - d, c + d] : [c + d, c - d]) if (col >= 0 && col < COLS && !isSolid(row, col)) return col;
  return MID;
}

export function createCrossingIn(world: World, level: CrossingLevel | "endless", seed: number, helper = false): CrossingState {
  const start = world.row(0);
  return {
    version: 1,
    level: level === "endless" ? "endless" : level.id,
    seed: seed >>> 0,
    helper,
    helped: helper,
    tick: 0,
    carry: 0,
    travel: 0,
    row: 0,
    x: openNear(start, MID),
    ride: null,
    facing: "up",
    hop: null,
    queue: [],
    furthest: 0,
    lastRest: 0,
    lives: createLives(helper),
    stretch: 0,
    clean: 0,
    shells: 0,
    taken: [],
    wrong: 0,
    impact: null,
    cue: "ready",
    event: 0,
    ending: 0,
    phase: "play",
  };
}
export function createCrossing(level: CrossingLevel | "endless", seed: number, helper = false): CrossingState {
  if (level !== "endless" && !level.counting && !level.seeds.includes(seed >>> 0)) throw new Error(`${level.id} seed ${seed} is not proved`);
  return createCrossingIn(worldFor(level, seed), level, seed, helper);
}

function start(ctx: Ctx, s: CrossingState, dir: Direction) {
  const hop = planHop(ctx.world, s, dir);
  s.facing = dir;
  s.event++;
  if (!hop) {
    s.cue = "blocked";
    return;
  }
  s.hop = hop;
  s.ride = null;
  s.cue = "hop";
}

function hit(ctx: Ctx, s: CrossingState, kind: HitKind) {
  const at = { kind, row: s.row, x: s.x, tick: s.tick },
    protectedNow = s.lives.invulnerable > 0;
  if (protectedNow && kind !== "splash") return;
  const rest = ctx.world.row(s.lastRest);
  s.impact = at;
  s.event++;
  s.hop = null;
  s.queue = [];
  s.ride = null;
  s.row = s.lastRest;
  s.x = openNear(rest, s.x);
  if (protectedNow) {
    // Water during protection still returns the Islander to the rest strip, but costs nothing.
    s.cue = "safe";
    return;
  }
  s.lives = hitLives(s.lives);
  s.stretch = 0;
  s.cue = kind;
  if (s.lives.hearts === 0) {
    s.phase = "ending";
    s.ending = ENDING_TICKS;
  }
}

/** A hop has landed. A splash, or a car or tram that bumps on landing, counts no new row, score, stretch or shell. */
function land(ctx: Ctx, s: CrossingState, m: Moment) {
  const hop = s.hop!;
  s.hop = null;
  s.event++;
  if (hop.bounce) {
    s.ride = null;
    s.cue = "land";
    if (ctx.world.row(s.row).kind === "rest") s.lastRest = s.row;
    return;
  }
  const row = ctx.world.row(s.row);
  if (row.kind === "stones") {
    s.ride = null;
    const stone = stoneAt(row, s.x);
    if (stone && !stone.correct) {
      // Wrong stone: gentle bounce back to the walkway square we came from; same three stones stay, no heart lost.
      s.wrong++;
      s.helped = true;
      s.queue = [];
      s.facing = "up";
      s.cue = "wrong";
      s.hop = { dir: "down", fromRow: s.row, fromX: s.x, toRow: hop.fromRow, toX: hop.fromX, t: 0, travel0: s.travel, bounce: true };
      return;
    }
    if (s.row > s.furthest) s.furthest = s.row;
    if (ctx.level && s.furthest >= ctx.world.finish) {
      s.phase = "cleared";
      s.queue = [];
      s.cue = "finish";
    } else {
      s.cue = "correct";
    }
    return;
  }
  s.cue = "land";
  if (m.hit === "splash" || (m.hit && s.lives.invulnerable === 0)) return;
  s.ride = m.ride;
  if (s.row > s.furthest) {
    s.furthest = s.row;
    if (!ctx.level?.counting) {
      s.stretch++;
      if (s.stretch >= STRETCH_ROWS) {
        s.stretch = 0;
        s.clean++;
        s.cue = "stretch";
      }
    }
  }
  if (row.kind === "rest") s.lastRest = s.row;
  if (ctx.level?.counting) return;
  const key = s.row * COLS + s.x;
  if (row.shells.includes(s.x) && !s.taken.includes(key)) {
    s.shells++;
    s.taken = [...s.taken, key].sort((a, b) => a - b);
    s.cue = "shell";
  }
  const low = backLimit(s.furthest) * COLS;
  if (s.taken.length && s.taken[0] < low) s.taken = s.taken.filter((k) => k >= low);
  if (ctx.level && s.furthest >= ctx.world.finish) {
    s.phase = "cleared";
    s.queue = [];
    s.cue = "finish";
  }
}

function tick(ctx: Ctx, s: CrossingState) {
  s.tick++;
  if (!ctx.level?.counting) s.travel += s.helper ? HELPER_PACE : PACE;
  if (s.phase === "ending") {
    s.ending--;
    if (s.ending <= 0) {
      s.ending = 0;
      s.phase = "over";
      s.cue = "over";
      s.event++;
    }
    return;
  }
  if (s.lives.invulnerable > 0)
    s.lives = { ...s.lives, invulnerable: Math.max(0, Math.round(s.lives.invulnerable * TICKS_PER_SECOND) - 1) / TICKS_PER_SECOND };
  // The same hop and stand as the planning bot and the fairness checks use.
  const m = s.hop ? hopTick(ctx.world, s.hop, s.hop.t + 1, s.travel) : standTick(ctx.world, s, s.travel);
  s.row = m.row;
  s.x = m.x;
  if (m.landed) land(ctx, s, m);
  else if (s.hop) s.hop = { ...s.hop, t: s.hop.t + 1 };
  if (m.hit && s.phase === "play") hit(ctx, s, m.hit);
  while (s.phase === "play" && !s.hop && s.queue.length) {
    const [next, ...rest] = s.queue;
    s.queue = rest;
    start(ctx, s, next);
  }
}

function reduceIn(ctx: Ctx, s: CrossingState, input: CrossingInput): CrossingState {
  if (s.phase !== "play") return s;
  if (input.type === "helper") {
    if (typeof input.value !== "boolean" || input.value === s.helper) return s;
    // Hits already taken still count (src/arcade/lives.ts, as Lagoon Run): switching Helper off
    // after three or more hits ends the round as out of hearts. Endless keeps its score.
    const lives = configureLives(s.lives, input.value),
      next = { ...s, helper: input.value, helped: s.helped || input.value, lives };
    return lives.hearts > 0 ? next : { ...next, phase: "over", queue: [], cue: "over", event: s.event + 1, carry: 0 };
  }
  if (input.type === "finish") return ctx.level ? s : { ...s, phase: "stopped", queue: [], cue: "finish", event: s.event + 1, carry: 0 };
  if (input.type !== "hop" || !directions.includes(input.direction)) return s;
  // A forward tap during the bounce was meant for the stone just left: it never answers again.
  if (s.hop?.bounce && input.direction === "up") return s;
  // A hop made during a hop waits its turn; a third waiting hop is the only one ever dropped.
  if (s.hop) return s.queue.length < QUEUE_MAX ? { ...s, queue: [...s.queue, input.direction] } : s;
  const next = { ...s };
  start(ctx, next, input.direction);
  return next;
}

function stepIn(ctx: Ctx, s: CrossingState, input: CrossingInput, dt: number): CrossingState {
  if (input.type !== "tick") return reduceIn(ctx, s, input);
  if ((s.phase !== "play" && s.phase !== "ending") || !Number.isFinite(dt) || dt <= 0) return s;
  const total = s.carry + Math.min(MAX_STEP_SECONDS, dt),
    // The remainder is kept with its sign, so no time is ever thrown away.
    ticks = Math.max(0, Math.floor(total * TICKS_PER_SECOND + TICK_SLACK)),
    next = { ...s, carry: total - ticks / TICKS_PER_SECOND };
  for (let i = 0; i < ticks && (next.phase === "play" || next.phase === "ending") && next.tick < MAX_TICKS; i++) tick(ctx, next);
  // Time after the round ended is not kept.
  if (next.phase !== "play" && next.phase !== "ending") next.carry = 0;
  return next;
}

export const crossingReduce = (s: CrossingState, input: CrossingInput) => reduceIn(ctxOf(s), s, input);
export const crossingStep = (s: CrossingState, input: CrossingInput, dt: number) => stepIn(ctxOf(s), s, input, dt);
/**
 * The same rules over a given world: for proving a level seed before it is served, or an Endless
 * stretch on its own (level null: nothing is ever cleared).
 */
export function crossingIn(world: World, level: CrossingLevel | null = null) {
  const ctx: Ctx = { world, level };
  return {
    create: (seed: number, helper = false) => createCrossingIn(world, level ?? "endless", seed, helper),
    step: (s: CrossingState, input: CrossingInput, dt: number) => stepIn(ctx, s, input, dt),
    reduce: (s: CrossingState, input: CrossingInput) => reduceIn(ctx, s, input),
    view: (s: CrossingState) => viewIn(ctx, s),
    /** Validation against this world rather than the one the state's level and seed would build. */
    validate: (v: unknown): v is CrossingState => guarded(() => validState(v, ctx)),
  };
}

export function crossingStars(s: CrossingState): 0 | 1 | 2 | 3 {
  const level = levelOf(s);
  if (s.phase !== "cleared" || !level) return 0;
  if (level.counting) return s.wrong === 0 ? 3 : s.wrong === 1 ? 2 : 1;
  const bumps = crossingBumps(s);
  return bumps === 0 && s.shells >= level.shellGoal ? 3 : bumps <= 1 ? 2 : 1;
}
export function crossingResult(s: CrossingState): CrossingResult | null {
  if (s.phase === "play" || s.phase === "ending") return null;
  const cleared = s.phase === "cleared",
    level = levelOf(s),
    counting = level?.counting ?? false;
  return {
    cleared,
    outcome: cleared ? "cleared" : s.phase === "stopped" ? "stopped" : "game-over",
    stars: crossingStars(s),
    score: crossingScore(s),
    detail: counting
      ? `${level!.numbers!.length} numbers · ${s.wrong} wrong stone${s.wrong === 1 ? "" : "s"}`
      : `${s.furthest} rows · ${s.shells} shells · ${crossingBumps(s)} bump${crossingBumps(s) === 1 ? "" : "s"}`,
    facts: { clean: s.clean, shells: s.shells },
    helped: s.helped,
  };
}

export type StonePosition = "left" | "middle" | "right";
const STONE_POSITIONS: readonly StonePosition[] = ["left", "middle", "right"];

/** One stone as read by the 3D scene and VoiceOver (p1.11). */
export type CrossingStoneView = {
  readonly row: number;
  readonly col: number;
  readonly value: number;
  readonly correct: boolean;
  readonly solved: boolean;
  readonly position: StonePosition;
};

/** Everything the 3D scene, HUD and VoiceOver (p1.11) need for a Number Lagoon round. */
export type CrossingCountingView = {
  readonly numbers: readonly number[];
  readonly patternSoFar: readonly number[];
  readonly solved: number;
  readonly total: number;
  /** Row index of the next unanswered stone row (1, 3, ..., 17), or null when cleared. */
  readonly nextRow: number | null;
  /** The three stones on the next unanswered row with their positions (left, middle, right). */
  readonly nextStones: readonly CrossingStoneView[];
  /** Number on the stone straight ahead of the Islander on the next row, or null over water/walkway/cleared. */
  readonly ahead: number | null;
  /** All stone rows in the level, for drawing visible stones without reading engine internals. */
  readonly stoneRows: readonly { readonly row: number; readonly stones: readonly CrossingStoneView[] }[];
  readonly wrong: number;
  readonly bouncing: boolean;
  /** The wrong stone currently being bounced off, or null. */
  readonly bounceStone: { readonly row: number; readonly col: number } | null;
};

/** What the camera and the scene read; never the engine's internals. */
export type CrossingView = {
  row: number;
  /** Where the Islander is drawn: during a hop, fromColumn eased toward toColumn by progress. */
  column: number;
  /**
   * A hop's ends, moving with any water they are on: a sideways hop on a ride moves with the ride,
   * and a hop onto a ride aims at the square it will land on, which moves with that ride. So
   * easing from fromColumn to toColumn ends exactly where the Islander lands.
   */
  hop: { fromRow: number; fromColumn: number; toRow: number; toColumn: number; progress: number; dir: Direction; bounce?: boolean } | null;
  facing: Direction;
  furthestRow: number;
  lastRestRow: number;
  /** The lowest row a child can hop back to. */
  backLimitRow: number;
  counting: boolean;
  helper: boolean;
  laneSeconds: number;
  /** Number Lagoon details (pattern so far, three stones with positions, number straight ahead); null on crossing/Endless. */
  lagoon: CrossingCountingView | null;
};
/** The column a hop will land on, as it stands at lane travel `travel` (the landing square moves with its ride). */
function landingColumn(world: World, s: CrossingState, hop: CrossingHop): number {
  const target = world.row(hop.toRow),
    carry = hopCarry(world, hop, s.travel);
  if (target.kind !== "water" || hop.fromRow === hop.toRow) return hop.toX + carry;
  const land = travelSeconds(s.travel + (HOP_TICKS - hop.t) * (s.helper ? HELPER_PACE : PACE)),
    ride = onField(hop.toX) ? rideAt(target, hop.toX, land) : null;
  return ride ? rideX(target, ride, travelSeconds(s.travel)) : hop.toX;
}
function countingViewOf(ctx: Ctx, s: CrossingState): CrossingCountingView | null {
  if (!ctx.level?.counting || !ctx.level.numbers) return null;
  const numbers = ctx.level.numbers,
    total = numbers.length,
    solved = Math.min(total, Math.floor((s.furthest + 1) / 2)),
    nextRow = solved < total ? solved * 2 + 1 : null;
  const stoneRows = numbers.map((_, i) => {
    const row = i * 2 + 1,
      raw = ctx.world.row(row).stones ?? [],
      isSolved = i < solved;
    return {
      row,
      stones: raw.map((st, idx) => ({
        row,
        col: st.col,
        value: st.value,
        correct: st.correct,
        solved: isSolved,
        position: STONE_POSITIONS[idx] ?? "middle",
      })),
    };
  });
  const nextStones = nextRow !== null ? (stoneRows[solved]?.stones ?? []) : [];
  const standRow = s.hop ? (s.hop.bounce ? s.hop.toRow : s.hop.fromRow) : s.row,
    standCol = Math.round(s.hop ? s.hop.toX : s.x),
    aheadRow = s.phase === "cleared" ? null : ctx.world.row(standRow + 1),
    ahead = aheadRow?.kind === "stones" ? (stoneAt(aheadRow, standCol)?.value ?? null) : null;
  return {
    numbers,
    patternSoFar: numbers.slice(0, solved),
    solved,
    total,
    nextRow,
    nextStones,
    ahead,
    stoneRows,
    wrong: s.wrong,
    bouncing: Boolean(s.hop?.bounce),
    bounceStone: s.hop?.bounce ? { row: s.hop.fromRow, col: s.hop.fromX } : null,
  };
}
export const crossingView = (s: CrossingState) => viewIn(ctxOf(s), s);
function viewIn(ctx: Ctx, s: CrossingState): CrossingView {
  const world = ctx.world,
    h = s.hop,
    hop = h && {
      fromRow: h.fromRow,
      fromColumn: h.fromX + hopCarry(world, h, s.travel),
      toRow: h.toRow,
      toColumn: landingColumn(world, s, h),
      progress: h.t / HOP_TICKS,
      dir: h.dir,
      ...(h.bounce ? { bounce: true } : {}),
    };
  return {
    row: s.row,
    column: hop ? hop.fromColumn + (hop.toColumn - hop.fromColumn) * hop.progress : s.x,
    hop,
    facing: s.facing,
    furthestRow: s.furthest,
    lastRestRow: s.lastRest,
    backLimitRow: backLimit(s.furthest),
    counting: ctx.level?.counting ?? false,
    helper: s.helper,
    laneSeconds: tau(s),
    lagoon: countingViewOf(ctx, s),
  };
}
export const crossingWorld = (s: CrossingState) => ctxOf(s).world;

const num = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
const HIT_CUES: readonly CrossingCue[] = ["car", "tram", "splash"];
/** Shells placed on rows 1 to `to`: no more than these can have been collected. */
function shellsUpTo(world: World, to: number) {
  let n = 0;
  for (let r = 1; r <= to; r++) n += world.row(r).shells.length;
  return n;
}
const sameHop = (a: CrossingHop, b: CrossingHop) => a.dir === b.dir && a.fromRow === b.fromRow && a.fromX === b.fromX && a.toRow === b.toRow && a.toX === b.toX && a.travel0 === b.travel0;

/** Refuses anything a real run cannot reach; the world is rebuilt from the level and seed to check it. */
const guarded = (check: () => boolean) => {
  try {
    return check();
  } catch {
    return false;
  }
};
export const validCrossing = (v: unknown): v is CrossingState => guarded(() => validState(v));
function validState(v: unknown, given?: Ctx): v is CrossingState {
  if (!exact(v, KEYS) || v.version !== 1) return false;
  if (!(v.level === "endless" || (validLevelId(v.level) && crossingLevel(v.level)))) return false;
  if (!integer(v.seed, 0xffffffff)) return false;
  const level = given ? given.level : v.level === "endless" ? null : crossingLevel(v.level as LevelId)!;
  if (given && v.level !== (level ? level.id : "endless")) return false;
  const counting = level?.counting ?? false;
  if (level && !counting && !given && !level.seeds.includes(v.seed)) return false;
  if (typeof v.helper !== "boolean" || typeof v.helped !== "boolean" || (v.helper && !v.helped)) return false;
  if (!integer(v.wrong, MAX_TICKS)) return false;
  if (!counting && v.wrong !== 0) return false;
  if (v.wrong > 0 && !v.helped) return false;
  if (!PHASES.includes(v.phase as CrossingPhase) || !CUES.includes(v.cue as CrossingCue) || !integer(v.event)) return false;
  const phase = v.phase as CrossingPhase,
    cue = v.cue as CrossingCue,
    live = phase === "play" || phase === "ending";
  if (!counting && (cue === "correct" || cue === "wrong")) return false;
  // Time: whole ticks, a signed remainder under one tick, and none once the round has ended.
  if (!integer(v.tick, MAX_TICKS) || !num(v.carry, (-2 * TICK_SLACK) / TICKS_PER_SECOND, 1 / TICKS_PER_SECOND) || v.carry >= 1 / TICKS_PER_SECOND) return false;
  if (!live && v.carry !== 0) return false;
  if (counting) {
    if (v.travel !== 0) return false;
  } else if (!integer(v.travel, MAX_TICKS * PACE) || v.travel > v.tick * PACE || v.travel < v.tick * HELPER_PACE || (!v.helped && v.travel !== v.tick * PACE)) {
    return false;
  }
  if (!integer(v.furthest, MAX_ROW) || !integer(v.row, MAX_ROW) || !integer(v.lastRest, MAX_ROW)) return false;
  const furthest = v.furthest,
    low = backLimit(furthest);
  if (v.row < low || v.row > furthest + 1 || v.lastRest < low || v.lastRest > furthest) return false;
  const bouncing = v.hop !== null && typeof v.hop === "object" && (v.hop as { bounce?: unknown }).bounce === true;
  if (bouncing && !counting) return false;
  // Every new row took a hop, and every wrong stone took a forward hop plus a bounce-back hop once landed.
  const minHops = furthest + v.wrong + Math.max(0, v.wrong - (bouncing ? 1 : 0));
  if (v.tick < minHops * HOP_TICKS) return false;
  if (!validLives(v.lives) || v.lives.maxHearts !== heartsFor(v.helper)) return false;
  const lives = v.lives as Lives,
    // Protection left, in whole ticks.
    protection = Math.round(lives.invulnerable * TICKS_PER_SECOND);
  // Hits taken always count, whichever way Helper was switched (src/arcade/lives.ts), capped at what the hearts allow.
  if (lives.hit > heartsFor(v.helped) || lives.hearts !== Math.max(0, lives.maxHearts - lives.hit)) return false;
  if (!near(lives.invulnerable * TICKS_PER_SECOND, protection) || protection > PROTECT_TICKS) return false;
  // Each new row is a hop and a landing; each hit is one more event; each wrong stone is a hop, bounce, and landing.
  if (v.event < lives.hit + 2 * furthest + 2 * v.wrong + Math.max(0, v.wrong - (bouncing ? 1 : 0))) return false;
  if (!integer(v.stretch, STRETCH_ROWS - 1) || !integer(v.clean) || v.clean * STRETCH_ROWS + v.stretch > furthest) return false;
  if (!integer(v.shells) || !Array.isArray(v.taken) || v.taken.length > v.shells || v.taken.length > (BACK_ROWS + 1) * COLS) return false;
  if (v.shells * HOP_TICKS > v.tick) return false;
  if (!directions.includes(v.facing as Direction)) return false;
  if (!Array.isArray(v.queue) || v.queue.length > QUEUE_MAX || !v.queue.every((d) => directions.includes(d))) return false;
  if (!integer(v.ending, ENDING_TICKS)) return false;
  // Number Lagoon: calm world with no hits, hearts lost, shells, stretches or ending/over/stopped phases.
  if (counting) {
    if (bouncing && v.queue.includes("up")) return false;
    if (v.stretch !== 0 || v.clean !== 0 || v.shells !== 0 || v.taken.length !== 0) return false;
    if (lives.hit !== 0 || protection !== 0 || v.impact !== null || v.ending !== 0) return false;
    if (phase === "ending" || phase === "over" || phase === "stopped") return false;
    if (HIT_CUES.includes(cue) || cue === "safe" || cue === "shell" || cue === "stretch" || cue === "over") return false;
    if (v.lastRest !== (furthest % 2 === 0 ? furthest : furthest - 1)) return false;
  }
  // Phase, cue and hearts agree: the last hit plays out, then the round is over.
  if ((phase === "ending") !== (v.ending > 0)) return false;
  if ((lives.hearts === 0) !== (phase === "ending" || phase === "over")) return false;
  if ((cue === "over") !== (phase === "over") || (cue === "finish") !== (phase === "cleared" || phase === "stopped")) return false;
  if ((cue === "ready") !== (v.event === 0)) return false;
  if (phase === "ending" && !HIT_CUES.includes(cue)) return false;
  if (phase === "cleared" ? !level || furthest !== level.distance : level && furthest >= level.distance) return false;
  if (phase === "stopped" && level) return false;
  const world = given ? given.world : worldFor(level ?? "endless", v.seed),
    t = travelSeconds(v.travel);
  if (world.row(v.lastRest).kind !== "rest") return false;
  for (let i = 0; i < v.taken.length; i++) {
    const k = v.taken[i];
    if (!integer(k) || (i && k <= v.taken[i - 1])) return false;
    const r = Math.floor(k / COLS),
      c = k % COLS;
    if (r < low || r > furthest || !world.row(r).shells.includes(c)) return false;
  }
  // Shells no longer listed as taken were taken on rows the child can no longer reach.
  if (v.shells > shellsUpTo(world, furthest) || v.shells - v.taken.length > shellsUpTo(world, low - 1)) return false;
  // An impact is the last hit; there is one exactly when a hit has been taken.
  if ((v.impact === null) !== (lives.hit === 0)) return false;
  // The round ends in the ending phase only when a hit takes the last heart.
  if (phase === "ending" && lives.hit !== lives.maxHearts) return false;
  if (v.impact !== null) {
    if (!exact(v.impact, ["kind", "row", "x", "tick"]) || !HIT_CUES.includes(v.impact.kind as CrossingCue)) return false;
    if (!integer(v.impact.row, furthest + 1) || !num(v.impact.x, EDGE_LO - 2, EDGE_HI + 2) || !integer(v.impact.tick, v.tick) || v.impact.tick < HOP_SWITCH_TICKS) return false;
    const impact = v.impact as CrossingImpact,
      since = v.tick - impact.tick,
      struck = world.row(impact.row);
    // Cars hit on roads, trams on tram lines, and every splash is on water, all on the field.
    if (struck.kind !== (impact.kind === "car" ? "road" : impact.kind === "tram" ? "tram" : "water")) return false;
    if (impact.kind !== "splash" && (!onField(impact.x) || (!v.helped && hitAt(struck, impact.x, travelSeconds(impact.tick * PACE)) !== impact.kind))) return false;
    // A car or tram never hits a protected Islander, so it always started the protection there is;
    // a splash may have come during protection, at no cost.
    const costly = impact.kind !== "splash" || HIT_CUES.includes(cue);
    if (phase === "ending") {
      if (since !== ENDING_TICKS - v.ending || protection !== PROTECT_TICKS) return false;
    } else if (phase !== "over") {
      if (costly ? protection !== Math.max(0, PROTECT_TICKS - since) : protection > Math.max(0, PROTECT_TICKS - since)) return false;
      if (cue === "safe" && protection >= Math.max(1, PROTECT_TICKS - since)) return false;
      // A bump starts the stretch again, and the rows since then are new rows past the bump.
      if (costly && v.stretch > furthest - impact.row + 1) return false;
    }
  } else if (protection > 0) return false;
  if (!num(v.x, EDGE_LO, EDGE_HI)) return false;
  const here = world.row(v.row),
    standing = v.hop === null ? v.row : (v.hop as CrossingHop).fromRow;
  // Every hop lands on the row it reaches, so no rest row lies between the last rest strip and here.
  if (!integer(standing, MAX_ROW)) return false;
  for (let r = Math.min(standing, v.lastRest) + 1; r < Math.max(standing, v.lastRest); r++) if (world.row(r).kind === "rest") return false;
  // Before any event the Islander stands where the round put them.
  if (cue === "ready" && (v.row !== 0 || v.x !== openNear(world.row(0), MID) || v.facing !== "up" || furthest !== 0 || v.wrong !== 0 || v.hop !== null)) return false;
  // Just hit: back on the last rest strip, on the open square nearest the impact, until the next tap.
  if (HIT_CUES.includes(cue) || cue === "safe") {
    const impact = v.impact as CrossingImpact | null;
    if (!impact || impact.kind !== (cue === "safe" ? "splash" : cue) || v.hop !== null || v.row !== v.lastRest || v.x !== openNear(world.row(v.lastRest), impact.x)) return false;
    // A bump starts the stretch again; and the Islander reached the impact's row from the last rest strip.
    if (cue !== "safe" && v.stretch !== 0) return false;
    for (let r = Math.min(impact.row, v.lastRest) + 1; r < Math.max(impact.row, v.lastRest); r++) if (world.row(r).kind === "rest") return false;
  }
  if (v.hop !== null) {
    // Finish can come mid-hop, and so can switching Helper off out of hearts.
    if (phase === "ending" || phase === "cleared") return false;
    const h = v.hop;
    if (bouncing) {
      if (phase !== "play" || cue !== "wrong" || v.facing !== "up" || v.wrong < 1) return false;
      if (!exact(h, ["dir", "fromRow", "fromX", "toRow", "toX", "t", "travel0", "bounce"]) || h.bounce !== true || h.dir !== "down" || h.travel0 !== 0) return false;
      if (!integer(h.t, Math.min(HOP_TICKS - 1, v.tick)) || !integer(h.fromRow, MAX_ROW) || !integer(h.toRow, MAX_ROW)) return false;
      if (furthest % 2 !== 0 || h.fromRow !== furthest + 1 || h.toRow !== furthest) return false;
      if (!integer(h.fromX, COLS - 1) || h.toX !== h.fromX) return false;
      const from = world.row(h.fromRow);
      if (from.kind !== "stones" || stoneAt(from, h.fromX)?.correct !== false) return false;
      const hop = h as unknown as CrossingHop,
        p = hopPoint(world, hop, hop.t, v.travel);
      if (p.row !== v.row || !near(p.x, v.x) || v.ride !== null) return false;
    } else {
      if (phase === "play" && cue !== "hop") return false;
      if (!exact(h, ["dir", "fromRow", "fromX", "toRow", "toX", "t", "travel0"]) || !directions.includes(h.dir as Direction) || h.dir !== v.facing) return false;
      if (!integer(h.t, Math.min(HOP_TICKS - 1, v.tick)) || !integer(h.travel0, v.travel) || !integer(h.fromRow, MAX_ROW) || !integer(h.toRow, MAX_ROW)) return false;
      if (!num(h.fromX, EDGE_LO, EDGE_HI) || !num(h.toX, EDGE_LO, EDGE_HI)) return false;
      const hop = h as unknown as CrossingHop,
        from = world.row(hop.fromRow),
        moved = v.travel - hop.travel0,
        before = v.tick - hop.t;
      if (hop.fromRow < low || hop.fromRow > furthest) return false;
      if (counting) {
        if (hop.fromRow !== furthest || hop.travel0 !== 0) return false;
      } else {
        if (moved > hop.t * PACE || moved < hop.t * HELPER_PACE || (!v.helped && moved !== hop.t * PACE)) return false;
        if (hop.travel0 > before * PACE || hop.travel0 < before * HELPER_PACE) return false;
      }
      // The hop began from a square the Islander could stand on, and is the hop planHop makes from it.
      if (from.kind === "water") {
        const ride = rideAt(from, hop.fromX, travelSeconds(hop.travel0));
        if (!ride || !near(rideX(from, ride, travelSeconds(hop.travel0)), hop.fromX)) return false;
      } else if (from.kind === "stones") {
        if (!Number.isInteger(hop.fromX) || stoneAt(from, hop.fromX)?.correct !== true) return false;
      } else if (!Number.isInteger(hop.fromX) || isSolid(from, hop.fromX)) return false;
      if (from.kind === "rest" && v.lastRest !== hop.fromRow) return false;
      const planned = planHop(world, { row: hop.fromRow, x: hop.fromX, furthest, travel: hop.travel0 }, hop.dir);
      if (!planned || !sameHop(planned, hop)) return false;
      const p = hopPoint(world, hop, hop.t, v.travel);
      if (p.row !== v.row || !near(p.x, v.x) || v.ride !== null) return false;
    }
  } else {
    if (v.queue.length || cue === "hop" || cue === "wrong") return false;
    if (counting && v.row !== furthest) return false;
    if (here.kind === "water") {
      if (!exact(v.ride, ["item", "offset"]) || !integer(v.ride.item, here.lane!.things.length - 1)) return false;
      const ride = v.ride as unknown as Ride,
        slots = rideSlots(here.lane!.things[ride.item].length);
      if (!slots.includes(ride.offset) || !near(rideX(here, ride, t), v.x)) return false;
    } else if (here.kind === "stones") {
      if (v.ride !== null || !Number.isInteger(v.x) || stoneAt(here, v.x)?.correct !== true) return false;
      if (cue === "blocked" && planHop(world, { row: v.row, x: v.x, furthest, travel: v.travel }, v.facing as Direction)) return false;
    } else {
      if (v.ride !== null || !Number.isInteger(v.x) || isSolid(here, v.x)) return false;
      // Standing on land nothing changes, so a refused hop the cue reports is still refused.
      if (cue === "blocked" && planHop(world, { row: v.row, x: v.x, furthest, travel: v.travel }, v.facing as Direction)) return false;
    }
    if (v.row > furthest) return false;
    if (here.kind === "rest" && v.lastRest !== v.row) return false;
    if (cue === "correct" && (here.kind !== "stones" || stoneAt(here, v.x)?.correct !== true)) return false;
    if (cue === "shell" && !v.taken.includes(v.row * COLS + v.x)) return false;
    if (cue === "stretch" && (v.stretch !== 0 || v.clean === 0 || v.row !== furthest)) return false;
  }
  if (phase === "play" && protection === 0 && hitAt(here, v.x, t)) return false;
  return true;
}

export const crossingEngine: ArcadeEngine<CrossingState, CrossingInput, CrossingLevel> = {
  create: createCrossing,
  step: crossingStep,
  reduce: crossingReduce,
  result: crossingResult,
  validate: validCrossing,
};
