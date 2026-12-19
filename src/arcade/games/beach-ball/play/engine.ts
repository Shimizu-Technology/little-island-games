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
 *   1. pick Bibi's threat from the state at tick start;
 *   2. count down her reaction delay;
 *   3. move the paddles, Bibi's toward where she aims from the state at tick start;
 *   4. move the balls: the wind and the ball's spin turn it, then it travels, splitting the step at
 *      each side-wall and float-ring contact;
 *   5. check swept paddle contact against the paddles' tick-end positions;
 *   6. check goals.
 * The float ring moves with the tide on its own clock, which counts only ticks of play. A side-wall
 * or float-ring bounce of the ball Bibi tracks restarts her reaction delay, and the tick it lands on
 * is the last tick it moves her.
 * Free Play steps up its tier last, after the goals, and only when no ball is live.
 * Paddle contact always runs before the goal check, so a ball that touches a paddle and would cross
 * the goal line in the same frame is a clean save.
 */
import { nextRandom, type ArcadeEngine, type ArcadeLevel, type LevelId } from "../../../types";
import {
  BIBI_PATROL,
  BIBI_REST_SPEED,
  BREATH_TICKS,
  BREEZE_RATE,
  COUNT_TICKS,
  GOAL_BOTTOM,
  GOAL_POINTS,
  GOAL_TOP,
  GUST_RATE,
  H,
  HELPER_SPEED,
  HIT_POINTS,
  JOIN_TICKS,
  LOCK,
  MAX_SCORE,
  MAX_STEP_SECONDS,
  MAX_TICKS,
  MID_X,
  PARTY_TICKS,
  RIBBON_TICKS,
  SERVE_SPREAD,
  SERVE_WAIT_TICKS,
  STAGGER_TICKS,
  TICK,
  TICK_SLACK,
  TICKS_PER_SECOND,
  WALL_HI,
  WALL_LO,
} from "./constants";
import { bibiPace, bibiResting, bibiSpeed, bibiTarget, bibiTired, pickThreat, reactionTicks } from "./bibi";
import { claimSeat, clampRail, dragPaddle, liftPaddle, pressPaddle, seatOf, stepPaddle, type Mode, type Seat } from "./controls";
import { freeTierAt, qualifyingPoints, ringX, serveSpeed, serveSpot, type Court } from "./court";
import { latestBreath } from "./breath";
import { ballAt, blankState, idleBibi, idlePaddle, pointAt } from "./shape";
import {
  SPIN_KEEP,
  contactOffset,
  flickOf,
  humanReturn,
  minVy,
  returnSine,
  returnSpin,
  returned,
  ringBounce,
  ringTime,
  speedCap,
  steer,
  sweptCapsule,
  wallBounce,
  wallTime,
} from "./physics";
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
export { bibiResting, bibiTired } from "./bibi";

/**
 * One cue as it happened, for the board's effects, sounds and haptics. The state keeps only the newest
 * cue and a count, so a frame that covers several ticks would lose all but the last; the step can hand
 * every one to a listener instead (see `beachPlayStep`). `ball` is the ball's index, or -1 for a cue of
 * the whole match. `x` and `y` are where it happened in court units: the paddle contact, the wall or ring
 * contact, or the point where the ball left along its end line. `seat` is the seat that hit the ball,
 * scored or won, and null otherwise. `flick` is set on a paddle return made with an active flick, and `vx`
 * is the ball's sideways speed after a paddle return.
 */
export type BeachEvent = {
  readonly cue: BeachCue;
  readonly ball: number;
  readonly x: number;
  readonly y: number;
  readonly seat: Seat | null;
  readonly flick: boolean;
  readonly vx: number;
};

/** This is the list the running step hands each cue to, and it is null while no one listens. Only `run` sets it. */
let heard: BeachEvent[] | null = null;

