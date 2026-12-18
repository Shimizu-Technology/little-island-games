/**
 * The new Beach Ball's rules: a pure engine with no screen, no React and no three.js (spec-beach-ball:
 * "Controls, touch ownership, and return physics", "Serve flow, point breath, Match Point, and
 * match-end celebration", "Pausing and Helper mid-match" and "Testing Decisions"). Today's 2D Beach
 * Ball in ../engine.ts is untouched; play/choose.ts says which one a level plays.
 *
 * Every ball keeps its own serve clock. A ball waits on its serve spot through the opening drop-in or
 * its point breath, and only a live ball moves, is hit or scores, so a point on one ball never stops
 * or resets the other ball's rally.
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
  BREATH_TICKS,
  COUNT_TICKS,
  GOAL_BOTTOM,
  GOAL_POINTS,
  GOAL_TOP,
  HELPER_SPEED,
  HIT_POINTS,
  LOCK,
  MAX_SCORE,
  MAX_STEP_SECONDS,
  MAX_TICKS,
  MID_X,
  PARTY_TICKS,
  RIBBON_TICKS,
  SERVE_SPREAD,
  TICK,
  TICK_SLACK,
  TICKS_PER_SECOND,
  WALL_HI,
  WALL_LO,
} from "./constants";
import { claimSeat, clampRail, dragPaddle, liftPaddle, pressPaddle, seatOf, stepPaddle, type Mode, type Paddle, type Seat } from "./controls";
import { serveSpeed, serveSpot } from "./court";
import { latestBreath } from "./breath";
import { contactOffset, flickOf, humanReturn, minVy, returnSine, returned, speedCap, sweptCapsule, wallBounce, wallTime } from "./physics";
import {
  bibiReturn,
  courtOf,
  fingerId,
  isBibi,
  live,
  matchPoint,
  openingToward,
  openingWait,
  paddleWidth,
  terminal,
  winCue,
  wonBy,
  type Ball,
  type BallPoint,
  type BeachCue,
  type BeachFixed,
  type BeachPlayInput,
  type BeachPlayResult,
  type BeachPlayState,
  type Strength,
} from "./state";
import { validState } from "./validate";

export * from "./state";
export { breathView, latestBreath, ribbonShown, type BreathView } from "./breath";

const idle = (x: number): Paddle => ({ x, pvx: 0, finger: null, glide: false });

function emit(s: BeachPlayState, cue: BeachCue) {
  s.cue = cue;
  s.event++;
}

/**
 * Ball `index` back on its serve spot, waiting `wait` ticks and then moving toward `toward` at the
 * court's serve speed. `goals` and `point` carry the points this ball has ended.
 */
function serve(s: BeachPlayState, index: number, toward: Seat, wait: number, goals: number, point: BallPoint | null): Ball {
  const court = courtOf(s),
    [x, y] = serveSpot(court, index),
    [rng, r] = nextRandom(s.rng),
    speed = serveSpeed(court, s.helper),
    vx = (r - 0.5) * speed * SERVE_SPREAD;
  s.rng = rng;
  return { x, y, vx, vy: (toward === 0 ? 1 : -1) * Math.sqrt(speed * speed - vx * vx), wait, serve: speed, rally: 0, goals, point };
}

