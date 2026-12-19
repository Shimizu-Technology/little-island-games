/**
 * The bot that earns Beach Ball's two rally dares in the new pure 3D engine (spec-beach-ball: Testing
 * Decisions item 16), and the checks its matches must pass. It plays by touch against Gentle Bibi,
 * one finger that only ever drags and holds still before every touch, so each of its returns is a
 * 1.00× still block. Until one ball's rally is as long as the dare asks, it sends the ball to
 * Bibi's paddle. Then it plays into the open corner, from the paddle's edge, to win the match.
 *
 * Each check returns the reasons it fails, and an empty list when it passes, so
 * tests/beach-ball-dares.test.ts runs the very same code on the real rules and on broken ones.
 */
import { CONTACT_Y, FLICK_DEADZONE, MID_X, MID_Y, PADDLE_Y, SPAN, TICK, W, WALL_HI, WALL_LO } from "../../src/arcade/games/beach-ball/play/constants";
import { beachPlayReduce, beachPlayResult, beachPlayStep, createBeachPlay, paddleWidth, validBeachPlay, type BeachPlayResult, type BeachPlayState } from "../../src/arcade/games/beach-ball/play/engine";
import { arcadeDare, dareRef } from "../../src/arcade/dares";
import type { ArcadeAction } from "../../src/arcade/progress";
import { applyArcadeAction, dareMarked } from "../../src/arcade/saveAction";
import { validTerminalResult } from "../../src/arcade/terminal";
import type { ArcadeResult, LevelId } from "../../src/arcade/types";
import { validChallengeProgress } from "../../src/state/challenge";
import { progressFor } from "../../src/state/challengeDrafts";
import { encodeSave, migrateProfiles } from "../../src/state/profiles";
import { unpack } from "../../src/state/saveBits";
import { parseSave, type Save } from "../../src/state/validation";

/** Each dare's level, slot and rally, as the catalogue froze them. */
export const RALLY_DARES = [
  ["w2-1", 4040, 6],
  ["w4-1", 4041, 8],
] as const;
/** The eight match seeds every dare is played on. */
export const DARE_SEEDS = [11, 222, 3333, 44444, 555555, 6666666, 77777777, 888888888] as const;

/** The bot looks and moves its finger every 8 ticks, which is 0.016 s. A match still going after 240 s has timed out. */
const LOOK_TICKS = 8;
const LOOKS = 240 / (LOOK_TICKS * TICK);
/** The finger drags at up to 420 u/s, and holds completely still from 0.15 s before a ball reaches its contact line until the ball has gone. */
const DRAG = 420 * LOOK_TICKS * TICK;
const STILL = 0.15;

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
/** Where a straight path ends once it has bounced off the side walls. */
function folded(x: number) {
  const span = WALL_HI - WALL_LO,
    at = (((x - WALL_LO) % (2 * span)) + 2 * span) % (2 * span);
  return WALL_LO + (at <= span ? at : 2 * span - at);
}
type Ball = BeachPlayState["balls"][number];
/** The time a live ball coming toward this seat needs to reach its contact line, below 0 once it is past it. */
const etaOf = (b: Ball, seat: 0 | 1) => (CONTACT_Y[seat] - b.y) / b.vy;
/** A live ball coming toward this seat that its paddle can still touch: the round ends reach 24 u past the contact line. */
const coming = (b: Ball, seat: 0 | 1) => b.wait === 0 && (seat === 0 ? b.vy > 0 && b.y <= PADDLE_Y[0] : b.vy < 0 && b.y >= PADDLE_Y[1]);
/** Where that ball will cross the line, on a straight path that bounces off the side walls. */
const crossing = (b: Ball, seat: 0 | 1) => folded(b.x + b.vx * etaOf(b, seat));
/** The soonest ball coming toward this seat, or null with none, or with one so close that the paddle must hold still. */
function soonest(s: BeachPlayState, seat: 0 | 1) {
  const next = s.balls.map((b, i) => ({ i, eta: coming(b, seat) ? etaOf(b, seat) : Infinity })).sort((a, b) => a.eta - b.eta)[0];
  return next.eta > STILL && next.eta < Infinity ? next.i : null;
}
/** One look's drag toward `to`. */
const drag = (s: BeachPlayState, seat: 0 | 1, to: number) =>
  beachPlayReduce(s, { type: "move", id: seat + 1, x: s.paddles[seat].x + clamp(to - s.paddles[seat].x, -DRAG, DRAG), y: PADDLE_Y[seat] });