function emit(s: BeachPlayState, cue: BeachCue, ball = -1, x = 0, y = 0, seat: Seat | null = null, flick = false, vx = 0) {
  s.cue = cue;
  s.event++;
  if (heard) heard.push({ cue, ball, x, y, seat, flick, vx });
}

/**
 * Ball `index` back on its serve spot, waiting `wait` ticks and then moving toward `toward` at the
 * court's serve speed for the points played so far. `goals` and `point` carry the points this ball
 * has ended.
 */
function serve(s: BeachPlayState, index: number, toward: Seat, wait: number, goals: number, point: BallPoint | null): Ball {
  const court = courtOf(s),
    [x, y] = serveSpot(court, index),
    [rng, r] = nextRandom(s.rng),
    speed = serveSpeed(court, s.helper, s.points[0] + s.points[1]),
    vx = (r - 0.5) * speed * SERVE_SPREAD;
  s.rng = rng;
  return ballAt(x, y, vx, (toward === 0 ? 1 : -1) * Math.sqrt(speed * speed - vx * vx), wait, speed, goals, point);
}

export function createBeachPlay(
  level: Pick<ArcadeLevel, "id"> | LevelId | "endless",
  seed: number,
  helper = false,
  mode: Mode = "solo",
  strength: Strength = "gentle",
  opening: Seat = 0
): BeachPlayState {
  const s = blankState(typeof level === "string" ? level : level.id, seed, helper, mode, strength, opening);
  // The opening faceoff: Ball 1 drops in toward the opening seat, and Ball 2 drops in 0.60 s later
  // on the other lane, toward the other seat.
  for (let i = 0; i < courtOf(s).balls; i++) s.balls.push(serve(s, i, openingToward(s.opening, i), openingWait(i), 0, null));
  return s;
}

/** Bibi makes her own moves in a solo match, unless a script has taken her paddle. */
const thinking = (s: BeachPlayState) => isBibi(s, 1) && !s.bibi.scripted;

/** Her reaction delay for this match's strength and Helper setting, and for how tired she is. */
const delayOf = (s: BeachPlayState) => reactionTicks(s.strength, s.helper, bibiTired(s.bibi));

/**
 * Tick order step 1: the ball Bibi tracks, picked from the state at tick start. Resting, she tracks
 * none. Seeing a ball, or switching to another one, restarts her reaction delay.
 */
function pickBibiThreat(s: BeachPlayState) {
  if (!thinking(s)) return;
  const next = bibiResting(s.bibi) ? null : pickThreat(s.balls, s.strength, s.bibi.tracked, s.paddles[1].x);
  if (next === s.bibi.tracked) return;
  s.bibi.tracked = next;
  s.bibi.reaction = next === null ? 0 : delayOf(s);
}

/** Tick order step 2: her reaction delay counts down. She holds still on every tick it still runs. */
function countBibiReaction(s: BeachPlayState): boolean {
  if (!thinking(s) || s.bibi.reaction === 0) return false;
  s.bibi.reaction--;
  return true;
}

/**
 * Tick order step 3, for Bibi: where she heads and how fast, from the state at tick start. Resting,
 * she drifts to the middle. Holding still, she stays. With a ball to watch she heads for where it
 * will cross, shifted toward the open corner, and slows as she tires. With none she drifts back to
 * the middle, unless she is tired.
 */
function moveBibi(s: BeachPlayState, holding: boolean) {
  const b = s.bibi,
    x = s.paddles[1].x,
    top = bibiSpeed(s.strength, s.helper);
  let speed = 0;
  if (bibiResting(b)) {
    b.aim = MID_X;
    speed = BIBI_REST_SPEED * top;
  } else if (b.tracked !== null && !holding) {
    b.aim = bibiTarget(s.balls[b.tracked], s.paddles[0].x, s.strength);
    speed = bibiPace(b.returns) * top;
  } else if (b.tracked === null && !bibiTired(b)) {
    b.aim = MID_X;
    speed = BIBI_PATROL * top;
  } else b.aim = x;
  const step = speed * TICK;
  s.paddles[1] = idlePaddle(clampRail(x + Math.max(-step, Math.min(step, b.aim - x)), paddleWidth(s, 1)));
}