export function createBeachPlay(
  level: Pick<ArcadeLevel, "id"> | LevelId | "endless",
  seed: number,
  helper = false,
  mode: Mode = "solo",
  strength: Strength = "gentle",
  opening: Seat = 0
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
    // A solo match always opens toward the child.
    opening: mode === "solo" ? 0 : opening === 1 ? 1 : 0,
    phase: "play",
    hold: "none",
    count: 0,
    party: 0,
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
  // The opening faceoff: Ball 1 drops in toward the opening seat, and Ball 2 drops in 0.60 s later
  // on the other lane, toward the other seat.
  for (let i = 0; i < courtOf(s).balls; i++) s.balls.push(serve(s, i, openingToward(s.opening, i), openingWait(i), 0, null));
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

/**
 * Tick order step 6: a live ball past an end line scores for the other end. It goes back to its
 * serve spot for the 1.80 s point breath, then is served toward the side that conceded, a catch-up
 * serve. The other ball plays on untouched.
 */
function goal(s: BeachPlayState, i: number) {
  const b = s.balls[i],
    scorer: Seat | null = !live(b) ? null : b.y < GOAL_TOP ? 0 : b.y > GOAL_BOTTOM ? 1 : null;
  if (scorer === null) return;
  s.points[scorer]++;
  if (scorer === 0 || s.mode === "together") s.score = Math.min(MAX_SCORE, s.score + GOAL_POINTS);
  emit(s, "point");
  const point = { seat: scorer, x: Math.max(WALL_LO, Math.min(WALL_HI, b.x)) };
  s.balls[i] = serve(s, i, scorer === 0 ? 1 : 0, BREATH_TICKS, b.goals + 1, point);
}

/**
 * Every ball has resolved this tick before the match is judged, so a tie at the target plays on.
 * The winning point stops every ball where it is and starts the 1.60 s celebration, which ignores
 * play input. The result is fixed from this moment.
 */
function judge(s: BeachPlayState) {
  const winner = wonBy(s.points, courtOf(s).target);
  if (winner === null) return;
  s.phase = "celebrate";
  s.party = PARTY_TICKS;
  s.winner = winner;
  s.paddles = [liftPaddle(s.paddles[0]), liftPaddle(s.paddles[1])];
  emit(s, winCue(s, winner));
}

/** The celebration is over: the fixed result becomes final. No new cue is raised. */
function settle(s: BeachPlayState) {
  s.phase = s.mode === "together" || s.winner === 0 ? "cleared" : "over";
  s.party = 0;
  s.hold = "none";
  s.carry = 0;
}

/** Finish stops Free Play at once, with no celebration. */
function stop(s: BeachPlayState) {
  s.phase = "stopped";
  s.hold = "none";
  s.count = 0;
  s.carry = 0;
  s.paddles = [liftPaddle(s.paddles[0]), liftPaddle(s.paddles[1])];
  emit(s, "finish");
}

/**
 * After the goals, the Match point ribbon starts when the latest point's breath reaches 0.90 s and
 * a side is at match point. A newer point always takes over, so its own score pop plays first.
 */
function ribbon(s: BeachPlayState) {
  if (s.phase !== "play") return;
  const latest = latestBreath(s.balls);
  if (latest !== null && s.balls[latest].wait === BREATH_TICKS - RIBBON_TICKS && matchPoint(s.points, courtOf(s).target)) emit(s, "match");
}

function playTick(s: BeachPlayState) {
  s.tick++;
  pickBibiThreat(s);
  countBibiReaction(s);
  movePaddles(s);
  for (let i = 0; i < s.balls.length; i++) {
    const b = s.balls[i];
    if (!live(b)) {
      // The ball's breath or drop-in counts down; once it ends the ball is served and moves next tick.
      s.balls[i] = { ...b, wait: b.wait - 1, point: b.wait === 1 ? null : b.point };
      continue;
    }
    const path = travel(b, TICK, s.helper);
    s.balls[i] = touch(s, b, path.legs, path.ball);
  }
  for (let i = 0; i < s.balls.length; i++) goal(s, i);
  judge(s);
  ribbon(s);
}

/** One tick of time: the celebration, the 3, 2, 1 count, or play. */
function advance(s: BeachPlayState) {
  if (s.phase === "celebrate") {
    if (--s.party === 0) settle(s);
    return;
  }
  if (s.hold === "count") {
    if (--s.count === 0) s.hold = "none";
    return;
  }
  playTick(s);
}

/** Time runs while playing or celebrating, unless the Pause sheet is open or a tap is awaited. */
const running = (s: BeachPlayState) =>
  (s.phase === "celebrate" || (s.phase === "play" && s.tick < MAX_TICKS)) && (s.hold === "none" || s.hold === "count");

const copy = (s: BeachPlayState): BeachPlayState => ({
  ...s,
  paddles: [{ ...s.paddles[0] }, { ...s.paddles[1] }],
  bibi: { ...s.bibi },
  balls: s.balls.map((b) => ({ ...b, point: b.point && { ...b.point } })),
  points: [s.points[0], s.points[1]],
});

/**
 * The Pause sheet opens: every clock, ball, paddle and the leftover time freeze as they are, and
 * every finger lets go of its paddle.
 */
function pause(s: BeachPlayState): BeachPlayState {
  if (s.hold === "paused") return s;
  const next = copy(s);
  next.hold = "paused";
  next.count = 0;
  next.paddles = [liftPaddle(s.paddles[0]), liftPaddle(s.paddles[1])];
  return next;
}

/**
 * The Pause sheet closes. A celebration finishes at once, with its fixed result. A live rally waits
 * for a tap and then a 3, 2, 1 count. A breath or drop-in with no live ball goes straight on.
 */
function resume(s: BeachPlayState): BeachPlayState {
  if (s.hold !== "paused") return s;
  const next = copy(s);
  if (next.phase === "celebrate") settle(next);
  else next.hold = next.balls.some(live) ? "tap" : "none";
  return next;
}

/**
 * The Helper switch, during play or a breath. The human paddles change width and stay on their
 * rails, every ball speeds up or slows down by 0.84 within the new cap and keeps its least speed
 * along the court, and `helped` stays set for the rest of the match. Bibi's paddle stays 86 u.
 */
function setHelper(s: BeachPlayState, on: boolean): BeachPlayState {
  if (on === s.helper) return s;
  const next = copy(s),
    court = courtOf(s),
    speed = serveSpeed(court, on),
    cap = speedCap(on),
    floor = minVy(on),
    scale = on ? HELPER_SPEED : 1 / HELPER_SPEED;
  next.helper = on;
  next.helped = s.helped || on;
  for (const seat of [0, 1] as const) {
    if (isBibi(s, seat)) continue;
    const p = s.paddles[seat],
      width = paddleWidth(next, seat),
      x = clampRail(p.x, width);
    if (p.finger === null) next.paddles[seat] = { x, pvx: p.pvx, finger: null, glide: false };
    else {
      const finger = { id: p.finger.id, x: clampRail(p.finger.x, width) };
      // A glide that the new rail brings within 18 u of its finger locks on, as it would on its own.
      next.paddles[seat] = p.glide && Math.abs(finger.x - x) <= LOCK ? { x: finger.x, pvx: 0, finger, glide: false } : { x, pvx: p.pvx, finger, glide: p.glide };
    }
  }
  next.balls = next.balls.map((b) => {
    const was = Math.hypot(b.vx, b.vy);
    // A waiting ball is served at the new serve speed; a moving one is scaled within the new cap.
    const now = live(b) ? Math.min(cap, was * scale) : speed;
    let vx = (b.vx * now) / was,
      vy = (b.vy * now) / was;
    if (live(b) && Math.abs(vy) < floor) {
      vy = Math.sign(vy) * floor;
      vx = Math.sign(vx) * Math.sqrt(Math.max(0, now * now - floor * floor));
    }
    return { ...b, vx, vy, serve: speed };
  });
  return next;
}

export function beachPlayReduce(s: BeachPlayState, input: BeachPlayInput): BeachPlayState {
  if (terminal(s.phase) || !input || typeof input !== "object") return s;
  if (input.type === "pause") return pause(s);
  if (input.type === "resume") return resume(s);
  // The celebration ignores play input, and a Helper switch then counts only for the next round.
  if (s.phase === "celebrate") return s;
  if (input.type === "helper") return typeof input.on === "boolean" ? setHelper(s, input.on) : s;
  if (input.type === "finish") {
    if (s.level !== "endless") return s;
    const next = copy(s);
    stop(next);
    return next;
  }
  if (s.hold !== "none") {
    // Back from a pause mid-rally, a tap starts the 3, 2, 1 count; it does not claim a paddle.
    if (s.hold !== "tap" || input.type !== "down" || !fingerId(input.id) || !Number.isFinite(input.x) || !Number.isFinite(input.y)) return s;
    return { ...s, hold: "count", count: COUNT_TICKS };
  }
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
    default:
      return s;
  }
}