const press = (s: BeachPlayState, seat: 0 | 1) => beachPlayReduce(s, { type: "down", id: seat + 1, x: s.paddles[seat].x, y: PADDLE_Y[seat] });

/** How far from the paddle's middle, as shares of its half width, the bot tries a gentle return: the nearest to straight first. */
const OFFSETS = Array.from({ length: 17 }, (_, k) => ((k % 2 ? 1 : -1) * Math.ceil(k / 2)) / 10);
/**
 * Where to hold the paddle so that Bibi returns ball `i`. The bot tries each place in the real rules,
 * and takes the first one after which the ball has been hit by it and then by her. When none does, it
 * returns the ball straight.
 */
function gentlePlace(s: BeachPlayState, i: number) {
  const x = crossing(s.balls[i], 0),
    rally = s.balls[i].rally,
    goals = s.balls[i].goals;
  for (const offset of OFFSETS) {
    const to = x - (offset * paddleWidth(s, 0)) / 2;
    let t = s;
    for (let look = 0; look < 400 && t.phase === "play" && t.balls[i].goals === goals && t.balls[i].rally < rally + 2; look++) t = beachPlayStep(drag(t, 0, to), { type: "tick" }, LOOK_TICKS * TICK);
    if (t.balls[i].goals === goals && t.balls[i].rally === rally + 2) return to;
  }
  return x;
}

export type DareRun = {
  level: LevelId | "endless";
  seed: number;
  helper: boolean;
  end: BeachPlayState;
  /** Every state on the way was one a real match can reach. */
  valid: boolean;
  /** The final result, or null for a match that timed out. */
  result: BeachPlayResult | null;
  /** The longest rally of one ball, counted here from each ball's own turns at the paddles. */
  longest: number;
  /** The most the two balls' rallies ever came to when added together, counted here too. */
  together: number;
  /** The longest rally that went on after the other ball had scored in the middle of it. */
  through: number;
  /** The ticks on which the engine's count for a ball was not the count kept here. */
  miscounted: number;
  /** The touches on the bot's paddle, and the ones that moved at 40 u/s or more. */
  touches: number;
  moving: number;
  /** The most any paddle hit changed a ball's speed, as a share of it. */
  speedUp: number;
};
/**
 * How the bot plays: gently until one ball's rally is this long, and then to win, or to lose. In Free
 * Play it taps Finish once it has that rally and this many points.
 */
export type Manner = { gentleUntil: number; thenLose?: boolean; finishAt?: number };

