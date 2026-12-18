/**
 * Clever Chicks, the learning world, as pure rules (spec: Clever Chicks). A sibling of engine.ts:
 * the same state, view and seam (create, step, reduce, result, validate), so the app, the bot and
 * the tests drive both alike. engine.ts hands every round in a learning garden to this file, and
 * nothing here changes an arcade round.
 *
 * The garden waits for each swipe: one swipe glides one square and stops. The fence and the parade
 * itself are soft stops, a wrong tile bounces the Islander back and is counted, and nothing costs a
 * heart. If a step (or a gathered tile) would leave the Islander with no move, or nowhere for the
 * next tiles, the parade unfolds onto a clear row, by one fixed rule, and plays on.
 */
import { createLives, validLives } from "../../../lives";
import { nextRandom } from "../../../types";
import { directions, exact, integer } from "../../grid/rules";
import { FOUR, heading, holds, inside, manhattan, opposite, same, toward, type Direction, type ParadeGarden, type Square } from "./garden";
import type { ParadeCue, ParadeInput, ParadeResult, ParadeState, ParadeView } from "./engine";
import {
  DECOY_APART,
  LEARN_QUEUE_MAX,
  LEARN_STEP_MS,
  MAX_COUNT,
  MAX_MS,
  MAX_STEP_SECONDS,
  MS_SLACK,
  PARADE_SLOTS,
  POINTS_PER_CHICK,
  START_LENGTH,
  TILE_FAR,
  TILE_NEAR,
  UNFOLD_ROWS,
} from "./tuning";

/** What the Islander pressed into without moving: the fence, its own parade, or the wrong tile. */
export type NudgeKind = "fence" | "parade" | "wrong";
/**
 * Clever Chicks' part of the state. `target` and `decoy` are the right and wrong tiles (null once
 * the last is gathered); `wrong` counts wrong tiles; `nudge` is the last soft stop or wrong tile,
 * which way the Islander pressed and what met them, for the bounce and the words.
 */
export type ParadeLearn = {
  target: Square | null;
  decoy: Square | null;
  wrong: number;
  nudge: { dir: Direction; kind: NudgeKind } | null;
};
/** The cues a learning round gives: the first glide, a turn, a soft stop, a wrong tile, an unfold, a tile gathered, the last tile. */
export const LEARN_CUES: readonly ParadeCue[] = ["ready", "go", "turn", "stop", "wrong", "unfold", "tile", "nest"];
const NUDGES: readonly NudgeKind[] = ["fence", "parade", "wrong"];

export type LearnGarden = ParadeGarden & { readonly learn: NonNullable<ParadeGarden["learn"]> };
export const isLearnGarden = (g: ParadeGarden): g is LearnGarden => !!g.learn;

const live = (s: Pick<ParadeState, "phase">) => s.phase === "wait" || s.phase === "step";
const key = (g: ParadeGarden, p: Square) => p.row * g.cols + p.col;

/** The label of the next right tile, and of the wrong one beside it (as the 2D board draws them). */
export const nextLabel = (g: LearnGarden, collected: number) => g.learn.sequence[Math.min(collected, g.learn.sequence.length - 1)];
export function decoyLabel(g: LearnGarden, collected: number): string {
  const next = nextLabel(g, collected);
  return g.learn.word ? (next === "a" ? "o" : "a") : String(Number(next) + 1);
}

/** True when the Islander stepping onto p is blocked by the line: every square of it but the tail, which moves on. */
const lineAt = (body: readonly Square[], p: Square) => {
  for (let i = 0; i < body.length - 1; i++) if (same(body[i], p)) return true;
  return false;
};
/** A legal move from where the Islander stands: in the garden, off the line (its tail excepted) and off the wrong tile. */
export function legalMoves(g: ParadeGarden, body: readonly Square[], decoy: Square | null): Direction[] {
  return FOUR.filter((d) => {
    const p = toward(body[0], d);
    return inside(g, p) && !lineAt(body, p) && !(decoy && same(decoy, p));
  });
}

