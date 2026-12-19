/**
 * The constructors that build each part of a new Beach Ball state. The rules build new matches,
 * balls and points through these, and the validator reads the exact set of fields each part must
 * have from what these return, so the two can never disagree about a field.
 */
import type { LevelId } from "../../../types";
import { MID_X } from "./constants";
import type { Finger, Mode, Paddle, Seat } from "./controls";
import type { Ball, BallPoint, BeachPlayState, Bibi, Strength } from "./state";

/** A paddle standing still at `x` with no finger on it. */
export function idlePaddle(x: number): Paddle {
  "worklet";
  return { x, pvx: 0, finger: null, glide: false };
}

/** The finger that owns a paddle, at `x` on the paddle's rail. */
export function fingerAt(id: number, x: number): Finger {
  "worklet";
  return { id, x };
}

/** The point a ball has just ended, won by `seat`, leaving along the end line at `x`. */
export function pointAt(seat: Seat, x: number): BallPoint {
  return { seat, x };
}

/** A ball at (x, y) moving at (vx, vy) with no spin, waiting `wait` ticks on its serve spot first, and not held. */
export function ballAt(x: number, y: number, vx: number, vy: number, wait: number, serve: number, goals: number, point: BallPoint | null): Ball {
  return { x, y, vx, vy, spin: 0, wait, serve, rally: 0, goals, point, held: false };
}

/** Bibi before the first tick: in the middle, watching no ball, with no returns yet. */
export function idleBibi(): Bibi {
  return { aim: MID_X, scripted: false, tracked: null, reaction: 0, returns: 0 };
}

/** A match before its first tick, with no balls yet. A solo match always opens toward the child. */
export function blankState(level: LevelId | "endless", seed: number, helper: boolean, mode: Mode, strength: Strength, opening: Seat): BeachPlayState {
  return {
    version: 1,
    level,
    seed: seed >>> 0,
    rng: seed >>> 0,
    mode,
    strength,
    tier: 0,
    pendingTier: null,
    helper,
    helped: helper,
    opening: mode === "solo" ? 0 : opening === 1 ? 1 : 0,
    phase: "play",
    hold: "none",
    count: 0,
    party: 0,
    carry: 0,
    tick: 0,
    tideClock: 0,
    paddles: [idlePaddle(MID_X), idlePaddle(MID_X)],
    bibi: idleBibi(),
    balls: [],
    points: [0, 0],
    hits: 0,
    ballRally: 0,
    winner: null,
    score: 0,
    cue: "ready",
    event: 0,
  };
}

/** The exact fields of each part of the state, read from the constructors above. */
const sample = blankState("w1-1", 0, false, "solo", "gentle", 0);
export const STATE_FIELDS: readonly string[] = Object.keys(sample);
export const BALL_FIELDS: readonly string[] = Object.keys(ballAt(0, 0, 0, 0, 0, 0, 0, null));
export const POINT_FIELDS: readonly string[] = Object.keys(pointAt(0, 0));
export const PADDLE_FIELDS: readonly string[] = Object.keys(idlePaddle(0));
export const FINGER_FIELDS: readonly string[] = Object.keys(fingerAt(0, 0));
export const BIBI_FIELDS: readonly string[] = Object.keys(sample.bibi);
