/**
 * The new Beach Ball's state and inputs, shared by the rules and the validator.
 *
 * Later tickets add to this shape without changing what is here: BB1.03 (issue #271) adds the
 * world twists to the court, and BB1.04 (issue #272) adds Bibi's threat tracking, reaction delay
 * and tiring as new fields of `bibi`. Each ball keeps its own serve clock, so a point on one ball
 * never stops another ball's rally.
 */
import type { ArcadeResult, LevelId } from "../../../types";
import { BIBI_RETURN, BREATH_TICKS, HELPER_PADDLE_W, PADDLE_W, SERVE_WAIT_TICKS, STAGGER_TICKS } from "./constants";
import type { Mode, Paddle, Seat } from "./controls";
import { courtFor, type Court } from "./court";

/** Bibi's strength, the same three choices as today's family setup. */
export type Strength = "gentle" | "steady" | "zippy";
/**
 * play: the match runs. celebrate: the winning point has landed and the 1.60 s celebration runs,
 * with the result already fixed. cleared: a solo win or any two-player win. over: Bibi won.
 * stopped: Finish.
 */
export type BeachPhase = "play" | "celebrate" | "cleared" | "over" | "stopped";
/** The point a ball has just ended: the seat that won it, and where along the end line it left. */
export type BallPoint = { seat: Seat; x: number };
/**
 * One beach ball. `wait` is the ticks it still sits on its serve spot before moving: the opening
 * drop-in, or the point breath after `point`. `serve` is the speed it is served at, `rally` the
 * paddle hits since that serve, and `goals` the points this ball has ended.
 */
export type Ball = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  wait: number;
  serve: number;
  rally: number;
  goals: number;
  point: BallPoint | null;
};
/**
 * How play is held. none: it runs. paused: the Pause sheet is open and everything is frozen.
 * tap: back from a pause mid-rally, frozen until a tap. count: the 3, 2, 1 count before the
 * rally goes on.
 */
export type BeachHold = "none" | "paused" | "tap" | "count";
/** Bibi's paddle in a solo match. `aim` is where she is told to stand; BB1.04 adds her own choices. */
export type Bibi = { aim: number };
export type BeachCue = "ready" | "paddle" | "wall" | "point" | "match" | "clear" | "over" | "finish";
export type BeachPlayState = {
  version: 1;
  level: LevelId | "endless";
  seed: number;
  /** The serve picker's random state. */
  rng: number;
  mode: Mode;
  strength: Strength;
  helper: boolean;
  /** Helper was on at some point this match; it stays set. */
  helped: boolean;
  /** The seat the opening serve goes to. It is Seat 0 in a solo match; a two-player board alternates it. */
  opening: Seat;
  phase: BeachPhase;
  hold: BeachHold;
  /** These are the ticks left in the 3, 2, 1 count, and 0 unless play is counting down. */
  count: number;
  /** These are the ticks left in the celebration, and 0 unless the match is celebrating. */
  party: number;
  /** Seconds received but not yet simulated, always under one tick. */
  carry: number;
  /** Ticks of play so far. Pauses, the count and the celebration do not add to it. */
  tick: number;
  paddles: [Paddle, Paddle];
  bibi: Bibi;
  balls: Ball[];
  points: [number, number];
  /** Paddle hits this match, by either paddle. */
  hits: number;
  /** The longest rally of one ball, from its serve to its point. */
  ballRally: number;
  winner: Seat | null;
  score: number;
  cue: BeachCue;
  event: number;
};
/**
 * Touches carry a finger id and a court position in logical units. `bibi` places Bibi's paddle in a
 * solo match until BB1.04 gives her her own moves. `pause` and `resume` come from the Pause sheet,
 * and `helper` from its Helper switch.
 */
export type BeachPlayInput =
  | { type: "tick" }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "helper"; on: boolean }
  | { type: "down"; id: number; x: number; y: number }
  | { type: "move"; id: number; x: number; y: number }
  | { type: "up"; id: number }
  | { type: "bibi"; x: number }
  | { type: "finish" };