/** Squares reachable from `from` over open squares, `walls` excepted. */
function reach(g: ParadeGarden, from: Square, walls: readonly Square[]): Uint8Array {
  const seen = new Uint8Array(g.cols * g.rows);
  for (const w of walls) if (inside(g, w)) seen[key(g, w)] = 2;
  const queue = [from];
  seen[key(g, from)] = 1;
  for (let i = 0; i < queue.length; i++)
    for (const d of FOUR) {
      const p = toward(queue[i], d);
      if (!inside(g, p) || seen[key(g, p)]) continue;
      seen[key(g, p)] = 1;
      queue.push(p);
    }
  return seen;
}

export type Tiles = { target: Square; decoy: Square; rng: number };
/**
 * The next right and wrong tiles (spec: Friendly placement). Every square is shuffled once with the
 * round's generator, and the first that passes is taken: the right tile 2 to 6 steps from the
 * Islander and reachable with the line as walls; then the wrong tile at least two steps from both
 * the right tile and the Islander, off the line, leaving the right tile still reachable with the
 * line and the wrong tile as walls. Null when no pair passes (the parade then unfolds first).
 */
export function placeTiles(g: ParadeGarden, body: readonly Square[], rng: number): Tiles | null {
  const head = body[0],
    order: Square[] = [];
  for (let row = 0; row < g.rows; row++) for (let col = 0; col < g.cols; col++) order.push({ col, row });
  for (let i = order.length - 1; i > 0; i--) {
    const [next, r] = nextRandom(rng),
      j = Math.floor(r * (i + 1));
    rng = next;
    [order[i], order[j]] = [order[j], order[i]];
  }
  const line = body.slice(1),
    open = reach(g, head, line);
  for (const target of order) {
    const far = manhattan(target, head);
    if (far < TILE_NEAR || far > TILE_FAR || open[key(g, target)] !== 1) continue;
    for (const decoy of order) {
      if (holds(body, decoy) || manhattan(decoy, target) < DECOY_APART || manhattan(decoy, head) < DECOY_APART) continue;
      if (reach(g, head, [...line, decoy])[key(g, target)] === 1) return { target, decoy, rng };
    }
  }
  return null;
}

/**
 * The row an unfold lays the parade along: the first in UNFOLD_ROWS holding neither tile, with the
 * wrong tile neither just above nor just below where the Islander will stand.
 */
export function unfoldRow(g: ParadeGarden, length: number, target: Square | null, decoy: Square | null): number {
  const at = length - 1;
  for (const row of UNFOLD_ROWS) {
    if (row >= g.rows || (target && target.row === row) || (decoy && decoy.row === row)) continue;
    if (decoy && decoy.col === at && Math.abs(decoy.row - row) === 1) continue;
    return row;
  }
  throw new Error("no row to unfold onto");
}
/** The parade laid straight along `row`: the tail at column 0, the Islander at column length - 1, facing right. */
export const unfolded = (length: number, row: number): Square[] => Array.from({ length }, (_, i) => ({ col: length - 1 - i, row }));

function unfold(g: ParadeGarden, s: ParadeState, l: ParadeLearn) {
  const row = unfoldRow(g, s.body.length, l.target, l.decoy);
  s.body = unfolded(s.body.length, row);
  s.direction = "right";
  s.queue = [];
  s.cue = "unfold";
  s.event++;
}

/** New tiles; when there is nowhere for them, the parade unfolds first, and they come after it. */
function spawn(g: ParadeGarden, s: ParadeState, l: ParadeLearn) {
  let tiles = placeTiles(g, s.body, s.rng);
  if (!tiles) {
    unfold(g, s, l);
    tiles = placeTiles(g, s.body, s.rng);
    if (!tiles) throw new Error("no room for the next tiles after an unfold");
  }
  s.rng = tiles.rng;
  l.target = tiles.target;
  l.decoy = tiles.decoy;
}

/** A learning round from any seed: for proving a seed before it is served. */
export function createLearn(g: ParadeGarden, level: ParadeState["level"], seed: number, helper: boolean): ParadeState {
  const s: ParadeState = {
    version: 1,
    level,
    seed: seed >>> 0,
    rng: seed >>> 0,
    helper,
    helped: helper,
    time: 0,
    carry: 0,
    phase: "wait",
    body: g.start.body.map((p) => ({ ...p })),
    direction: g.start.direction,
    queue: [],
    move: null,
    grow: false,
    grace: null,
    timer: 0,
    hold: null,
    snake: null,
    pickup: null,
    collected: 0,
    score: 0,
    streak: 0,
    bestStreak: 0,
    lives: createLives(helper),
    impact: null,
    cue: "ready",
    event: 0,
    end: null,
    learn: { target: null, decoy: null, wrong: 0, nudge: null },
  };
  const l = s.learn!;
  spawn(g, s, l);
  // A start with nowhere to go unfolds before the first swipe; it is not a moment to announce.
  if (!legalMoves(g, s.body, l.decoy).length) unfold(g, s, l);
  s.cue = "ready";
  s.event = 0;
  return s;
}