/** Tick order step 3: human paddles follow their fingers; Bibi moves herself, or goes where a script puts her. */
function movePaddles(s: BeachPlayState, holding: boolean) {
  // Bibi reads the child's paddle where it stood at the tick's start.
  if (thinking(s)) moveBibi(s, holding);
  else if (isBibi(s, 1)) s.paddles[1] = idlePaddle(clampRail(s.bibi.aim, paddleWidth(s, 1)));
  else s.paddles[1] = stepPaddle(s.paddles[1]);
  s.paddles[0] = stepPaddle(s.paddles[0]);
}

/** A leg of a ball's move ends on no contact, on a side wall, or on the float ring. */
export const NO_CONTACT = 0;
export const WALL_CONTACT = 1;
export const RING_CONTACT = 2;
/** One straight piece of a ball's move within a tick, and the contact it ends on. */
export type Leg = { x0: number; y0: number; x1: number; y1: number; vx: number; vy: number; time: number; contact: number };
/** The float ring this tick: its centre x at the tick's start and its sideways speed, or null on a court with no ring. */
type Ring = { x: number; vx: number } | null;

/** Where the float ring is over this tick. The tide moves it in a straight line within one tick. */
function ringNow(s: BeachPlayState, court: Court): Ring {
  if (!court.pool) return null;
  const x0 = ringX(court, s.tideClock),
    x1 = ringX(court, s.tideClock + 1);
  return { x: x0, vx: (x1 - x0) / TICK };
}

/**
 * Tick order step 4: the ball's move over `time` seconds, starting `at` seconds into the tick,
 * split at every side-wall and float-ring contact. A wall sends the ball inward at 24 u/s or more
 * and the ring sends it away, and the two are far apart, so a few legs always cover a tick.
 */
function travel(b: Ball, at: number, time: number, ring: Ring, helper: boolean): { legs: Leg[]; ball: Ball } {
  let { x, y, vx, vy } = b,
    left = time,
    used = at;
  const legs: Leg[] = [];
  for (let k = 0; k < 6 && left > 0; k++) {
    const x1 = x + vx * left,
      y1 = y + vy * left,
      wall = wallTime(x, x1),
      tw = wall === null ? null : wall * left,
      tr = ring === null ? null : ringTime(x, y, vx, vy, left, ring.x + ring.vx * used, ring.vx);
    if (tw === null && tr === null) {
      legs.push({ x0: x, y0: y, x1, y1, vx, vy, time: left, contact: NO_CONTACT });
      x = x1;
      y = y1;
      left = 0;
      break;
    }
    if (tr === null || (tw !== null && tw <= tr)) {
      const side: -1 | 1 = x1 < x ? -1 : 1,
        cy = y + vy * tw!,
        after = wallBounce(side, vx, vy, b.serve, helper);
      legs.push({ x0: x, y0: y, x1: x + vx * tw!, y1: cy, vx, vy, time: tw!, contact: WALL_CONTACT });
      x = after.x;
      y = cy;
      vx = after.vx;
      vy = after.vy;
      left -= tw!;
      used += tw!;
      continue;
    }
    const px = x + vx * tr,
      py = y + vy * tr,
      after = ringBounce(px, py, vx, vy, ring!.x + ring!.vx * (used + tr), ring!.vx, b.serve, helper);
    legs.push({ x0: x, y0: y, x1: px, y1: py, vx, vy, time: tr, contact: RING_CONTACT });
    x = after.x;
    y = after.y;
    vx = after.vx;
    vy = after.vy;
    left -= tr;
    used += tr;
  }
  return { legs, ball: { ...b, x, y, vx, vy } };
}

