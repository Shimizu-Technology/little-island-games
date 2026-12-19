/**
 * Plays the skilled bot's matches for the new Beach Ball and watches every ball (spec-beach-ball:
 * required target 6 under "Child-like test bot definition & required build-test targets"). Each level
 * is played on every strength, Helper off and on, across the same 40 seeds: 240 matches a level and
 * 13,440 in all.
 *
 * A match is clean when it is won with 3 stars, which means no point conceded, inside 180 s, with no
 * ball hit back and forth more than 36 times for one point, and with no ball stuck or pinned:
 *   - A ball is stuck when, while live, it stays within 40 u of one height for 1.5 s, or goes 6 s
 *     with no paddle touch and no point. The slowest ball climbs 92 u/s, so even one that turns
 *     around once leaves a 40 u band within about 1.3 s, and it crosses the whole court in under 5 s.
 *   - A ball is pinned when, while live, it stays within 1 u of a side wall's contact line for 0.25 s.
 * Both are judged on every 60 Hz frame of every match.
 */
import { MID_X, PADDLE_Y, TICKS_PER_SECOND, WALL_HI, WALL_LO } from "../../src/arcade/games/beach-ball/play/constants";
import { beachPlayReduce, beachPlayResult, beachPlayStep, createBeachPlay, type BeachPlayInput, type BeachPlayState, type Strength } from "../../src/arcade/games/beach-ball/play/engine";
import type { LevelId } from "../../src/arcade/types";
import { FRAME, SkilledBot } from "./beach-skilled-bot";

/** The sweep's own seeds: 1001, 8920, and so on to 309842. */
export const SEEDS: readonly number[] = Array.from({ length: 40 }, (_, k) => (1001 + k * 7919) >>> 0);
export const MATCH_SECONDS = 180;
export const RALLY_LIMIT = 36;
/** A live ball within this many u of one height for this long is stuck. */
export const STILL_BAND = 40;
export const STILL_SECONDS = 1.5;
/** So is a live ball that no paddle touches, and that ends no point, for this long. */
export const LOOSE_SECONDS = 6;
/** A live ball within this many u of a side wall's contact line for this long is pinned. */
export const WALL_BAND = 1;
export const WALL_SECONDS = 0.25;

/** Measures how long balls keep to one height, go untouched, and hug a wall, in seconds. */
export class BallWatch {
  still = 0;
  loose = 0;
  wall = 0;
  private readonly balls: { y: number; still: number; loose: number; wall: number; rally: number; goals: number }[] = [];

  see(s: BeachPlayState, seconds: number) {
    s.balls.forEach((b, i) => {
      const w = (this.balls[i] ??= { y: b.y, still: 0, loose: 0, wall: 0, rally: b.rally, goals: b.goals });
      const live = b.wait === 0;
      if (!live || Math.abs(b.y - w.y) > STILL_BAND) {
        w.y = b.y;
        w.still = 0;
      } else w.still += seconds;
      if (!live || b.rally !== w.rally || b.goals !== w.goals) {
        w.rally = b.rally;
        w.goals = b.goals;
        w.loose = 0;
      } else w.loose += seconds;
      w.wall = live && (b.x < WALL_LO + WALL_BAND || b.x > WALL_HI - WALL_BAND) ? w.wall + seconds : 0;
      this.still = Math.max(this.still, w.still);
      this.loose = Math.max(this.loose, w.loose);
      this.wall = Math.max(this.wall, w.wall);
    });
  }
}

/** Whoever plays the child's side: given the match, it answers with this frame's touches. */
export type Player = { act(s: BeachPlayState): BeachPlayInput[] };
export type Match = {
  level: LevelId;
  strength: Strength;
  helper: boolean;
  seed: number;
  won: boolean;
  stars: number;
  conceded: number;
  rally: number;
  seconds: number;
  timeout: boolean;
  still: number;
  loose: number;
  wall: number;
};

/** Plays one match. `tamper` may change the state after each frame, which is how a test plants a fault. */
export function playSkilled(
  level: LevelId,
  strength: Strength,
  helper: boolean,
  seed: number,
  options: { player?: (s: BeachPlayState) => Player; tamper?: (s: BeachPlayState) => BeachPlayState; seconds?: number } = {},
): Match {
  let s = createBeachPlay(level, seed, helper, "solo", strength);
  const player = options.player?.(s) ?? new SkilledBot(s),
    watch = new BallWatch(),
    limit = Math.round((options.seconds ?? MATCH_SECONDS) / FRAME);
  s = beachPlayReduce(s, { type: "down", id: 1, x: MID_X, y: PADDLE_Y[0] });
  for (let frame = 0; frame < limit && s.phase === "play"; frame++) {
    for (const input of player.act(s)) s = beachPlayReduce(s, input);
    s = beachPlayStep(s, { type: "tick" }, FRAME);
    if (options.tamper) s = options.tamper(s);
    watch.see(s, FRAME);
  }
  const timeout = s.phase === "play",
    seconds = s.tick / TICKS_PER_SECOND;
  // The celebration ends by itself, and only then is there a result.
  for (let i = 0; i < 2 && s.phase === "celebrate"; i++) s = beachPlayStep(s, { type: "tick" }, 1);
  const result = beachPlayResult(s);
  return {
    level,
    strength,
    helper,
    seed,
    won: result?.outcome === "cleared",
    stars: result?.stars ?? 0,
    conceded: s.points[1],
    rally: s.ballRally,
    seconds,
    timeout,
    still: watch.still,
    loose: watch.loose,
    wall: watch.wall,
  };
}

export const isStuck = (m: Match) => m.still >= STILL_SECONDS || m.loose >= LOOSE_SECONDS;
export const isPinned = (m: Match) => m.wall >= WALL_SECONDS;

/** Everything wrong with a match, in words, or null when it is clean. */
export function fault(m: Match): string | null {
  const found: string[] = [];
  if (m.timeout) found.push(`it was still going after ${m.seconds.toFixed(0)} s`);
  else if (!m.won) found.push("it was lost");
  if (m.conceded > 0) found.push(`it conceded ${m.conceded}`);
  if (m.stars !== 3) found.push(`it earned ${m.stars} stars`);
  if (m.rally > RALLY_LIMIT) found.push(`one ball was hit ${m.rally} times`);
  if (isStuck(m)) found.push(`a ball was stuck (${m.still.toFixed(2)} s at one height, ${m.loose.toFixed(2)} s untouched)`);
  if (isPinned(m)) found.push(`a ball was pinned to a wall for ${m.wall.toFixed(2)} s`);
  return found.length === 0 ? null : `${m.level} ${m.strength}, Helper ${m.helper ? "on" : "off"}, seed ${m.seed}: ${found.join("; ")}`;
}

/** Plays every match of one level: each strength, Helper off and on, on each seed. */
export function sweepLevel(level: LevelId, seeds: readonly number[] = sweepSeeds()): Match[] {
  const matches: Match[] = [];
  for (const strength of ["gentle", "steady", "zippy"] as const)
    for (const helper of [false, true]) for (const seed of seeds) matches.push(playSkilled(level, strength, helper, seed));
  return matches;
}

/**
 * The seeds this run plays: all 40, always, in CI. On a busy machine BEACH_SKILLED_SEEDS may ask for
 * only the first few, to check a change before CI plays the rest.
 */
export function sweepSeeds(env: Record<string, string | undefined> = process.env): readonly number[] {
  const few = Number(env.BEACH_SKILLED_SEEDS);
  return env.CI || !Number.isInteger(few) || few < 1 ? SEEDS : SEEDS.slice(0, few);
}
