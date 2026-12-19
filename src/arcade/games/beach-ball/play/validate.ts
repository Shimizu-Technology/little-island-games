/**
 * Refuses any state a real match cannot reach. Each rule says what it protects, and the tests break
 * each one on its own (tests/beach-play-validate.test.ts).
 */
import { validLevelId } from "../../../types";
import { bibiResting, reactionTicks } from "./bibi";
import {
  BIBI_REST,
  BREATH_TICKS,
  COUNT_TICKS,
  GOAL_BOTTOM,
  GOAL_POINTS,
  GOAL_TOP,
  HIT_POINTS,
  JOIN_TICKS,
  LOCK,
  MAX_SCORE,
  MAX_SIN,
  MAX_TICKS,
  MID_X,
  PADDLE_W,
  PARTY_TICKS,
  PVX_MAX,
  RING_REACH,
  RING_Y,
  SERVE_SPREAD,
  SERVE_WAIT_TICKS,
  STAGGER_TICKS,
  TICK,
  TICK_SLACK,
  TICKS_PER_SECOND,
  WALL_HI,
  WALL_LO,
  WALL_SPEED_FLOOR,
  railMax,
  railMin,
} from "./constants";
import type { Paddle, Seat } from "./controls";
import { FREE_STEP, FREE_TIERS, freeTierAt, qualifyingPoints, ringX, serveSpeed, serveSpot, type Court } from "./court";
import { minVy, speedCap } from "./physics";
import { BALL_FIELDS, BIBI_FIELDS, FINGER_FIELDS, PADDLE_FIELDS, POINT_FIELDS, STATE_FIELDS } from "./shape";
import {
  courtOf,
  fingerId,
  isBibi,
  live,
  matchPoint,
  openingToward,
  openingWait,
  paddleWidth,
  winCue,
  won as wonPhase,
  wonBy,
  type Ball,
  type BeachPlayState,
} from "./state";

const EPS = 1e-6;
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const exact = (v: unknown, keys: readonly string[]): v is Record<string, unknown> => {
  if (!record(v)) return false;
  const own = Object.keys(v);
  return own.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(v, k));
};
const num = (v: unknown, lo = -Infinity, hi = Infinity): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const whole = (v: unknown, hi = MAX_SCORE): v is number => num(v, 0, hi) && Number.isInteger(v);

export function validState(v: unknown): v is BeachPlayState {
  if (!exact(v, STATE_FIELDS) || v.version !== 1) return false;
  // The level and the mode rebuild the court every other rule is checked against.
  if (!(v.level === "endless" || validLevelId(v.level))) return false;
  if (!(v.mode === "solo" || v.mode === "together")) return false;
  if (!(v.strength === "gentle" || v.strength === "steady" || v.strength === "zippy")) return false;
  if (!whole(v.seed, 0xffffffff) || !whole(v.rng, 0xffffffff)) return false;
  // Helper on means Helper was on this match.
  if (typeof v.helper !== "boolean" || typeof v.helped !== "boolean" || (v.helper && !v.helped)) return false;
  if (!(v.phase === "play" || v.phase === "celebrate" || v.phase === "cleared" || v.phase === "over" || v.phase === "stopped")) return false;
  if (!(v.hold === "none" || v.hold === "paused" || v.hold === "tap" || v.hold === "count")) return false;
  // A solo match always opens toward the child.
  if (!(v.opening === 0 || v.opening === 1) || (v.mode === "solo" && v.opening !== 0)) return false;
  if (!whole(v.count, COUNT_TICKS) || !whole(v.party, PARTY_TICKS)) return false;
  if (!whole(v.tick, MAX_TICKS) || !whole(v.hits) || !whole(v.ballRally) || !whole(v.score) || !whole(v.event)) return false;
  // Free Play has six tiers. The court is read from this one, so its number is checked first.
  if (!whole(v.tier, FREE_TIERS - 1)) return false;
  if (!whole(v.tideClock, MAX_TICKS)) return false;
  if (!Array.isArray(v.points) || v.points.length !== 2 || !v.points.every((n) => whole(n))) return false;
  if (!Array.isArray(v.paddles) || v.paddles.length !== 2 || !Array.isArray(v.balls)) return false;
  if (!exact(v.bibi, BIBI_FIELDS)) return false;
  const s = v as BeachPlayState;
  return validClock(s) && validHold(s) && validMatch(s) && validPaddles(s) && validBibi(s) && validBalls(s) && validLadder(s) && validHeld(s) && validTide(s);
}