export type BeachPlayResult = ArcadeResult & { helped: boolean; winner: Seat | null };
/** The result fixed when the celebration starts, in the shape of the shared board's `onEnd`. */
export type BeachFixed = { result: BeachPlayResult; helped: boolean; winner: Seat | null };

export const KEYS = [
  "version", "level", "seed", "rng", "mode", "strength", "helper", "helped", "opening", "phase", "hold", "count", "party",
  "carry", "tick", "paddles", "bibi", "balls", "points", "hits", "ballRally", "winner", "score", "cue", "event",
];
export const BALL_KEYS = ["x", "y", "vx", "vy", "wait", "serve", "rally", "goals", "point"];
export const POINT_KEYS = ["seat", "x"];
export const PADDLE_KEYS = ["x", "pvx", "finger", "glide"];
export const FINGER_KEYS = ["id", "x"];
export const BIBI_KEYS = ["aim"];

/** The match is over and its result is final. The celebration is not terminal yet. */
export const terminal = (phase: BeachPhase) => phase !== "play" && phase !== "celebrate";
/** The match has been won: it is celebrating, or the celebration is over. */
export const won = (phase: BeachPhase) => phase === "celebrate" || phase === "cleared" || phase === "over";
/** The cue a won match ends on: a clear for a solo win or any two-player win, over when Bibi won. */
export const winCue = (s: Pick<BeachPlayState, "mode">, winner: Seat): "clear" | "over" => (s.mode === "together" || winner === 0 ? "clear" : "over");
/** How long ball `index` waits at the opening: Ball 2 drops in 0.60 s after Ball 1. */
export const openingWait = (index: number) => SERVE_WAIT_TICKS + index * STAGGER_TICKS;
/** The longest any ball on this court can wait, at the opening or in a point breath. */
export const longestWait = (balls: number) => Math.max(BREATH_TICKS, openingWait(balls - 1));
/** The seat ball `index` is served toward at the opening: Ball 2 goes the other way. */
export const openingToward = (opening: Seat, index: number): Seat => ((opening + index) % 2) as Seat;
/** A ball is live once it has left its serve spot; only a live ball can be hit or score. */
export const live = (b: Pick<Ball, "wait">) => b.wait === 0;
export const courtOf = (s: Pick<BeachPlayState, "level" | "mode">): Court => courtFor(s.level, s.mode);
/** Seat 1 is Bibi's in a solo match. */
export const isBibi = (s: Pick<BeachPlayState, "mode">, seat: Seat) => s.mode === "solo" && seat === 1;
/** Helper widens the human paddles: Seat 0 in a solo match, both seats in a two-player match. */
export function paddleWidth(s: Pick<BeachPlayState, "mode" | "helper">, seat: Seat) {
  "worklet";
  return s.helper && !(s.mode === "solo" && seat === 1) ? HELPER_PADDLE_W : PADDLE_W;
}
/** Bibi's return speed multiplier for her strength. */
export function bibiReturn(strength: Strength) {
  "worklet";
  return BIBI_RETURN[strength === "gentle" ? 0 : strength === "steady" ? 1 : 2];
}
/**
 * Match point: a side is one point from the target, or the score is tied at or past it (deuce).
 * Solo Free Play has no target and so no match point.
 */
export function matchPoint(points: readonly [number, number], target: number | null) {
  return target !== null && Math.max(points[0], points[1]) >= target - 1;
}
/** A side has won once it reaches the target and leads; a tie at the target plays on. */
export function wonBy(points: readonly [number, number], target: number | null): Seat | null {
  if (target === null || Math.max(points[0], points[1]) < target || points[0] === points[1]) return null;
  return points[0] > points[1] ? 0 : 1;
}
/** A finger id the rules keep: any whole or fractional number within ±1e9. */
export const fingerId = (id: unknown): id is number => typeof id === "number" && Number.isFinite(id) && Math.abs(id) <= 1e9;
