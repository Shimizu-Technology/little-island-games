/**
 * The new Beach Ball's state and inputs, shared by the rules and the validator.
 *
 * Later tickets add to this shape without changing what is here: BB1.02 (issue #270) adds the
 * point breath, Match point and the celebration as new phases and ball timers, BB1.03 (issue #271)
 * adds the world twists to the court, and BB1.04 (issue #272) adds Bibi's threat tracking and
 * reaction delay as new fields of `bibi`.
 */
import type { ArcadeResult, LevelId } from "../../../types";
import { BIBI_RETURN, HELPER_PADDLE_W, PADDLE_W, TICKS_PER_SECOND } from "./constants";
import type { Mode, Paddle, Seat } from "./controls";
import { courtFor, type Court } from "./court";

/** Bibi's strength, the same three choices as today's family setup. */
export type Strength = "gentle" | "steady" | "zippy";
/** play: the match runs. cleared: a solo win or any two-player win. over: Bibi won. stopped: Finish. */
export type BeachPhase = "play" | "cleared" | "over" | "stopped";
/**
 * One beach ball. `wait` is the ticks it still sits on the serve spot before moving, `serve` the
 * speed it was served at, and `rally` the paddle hits since that serve.
 */
export type Ball = { x: number; y: number; vx: number; vy: number; wait: number; serve: number; rally: number };
/** Bibi's paddle in a solo match. `aim` is where she is told to stand; BB1.04 adds her own choices. */
export type Bibi = { aim: number };
export type BeachCue = "ready" | "paddle" | "wall" | "point" | "clear" | "over" | "finish";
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
  phase: BeachPhase;
  /** Seconds received but not yet simulated, always under one tick. */
  carry: number;
  /** Ticks of play so far. */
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
 * solo match until BB1.04 gives her her own moves.
 */
export type BeachPlayInput =
  | { type: "tick" }
  | { type: "down"; id: number; x: number; y: number }
  | { type: "move"; id: number; x: number; y: number }
  | { type: "up"; id: number }
  | { type: "bibi"; x: number }
  | { type: "finish" };
export type BeachPlayResult = ArcadeResult & { helped: boolean; winner: Seat | null };

export const KEYS = [
  "version", "level", "seed", "rng", "mode", "strength", "helper", "helped", "phase", "carry", "tick", "paddles", "bibi",
  "balls", "points", "hits", "ballRally", "winner", "score", "cue", "event",
];
export const BALL_KEYS = ["x", "y", "vx", "vy", "wait", "serve", "rally"];
export const PADDLE_KEYS = ["x", "pvx", "finger", "glide"];
export const FINGER_KEYS = ["id", "x"];
export const BIBI_KEYS = ["aim"];

export const terminal = (phase: BeachPhase) => phase !== "play";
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
/** A side has won once it reaches the target and leads; a tie at the target plays on. */
export function wonBy(points: readonly [number, number], target: number | null): Seat | null {
  if (target === null || Math.max(points[0], points[1]) < target || points[0] === points[1]) return null;
  return points[0] > points[1] ? 0 : 1;
}
/** A finger id the rules keep: any whole or fractional number within ±1e9. */
export const fingerId = (id: unknown): id is number => typeof id === "number" && Number.isFinite(id) && Math.abs(id) <= 1e9;
export const seconds = (ticks: number) => ticks / TICKS_PER_SECOND;