/**
 * Tick order step 4, before the ball travels: the wind and the ball's spin turn it for one tick,
 * keeping its speed, and the spin fades. The sea breeze turns over on each ball's own phase; World
 * 5's gusts reverse every ball together. The wind runs on the play clock, so it freezes with a pause.
 */
function steered(b: Ball, index: number, court: Court, now: number, helper: boolean): Ball {
  if (court.wind === 0 && b.spin === 0) return b;
  const wind = court.wind * (court.gust ? Math.sin(now * GUST_RATE) : Math.sin(now * BREEZE_RATE + index)),
    v = steer(b.vx, b.vy, wind + b.spin, helper);
  return { ...b, vx: v.vx, vy: v.vy, spin: b.spin * SPIN_KEEP };
}

/** This raises the cue a leg's contact makes, if any, where the ball touched. */
function contactCue(s: BeachPlayState, leg: Leg, index: number) {
  if (leg.contact === WALL_CONTACT) emit(s, "wall", index, leg.x1, leg.y1);
  else if (leg.contact === RING_CONTACT) emit(s, "ring", index, leg.x1, leg.y1);
}

/**
 * Tick order step 5: the first paddle touch along the ball's legs, against the paddle each leg is
 * moving toward, at its tick-end position. A touch sends the ball back with the spin of its return
 * and it travels on for the rest of the tick; contacts after the touch point on the old path never
 * happened.
 */