export function beachPlayStep(s: BeachPlayState, input: BeachPlayInput, dt: number): BeachPlayState {
  if (!input || input.type !== "tick") return beachPlayReduce(s, input);
  if (!running(s) || !Number.isFinite(dt) || dt <= 0) return s;
  const total = s.carry + Math.min(MAX_STEP_SECONDS, dt),
    // The remainder is kept with its sign, so no time is ever thrown away.
    ticks = Math.max(0, Math.floor(total * TICKS_PER_SECOND + TICK_SLACK)),
    next = copy(s);
  next.carry = total - ticks / TICKS_PER_SECOND;
  for (let i = 0; i < ticks && running(next); i++) advance(next);
  // Time after the match stopped running is not kept.
  if (terminal(next.phase)) next.carry = 0;
  return next;
}

/** The result of a match that has been won or stopped, the same during and after the celebration. */
function resultOf(s: BeachPlayState): BeachPlayResult {
  const cleared = s.phase === "stopped" ? false : s.mode === "together" || s.winner === 0,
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

/** 1 star: win. 2: concede at most 1 point. 3: concede none, as today. Null until the result is final. */
export function beachPlayResult(s: BeachPlayState): BeachPlayResult | null {
  return terminal(s.phase) ? resultOf(s) : null;
}

/**
 * The result fixed the moment the winning point lands, for the shared board's `onEnd`. It is set
 * through the celebration and equals the final result. A stopped Free Play has one too.
 */
export function beachPlayFixed(s: BeachPlayState): BeachFixed | null {
  if (s.phase === "play") return null;
  const result = resultOf(s);
  return { result, helped: result.helped, winner: result.winner };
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