/**
 * The tier follows the points (spec: "Quiet-moment tier transition"). A level has only its first
 * tier. Free Play plays the tier its points have reached, unless that one is pending: then it plays
 * the tier just below.
 */
function validLadder(s: BeachPlayState): boolean {
  if (s.level !== "endless") return s.tier === 0 && s.pendingTier === null;
  const points = qualifyingPoints(s.mode, s.points);
  if (wonPhase(s.phase)) {
    // A won match waits for no tier, and kept the one it had before its last tick, which scored one or two points.
    if (s.pendingTier !== null) return false;
    return s.tier === freeTierAt(points - 1) || (s.balls.length > 1 && s.tier === freeTierAt(points - 2));
  }
  if (s.pendingTier === null) return s.tier === freeTierAt(points);
  // A pending tier is the next one up, and its points are the ones that just reached it: another
  // point would end the last live ball, and the tier would apply.
  if (s.pendingTier !== s.tier + 1 || points !== s.pendingTier * FREE_STEP) return false;
  // It waits only for a live ball, and the ball that reached it waits in its breath.
  return s.balls.some(live) && s.balls.some((b) => b.point !== null);
}

/**
 * A ball is held only for a tier change, exactly where its drop-in ring would start. It is held
 * while the tier is pending, and then until its ring is 0.60 s ahead of the ball that has just scored.
 */
function validHeld(s: BeachPlayState): boolean {
  return s.balls.every((b, i) => {
    if (typeof b.held !== "boolean") return false;
    // While a tier is pending, no ball that has scored goes past its held moment.
    if (!b.held) return s.pendingTier === null || b.point === null || b.wait > SERVE_WAIT_TICKS;
    if (b.point === null || b.wait !== SERVE_WAIT_TICKS) return false;
    if (s.pendingTier !== null) return true;
    // Once the tier has applied, the other ball is in the first 0.40 s of its breath, on a tier two
    // balls stepped up to, and the points are the ones that reached the tier or at most one more.
    const other = s.balls[1 - i];
    return (
      !wonPhase(s.phase) &&
      s.tier > TWO_BALL_TIER &&
      other.point !== null &&
      other.wait > SERVE_WAIT_TICKS + STAGGER_TICKS &&
      qualifyingPoints(s.mode, s.points) <= s.tier * FREE_STEP + 1
    );
  });
}

/**
 * The tide's own clock runs only while the float ring moves. On a level the tide moves from the
 * first tick, so its clock is the play clock. In Free Play it starts at 0 when the last tier applies.
 */
function validTide(s: BeachPlayState): boolean {
  if (!courtOf(s).tide) return s.tideClock === 0;
  if (s.level !== "endless") return s.tideClock === s.tick;
  // The last tier applies on the tick a ball scores, so until that ball's breath is over the two clocks agree.
  if (s.tideClock < BREATH_TICKS) return s.balls.some((b) => b.point !== null && b.wait === BREATH_TICKS - s.tideClock);
  // It cannot have applied before its points could be scored.
  return s.tick - s.tideClock >= soonest(TWO_BALL_POINTS + (LAST_TIER_POINTS - TWO_BALL_POINTS) / 2);
}

/** The first Free Play tier with two balls, the points that reach it, and the points that reach the last tier. */
const TWO_BALL_TIER = 2;
const TWO_BALL_POINTS = TWO_BALL_TIER * FREE_STEP;
const LAST_TIER_POINTS = (FREE_TIERS - 1) * FREE_STEP;
/**
 * The first tick on which Ball 1 can have scored its `goals`th point: its opening drop-in, at least
 * one tick of play for each point, and a whole breath between two points. Ball 1 scores every point
 * before the second ball joins, and one of the two balls scores at least half of those after it.
 */
const soonest = (goals: number) => openingWait(0) + goals * (BREATH_TICKS + 1) - BREATH_TICKS;

/** Leftover time is under one tick and is only kept while the match or its celebration runs. */
function validClock(s: BeachPlayState): boolean {
  if (!num(s.carry, (-2 * TICK_SLACK) / TICKS_PER_SECOND, TICK) || s.carry >= TICK) return false;
  return s.carry === 0 || s.phase === "play" || s.phase === "celebrate";
}

