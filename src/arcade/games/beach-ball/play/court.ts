/**
 * The new Beach Ball's 56-level table and each world's twist (spec-beach-ball: "Worlds, monotonic
 * progression, today-vs-new table, and match durations", "Counting Coast (the learning world)" and
 * the Free Play ladder under "Two-player Islanders, match tally, and Free Play").
 *
 * Across the 48 arcade levels the serve speed, the serve at its peak, the wind and the edge spin rise
 * on every level with no drop at a world's first level, and they end on today's ceilings (334 u/s,
 * 28.0 u/s² of wind and 48.0 u/s² of spin). The number of balls and the point target never fall.
 * Wind and spin are worked out in tenths, so every value is exact, the ceilings included.
 */
import { levelNumber, worldOf, type LevelId } from "../../../types";
import { HELPER_SPEED, MID_X, SERVE_LANES, SERVE_SPOT, TICK, TIDE_RATE, TIDE_SWING } from "./constants";
import type { Mode } from "./controls";

export type Court = {
  /** The points a side needs, leading, to win; null for a solo Free Play, which runs until Finish. */
  target: number | null;
  /** The serve speed in u/s with Helper off, before any point is played. */
  serve: number;
  /** The share the serve speeds up by as the match goes on; it is reached at 1.4 × the target in points played. */
  ramp: number;
  /** How many points each point is worth on the scoreboard (Counting Coast counts by 2s or 5s). */
  countBy: 1 | 2 | 5;
  balls: 1 | 2;
  /** The float ring sits around the tide pool in the middle, so balls are served from the two lanes beside it. */
  pool: boolean;
  /** The wind's strongest sideways push in u/s², or 0 for a calm beach. */
  wind: number;
  /** The sideways push in u/s² that a full edge or flick return puts on the ball, or 0 for no spin. */
  spin: number;
  /** The wind comes in reversing gusts that push every ball the same way at once. */
  gust: boolean;
  /** The float ring glides from side to side with the tide. */
  tide: boolean;
};

/** A world's rank, from 0 for World 1 to 5 for World 6. Counting Coast counts as rank 0. */
const rankOf = (level: LevelId) => {
  const world = worldOf(level);
  return world === "learn" ? 0 : Number(world[1]) - 1;
};

/** The arcade court for this place in the chain, by its rank and its level number. */
function arcadeCourt(rank: number, index: number): Court {
  const step = rank * 8 + index - 1,
    wind = rank >= 1 ? (124 + (step - 8) * 4) / 10 : 0,
    spin = rank >= 3 ? (342 + (step - 24) * 6) / 10 : 0;
  return {
    target: rank >= 3 ? 7 : 5,
    serve: 240 + step * 2,
    ramp: 0.1 + rank * 0.015,
    countBy: 1,
    balls: rank >= 2 ? 2 : 1,
    pool: rank >= 1,
    wind,
    spin,
    gust: rank >= 4,
    tide: rank >= 5,
  };
}

/** Free Play steps through six tiers. Tier k plays the arcade level at round(k × 47 / 5) in the chain. */
export const FREE_TIERS = 6;
export const freeTierStep = (tier: number) => Math.round((tier * 47) / (FREE_TIERS - 1));

/** Free Play steps up one tier every four qualifying points. */
export const FREE_STEP = 4;
/**
 * The points that count toward Free Play's next tier: the child's own in a solo match, so conceding
 * to Bibi never makes it harder, and both players' points together in a two-player match.
 */
export const qualifyingPoints = (mode: Mode, points: readonly [number, number]) => (mode === "solo" ? points[0] : points[0] + points[1]);
/** The Free Play tier these qualifying points reach. */
export const freeTierAt = (qualifying: number) => Math.min(FREE_TIERS - 1, Math.floor(qualifying / FREE_STEP));

/**
 * The court a match plays on. A level has one tier, 0. Free Play's tier picks a level from the
 * arcade chain and plays it with no ramp, since stepping up a tier is what makes it harder.
 */
export function courtFor(level: LevelId | "endless", mode: Mode, tier = 0): Court {
  if (level === "endless") {
    const step = freeTierStep(Math.max(0, Math.min(FREE_TIERS - 1, tier)));
    return { ...arcadeCourt(Math.floor(step / 8), (step % 8) + 1), target: mode === "together" ? 7 : null, ramp: 0 };
  }
  const index = levelNumber(level);
  if (worldOf(level) === "learn")
    return { target: 5, serve: 210 + (index - 1) * 3, ramp: 0.1, countBy: index <= 4 ? 2 : 5, balls: 1, pool: false, wind: 0, spin: 0, gust: false, tide: false };
  return arcadeCourt(rankOf(level), index);
}

/**
 * The speed a ball is served at once `played` points have been played, slower with Helper on. The
 * serve speeds up by the court's ramp as the match goes on, and holds there from 1.4 × the target.
 */
export function serveSpeed(court: Court, helper: boolean, played = 0) {
  const share = court.target === null ? 0 : Math.min(1, played / (court.target * 1.4));
  return court.serve * (helper ? HELPER_SPEED : 1) * (1 + court.ramp * share);
}

/**
 * Where ball `index` is served from: the middle spot on an open one-ball court, otherwise its own
 * lane, so each ball keeps its lane for the whole match.
 */
export function serveSpot(court: Court, index: number): readonly [number, number] {
  "worklet";
  return court.balls === 1 && !court.pool ? SERVE_SPOT : SERVE_LANES[index];
}

/**
 * The float ring's centre x after `tideClock` ticks of moving tide. The ring stands in the middle
 * unless the tide moves it, and the tide's own clock starts at 0, so it always starts from x = 180.
 */
export function ringX(court: Pick<Court, "tide">, tideClock: number) {
  "worklet";
  return court.tide ? MID_X + Math.sin(tideClock * TICK * TIDE_RATE) * TIDE_SWING : MID_X;
}