/** One whole match against Gentle Bibi, watched tick by tick. */
export function playDare(level: LevelId | "endless", seed: number, helper: boolean, { gentleUntil, thenLose = false, finishAt = 0 }: Manner): DareRun {
  let s = createBeachPlay(level, seed, helper, "solo", "gentle");
  const run: DareRun = { level, seed, helper, end: s, valid: true, result: null, longest: 0, together: 0, through: 0, miscounted: 0, touches: 0, moving: 0, speedUp: 0 },
    // A place for each ball, since Free Play can bring in a second one.
    own = [0, 0],
    lived = [false, false];
  const watch = (before: BeachPlayState, after: BeachPlayState) => {
    const scored = before.balls.map((was, i) => after.balls[i].goals > was.goals);
    before.balls.forEach((was, i) => {
      const b = after.balls[i];
      if (scored[i]) {
        own[i] = 0;
        lived[i] = false;
      }
      // A moving ball turned round beside a paddle has been hit. The float ring is nowhere near the paddles.
      else if (was.wait === 0 && Math.abs(was.y - MID_Y) > SPAN / 2 - 30 && Math.sign(b.vy) !== Math.sign(was.vy)) {
        own[i]++;
        if (was.vy > 0) {
          run.touches++;
          if (Math.abs(after.paddles[0].pvx) >= FLICK_DEADZONE) run.moving++;
        }
        run.speedUp = Math.max(run.speedUp, Math.abs(Math.hypot(b.vx, b.vy) / Math.hypot(was.vx, was.vy) - 1));
        if (lived[i]) run.through = Math.max(run.through, own[i]);
      }
      if (!scored[i] && b.rally !== own[i]) run.miscounted++;
      if (!scored[i] && own[i] > 0 && scored.some(Boolean)) lived[i] = true;
      run.longest = Math.max(run.longest, own[i]);
    });
    run.together = Math.max(run.together, own[0] + own[1]);
  };
  s = press(s, 0);
  let plan = { key: "", to: 0 };
  for (let look = 0; look < LOOKS && beachPlayResult(s) === null; look++) {
    if (s.phase === "play") {
      const i = soonest(s, 0),
        gentle = run.longest < gentleUntil;
      if (level === "endless" && !gentle && s.points[0] >= finishAt) s = beachPlayReduce(s, { type: "finish" });
      if (i !== null && gentle) {
        // A gentle return is planned once for each time a ball comes down the court.
        const key = `${i} ${s.balls[i].goals} ${s.balls[i].rally}`;
        if (key !== plan.key) plan = { key, to: gentlePlace(s, i) };
        s = drag(s, 0, plan.to);
      } else if (i !== null && thenLose) s = drag(s, 0, crossing(s.balls[i], 0) > MID_X ? 0 : W);
      // A corner return leaves from near the paddle's end, toward the side Bibi is further from.
      else if (i !== null) s = drag(s, 0, crossing(s.balls[i], 0) - ((s.paddles[1].x < MID_X ? 0.9 : -0.9) * paddleWidth(s, 0)) / 2);
    }
    for (let k = 0; k < LOOK_TICKS; k++) {
      const before = s;
      s = beachPlayStep(s, { type: "tick" }, TICK);
      if (before.phase === "play") watch(before, s);
    }
    run.valid &&= validBeachPlay(s);
  }
  return { ...run, end: s, result: beachPlayResult(s) };
}

/**
 * A two-player match, each seat played by its own finger straight under its soonest ball, until one
 * ball's rally is `rally` hits long. Player 2 then leaves the court, and Player 1 wins.
 */
export function playTogether(level: LevelId, seed: number, helper: boolean, rally: number): BeachPlayState {
  let s = createBeachPlay(level, seed, helper, "together", "gentle");
  for (const seat of [0, 1] as const) s = press(s, seat);
  for (let look = 0; look < LOOKS && beachPlayResult(s) === null; look++) {
    if (s.phase === "play")
      for (const seat of [0, 1] as const) {
        const i = soonest(s, seat);
        if (seat === 1 && s.ballRally >= rally) s = drag(s, seat, 0);
        else if (i !== null) s = drag(s, seat, crossing(s.balls[i], seat));
      }
    s = beachPlayStep(s, { type: "tick" }, LOOK_TICKS * TICK);
    if (!validBeachPlay(s)) throw new Error(`unreachable state on ${level}:${seed}`);
  }
  return s;
}

/** The result as the board hands it to the Arcade screen: the winner goes beside it, not in it. */
export function handed({ winner: _winner, ...result }: BeachPlayResult): ArcadeResult & { helped: boolean } {
  if (!validTerminalResult(result)) throw new Error("the screen would refuse this result");
  return result;
}

const list = (...found: (string | false)[]) => found.filter((f): f is string => f !== false);

/** The match earned its dare: one ball's rally was long enough, every touch was a still block, and the match was won. */
export function dareEarned(run: DareRun, value: number): string[] {
  const r = run.result,
    where = `${run.level}:${run.seed} Helper ${run.helper ? "on" : "off"}`;
  if (r === null) return [`${where}: the match timed out`];
  return list(
    !run.valid && `${where}: the match reached a state no real match can`,
    run.longest < value && `${where}: the longest rally was ${run.longest}, under ${value}`,
    !r.cleared && `${where}: the match was not won`,
    r.helped !== run.helper && `${where}: the result says helped ${r.helped}`,
    run.touches === 0 && `${where}: no touches seen`,
    run.moving > 0 && `${where}: ${run.moving} of ${run.touches} touches moved at 40 u/s or more`,
    run.speedUp > 1e-9 && `${where}: a hit changed the ball's speed by ${(run.speedUp * 100).toFixed(1)}%`
  );
}