/** The celebration and the pause holds each run only where they can. */
function validHold(s: BeachPlayState): boolean {
  // The celebration clock runs exactly while celebrating, and the count exactly while counting.
  if ((s.phase === "celebrate") !== (s.party > 0)) return false;
  if ((s.hold === "count") !== (s.count > 0)) return false;
  // Only a running match or its celebration can be paused, and nothing is held once the result is final.
  if (s.hold !== "none" && s.phase !== "play" && s.phase !== "celebrate") return false;
  // Coming back to a celebration finishes it, so only a live rally waits for a tap and counts down.
  if ((s.hold === "tap" || s.hold === "count") && (s.phase !== "play" || !s.balls.some(live))) return false;
  // A pause lets go of every finger, and none can take a paddle until play runs again.
  return s.hold === "none" || (s.paddles[0].finger === null && s.paddles[1].finger === null);
}

/** The score, the winner, the phase and the cue tell one story. */
function validMatch(s: BeachPlayState): boolean {
  const court = courtOf(s),
    won = wonBy(s.points, court.target),
    [p0, p1] = s.points;
  // A match that has been won celebrates and then ends, and only a won match celebrates or ends cleared or over.
  if (s.phase === "play" || s.phase === "stopped" ? won !== null || s.winner !== null : won === null || s.winner !== won) return false;
  if (s.phase === "cleared" && s.mode === "solo" && s.winner !== 0) return false;
  if (s.phase === "over" && (s.mode !== "solo" || s.winner !== 1)) return false;
  // The winning point stopped every ball on the tick it landed, so its ball's breath has not begun.
  if (wonPhase(s.phase) && !s.balls.some((b) => b.wait === BREATH_TICKS && b.point !== null && b.point.seat === s.winner)) return false;
  // Only Free Play has Finish.
  if (s.phase === "stopped" && s.level !== "endless") return false;
  // Every hit is worth 10 and every point the child (or either player in a two-player match) wins is worth 100.
  const goals = s.mode === "together" ? p0 + p1 : p0;
  if (s.score !== Math.min(MAX_SCORE, s.hits * HIT_POINTS + goals * GOAL_POINTS)) return false;
  if (!reachableScore(s.points, court.target, court.balls, won !== null)) return false;
  // One ball's rally is part of the match's hits.
  if (s.ballRally > s.hits) return false;
  // Every hit, wall, point and ending raised a cue; "ready" is the cue before any other.
  if ((s.event === 0) !== (s.cue === "ready")) return false;
  if (s.event < s.hits + p0 + p1 + (s.phase === "play" ? 0 : 1)) return false;
  const cue = s.cue;
  if (!(cue === "ready" || cue === "paddle" || cue === "wall" || cue === "ring" || cue === "point" || cue === "match" || cue === "clear" || cue === "over" || cue === "finish")) return false;
  // A paddle cue follows a hit and a point cue follows a point. Only a court with a float ring has a ring cue.
  if ((cue === "paddle" && s.hits === 0) || (cue === "point" && p0 + p1 === 0) || (cue === "ring" && !court.pool)) return false;
  // The Match point cue follows a point that left a side at match point.
  if (cue === "match" && (p0 + p1 === 0 || !matchPoint(s.points, court.target))) return false;
  // The ending's cue is the last one; a won match raises it when its celebration starts.
  const ending = wonPhase(s.phase) && s.winner !== null ? winCue(s, s.winner) : s.phase === "stopped" ? "finish" : null;
  if (ending !== null ? cue !== ending : cue === "clear" || cue === "over" || cue === "finish") return false;
  return true;
}

/**
 * Every score a match can reach, exactly. Every ball resolves before the match is judged, so a match
 * is won on the first tick a side reaches the target with the lead. One ball scores one point a tick:
 * no side ever passes the target, and the winner ends on it. Two balls can score on the same tick:
 * opposite goals can tie the match at or past the target, which then plays on, and both balls going
 * to one side can win by one point past the target, or by two from a tie.
 */
export function reachableScore(points: readonly [number, number], target: number | null, balls: number, finished: boolean): boolean {
  if (target === null) return true;
  const hi = Math.max(points[0], points[1]),
    lo = Math.min(points[0], points[1]);
  if (!finished) return hi < target || (balls > 1 && hi === lo);
  if (balls === 1) return hi === target;
  return lo < target ? hi <= target + 1 : hi - lo <= 2;
}

