/**
 * The new Beach Ball's rules: a pure engine with no screen, no React and no three.js (spec-beach-ball:
 * "Controls, touch ownership, and return physics" and "Testing Decisions"). Today's 2D Beach Ball in
 * ../engine.ts is untouched; play/choose.ts says which one a level plays.
 *
 * Each tick runs in a fixed order (spec: "Replay check", tick order):
 *   1. pick Bibi's threat from the state at tick start (BB1.04 fills this in);
 *   2. count down her reaction delay (BB1.04 fills this in);
 *   3. move the paddles;
 *   4. move the balls, splitting the step at each wall contact (BB1.03 adds the float ring);
 *   5. check swept paddle contact against the paddles' tick-end positions;
 *   6. check goals.
 * Paddle contact always runs before the goal check, so a ball that touches a paddle and would cross
 * the goal line in the same frame is a clean save.
 */
import { nextRandom, type ArcadeEngine, type ArcadeLevel, type LevelId } from "../../../types";
import {
  GOAL_BOTTOM,
  GOAL_POINTS,
  GOAL_TOP,
  HIT_POINTS,
  MAX_SCORE,
  MAX_STEP_SECONDS,
  MAX_TICKS,
  MID_X,
  MID_Y,
  SERVE_SPREAD,
  SERVE_WAIT_TICKS,
  TICK,
  TICK_SLACK,
  TICKS_PER_SECOND,
} from "./constants";
import { claimSeat, clampRail, dragPaddle, liftPaddle, pressPaddle, seatOf, stepPaddle, type Mode, type Paddle, type Seat } from "./controls";
import { serveSpeed } from "./court";
import { contactOffset, flickOf, humanReturn, returnSine, returned, speedCap, sweptCapsule, wallBounce, wallTime } from "./physics";
import {
  bibiReturn,
  courtOf,
  fingerId,
  isBibi,
  paddleWidth,
  terminal,
  wonBy,
  type Ball,
  type BeachCue,
  type BeachPlayInput,
  type BeachPlayResult,
  type BeachPlayState,
  type Strength,
} from "./state";
import { validState } from "./validate";

export * from "./state";

const idle = (x: number): Paddle => ({ x, pvx: 0, finger: null, glide: false });

function emit(s: BeachPlayState, cue: BeachCue) {
  s.cue = cue;
  s.event++;
}

/** A new ball on the serve spot, waiting, then moving toward `toward` at the court's serve speed. */
function serve(s: BeachPlayState, toward: Seat): Ball {
  const [rng, r] = nextRandom(s.rng),
    speed = serveSpeed(courtOf(s), s.helper),
    vx = (r - 0.5) * speed * SERVE_SPREAD;
  s.rng = rng;
  return { x: MID_X, y: MID_Y, vx, vy: (toward === 0 ? 1 : -1) * Math.sqrt(speed * speed - vx * vx), wait: SERVE_WAIT_TICKS, serve: speed, rally: 0 };
}

export function createBeachPlay(
  level: Pick<ArcadeLevel, "id"> | LevelId | "endless",
  seed: number,
  helper = false,
  mode: Mode = "solo",
  strength: Strength = "gentle"
): BeachPlayState {
  const id = typeof level === "string" ? level : level.id;
  const s: BeachPlayState = {
    version: 1,
    level: id,
    seed: seed >>> 0,
    rng: seed >>> 0,
    mode,
    strength,
    helper,
    helped: helper,
    phase: "play",
    carry: 0,
    tick: 0,
    paddles: [idle(MID_X), idle(MID_X)],
    bibi: { aim: MID_X },
    balls: [],
    points: [0, 0],
    hits: 0,
    ballRally: 0,
    winner: null,
    score: 0,
    cue: "ready",
    event: 0,
  };
  // The opening serve goes toward Seat 0. BB1.02 brings the drop-in ring and the two-player alternation.
  for (let i = 0; i < courtOf(s).balls; i++) s.balls.push(serve(s, 0));
  return s;
}

/** Tick order step 1: BB1.04 picks the ball Bibi tracks here, from the state at tick start. */
function pickBibiThreat(_s: BeachPlayState) {}
/** Tick order step 2: BB1.04 counts down Bibi's reaction delay here. */
function countBibiReaction(_s: BeachPlayState) {}

/** Tick order step 3: human paddles follow their fingers; Bibi's paddle goes where she is told. */
function movePaddles(s: BeachPlayState) {
  s.paddles[0] = stepPaddle(s.paddles[0]);
  s.paddles[1] = isBibi(s, 1) ? idle(clampRail(s.bibi.aim, paddleWidth(s, 1))) : stepPaddle(s.paddles[1]);
}

