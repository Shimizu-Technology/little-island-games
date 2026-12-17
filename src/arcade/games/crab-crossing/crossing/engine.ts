/**
 * The crossing game as pure rules (spec: Hop, World, Hits, Helper, Goals, Endless, Score, Dares).
 * Seam: create, step, reduce, result, validate, the same as Lagoon Run's. No clock, no Math.random:
 * time comes in through `step` and is simulated in whole ticks of 1/240 s, so how the caller cuts
 * time into steps never changes the run.
 */
import { configureLives, createLives, hitLives, validLives, type Lives } from "../../../lives";
import { validLevelId, type ArcadeEngine, type ArcadeResult, type LevelId } from "../../../types";
import { delta, directions, exact, integer, type Direction } from "../../grid/rules";
import { worldFor } from "./course";
import { crossingLevel, type CrossingLevel } from "./levels";
import {
  BACK_ROWS,
  COLS,
  EDGE_HI,
  EDGE_LO,
  ENDING_TICKS,
  HELPER_PACE,
  HOP_SWITCH_TICKS,
  HOP_TICKS,
  MAX_ROW,
  MAX_TICKS,
  PACE,
  POINTS_PER_ROW,
  PROTECT_TICKS,
  QUEUE_MAX,
  STRETCH_ROWS,
  TICKS_PER_SECOND,
} from "./tuning";
import { hitAt, isSolid, onField, rideAt, rideX, rideSlots, travelSeconds, type Ride, type Row, type World } from "./world";

export type CrossingHop = {
  dir: Direction;
  fromRow: number;
  fromX: number;
  toRow: number;
  toX: number;
  /** Ticks into the hop, 0 to HOP_TICKS - 1. */
  t: number;
  /** Lane travel when the hop began; a sideways hop on water moves with the water. */
  travel0: number;
};
export type HitKind = "car" | "tram" | "splash";
export type CrossingImpact = { kind: HitKind; row: number; x: number; tick: number };
export type CrossingCue = "ready" | "hop" | "land" | "blocked" | "shell" | "stretch" | "car" | "tram" | "splash" | "safe" | "finish" | "over";
export type CrossingPhase = "play" | "ending" | "over" | "cleared" | "stopped";
export type CrossingState = {
  version: 1;
  level: LevelId | "endless";
  seed: number;
  helper: boolean;
  /** Helper was on at some point this round; never set by stars. */
  helped: boolean;
  tick: number;
  /** Seconds received but not yet simulated, always under one tick. */
  carry: number;
  /** Lane travel in 1/1200 s: 5 a tick, 4 with Helper. */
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
  "furthest", "lastRest", "lives", "stretch", "clean", "shells", "taken", "impact", "cue", "event", "ending", "phase",
];
const CUES: readonly CrossingCue[] = ["ready", "hop", "land", "blocked", "shell", "stretch", "car", "tram", "splash", "safe", "finish", "over"];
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

export const backLimit = (furthest: number) => Math.max(0, furthest - BACK_ROWS);
export const tau = (s: Pick<CrossingState, "travel">) => travelSeconds(s.travel);
export const crossingScore = (s: Pick<CrossingState, "furthest">) => Math.min(99999999, s.furthest * POINTS_PER_ROW);
export const crossingBumps = (s: Pick<CrossingState, "lives">) => s.lives.hit;

/** The open square on a rest strip nearest to x, ties toward the middle. */
export function openNear(row: Row, x: number): number {
  const c = Math.max(0, Math.min(COLS - 1, Math.round(x)));
  for (let d = 0; d < COLS; d++)
    for (const col of c >= 4 ? [c - d, c + d] : [c + d, c - d]) if (col >= 0 && col < COLS && !isSolid(row, col)) return col;
  return 4;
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
    x: openNear(start, 4),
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
    impact: null,
    cue: "ready",
    event: 0,
    ending: 0,
    phase: "play",
  };
}
export function createCrossing(level: CrossingLevel | "endless", seed: number, helper = false): CrossingState {
  if (level !== "endless" && !level.seeds.includes(seed >>> 0)) throw new Error(`${level.id} seed ${seed} is not proved`);
  return createCrossingIn(worldFor(level, seed), level, seed, helper);
}