function validPaddle(s: BeachPlayState, seat: Seat, p: unknown): p is Paddle {
  if (!exact(p, PADDLE_FIELDS) || typeof p.glide !== "boolean") return false;
  const width = paddleWidth(s, seat);
  // A paddle stays on its rail, and its smoothed speed within 600 u/s.
  if (!num(p.x, railMin(width), railMax(width)) || !num(p.pvx, -PVX_MAX, PVX_MAX)) return false;
  if (p.finger === null) return p.pvx === 0 && !p.glide;
  if (!exact(p.finger, FINGER_FIELDS) || !fingerId(p.finger.id) || !num(p.finger.x, railMin(width), railMax(width))) return false;
  // A gliding paddle has no flick speed, and locks 1:1 once within 18 u of its finger.
  return !p.glide || (p.pvx === 0 && Math.abs((p.finger.x as number) - p.x) > LOCK);
}

/** Each seat has at most one finger, a finger owns at most one seat, and Bibi's seat has none. */
function validPaddles(s: BeachPlayState): boolean {
  if (!validPaddle(s, 0, s.paddles[0]) || !validPaddle(s, 1, s.paddles[1])) return false;
  const [a, b] = s.paddles;
  if (a.finger && b.finger && a.finger.id === b.finger.id) return false;
  // A match that has been won or stopped holds no fingers.
  if (s.phase !== "play" && (a.finger || b.finger)) return false;
  // Bibi heads for a spot on her own rail.
  if (!num(s.bibi.aim, railMin(PADDLE_W), railMax(PADDLE_W))) return false;
  return !isBibi(s, 1) || b.finger === null;
}

/** Bibi's own moves: what she watches, how long she holds still, and how many returns she has made. */
function validBibi(s: BeachPlayState): boolean {
  const b = s.bibi;
  if (typeof b.scripted !== "boolean") return false;
  // She makes at most 8 returns between points, since from her 8th she rests and returns nothing.
  if (!whole(b.returns, BIBI_REST)) return false;
  // Her hold is never longer than her longest reaction delay, with Helper on and tired.
  if (!whole(b.reaction, reactionTicks(s.strength, s.helped, true))) return false;
  if (!(b.tracked === null || (whole(b.tracked) && b.tracked < s.balls.length))) return false;
  // In a two-player match she is not there at all: she stands in the middle and does nothing.
  if (!isBibi(s, 1)) return b.aim === MID_X && !b.scripted && b.tracked === null && b.reaction === 0 && b.returns === 0;
  // Scripted, she makes no moves of her own and counts nothing.
  // A hold needs a watched ball (checked below), so watching nothing also rules out holding still.
  if (b.scripted && (b.tracked !== null || b.returns > 0)) return false;
  // She holds still only for a ball she is watching.
  if (b.reaction > 0 && b.tracked === null) return false;
  // Resting, she watches no ball.
  if (bibiResting(b) && b.tracked !== null) return false;
  // Every return she made since the last point is a hit on a ball still in its rally.
  return b.returns <= s.balls.reduce((n, ball) => n + ball.rally, 0);
}