/** One straight piece of a ball's move within a tick, and the wall it ends on (0 for none). */
type Leg = { x0: number; y0: number; x1: number; y1: number; vx: number; vy: number; time: number; wall: -1 | 0 | 1 };

/** Tick order step 4: the ball's move over `time` seconds, split at every side-wall contact. */
function travel(b: Ball, time: number, helper: boolean): { legs: Leg[]; ball: Ball } {
  let { x, y, vx, vy } = b,
    left = time;
  const legs: Leg[] = [];
  // Each bounce sends the ball inward at 24 u/s or more, so it meets at most one wall per tick.
  for (let k = 0; k < 4 && left > 0; k++) {
    const x1 = x + vx * left,
      y1 = y + vy * left,
      t = wallTime(x, x1);
    if (t === null) {
      legs.push({ x0: x, y0: y, x1, y1, vx, vy, time: left, wall: 0 });
      x = x1;
      y = y1;
      left = 0;
      break;
    }
    const wall: -1 | 1 = x1 < x ? -1 : 1,
      cy = y + (y1 - y) * t;
    legs.push({ x0: x, y0: y, x1: x + (x1 - x) * t, y1: cy, vx, vy, time: left * t, wall });
    const after = wallBounce(wall, vx, vy, b.serve, helper);
    x = after.x;
    y = cy;
    vx = after.vx;
    vy = after.vy;
    left -= left * t;
  }
  return { legs, ball: { ...b, x, y, vx, vy } };
}

/**
 * Tick order step 5: the first paddle touch along the ball's legs, against the paddle it is moving
 * toward at its tick-end position. A touch sends the ball back and it travels on for the rest of
 * the tick; wall hits after the touch point on the old path never happened.
 */
function touch(s: BeachPlayState, b: Ball, legs: Leg[], moved: Ball): Ball {
  const seat: Seat = b.vy > 0 ? 0 : 1,
    paddle = s.paddles[seat],
    width = paddleWidth(s, seat);
  for (let k = 0; k < legs.length; k++) {
    const leg = legs[k],
      t = sweptCapsule(leg.x0, leg.y0, leg.x1, leg.y1, paddle.x, seat, width);
    if (t === null) {
      if (leg.wall !== 0) emit(s, "wall");
      continue;
    }
    const x = leg.x0 + (leg.x1 - leg.x0) * t,
      y = leg.y0 + (leg.y1 - leg.y0) * t,
      offset = contactOffset(x, paddle.x, width),
      // Bibi's paddle never flicks: her return keeps its angle from the offset and her strength's pace.
      bibi = isBibi(s, seat),
      sine = returnSine(offset, bibi ? 0 : flickOf(paddle.pvx)),
      multiplier = bibi ? bibiReturn(s.strength) : humanReturn(paddle.pvx),
      v = returned(seat, Math.hypot(leg.vx, leg.vy), sine, multiplier, speedCap(s.helper));
    let left = leg.time * (1 - t);
    for (let j = k + 1; j < legs.length; j++) left += legs[j].time;
    const after = travel({ ...b, x, y, vx: v.vx, vy: v.vy, rally: b.rally + 1 }, left, s.helper);
    s.hits++;
    s.ballRally = Math.max(s.ballRally, after.ball.rally);
    s.score = Math.min(MAX_SCORE, s.score + HIT_POINTS);
    emit(s, "paddle");
    for (const l of after.legs) if (l.wall !== 0) emit(s, "wall");
    return after.ball;
  }
  return moved;
}

/** Tick order step 6: a ball past an end line scores for the other end, and a new ball is served. */
function goal(s: BeachPlayState, i: number) {
  const b = s.balls[i],
    scorer: Seat | null = b.y < GOAL_TOP ? 0 : b.y > GOAL_BOTTOM ? 1 : null;
  if (scorer === null) return;
  s.points[scorer]++;
  if (scorer === 0 || s.mode === "together") s.score = Math.min(MAX_SCORE, s.score + GOAL_POINTS);
  emit(s, "point");
  // The next serve goes toward the side that conceded, a catch-up serve.
  s.balls[i] = serve(s, scorer === 0 ? 1 : 0);
}

/** Every ball has resolved this tick before the match is judged, so a tie at the target plays on. */
function judge(s: BeachPlayState) {
  const winner = wonBy(s.points, courtOf(s).target);
  if (winner === null) return;
  end(s, s.mode === "together" || winner === 0 ? "cleared" : "over", winner);
}

function end(s: BeachPlayState, phase: "cleared" | "over" | "stopped", winner: Seat | null) {
  s.phase = phase;
  s.winner = winner;
  s.carry = 0;
  s.paddles = [liftPaddle(s.paddles[0]), liftPaddle(s.paddles[1])];
  emit(s, phase === "cleared" ? "clear" : phase === "over" ? "over" : "finish");
}