function touch(s: BeachPlayState, index: number, b: Ball, legs: Leg[], moved: Ball, ring: Ring, court: Court): { ball: Ball; leg: number } {
  let at = 0;
  for (let k = 0; k < legs.length; k++) {
    const leg = legs[k],
      seat: Seat = leg.vy > 0 ? 0 : 1,
      paddle = s.paddles[seat],
      width = paddleWidth(s, seat),
      // A resting Bibi's dimmed paddle lets every ball through.
      t = seat === 1 && thinking(s) && bibiResting(s.bibi) ? null : sweptCapsule(leg.x0, leg.y0, leg.x1, leg.y1, paddle.x, seat, width);
    if (t === null) {
      contactCue(s, leg, index);
      at += leg.time;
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
    const after = travel({ ...b, x, y, vx: v.vx, vy: v.vy, spin: returnSpin(sine, court.spin), rally: b.rally + 1 }, at + leg.time * t, left, ring, s.helper);
    s.hits++;
    if (bibi && thinking(s)) bibiReturned(s);
    s.ballRally = Math.max(s.ballRally, after.ball.rally);
    s.score = Math.min(MAX_SCORE, s.score + HIT_POINTS);
    emit(s, "paddle", index, x, y, seat, !bibi && flickOf(paddle.pvx) !== 0, v.vx);
    for (const l of after.legs) contactCue(s, l, index);
    return { ball: after.ball, leg: k };
  }
  return { ball: moved, leg: legs.length };
}

/** Bibi has returned a ball. Her 8th return since the last point starts her rest, and she lets her ball go. */
function bibiReturned(s: BeachPlayState) {
  s.bibi.returns++;
  if (!bibiResting(s.bibi)) return;
  s.bibi.tracked = null;
  s.bibi.reaction = 0;
}

/**
 * A side-wall or float-ring bounce of the ball Bibi tracks, before any paddle touch this tick,
 * restarts her reaction delay. Another ball's bounce never disturbs her.
 */
function bounced(s: BeachPlayState, index: number, legs: Leg[], touched: number) {
  if (!thinking(s) || s.bibi.tracked !== index) return;
  for (let k = 0; k < touched; k++) if (legs[k].contact !== NO_CONTACT) s.bibi.reaction = delayOf(s);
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
  // Any point ends Bibi's run of returns, and with it her rest: she lasts at most one point resting.
  s.bibi.returns = 0;
  if (scorer === 0 || s.mode === "together") s.score = Math.min(MAX_SCORE, s.score + GOAL_POINTS);
  const point = pointAt(scorer, Math.max(WALL_LO, Math.min(WALL_HI, b.x)));
  emit(s, "point", i, point.x, scorer === 0 ? 0 : H, scorer);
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
  // A won match has no next serve, so nothing waits for a tier change any more.
  s.pendingTier = null;
  for (const b of s.balls) b.held = false;
  s.paddles = [liftPaddle(s.paddles[0]), liftPaddle(s.paddles[1])];
  emit(s, winCue(s, winner), -1, 0, 0, winner);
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
 * Free Play's new tier, on a tick that ends with no live ball. Every ball is still waiting to be
 * served, so each keeps its clock, its point and the way it is served, and only moves to the new
 * court's serve spot and speed. A second ball joins with its drop-in ring 0.60 s after the ring of
 * the ball that has just scored, served the other way as at the opening. The tide's clock has never
 * run before the moving tide's tier, so the ring starts gliding from x = 180.
 */
function applyTier(s: BeachPlayState, tier: number) {
  s.tier = tier;
  s.pendingTier = null;
  const court = courtOf(s),
    speed = serveSpeed(court, s.helper);
  s.balls = s.balls.map((b, i) => {
    const [x, y] = serveSpot(court, i),
      scale = speed / b.serve;
    return { ...b, x, y, vx: b.vx * scale, vy: b.vy * scale, serve: speed };
  });
  for (let i = s.balls.length; i < court.balls; i++) s.balls.push(serve(s, i, s.balls[0].vy > 0 ? 1 : 0, JOIN_TICKS, 0, null));
}

/**
 * Free Play's ladder, after the goals. A tier the points have reached applies on the first tick that
 * ends with no live ball, and is pending until then. While it is pending, a ball that has scored is
 * held when its drop-in ring would start, so two balls can never take turns and put the change off.
 * Once the tier applies, the ball that has just scored keeps its whole breath, and the held ball is
 * let go so that its ring starts 0.60 s ahead of the other one's.
 */
function stepLadder(s: BeachPlayState) {
  if (s.phase !== "play" || s.level !== "endless") return;
  const reached = freeTierAt(qualifyingPoints(s.mode, s.points));
  if (reached > s.tier) {
    if (s.balls.some(live)) s.pendingTier = reached;
    else applyTier(s, reached);
  }
  for (const b of s.balls) {
    if (s.pendingTier !== null) b.held = b.point !== null && b.wait === SERVE_WAIT_TICKS;
    else if (b.held) b.held = s.balls.some((other) => other.wait > SERVE_WAIT_TICKS + STAGGER_TICKS);
  }
}

/**
 * After the goals, the Match point ribbon starts when the latest point's breath reaches 0.90 s and
 * a side is at match point. A newer point always takes over, so its own score pop plays first.
 */
function ribbon(s: BeachPlayState) {
  if (s.phase !== "play") return;
  const latest = latestBreath(s.balls);
  if (latest !== null && s.balls[latest].wait === BREATH_TICKS - RIBBON_TICKS && matchPoint(s.points, courtOf(s).target)) emit(s, "match", latest);
}

function playTick(s: BeachPlayState, court: Court) {
  const now = s.tick * TICK,
    ring = ringNow(s, court);
  s.tick++;
  pickBibiThreat(s);
  movePaddles(s, countBibiReaction(s));
  for (let i = 0; i < s.balls.length; i++) {
    const b = s.balls[i];
    if (!live(b)) {
      // The ball's breath or drop-in counts down; once it ends the ball is served and moves next tick.
      // A ball held for a tier change stands still on its clock.
      if (!b.held) s.balls[i] = { ...b, wait: b.wait - 1, point: b.wait === 1 ? null : b.point };
      continue;
    }
    const turned = steered(b, i, court, now, s.helper),
      path = travel(turned, 0, TICK, ring, s.helper),
      hit = touch(s, i, turned, path.legs, path.ball, ring, court);
    bounced(s, i, path.legs, hit.leg);
    s.balls[i] = hit.ball;
  }
  if (court.tide) s.tideClock++;
  for (let i = 0; i < s.balls.length; i++) goal(s, i);
  judge(s);
  stepLadder(s);
  ribbon(s);
}

/** One tick of time: the celebration, the 3, 2, 1 count, or play. */
function advance(s: BeachPlayState, court: Court) {
  if (s.phase === "celebrate") {
    if (--s.party === 0) settle(s);
    return;
  }
  if (s.hold === "count") {
    if (--s.count === 0) s.hold = "none";
    return;
  }
  playTick(s, court);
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
 * rails, every ball and its serve speed up or slow down by 0.84 within the new cap, each ball keeps
 * its least speed along the court, and `helped` stays set for the rest of the match. Bibi's paddle
 * stays 86 u.
 */
function setHelper(s: BeachPlayState, on: boolean): BeachPlayState {
  if (on === s.helper) return s;
  const next = copy(s),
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
    const was = Math.hypot(b.vx, b.vy),
      speed = b.serve * scale;
    // A waiting ball is served at its serve speed for the new setting; a moving one is scaled within the new cap.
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
      // A script takes Bibi's paddle for the rest of the match, and her own moves stop.
      if (s.mode !== "solo" || !Number.isFinite(input.x)) return s;
      return { ...s, bibi: { ...idleBibi(), aim: clampRail(input.x, paddleWidth(s, 1)), scripted: true } };
    default:
      return s;
  }
}

/**
 * One input. A tick plays `dt` more seconds; when `listen` is given, every cue those ticks raise is
 * added to it in order, so none is lost when one frame covers several ticks. Listening changes nothing
 * in the match.
 */
export function beachPlayStep(s: BeachPlayState, input: BeachPlayInput, dt: number, listen?: BeachEvent[]): BeachPlayState {
  if (!input || input.type !== "tick") return beachPlayReduce(s, input);
  // A step inside another one hears only its own cues, and the outer step's listener is put back after it.
  const outer = heard;
  heard = listen ?? null;
  try {
    return run(s, dt, null);
  } finally {
    heard = outer;
  }
}

/**
 * A tick input's step, with the balls moving under the given court's wind, spin and float ring. A
 * match always plays its own court, through `beachPlayStep`. The spec's swept-capsule fixtures also
 * play a float-ring court with no wind, which no level has, so they pass that court here; serves,
 * points and the result still come from the match's own court.
 */
export function beachPlayStepOn(s: BeachPlayState, dt: number, court: Court): BeachPlayState {
  return run(s, dt, court);
}

/** Plays `dt` more seconds on the given court, or on the match's own, which Free Play may change on any tick. */
function run(s: BeachPlayState, dt: number, given: Court | null): BeachPlayState {
  if (!running(s) || !Number.isFinite(dt) || dt <= 0) return s;
  const total = s.carry + Math.min(MAX_STEP_SECONDS, dt),
    // The remainder is kept with its sign, so no time is ever thrown away.
    ticks = Math.max(0, Math.floor(total * TICKS_PER_SECOND + TICK_SLACK)),
    next = copy(s);
  next.carry = total - ticks / TICKS_PER_SECOND;
  let court = given ?? courtOf(next),
    tier = next.tier;
  for (let i = 0; i < ticks && running(next); i++) {
    advance(next, court);
    if (given === null && next.tier !== tier) {
      court = courtOf(next);
      tier = next.tier;
    }
  }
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

/**
 * The speed the next serve goes at, from the points played so far and the Helper setting. The
 * difficulty table reads it at a match's start and at its last serve before match point.
 */
export function beachNextServe(s: Pick<BeachPlayState, "level" | "mode" | "tier" | "helper" | "points">) {
  return serveSpeed(courtOf(s), s.helper, s.points[0] + s.points[1]);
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
