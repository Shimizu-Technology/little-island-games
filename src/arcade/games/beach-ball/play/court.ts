/**
 * What a match on this court asks for: its point target, its serve speed and how many balls are in
 * play. This first slice keeps one ball on every court and serves at the spec's level speeds with no
 * ramp; BB1.03 (issue #271) brings the full level table with wind, spin, the float ring and two balls.
 */
import { levelNumber, worldOf, type LevelId } from "../../../types";
import { HELPER_SPEED } from "./constants";
import type { Mode } from "./controls";

export type Court = {
  /** The points a side needs, leading, to win; null for a solo Free Play, which runs until Finish. */
  target: number | null;
  /** The serve speed in u/s with Helper off. */
  serve: number;
  /** How many points each point is worth on the scoreboard (Counting Coast counts by 2s or 5s). */
  countBy: 1 | 2 | 5;
  balls: 1;
};

/** Today's point targets, which the spec keeps: 5 points in Worlds 1 to 3, 7 in Worlds 4 to 6. */
export function courtFor(level: LevelId | "endless", mode: Mode): Court {
  if (level === "endless") return { target: mode === "together" ? 7 : null, serve: 240, countBy: 1, balls: 1 };
  const world = worldOf(level),
    index = levelNumber(level);
  if (world === "learn") return { target: 5, serve: 210 + (index - 1) * 3, countBy: index <= 4 ? 2 : 5, balls: 1 };
  const rank = Number(world[1]) - 1;
  return { target: rank >= 3 ? 7 : 5, serve: 240 + (rank * 8 + index - 1) * 2, countBy: 1, balls: 1 };
}

/** The speed a ball is served at, slower with Helper on. */
export const serveSpeed = (court: Court, helper: boolean) => court.serve * (helper ? HELPER_SPEED : 1);
