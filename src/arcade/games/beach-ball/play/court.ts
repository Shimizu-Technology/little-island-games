/**
 * What a match on this court asks for: its point target, its serve speed, how many balls are in play
 * and where they are served from. This stand-in serves at the spec's level speeds with no ramp, and
 * puts two balls on Worlds 3 to 6 and the tide pool's serve lanes on Worlds 2 to 6, so the serve
 * flow can be built and tested. BB1.03 (issue #271) replaces it with the full level table, which
 * adds wind, spin, the float ring itself and Free Play's second ball.
 */
import { levelNumber, worldOf, type LevelId } from "../../../types";
import { HELPER_SPEED, SERVE_LANES, SERVE_SPOT } from "./constants";
import type { Mode } from "./controls";

export type Court = {
  /** The points a side needs, leading, to win; null for a solo Free Play, which runs until Finish. */
  target: number | null;
  /** The serve speed in u/s with Helper off. */
  serve: number;
  /** How many points each point is worth on the scoreboard (Counting Coast counts by 2s or 5s). */
  countBy: 1 | 2 | 5;
  balls: 1 | 2;
  /** A tide pool sits in the middle of the court, so balls are served from the two lanes beside it. */
  pool: boolean;
};

/** Today's point targets, which the spec keeps: 5 points in Worlds 1 to 3, 7 in Worlds 4 to 6. */
export function courtFor(level: LevelId | "endless", mode: Mode): Court {
  if (level === "endless") return { target: mode === "together" ? 7 : null, serve: 240, countBy: 1, balls: 1, pool: false };
  const world = worldOf(level),
    index = levelNumber(level);
  if (world === "learn") return { target: 5, serve: 210 + (index - 1) * 3, countBy: index <= 4 ? 2 : 5, balls: 1, pool: false };
  const rank = Number(world[1]) - 1;
  return { target: rank >= 3 ? 7 : 5, serve: 240 + (rank * 8 + index - 1) * 2, countBy: 1, balls: rank >= 2 ? 2 : 1, pool: rank >= 1 };
}

/** The speed a ball is served at, slower with Helper on. */
export const serveSpeed = (court: Court, helper: boolean) => court.serve * (helper ? HELPER_SPEED : 1);

/**
 * Where ball `index` is served from: the middle spot on an open one-ball court, otherwise its own
 * lane, so each ball keeps its lane for the whole match.
 */
export function serveSpot(court: Court, index: number): readonly [number, number] {
  "worklet";
  return court.balls === 1 && !court.pool ? SERVE_SPOT : SERVE_LANES[index];
}