/** Where a hop is at tick t of it: the row it counts on and the centre column. */
export function hopPoint(world: World, hop: CrossingHop, t: number, travel: number): { row: number; x: number } {
  const carry = hopCarry(world, hop, travel);
  return { row: t >= HOP_SWITCH_TICKS ? hop.toRow : hop.fromRow, x: (t >= HOP_TICKS ? hop.toX : hop.fromX + ((hop.toX - hop.fromX) * t) / HOP_TICKS) + carry };
}
/** A sideways hop on water moves with the water under it. */
export function hopCarry(world: World, hop: CrossingHop, travel: number) {
  const from = world.row(hop.fromRow);
  return hop.fromRow === hop.toRow && from.kind === "water" ? from.lane!.dir * from.lane!.speed * travelSeconds(travel - hop.travel0) : 0;
}

/** The hop a direction asks for from here, or null when it is refused with a soft bump. */
export function planHop(world: World, s: Pick<CrossingState, "row" | "x" | "ride" | "furthest" | "travel">, dir: Direction): CrossingHop | null {
  const d = delta[dir],
    toRow = s.row - d.y,
    here = world.row(s.row);
  if (toRow < backLimit(s.furthest) || toRow > MAX_ROW) return null;
  const target = world.row(toRow);
  let toX: number;
  if (d.x !== 0) {
    toX = s.x + d.x;
    if (here.kind === "water") {
      if (!onField(toX)) return null;
    } else if (toX < 0 || toX > COLS - 1 || isSolid(here, toX)) return null;
  } else if (target.kind === "water") toX = s.x;
  else {
    toX = Math.max(0, Math.min(COLS - 1, Math.round(s.x)));
    if (isSolid(target, toX)) return null;
  }
  return { dir, fromRow: s.row, fromX: s.x, toRow, toX, t: 0, travel0: s.travel };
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

function land(ctx: Ctx, s: CrossingState) {
  const hop = s.hop!,
    p = hopPoint(ctx.world, hop, HOP_TICKS, s.travel),
    row = ctx.world.row(hop.toRow);
  s.hop = null;
  s.row = hop.toRow;
  s.x = p.x;
  s.event++;
  s.cue = "land";
  if (row.kind === "water") {
    const ride = onField(p.x) ? rideAt(row, p.x, tau(s)) : null;
    if (!ride) return hit(ctx, s, "splash");
    s.ride = ride;
    s.x = rideX(row, ride, tau(s));
  }
  if (s.row > s.furthest) {
    s.furthest = s.row;
    s.stretch++;
    if (s.stretch >= STRETCH_ROWS) {
      s.stretch = 0;
      s.clean++;
      s.cue = "stretch";
    }
  }
  if (row.kind === "rest") s.lastRest = s.row;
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
  s.travel += s.helper ? HELPER_PACE : PACE;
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
  if (s.hop) {
    const t = s.hop.t + 1;
    if (t >= HOP_TICKS) land(ctx, s);
    else {
      s.hop = { ...s.hop, t };
      const p = hopPoint(ctx.world, s.hop, t, s.travel);
      s.row = p.row;
      s.x = p.x;
      if (!onField(p.x)) hit(ctx, s, "splash");
    }
  } else if (s.ride) {
    s.x = rideX(ctx.world.row(s.row), s.ride, tau(s));
    if (!onField(s.x)) hit(ctx, s, "splash");
  }
  if (s.phase !== "play") return;
  const kind = hitAt(ctx.world.row(s.row), s.x, tau(s));
  if (kind) hit(ctx, s, kind);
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
    // Damage taken carries over, but switching Helper off never takes the last heart.
    const lives = configureLives(s.lives, input.value);
    return { ...s, helper: input.value, helped: s.helped || input.value, lives: { ...lives, hearts: Math.max(1, lives.hearts) } };
  }
  if (input.type === "finish") return ctx.level ? s : { ...s, phase: "stopped", queue: [], cue: "finish", event: s.event + 1 };
  if (input.type !== "hop" || !directions.includes(input.direction)) return s;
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
    // The epsilon keeps float sums of the same total from landing a tick apart.
    ticks = Math.floor(total * TICKS_PER_SECOND + 1e-7),
    next = { ...s, carry: Math.max(0, total - ticks / TICKS_PER_SECOND) };
  if (next.carry >= 1 / TICKS_PER_SECOND) next.carry = 0;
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
  };
}