/** A swipe from where the Islander stands: a glide, a soft stop, or a wrong tile. `s` is a fresh copy. */
function press(g: ParadeGarden, s: ParadeState, d: Direction) {
  const l = { ...s.learn! },
    p = toward(s.body[0], d);
  s.learn = l;
  const stop = !inside(g, p) ? "fence" : l.decoy && same(l.decoy, p) ? "wrong" : lineAt(s.body, p) ? "parade" : null;
  if (stop) {
    l.nudge = { dir: d, kind: stop };
    s.event++;
    if (stop === "wrong") {
      l.wrong = Math.min(MAX_COUNT, l.wrong + 1);
      s.streak = 0;
      s.cue = "wrong";
    } else s.cue = "stop";
    return;
  }
  s.grow = !!l.target && same(p, l.target) && s.body.length < PARADE_SLOTS;
  // A turn swooshes, as does the very first glide. A glide straight on is quiet: its cue is "go"
  // with no new event, so what was said or shown about the last stop ends with it.
  if (d !== s.direction || s.cue === "ready") s.event++;
  s.cue = d !== s.direction ? "turn" : "go";
  s.direction = d;
  s.phase = "step";
  s.move = { next: p, elapsed: 0, ms: LEARN_STEP_MS, snake: null };
}

/** The glide is done: the line moves up, a right tile is gathered, and the parade unfolds if it must. */
function arrive(g: LearnGarden, s: ParadeState) {
  const m = s.move!,
    l = { ...s.learn! },
    body = [m.next, ...s.body];
  s.learn = l;
  if (!s.grow) body.pop();
  s.body = body;
  s.grow = false;
  s.move = null;
  s.phase = "wait";
  const queued = s.queue[0];
  s.queue = [];
  if (l.target && same(m.next, l.target)) {
    s.collected = Math.min(MAX_COUNT, s.collected + 1);
    s.score = Math.min(MAX_COUNT, s.collected * POINTS_PER_CHICK);
    s.streak = Math.min(MAX_COUNT, s.streak + 1);
    s.bestStreak = Math.max(s.bestStreak, s.streak);
    s.event++;
    l.target = null;
    l.decoy = null;
    if (s.collected >= g.learn.sequence.length) {
      // The last tile ends the level where the Islander stands: it never unfolds.
      s.phase = "cleared";
      s.end = "nest";
      s.cue = "nest";
      s.carry = 0;
      return;
    }
    s.cue = "tile";
    if (!legalMoves(g, s.body, null).length) unfold(g, s, l);
    spawn(g, s, l);
    // A swipe made before the tile was gathered is dropped: the child sees the new tiles first.
    return;
  }
  if (!legalMoves(g, s.body, l.decoy).length) return unfold(g, s, l);
  if (queued) press(g, s, queued);
}

function advance(g: LearnGarden, s: ParadeState, ms: number) {
  while (ms > 0 && live(s) && s.time < MAX_MS) {
    ms = Math.min(ms, MAX_MS - s.time);
    let d = ms;
    if (s.phase === "step") {
      const m = s.move!;
      d = Math.min(ms, m.ms - m.elapsed);
      s.move = { ...m, elapsed: m.elapsed + d };
    }
    s.time += d;
    ms -= d;
    if (s.phase === "step" && s.move!.elapsed === s.move!.ms) arrive(g, s);
  }
}

