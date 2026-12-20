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
 *     side wall's contact line for 0.25 s. A ball past a paddle's line can only be saved by a rounded
 *     end of the paddle, and only for the next 24 u. Otherwise it flies on out of the court for a
 *     point, which takes up to about 1.1 s at the slowest speeds, so the wall beside it there does not
 *     hold it. If it stopped there instead, it would still count as stuck.
 * Both are judged on every 60 Hz frame of every match.
 *
 * Every match must be clean except the few listed in tests/helpers/beach-skilled-allowed.ts, under the
 * family's ruling beach-ball-skilled-bot-1. Each of those is won with 2 stars, after one point lost to
 * a double landing that no hand could save.
 *
 * Its CPU budget is 720 s for all 11 sweep files and about 2 CPU-minutes for any one file, measured through
 * the real test files (575 s in all and 77 s for the slowest when the ledger was made). Timing is not
 * asserted here, because a loaded machine would make such a test flaky; a change that slows the sweep
 * must say its new figures in its pull request.
 */
import { CAP_R, CAP_REACH, CONTACT_Y, GLIDE_SPEED, LOCK, MID_X, NEAR_TOUCH, PADDLE_Y, TICK, TICKS_PER_SECOND, WALL_HI, WALL_LO, railMax, railMin } from "../../src/arcade/games/beach-ball/play/constants";
import { clampRail } from "../../src/arcade/games/beach-ball/play/controls";
import { beachPlayReduce, beachPlayResult, beachPlayStep, courtOf, createBeachPlay, paddleWidth, type BeachPlayInput, type BeachPlayState, type Strength } from "../../src/arcade/games/beach-ball/play/engine";
import { validLevelId, type LevelId } from "../../src/arcade/types";
import { ALLOWED_MISSES, ALLOWED_MOST, type AllowedMiss } from "./beach-skilled-allowed";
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

const LEDGER = "tests/helpers/beach-skilled-allowed.ts";
const same = (a: AllowedMiss, b: AllowedMiss) => a.level === b.level && a.strength === b.strength && a.helper === b.helper && a.seed === b.seed;
const named = (m: AllowedMiss) => `${m.level} ${m.strength}, Helper ${m.helper ? "on" : "off"}, seed ${m.seed}`;
/** How many balls the real court puts in play for a match. */
const ballsIn = (m: AllowedMiss) => courtOf(createBeachPlay(m.level, m.seed, m.helper, "solo", m.strength)).balls;

/** Why the ruling can never allow this match, or null when it was a double landing no hand could save. */
function barred(m: Match, short: (m: Match) => number): string | null {
  if (fault({ ...m, conceded: 0, stars: 3 }) !== null) return "no ruling allows that";
  if (ballsIn(m) !== 2) return "a one-ball match must always earn 3 stars";
  if (m.conceded !== 1 || m.stars !== 2) return "an allowed miss costs exactly 1 point";
  const by = short(m);
  return by > 0 ? null : `a save was not ruled out (${by.toFixed(1)} u short)`;
}

/**
 * Everything wrong with some matches, in words. Their misses must be exactly the ones the ledger lists for
 * them: a miss that is not listed is wrong, and so is a listed match that is clean. Each miss must also be
 * one the ruling can allow, so listing a match excuses nothing but one point no hand could save.
 */
export function verdict(matches: readonly Match[], ledger: readonly AllowedMiss[] = ALLOWED_MISSES, short: (m: Match) => number = landingShortfall): string[] {
  const found: string[] = [];
  for (const m of matches) {
    const wrong = fault(m),
      listed = ledger.some((entry) => same(entry, m));
    if (wrong === null) {
      if (listed) found.push(`${named(m)}: this match is clean now, so remove its entry from ${LEDGER} in the same pull request`);
      continue;
    }
    // The shortfall replays the whole match, so it is measured at most once for each miss.
    let measured: number | undefined;
    const shortOnce = (x: Match) => (measured ??= short(x)),
      why = barred(m, shortOnce);
    if (why !== null) found.push(`${wrong}, and ${why}, so fix the cause and do not list it in ${LEDGER}`);
    else if (!listed)
      found.push(
        `${wrong}, and no hand could have saved it (${shortOnce(m).toFixed(1)} u short), so either fix the cause or add it to ${LEDGER} in a pull request that says why; the list may hold at most ${ALLOWED_MOST} matches and one for each level`,
      );
  }
  return found;
}

/** Everything in a ledger that breaks the ruling, in words. */
export function ledgerFaults(ledger: readonly AllowedMiss[] = ALLOWED_MISSES): string[] {
  const found: string[] = [];
  if (ledger.length > ALLOWED_MOST) found.push(`${ledger.length} matches are listed, and at most ${ALLOWED_MOST} may be`);
  ledger.forEach((entry, k) => {
    const before = ledger.slice(0, k);
    if (before.some((other) => same(other, entry))) found.push(`${named(entry)}: it is listed twice`);
    else if (before.some((other) => other.level === entry.level)) found.push(`${named(entry)}: its level already has an entry`);
    // A level the game does not have would never be played, so its entry could never be found out of date either.
    if (!validLevelId(entry.level)) found.push(`${named(entry)}: the game has no such level`);
    else if (ballsIn(entry) !== 2) found.push(`${named(entry)}: it is on a one-ball level`);
    // The sweep would never play such a match, so its entry could never be found out of date.
    if (!SEEDS.includes(entry.seed)) found.push(`${named(entry)}: it is not one of the sweep's seeds`);
  });
  return found;
}