export function crossingStars(s: CrossingState): 0 | 1 | 2 | 3 {
  const level = levelOf(s);
  if (s.phase !== "cleared" || !level) return 0;
  const bumps = crossingBumps(s);
  return bumps === 0 && s.shells >= level.shellGoal ? 3 : bumps <= 1 ? 2 : 1;
}
export function crossingResult(s: CrossingState): CrossingResult | null {
  if (s.phase === "play" || s.phase === "ending") return null;
  const cleared = s.phase === "cleared";
  return {
    cleared,
    outcome: cleared ? "cleared" : s.phase === "stopped" ? "stopped" : "game-over",
    stars: crossingStars(s),
    score: crossingScore(s),
    detail: `${s.furthest} rows · ${s.shells} shells · ${crossingBumps(s)} bumps`,
    facts: { clean: s.clean, shells: s.shells },
    helped: s.helped,
  };
}

/** What the camera and the scene read; never the engine's internals. */
export type CrossingView = {
  row: number;
  column: number;
  hop: { fromRow: number; fromColumn: number; toRow: number; toColumn: number; progress: number; dir: Direction } | null;
  facing: Direction;
  furthestRow: number;
  lastRestRow: number;
  /** The lowest row a child can hop back to. */
  backLimitRow: number;
  counting: boolean;
  helper: boolean;
  laneSeconds: number;
};
export function crossingView(s: CrossingState): CrossingView {
  return {
    row: s.row,
    column: s.x,
    hop: s.hop && { fromRow: s.hop.fromRow, fromColumn: s.hop.fromX, toRow: s.hop.toRow, toColumn: s.hop.toX, progress: s.hop.t / HOP_TICKS, dir: s.hop.dir },
    facing: s.facing,
    furthestRow: s.furthest,
    lastRestRow: s.lastRest,
    backLimitRow: backLimit(s.furthest),
    counting: levelOf(s)?.counting ?? false,
    helper: s.helper,
    laneSeconds: tau(s),
  };
}
export const crossingWorld = (s: CrossingState) => ctxOf(s).world;