export function learnReduce(g: LearnGarden, s: ParadeState, input: ParadeInput): ParadeState {
  if (!live(s)) return s;
  switch (input.type) {
    case "turn": {
      if (!directions.includes(input.direction)) return s;
      if (s.phase === "step") return s.queue.length >= LEARN_QUEUE_MAX ? s : { ...s, queue: [input.direction] };
      const next = { ...s };
      press(g, next, input.direction);
      return next;
    }
    case "helper":
      if (typeof input.value !== "boolean" || input.value === s.helper) return s;
      // No hearts here: Helper makes the right tile glow, and the round counts as helped from now on.
      return { ...s, helper: input.value, helped: true, lives: createLives(input.value) };
    // Pausing holds the garden as it is; it waits again afterwards with no count (spec: Pausing).
    default:
      return s;
  }
}

export function learnStep(g: LearnGarden, s: ParadeState, input: ParadeInput, dt: number): ParadeState {
  if (input.type !== "tick") return learnReduce(g, s, input);
  if (!live(s) || !Number.isFinite(dt) || dt <= 0) return s;
  const total = s.carry + Math.min(MAX_STEP_SECONDS, dt),
    ms = Math.max(0, Math.floor(total * 1000 + MS_SLACK)),
    next = { ...s, carry: total - ms / 1000 };
  advance(g, next, ms);
  if (!live(next)) next.carry = 0;
  return next;
}

/** Stars (spec: Goals): complete; at most one wrong tile; no wrong tiles. */
export function learnStars(s: ParadeState): 0 | 1 | 2 | 3 {
  if (s.phase !== "cleared") return 0;
  const wrong = s.learn?.wrong ?? 0;
  return wrong === 0 ? 3 : wrong <= 1 ? 2 : 1;
}
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** The result line (spec: Everything around the game): answers and wrong tiles. */
export const learnDetail = (answers: number, wrong: number) => `${count(answers, "answer", "answers")} · ${count(wrong, "wrong tile", "wrong tiles")}`;
/**
 * The round's result. It counts as helped when Helper was on at some point or any wrong tile was
 * stepped toward, so practice is independent only with Helper off and no wrong tile.
 */
export function learnResult(s: ParadeState): ParadeResult | null {
  if (live(s) || s.phase !== "cleared") return null;
  const wrong = s.learn!.wrong;
  return {
    cleared: true,
    outcome: "cleared",
    stars: learnStars(s),
    score: s.score,
    detail: learnDetail(s.collected, wrong),
    facts: { streak: s.bestStreak },
    helped: s.helped || wrong > 0,
    end: "nest",
  };
}

export function learnView(g: LearnGarden, s: ParadeState): ParadeView {
  const moving = s.phase === "step" && s.move !== null,
    l = s.learn!,
    tiles: ParadeView["tiles"][number][] = [];
  if (l.target) tiles.push({ col: l.target.col, row: l.target.row, label: nextLabel(g, s.collected), kind: "target" });
  if (l.decoy) tiles.push({ col: l.decoy.col, row: l.decoy.row, label: decoyLabel(g, s.collected), kind: "decoy" });
  return {
    cols: g.cols,
    rows: g.rows,
    body: s.body,
    next: moving ? s.move!.next : null,
    progress: moving ? s.move!.elapsed / s.move!.ms : 0,
    tailHold: moving && s.grow,
    snake: null,
    hedges: g.hedges,
    pickup: null,
    tiles,
    helper: s.helper,
    learning: true,
  };
}

const square = (v: unknown, g: ParadeGarden): v is Square => exact(v, ["col", "row"]) && integer(v.col, g.cols - 1) && integer(v.row, g.rows - 1);

/**
 * Refuses anything a real learning round cannot reach. `fields` are the state's own checks the
 * engine has already made (keys, version, level and seed).
 */