function validBall(s: BeachPlayState, index: number, v: unknown): v is Ball {
  if (!exact(v, BALL_FIELDS)) return false;
  if (![v.x, v.y, v.vx, v.vy].every((n) => num(n))) return false;
  const court = courtOf(s);
  if (!whole(v.wait, JOIN_TICKS) || !whole(v.rally) || (v.rally as number) > s.ballRally || !whole(v.goals)) return false;
  if (!num(v.spin, -court.spin - EPS, court.spin + EPS)) return false;
  const b = v as Ball,
    speed = Math.hypot(b.vx, b.vy);
  // Every ball is served at the court's speed for this Helper setting and the points played when it was served.
  if (!servedFairly(s, court, b)) return false;
  if (b.vy === 0 || speed > speedCap(s.helper) + EPS) return false;
  // No ball ever overlaps the float ring: the napping turtle inside it is never touched.
  if (court.pool && Math.hypot(b.x - ringX(court, s.tideClock), b.y - RING_Y) < RING_REACH - EPS) return false;
  // A ball carries its last point only through that point's breath.
  if ((b.point !== null) !== (b.wait > 0 && b.goals > 0)) return false;
  if (b.point !== null && (!exact(b.point, POINT_FIELDS) || !(b.point.seat === 0 || b.point.seat === 1) || s.points[b.point.seat] < 1 || !num(b.point.x, WALL_LO, WALL_HI))) return false;
  if (b.wait > 0) {
    // A waiting ball sits on its own serve spot at its serve speed, with no hits and no spin yet.
    const [x, y] = serveSpot(court, index);
    if (b.x !== x || b.y !== y || b.rally !== 0 || b.spin !== 0 || Math.abs(speed - b.serve) > EPS) return false;
    if (Math.abs(b.vx) > (SERVE_SPREAD / 2) * b.serve + EPS) return false;
    if (joining(s, index, b)) return validJoin(s, b);
    // A breath lasts 1.80 s and serves toward the side that conceded. The opening drop-in serves
    // Ball 1 toward the opening seat and Ball 2, 0.60 s later, the other way.
    const toward = b.point !== null ? 1 - b.point.seat : openingToward(s.opening, index),
      longest = b.point !== null ? BREATH_TICKS : openingWait(index);
    return b.wait <= longest && (toward === 0 ? b.vy > 0 : b.vy < 0);
  }
  // A moving ball stays between the side walls and has not passed a goal line.
  if (!num(b.x, WALL_LO - EPS, WALL_HI + EPS) || !num(b.y, GOAL_TOP - EPS, GOAL_BOTTOM + EPS)) return false;
  // It never slows below 0.85 of its serve speed, never angles past 55.1°, and never stalls sideways.
  if (speed < WALL_SPEED_FLOOR * b.serve - EPS || Math.abs(b.vx) > MAX_SIN * speed + EPS) return false;
  return Math.abs(b.vy) >= minVy(s.helper) - EPS;
}

/** Free Play's second ball, before its first serve: it joined when the first two-ball tier applied. */
const joining = (s: BeachPlayState, index: number, b: Ball) => s.level === "endless" && index === 1 && b.wait > 0 && b.goals === 0;

/**
 * The joining ball drops in 0.60 s after the ball whose point brought it in, and is served the other
 * way. That first ball cannot score again before the second one is served.
 */
function validJoin(s: BeachPlayState, b: Ball): boolean {
  const first = s.balls[0];
  if (qualifyingPoints(s.mode, s.points) !== TWO_BALL_POINTS) return false;
  if (first.wait > 0) return b.wait === first.wait + STAGGER_TICKS && b.vy > 0 !== first.vy > 0;
  // In a solo match the child's own point brought it in, so it is served toward the child.
  return b.wait <= STAGGER_TICKS && (s.mode === "together" || b.vy > 0);
}

/**
 * A ball's serve speed is the court's for the points played when it was last served. Its opening
 * serve came before any point. A later serve came after this ball's own points and no later than
 * now, and on a one-ball court that is exactly the points played so far.
 */
function servedFairly(s: BeachPlayState, court: Court, b: Ball): boolean {
  const played = s.points[0] + s.points[1],
    first = court.balls === 1 ? played : b.goals,
    last = b.goals === 0 ? 0 : played;
  for (let n = b.goals === 0 ? 0 : first; n <= last; n++) if (Math.abs(b.serve - serveSpeed(court, s.helper, n)) <= EPS) return true;
  return false;
}

/** The court's balls, each one possible. Free Play's second ball joins on the tick its tier applies. */
function validBalls(s: BeachPlayState): boolean {
  if (s.balls.length !== courtOf(s).balls) return false;
  if (!s.balls.every((b, i) => validBall(s, i, b))) return false;
  // Every point was ended by exactly one ball.
  if (s.balls.reduce((n, b) => n + b.goals, 0) !== s.points[0] + s.points[1]) return false;
  // In Free Play only Ball 1 was in play for the points that led to two balls.
  if (s.level === "endless" && s.balls.length > 1 && s.balls[0].goals < TWO_BALL_POINTS) return false;
  return s.balls.every((b, i) => {
    if (s.level === "endless" && i === 1) {
      // Ball 2 joined no sooner than those points could be scored, and then had its own drop-in.
      return s.tick + b.wait >= soonest(TWO_BALL_POINTS) + JOIN_TICKS + b.goals * (BREATH_TICKS + 1);
    }
    // During the opening drop-in, the clock and the ball's wait add up to its whole opening wait.
    if (b.wait > 0 && b.point === null) return s.tick + b.wait === openingWait(i);
    // Each of this ball's points took at least a tick of play after its serve, then a whole breath.
    return s.tick + b.wait >= openingWait(i) + b.goals * (BREATH_TICKS + 1);
  });
}