/** The engine's `rally` fact is the longest rally of one ball, as counted from the court alone on every tick. */
export function rallyIsOneBalls(run: DareRun): string[] {
  const where = `${run.level}:${run.seed} Helper ${run.helper ? "on" : "off"}`,
    fact = run.result?.facts?.rally;
  return list(
    run.miscounted > 0 && `${where}: a ball's own rally was miscounted on ${run.miscounted} ticks`,
    fact !== run.longest && `${where}: the fact says ${fact}, and the longest rally of one ball was ${run.longest}`
  );
}

/**
 * On a two-ball court these matches really put the rule to the test: a rally of the dare's length had
 * the other ball score in the middle of it, and in some match the two balls' rallies added together came
 * to more than either ball's longest.
 */
export function twoBallsTested(runs: readonly DareRun[], value: number): string[] {
  return list(
    !runs.some((r) => r.through >= value) && `no rally of ${value} went on through the other ball's point`,
    !runs.some((r) => r.together > r.longest) && "the two rallies added together never came to more than one ball's longest"
  );
}

/** A finished round's action, exactly as the Arcade screen sends it. `dare` is the one it was launched with, if any. */
export const finishAction = (level: LevelId | "endless", r: ArcadeResult & { helped: boolean }, round: string, name: string, dare?: number): ArcadeAction => ({
  type: "finish", game: "beach-ball", level, stars: r.cleared ? r.stars : 0, score: r.score, round, name,
  ...(dare !== undefined && { dare, helped: r.helped }),
  ...(r.facts && { facts: r.facts }),
});

/** The learner's record of a Beach Ball dare: its mark, and how its attempts are kept (0 is none, 2 helped and 5 independent). */
export function dareRecord(save: Save, owner: string, slot: number) {
  const ref = dareRef(arcadeDare(slot)!),
    row = progressFor(save, owner)!.banks.find((b) => b[0] === ref.bank);
  return { mark: dareMarked(save, owner, slot), kept: row ? unpack(row[1], 2, 3)![ref.puzzle] : 0 };
}
/** The save closed and opened again: encoded, parsed and checked as a launch does. */
export const reloaded = (save: Save) => migrateProfiles(parseSave(encodeSave(save)));

/**
 * A won round launched with its dare, saved from `start` by its active learner. It writes the mark for
 * that learner, keeps the attempt as helped or independent, and all of it is there after a reload.
 */
export function markIsSaved(start: Save, owner: string, slot: number, level: LevelId, r: ArcadeResult & { helped: boolean }): string[] {
  const before = dareRecord(start, owner, slot),
    others = (save: Save) => JSON.stringify(save.learning!.people.filter((p) => p.id !== owner).map((p) => [progressFor(save, p.id), save.arcade!.people[p.id]])),
    saved = applyArcadeAction(start, finishAction(level, r, "dare-round", "Fern", slot), { epoch: 1, learner: owner }, 1),
    back = reloaded(saved),
    want = { mark: true, kept: r.helped ? 2 : 5 };
  return list(
    (before.mark || before.kept !== 0) && "the learner already had this dare",
    ...([["saved", saved], ["reloaded", back]] as const).flatMap(([what, save]) => {
      const now = dareRecord(save, owner, slot);
      return [
        now.mark !== want.mark && `${what}: the mark is ${now.mark}`,
        now.kept !== want.kept && `${what}: the attempt is kept as ${now.kept}, not ${want.kept}`,
        !validChallengeProgress(progressFor(save, owner), owner) && `${what}: the Challenge record is not valid`,
        save.arcade!.people[owner].games["beach-ball"]?.stars[level] !== r.stars && `${what}: the stars are not saved`,
        others(save) !== others(start) && `${what}: another learner's record changed`,
      ];
    })
  );
}

/** A finished round that earns no mark: nothing at all is written to the learner's Challenge record. */
export function noMarkIsSaved(start: Save, owner: string, action: ArcadeAction): string[] {
  const saved = applyArcadeAction(start, action, { epoch: 1, learner: owner }, 1);
  return list(
    ...RALLY_DARES.map(([level, slot]) => dareRecord(saved, owner, slot).mark && `the mark for ${level} was written`),
    JSON.stringify(progressFor(reloaded(saved), owner)) !== JSON.stringify(progressFor(reloaded(start), owner)) && "the Challenge record changed"
  );
}