export function validLearn(v: Record<string, unknown>, g: LearnGarden): boolean {
  if (typeof v.helper !== "boolean" || typeof v.helped !== "boolean" || (v.helper && !v.helped)) return false;
  const phase = v.phase;
  if (phase !== "wait" && phase !== "step" && phase !== "cleared") return false;
  if (!LEARN_CUES.includes(v.cue as ParadeCue) || !integer(v.event)) return false;
  if ((v.cue === "ready") !== (v.event === 0) || (v.cue === "ready" && phase !== "wait")) return false;
  if ((v.cue === "nest") !== (phase === "cleared")) return false;
  if (!integer(v.time, MAX_MS) || typeof v.carry !== "number" || !Number.isFinite(v.carry)) return false;
  const alive = phase !== "cleared";
  if (alive ? v.carry <= (-2 * MS_SLACK) / 1000 || v.carry >= 1 / 1000 : v.carry !== 0) return false;
  if (alive ? v.end !== null : v.end !== "nest") return false;

  // Counts: one tile at a time, 40 points each, never past the level's tiles.
  const total = g.learn.sequence.length;
  if (![v.collected, v.score, v.streak, v.bestStreak].every((n) => integer(n))) return false;
  const collected = v.collected as number;
  if (phase === "cleared" ? collected !== total : collected >= total) return false;
  if (v.score !== collected * POINTS_PER_CHICK || (v.streak as number) > (v.bestStreak as number) || (v.bestStreak as number) > collected) return false;

  // No hearts, snake, mango, grace, bonk or Pause hold here.
  if (!validLives(v.lives)) return false;
  const lives = v.lives as ParadeState["lives"];
  if (lives.maxHearts !== (v.helper ? 5 : 3) || lives.hit !== 0 || lives.hearts !== lives.maxHearts || lives.invulnerable !== 0) return false;
  if (v.snake !== null || v.pickup !== null || v.grace !== null || v.hold !== null || v.impact !== null || v.timer !== 0) return false;

  // The line: one chick more for every tile gathered, in the garden, one square apart, never overlapping.
  if (!Array.isArray(v.body) || v.body.length !== Math.min(PARADE_SLOTS, START_LENGTH + collected)) return false;
  const body = v.body as Square[];
  if (!body.every((p) => square(p, g))) return false;
  if (new Set(body.map((p) => key(g, p))).size !== body.length) return false;
  for (let i = 1; i < body.length; i++) if (!heading(body[i], body[i - 1])) return false;
  if (!directions.includes(v.direction as Direction)) return false;
  const dir = v.direction as Direction;
  // At rest the heading is the way the Islander came.
  if (phase !== "step" && heading(body[1], body[0]) !== dir) return false;

  // The tiles: both apart and off the line until the last is gathered.
  if (!exact(v.learn, ["target", "decoy", "wrong", "nudge"])) return false;
  const l = v.learn as ParadeLearn;
  if (!integer(l.wrong) || (l.wrong as number) > MAX_COUNT) return false;
  if (phase === "cleared" ? l.target !== null || l.decoy !== null : !square(l.target, g) || !square(l.decoy, g)) return false;
  if (l.target && l.decoy && (holds(body, l.target) || holds(body, l.decoy) || manhattan(l.target, l.decoy) < DECOY_APART)) return false;
  if (l.nudge !== null && (!exact(l.nudge, ["dir", "kind"]) || !directions.includes(l.nudge.dir) || !NUDGES.includes(l.nudge.kind))) return false;
  if (v.cue === "wrong" && (l.wrong === 0 || l.nudge?.kind !== "wrong")) return false;
  if (v.cue === "stop" && (!l.nudge || l.nudge.kind === "wrong")) return false;
  if (l.nudge?.kind === "wrong" && l.wrong === 0) return false;
  if (v.cue === "tile" && collected === 0) return false;

  // The queue: one swipe at most, only during a glide.
  if (!Array.isArray(v.queue) || v.queue.length > LEARN_QUEUE_MAX || !v.queue.every((d) => directions.includes(d))) return false;
  if (v.queue.length && phase !== "step") return false;
  if (typeof v.grow !== "boolean") return false;

  if (phase === "wait") {
    // Never stuck: a waiting Islander always has a legal move.
    if (v.move !== null || v.grow || !legalMoves(g, body, l.decoy).length) return false;
  } else if (phase === "cleared") {
    if (v.move !== null || v.grow) return false;
  } else {
    const m = v.move as ParadeState["move"];
    if (!exact(m, ["next", "elapsed", "ms", "snake"]) || m!.snake !== null || m!.ms !== LEARN_STEP_MS || !integer(m!.elapsed, LEARN_STEP_MS - 1)) return false;
    const next = m!.next;
    if (!square(next, g) || !same(next, toward(body[0], dir)) || lineAt(body, next) || same(next, l.decoy!)) return false;
    if (v.grow !== same(next, l.target!) || (v.grow && holds(body, next))) return false;
    if (opposite(heading(body[1], body[0])!, dir)) return false;
  }
  return true;
}
