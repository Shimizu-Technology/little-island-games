/**
 * Refuses any state a real match cannot reach. Each rule says what it protects, and the tests break
 * each one on its own (tests/beach-play-validate.test.ts).
 */
import { validLevelId } from "../../../types";
import {
  GOAL_BOTTOM,
  GOAL_POINTS,
  GOAL_TOP,
  HIT_POINTS,
  LOCK,
  MAX_SCORE,
  MAX_SIN,
  MAX_TICKS,
  MID_X,
  MID_Y,
  PADDLE_W,
  PVX_MAX,
  SERVE_SPREAD,
  SERVE_WAIT_TICKS,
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
import { serveSpeed } from "./court";
import { minVy, speedCap } from "./physics";
import {
  BALL_KEYS,
  BIBI_KEYS,
  courtOf,
  FINGER_KEYS,
  fingerId,
  isBibi,
  KEYS,
  PADDLE_KEYS,
  paddleWidth,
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
  if (!exact(v, KEYS) || v.version !== 1) return false;
  // The level and the mode rebuild the court every other rule is checked against.
  if (!(v.level === "endless" || validLevelId(v.level))) return false;
  if (!(v.mode === "solo" || v.mode === "together")) return false;
  if (!(v.strength === "gentle" || v.strength === "steady" || v.strength === "zippy")) return false;
  if (!whole(v.seed, 0xffffffff) || !whole(v.rng, 0xffffffff)) return false;
  // Helper on means Helper was on this match.
  if (typeof v.helper !== "boolean" || typeof v.helped !== "boolean" || (v.helper && !v.helped)) return false;
  if (!(v.phase === "play" || v.phase === "cleared" || v.phase === "over" || v.phase === "stopped")) return false;
  if (!whole(v.tick, MAX_TICKS) || !whole(v.hits) || !whole(v.ballRally) || !whole(v.score) || !whole(v.event)) return false;
  if (!Array.isArray(v.points) || v.points.length !== 2 || !v.points.every((n) => whole(n))) return false;
  if (!Array.isArray(v.paddles) || v.paddles.length !== 2 || !Array.isArray(v.balls)) return false;
  if (!exact(v.bibi, BIBI_KEYS)) return false;
  const s = v as BeachPlayState;
  return validClock(s) && validMatch(s) && validPaddles(s) && validBalls(s);
}

/** Leftover time is under one tick and is only kept while the match runs. */
function validClock(s: BeachPlayState): boolean {
  if (!num(s.carry, (-2 * TICK_SLACK) / TICKS_PER_SECOND, TICK) || s.carry >= TICK) return false;
  return s.carry === 0 || s.phase === "play";
}

/** The score, the winner, the phase and the cue tell one story. */
function validMatch(s: BeachPlayState): boolean {
  const court = courtOf(s),
    won = wonBy(s.points, court.target),
    [p0, p1] = s.points;
  // A match that has been won has ended, and only a won match ends cleared or over.
  if (s.phase === "play" || s.phase === "stopped" ? won !== null || s.winner !== null : won === null || s.winner !== won) return false;
  if (s.phase === "cleared" && s.mode === "solo" && s.winner !== 0) return false;
  if (s.phase === "over" && (s.mode !== "solo" || s.winner !== 1)) return false;
  // Only Free Play has Finish.
  if (s.phase === "stopped" && s.level !== "endless") return false;
  // Every hit is worth 10 and every point the child (or either player in a two-player match) wins is worth 100.
  const goals = s.mode === "together" ? p0 + p1 : p0;
  if (s.score !== Math.min(MAX_SCORE, s.hits * HIT_POINTS + goals * GOAL_POINTS)) return false;
  // A finished match stops at the first tick that settles it. With one ball the winner then has at most
  // the target, or one more than the loser after a tie at the target; each extra ball in play can add
  // one more point on that same tick.
  if (court.target !== null && Math.max(p0, p1) > Math.max(court.target, Math.min(p0, p1) + 1) + court.balls - 1) return false;
  // One ball's rally is part of the match's hits.
  if (s.ballRally > s.hits) return false;
  // Every hit, wall, point and ending raised a cue; "ready" is the cue before any other.
  if ((s.event === 0) !== (s.cue === "ready")) return false;
  if (s.event < s.hits + p0 + p1 + (s.phase === "play" ? 0 : 1)) return false;
  const cue = s.cue;
  if (!(cue === "ready" || cue === "paddle" || cue === "wall" || cue === "point" || cue === "clear" || cue === "over" || cue === "finish")) return false;
  // A paddle cue follows a hit and a point cue follows a point.
  if ((cue === "paddle" && s.hits === 0) || (cue === "point" && p0 + p1 === 0)) return false;
  // The ending's cue is the last one.
  const ending = s.phase === "cleared" ? "clear" : s.phase === "over" ? "over" : s.phase === "stopped" ? "finish" : null;
  if (ending !== null ? cue !== ending : cue === "clear" || cue === "over" || cue === "finish") return false;
  return true;
}

function validPaddle(s: BeachPlayState, seat: Seat, p: unknown): p is Paddle {
  if (!exact(p, PADDLE_KEYS) || typeof p.glide !== "boolean") return false;
  const width = paddleWidth(s, seat);
  // A paddle stays on its rail, and its smoothed speed within 600 u/s.
  if (!num(p.x, railMin(width), railMax(width)) || !num(p.pvx, -PVX_MAX, PVX_MAX)) return false;
  if (p.finger === null) return p.pvx === 0 && !p.glide;
  if (!exact(p.finger, FINGER_KEYS) || !fingerId(p.finger.id) || !num(p.finger.x, railMin(width), railMax(width))) return false;
  // A gliding paddle has no flick speed, and locks 1:1 once within 18 u of its finger.
  return !p.glide || (p.pvx === 0 && Math.abs((p.finger.x as number) - p.x) > LOCK);
}

/** Each seat has at most one finger, a finger owns at most one seat, and Bibi's seat has none. */
function validPaddles(s: BeachPlayState): boolean {
  if (!validPaddle(s, 0, s.paddles[0]) || !validPaddle(s, 1, s.paddles[1])) return false;
  const [a, b] = s.paddles;
  if (a.finger && b.finger && a.finger.id === b.finger.id) return false;
  // A match that has ended holds no fingers.
  if (s.phase !== "play" && (a.finger || b.finger)) return false;
  // Bibi stands on her own rail, and in a two-player match she is not there at all.
  if (!num(s.bibi.aim, railMin(PADDLE_W), railMax(PADDLE_W))) return false;
  if (isBibi(s, 1)) return b.finger === null;
  return s.bibi.aim === MID_X;
}

function validBall(s: BeachPlayState, v: unknown): v is Ball {
  if (!exact(v, BALL_KEYS)) return false;
  if (![v.x, v.y, v.vx, v.vy].every((n) => num(n))) return false;
  if (!whole(v.wait, SERVE_WAIT_TICKS) || !whole(v.rally) || (v.rally as number) > s.ballRally) return false;
  const b = v as Ball,
    speed = Math.hypot(b.vx, b.vy);
  // Every ball is served at the court's speed for this Helper setting.
  if (Math.abs(b.serve - serveSpeed(courtOf(s), s.helper)) > EPS) return false;
  if (b.vy === 0 || speed > speedCap(s.helper) + EPS) return false;
  if (b.wait > 0) {
    // A waiting ball sits on the serve spot at its serve speed, with no hits yet.
    if (b.x !== MID_X || b.y !== MID_Y || b.rally !== 0 || Math.abs(speed - b.serve) > EPS) return false;
    return Math.abs(b.vx) <= (SERVE_SPREAD / 2) * b.serve + EPS;
  }
  // A moving ball stays between the side walls and has not passed a goal line.
  if (!num(b.x, WALL_LO - EPS, WALL_HI + EPS) || !num(b.y, GOAL_TOP - EPS, GOAL_BOTTOM + EPS)) return false;
  // It never slows below 0.85 of its serve speed, never angles past 55.1°, and never stalls sideways.
  if (speed < WALL_SPEED_FLOOR * b.serve - EPS || Math.abs(b.vx) > MAX_SIN * speed + EPS) return false;
  return Math.abs(b.vy) >= minVy(s.helper) - EPS;
}

/** The court's balls, each one possible. */
function validBalls(s: BeachPlayState): boolean {
  if (s.balls.length !== courtOf(s).balls) return false;
  if (!s.balls.every((b) => validBall(s, b))) return false;
  // Every point, and the serve of every ball now moving, followed a whole serve wait.
  const served = s.points[0] + s.points[1];
  return s.balls.every((b) => s.tick >= served * SERVE_WAIT_TICKS + (b.wait > 0 ? SERVE_WAIT_TICKS - b.wait : SERVE_WAIT_TICKS));
}
