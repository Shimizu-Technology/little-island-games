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
 *   - A ball is pinned when, while live and between the two paddles' lines, it stays within 1 u of a
 *     side wall's contact line for 0.25 s. A ball past a paddle's line is already a point and is gone
 *     in under half a second, so the wall it flies out along does not hold it.
 * Both are judged on every 60 Hz frame of every match.
 */
import { CAP_R, CAP_REACH, CONTACT_Y, GLIDE_SPEED, LOCK, MID_X, NEAR_TOUCH, PADDLE_Y, TICK, TICKS_PER_SECOND, WALL_HI, WALL_LO, railMax, railMin } from "../../src/arcade/games/beach-ball/play/constants";
import { clampRail } from "../../src/arcade/games/beach-ball/play/controls";
import { beachPlayReduce, beachPlayResult, beachPlayStep, courtOf, createBeachPlay, paddleWidth, type BeachPlayInput, type BeachPlayState, type Strength } from "../../src/arcade/games/beach-ball/play/engine";
import type { LevelId } from "../../src/arcade/types";
import { FRAME, SkilledBot } from "./beach-skilled-bot";

/**
 * This says whether a few matches may end with 2 stars because a double landing could not be saved.
 * The spec wants 3 stars every time, so it stays false until the family has answered whether an
 * unlucky pair of serves may be allowed. Nothing else turns the allowance on.
 */
export const DOUBLE_LANDINGS_ALLOWED: boolean = false;
/** With the allowance on, this many matches may miss for one level, strength and Helper setting. */
export const MISSES_PER_SETTING = 1;
/** With the allowance on, this many matches may miss in one test file that plays two-ball levels. */
export const MISSES_PER_FILE = 3;

/** The sweep's own seeds: 1001, 8920, and so on to 309842. */
export const SEEDS: readonly number[] = Array.from({ length: 40 }, (_, k) => (1001 + k * 7919) >>> 0);
export const MATCH_SECONDS = 180;
export const RALLY_LIMIT = 36;
/** A live ball within this many u of one height for this long is stuck. */
export const STILL_BAND = 40;
export const STILL_SECONDS = 1.5;
/** So is a live ball that no paddle touches, and that ends no point, for this long. */
export const LOOSE_SECONDS = 6;
/** A live ball between the paddles' lines and within this many u of a side wall's contact line for this long is pinned. */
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
      w.wall = live && b.y >= CONTACT_Y[1] && b.y <= CONTACT_Y[0] && (b.x < WALL_LO + WALL_BAND || b.x > WALL_HI - WALL_BAND) ? w.wall + seconds : 0;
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

/** Where one ball's centre is on each tick while it can still be met: its flight from the contact line to a paddle's cap depth. */
type Window = { tick: number; x: number; deep: number }[];

/** Flies ball `i` home on the real engine past a paddle parked out of its way, and notes where it could have been met. */
function flyHome(s: BeachPlayState, i: number): Window {
  const width = paddleWidth(s, 0);
  let longest: Window = [];
  for (const x of [railMin(width), railMax(width)]) {
    let q: BeachPlayState = { ...s, paddles: [{ x, pvx: 0, finger: null, glide: false }, s.paddles[1]] };
    const seen: Window = [],
      { rally, goals } = s.balls[i];
    for (let k = 0; k < TICKS_PER_SECOND; k++) {
      const was = q.balls[i];
      q = beachPlayStep(q, { type: "tick" }, TICK);
      const now = q.balls[i];
      // Past the middle line of the paddle a ball can no longer be met.
      if (now.rally !== rally || now.goals !== goals || was.y > PADDLE_Y[0]) break;
      // The ball may touch at any moment of the tick, so both of its ends count.
      for (const b of [was, now]) if (now.y >= CONTACT_Y[0]) seen.push({ tick: q.tick, x: b.x, deep: Math.min(CAP_REACH, Math.max(0, b.y - CONTACT_Y[0])) });
    }
    if (seen.length > longest.length) longest = seen;
  }
  return longest;
}

/**
 * The most u a hand can move the paddle in this many ticks. A lifted finger may land within 48 u, where
 * the paddle jumps to it at once, and land again four frames later; or it may land far off, and the
 * paddle glides at 1,080 u/s and snaps the last 18 u. Dragging at a child's 560 u/s is slower than both.
 */
const farthest = (ticks: number) => Math.max(GLIDE_SPEED * TICK * ticks + LOCK, NEAR_TOUCH * (1 + Math.floor((ticks * TICK) / (4 * FRAME))));