function playTick(s: BeachPlayState) {
  s.tick++;
  pickBibiThreat(s);
  countBibiReaction(s);
  movePaddles(s);
  for (let i = 0; i < s.balls.length; i++) {
    const b = s.balls[i];
    if (b.wait > 0) {
      s.balls[i] = { ...b, wait: b.wait - 1 };
      continue;
    }
    const path = travel(b, TICK, s.helper);
    s.balls[i] = touch(s, b, path.legs, path.ball);
  }
  for (let i = 0; i < s.balls.length; i++) goal(s, i);
  judge(s);
}

const copy = (s: BeachPlayState): BeachPlayState => ({
  ...s,
  paddles: [{ ...s.paddles[0] }, { ...s.paddles[1] }],
  bibi: { ...s.bibi },
  balls: s.balls.map((b) => ({ ...b })),
  points: [s.points[0], s.points[1]],
});

export function beachPlayReduce(s: BeachPlayState, input: BeachPlayInput): BeachPlayState {
  if (terminal(s.phase) || !input || typeof input !== "object") return s;
  switch (input.type) {
    case "down": {
      if (!fingerId(input.id) || !Number.isFinite(input.x) || !Number.isFinite(input.y)) return s;
      const seat = claimSeat(s.paddles, input.id, input.y, s.mode);
      if (seat === null) return s;
      const next = copy(s);
      next.paddles[seat] = pressPaddle(s.paddles[seat], input.id, input.x, paddleWidth(s, seat));
      return next;
    }
    case "move": {
      if (!fingerId(input.id) || !Number.isFinite(input.x)) return s;
      const seat = seatOf(s.paddles, input.id);
      if (seat === null) return s;
      const next = copy(s);
      next.paddles[seat] = dragPaddle(s.paddles[seat], input.x, paddleWidth(s, seat));
      return next;
    }
    case "up": {
      const seat = fingerId(input.id) ? seatOf(s.paddles, input.id) : null;
      if (seat === null) return s;
      const next = copy(s);
      next.paddles[seat] = liftPaddle(s.paddles[seat]);
      return next;
    }
    case "bibi":
      if (s.mode !== "solo" || !Number.isFinite(input.x)) return s;
      return { ...s, bibi: { aim: clampRail(input.x, paddleWidth(s, 1)) } };
    case "finish": {
      if (s.level !== "endless") return s;
      const next = copy(s);
      end(next, "stopped", null);
      return next;
    }
    default:
      return s;
  }
}

export function beachPlayStep(s: BeachPlayState, input: BeachPlayInput, dt: number): BeachPlayState {
  if (!input || input.type !== "tick") return beachPlayReduce(s, input);
  if (terminal(s.phase) || !Number.isFinite(dt) || dt <= 0) return s;
  const total = s.carry + Math.min(MAX_STEP_SECONDS, dt),
    // The remainder is kept with its sign, so no time is ever thrown away.
    ticks = Math.max(0, Math.floor(total * TICKS_PER_SECOND + TICK_SLACK)),
    next = copy(s);
  next.carry = total - ticks / TICKS_PER_SECOND;
  for (let i = 0; i < ticks && !terminal(next.phase) && next.tick < MAX_TICKS; i++) playTick(next);
  // Time after the match stopped running is not kept.
  if (terminal(next.phase)) next.carry = 0;
  return next;
}

/** 1 star: win. 2: concede at most 1 point. 3: concede none, as today. */
export function beachPlayResult(s: BeachPlayState): BeachPlayResult | null {
  if (!terminal(s.phase)) return null;
  const cleared = s.phase === "cleared",
    losing = Math.min(s.points[0], s.points[1]),
    count = courtOf(s).countBy;
  return {
    cleared,
    outcome: cleared ? "cleared" : s.phase === "stopped" ? "stopped" : "game-over",
    stars: !cleared ? 0 : losing === 0 ? 3 : losing <= 1 ? 2 : 1,
    score: s.score,
    detail: `${s.points[0] * count} : ${s.points[1] * count} · best rally ${s.ballRally}`,
    // One ball's own rally: two balls in play never add up to one rally.
    facts: { rally: s.ballRally },
    helped: s.helped,
    winner: s.winner,
  };
}

/** Refuses anything a real match cannot reach. */
export function validBeachPlay(v: unknown): v is BeachPlayState {
  try {
    return validState(v);
  } catch {
    return false;
  }
}

export const beachPlayEngine: ArcadeEngine<BeachPlayState, BeachPlayInput> = {
  create: (level, seed, helper) => createBeachPlay(level, seed, helper),
  step: beachPlayStep,
  reduce: beachPlayReduce,
  result: beachPlayResult,
  validate: validBeachPlay,
};