const num = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
/** Refuses anything a real run cannot reach; the world is rebuilt from the level and seed to check it. */
export function validCrossing(v: unknown): v is CrossingState {
  try {
    return validState(v);
  } catch {
    return false;
  }
}
function validState(v: unknown): v is CrossingState {
  if (!exact(v, KEYS) || v.version !== 1) return false;
  if (!(v.level === "endless" || (validLevelId(v.level) && crossingLevel(v.level)))) return false;
  if (!integer(v.seed, 0xffffffff)) return false;
  const level = v.level === "endless" ? null : crossingLevel(v.level as LevelId)!;
  if (level && !level.seeds.includes(v.seed)) return false;
  if (typeof v.helper !== "boolean" || typeof v.helped !== "boolean" || (v.helper && !v.helped)) return false;
  if (!integer(v.tick, MAX_TICKS) || !num(v.carry, 0, 1 / TICKS_PER_SECOND) || v.carry >= 1 / TICKS_PER_SECOND) return false;
  if (!integer(v.travel, MAX_TICKS * PACE) || v.travel > v.tick * PACE || v.travel < v.tick * HELPER_PACE || (!v.helped && v.travel !== v.tick * PACE)) return false;
  if (!PHASES.includes(v.phase as CrossingPhase) || !CUES.includes(v.cue as CrossingCue) || !integer(v.event)) return false;
  if (!integer(v.furthest, MAX_ROW) || !integer(v.row, MAX_ROW) || !integer(v.lastRest, MAX_ROW)) return false;
  const furthest = v.furthest,
    low = backLimit(furthest);
  if (v.row < low || v.row > furthest + 1 || v.lastRest < low || v.lastRest > furthest) return false;
  if (!validLives(v.lives) || v.lives.maxHearts !== (v.helper ? 5 : 3)) return false;
  const lives = v.lives as Lives;
  if (!Number.isInteger(Math.round(lives.invulnerable * TICKS_PER_SECOND)) || !near(lives.invulnerable * TICKS_PER_SECOND, Math.round(lives.invulnerable * TICKS_PER_SECOND)) || lives.invulnerable * TICKS_PER_SECOND > PROTECT_TICKS + 1e-6) return false;
  if (lives.hit > v.event) return false;
  if (!integer(v.stretch, STRETCH_ROWS - 1) || !integer(v.clean) || v.clean * STRETCH_ROWS + v.stretch > furthest) return false;
  if (!integer(v.shells) || !Array.isArray(v.taken) || v.taken.length > v.shells || v.taken.length > (BACK_ROWS + 1) * COLS) return false;
  if (!directions.includes(v.facing as Direction)) return false;
  if (!Array.isArray(v.queue) || v.queue.length > QUEUE_MAX || !v.queue.every((d) => directions.includes(d))) return false;
  if (!integer(v.ending, ENDING_TICKS)) return false;
  // Phase and hearts agree: the last hit plays out, then the round is over.
  if ((v.phase === "ending") !== (v.ending > 0)) return false;
  if ((lives.hearts === 0) !== (v.phase === "ending" || v.phase === "over")) return false;
  if (v.phase === "cleared" ? !level || furthest !== level.distance : level && furthest >= level.distance) return false;
  if (v.phase === "stopped" && level) return false;
  const world = worldFor(level ?? "endless", v.seed),
    t = travelSeconds(v.travel);
  if (world.row(v.lastRest).kind !== "rest") return false;
  for (let i = 0; i < v.taken.length; i++) {
    const k = v.taken[i];
    if (!integer(k) || (i && k <= v.taken[i - 1])) return false;
    const r = Math.floor(k / COLS),
      c = k % COLS;
    if (r < low || r > furthest || !world.row(r).shells.includes(c)) return false;
  }
  if (v.impact !== null) {
    if (!exact(v.impact, ["kind", "row", "x", "tick"]) || !["car", "tram", "splash"].includes(v.impact.kind as string)) return false;
    if (!integer(v.impact.row, MAX_ROW) || !num(v.impact.x, EDGE_LO - 2, EDGE_HI + 2) || !integer(v.impact.tick, v.tick)) return false;
  } else if (lives.hit > 0) return false;
  if (!num(v.x, EDGE_LO, EDGE_HI)) return false;
  const here = world.row(v.row);
  if (v.hop !== null) {
    // Finish can come mid-hop; Endless then stops with the Islander in the air.
    if (v.phase !== "play" && v.phase !== "stopped") return false;
    const h = v.hop;
    if (!exact(h, ["dir", "fromRow", "fromX", "toRow", "toX", "t", "travel0"]) || !directions.includes(h.dir as Direction)) return false;
    if (!integer(h.t, HOP_TICKS - 1) || !integer(h.travel0, v.travel) || !integer(h.fromRow, MAX_ROW) || !integer(h.toRow, MAX_ROW)) return false;
    if (!num(h.fromX, EDGE_LO, EDGE_HI) || !num(h.toX, EDGE_LO, EDGE_HI)) return false;
    const hop = h as unknown as CrossingHop,
      d = delta[hop.dir];
    if (hop.toRow !== hop.fromRow - d.y || hop.toRow < low || hop.fromRow < low || hop.toRow > furthest + 1 || hop.fromRow > furthest) return false;
    if (v.travel - hop.travel0 > hop.t * PACE || v.travel - hop.travel0 < hop.t * HELPER_PACE) return false;
    const target = world.row(hop.toRow);
    if (d.x !== 0 ? !near(hop.toX - hop.fromX, d.x) : target.kind === "water" ? hop.toX !== hop.fromX : !Number.isInteger(hop.toX) || isSolid(target, hop.toX)) return false;
    const p = hopPoint(world, hop, hop.t, v.travel);
    if (p.row !== v.row || !near(p.x, v.x) || v.ride !== null) return false;
  } else {
    if (v.queue.length) return false;
    if (here.kind === "water") {
      if (!exact(v.ride, ["item", "offset"]) || !integer(v.ride.item, here.lane!.things.length - 1)) return false;
      const ride = v.ride as unknown as Ride,
        slots = rideSlots(here.lane!.things[ride.item].length);
      if (!slots.includes(ride.offset) || !near(rideX(here, ride, t), v.x)) return false;
    } else if (v.ride !== null || !Number.isInteger(v.x) || isSolid(here, v.x)) return false;
    if (v.row > furthest) return false;
  }
  if (v.phase === "play" && lives.invulnerable === 0 && hitAt(here, v.x, t)) return false;
  return true;
}

export const crossingEngine: ArcadeEngine<CrossingState, CrossingInput, CrossingLevel> = {
  create: createCrossing,
  step: crossingStep,
  reduce: crossingReduce,
  result: crossingResult,
  validate: validCrossing,
};