/**
 * How many u the best possible hand would fall short of meeting both balls of `s`, which are both on
 * their way home. It may stand wherever it likes when the first one lands, and it knows everything. Above
 * 0 the pair cannot be saved, and this is proof of it; at 0 or below a save is not ruled out.
 */
export function shortfall(s: BeachPlayState): number {
  const width = paddleWidth(s, 0),
    flat = width / 2 - CAP_R,
    [one, two] = [0, 1].map((i) =>
      flyHome(s, i).map(({ tick, x, deep }) => {
        // On this tick the paddle's middle may be this far from the ball, and it never leaves its rail.
        const span = flat + Math.sqrt(CAP_REACH * CAP_REACH - (CAP_REACH - deep) * (CAP_REACH - deep));
        return { tick, from: clampRail(x - span, width), to: clampRail(x + span, width) };
      }),
    );
  let least = Infinity;
  for (const a of one) for (const b of two) least = Math.min(least, Math.max(b.from - a.to, a.from - b.to, 0) - farthest(Math.abs(a.tick - b.tick)));
  return least;
}

/**
 * Plays a match again up to the first point Bibi scores, and says how far short the best hand would have
 * fallen as that ball came home together with the other one. It is -Infinity when the two did not come
 * home together, since one ball alone can always be met.
 */
export function landingShortfall(m: Pick<Match, "level" | "strength" | "helper" | "seed">, player?: (s: BeachPlayState) => Player): number {
  let s = createBeachPlay(m.level, m.seed, m.helper, "solo", m.strength),
    pair: BeachPlayState | null = null;
  const bot = player?.(s) ?? new SkilledBot(s);
  s = beachPlayReduce(s, { type: "down", id: 1, x: MID_X, y: PADDLE_Y[0] });
  for (let frame = 0; frame < MATCH_SECONDS / FRAME && s.phase === "play" && s.points[1] === 0; frame++) {
    // This keeps the last moment at which both balls were on their way home and neither had landed.
    if (s.balls.length === 2 && s.balls.every((b) => b.wait === 0 && b.vy > 0 && b.y < CONTACT_Y[0] - 3)) pair = s;
    for (const input of bot.act(s)) s = beachPlayReduce(s, input);
    s = beachPlayStep(s, { type: "tick" }, FRAME);
  }
  return s.points[1] === 0 || pair === null || s.tick - pair.tick > TICKS_PER_SECOND ? -Infinity : shortfall(pair);
}

/**
 * Everything wrong with some matches, in words. Every match must be clean. With the allowance on, a
 * two-ball match may instead end with 2 stars, but only by one point, only when that point was a double
 * landing no hand could save, and only once for each level, strength and Helper setting. A one-ball match
 * must always be clean.
 */
export function verdict(matches: readonly Match[], allowed = DOUBLE_LANDINGS_ALLOWED, short: (m: Match) => number = landingShortfall): string[] {
  const found: string[] = [],
    perSetting = new Map<string, number>();
  for (const m of matches) {
    const wrong = fault(m);
    if (wrong === null) continue;
    const otherwise = fault({ ...m, conceded: 0, stars: 3 }),
      twoBalls = courtOf(createBeachPlay(m.level, m.seed, m.helper, "solo", m.strength)).balls === 2;
    if (!allowed || !twoBalls || otherwise !== null || m.conceded !== 1 || m.stars !== 2) {
      found.push(wrong);
      continue;
    }
    const by = short(m);
    if (!(by > 0)) {
      found.push(`${wrong}, and a save was not ruled out (${by.toFixed(1)} u short)`);
      continue;
    }
    const setting = [m.level, m.strength, m.helper].join(),
      count = (perSetting.get(setting) ?? 0) + 1;
    perSetting.set(setting, count);
    if (count > MISSES_PER_SETTING) found.push(`${wrong}, which is miss ${count} for this level, strength and Helper setting`);
  }
  return found;
}

/** What is wrong with the number of misses in one test file. No file sees the whole sweep, so each keeps to a share of its own. */
export function tooMany(matches: readonly Match[], allowed = DOUBLE_LANDINGS_ALLOWED): string[] {
  const misses = matches.filter((m) => fault(m) !== null).length,
    most = allowed ? MISSES_PER_FILE : 0;
  return misses > most ? [`${misses} matches missed in this file, and at most ${most} may`] : [];
}
