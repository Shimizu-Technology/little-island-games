/**
 * Free Play drivers for the new Beach Ball's pure engine tests (BB1.05, issue #273): a Free Play
 * match placed at any score, and the known 20-point fixture that plays a whole solo match up the
 * ladder through touches alone.
 */
import { expect } from "vitest";
import { CONTACT_Y, WALL_HI, WALL_LO } from "../../src/arcade/games/beach-ball/play/constants";
import type { Mode } from "../../src/arcade/games/beach-ball/play/controls";
import { courtFor, freeTierAt, qualifyingPoints } from "../../src/arcade/games/beach-ball/play/court";
import { beachPlayReduce, beachPlayStep, validBeachPlay, type Ball, type BeachPlayInput, type BeachPlayState } from "../../src/arcade/games/beach-ball/play/engine";
import { ballAt } from "../../src/arcade/games/beach-ball/play/shape";
import { start, type Options, type Script } from "./beach-play";

/**
 * A Free Play match under way at these points, on the tier they reach, with its balls live as given.
 * Ball 1 has ended every point but the ones Ball 2 says it ended. It must be a reachable state.
 */
export function free(mode: Mode, points: [number, number], balls: Partial<Ball>[], over: Partial<BeachPlayState> = {}, o: Options = {}): BeachPlayState {
  const tier = over.tier ?? freeTierAt(qualifyingPoints(mode, points)),
    court = courtFor("endless", mode, tier),
    total = points[0] + points[1],
    second = balls[1]?.goals ?? 0,
    s: BeachPlayState = {
      ...start({ ...o, level: "endless", mode }),
      tier,
      points,
      score: (mode === "solo" ? points[0] : total) * 100,
      event: total,
      cue: total > 0 ? "point" : "ready",
      tick: 60_000,
      tideClock: court.tide ? 20_000 : 0,
      ...over,
      balls: balls.map((b, i) => ({ ...ballAt(0, 0, 0, 0, 0, court.serve, i === 0 ? total - second : second, null), ...b })),
    };
  expect(validBeachPlay(s), "the fixture is a reachable state").toBe(true);
  return s;
}

/** A ball just inside the top end line and leaving, so Seat 0 scores within a few ticks. */
export const LEAVING_TOP: Partial<Ball> = { x: 60, y: -10, vx: 0, vy: -300 };
/** A ball just inside the bottom end line and leaving, so Seat 1 scores on the same tick as `LEAVING_TOP`. */
export const LEAVING_BOTTOM: Partial<Ball> = { x: 300, y: 610, vx: 0, vy: 300 };

/** What the ladder fixture saw on the engine step a tier applied. */
export type TierChange = { time: number; tier: number; points: [number, number]; state: BeachPlayState };
export type LadderRun = { inputs: Script; changes: TierChange[]; end: BeachPlayState; time: number };

const FRAME = 1 / 60;

/** Where a ball will cross Seat 0's contact line, with its side-wall bounces folded in. */
function crossing(b: Ball) {
  const span = WALL_HI - WALL_LO,
    flat = b.x + (b.vx * (CONTACT_Y[0] - b.y)) / b.vy - WALL_LO,
    folded = ((flat % (2 * span)) + 2 * span) % (2 * span);
  return WALL_LO + (folded > span ? 2 * span - folded : folded);
}

/**
 * Plays the known solo Free Play match until the child has `goal` points, through one finger, with
 * Bibi making her own moves. The child stands off-centre to send each ball toward the side Bibi is
 * not on. Once for every three of the child's points, they stand aside and let Bibi score one in
 * between. `watch` sees every frame's state, and the inputs are kept so the match can be replayed.
 */
export function playLadder(goal: number, o: Options = {}, watch: (s: BeachPlayState, before: BeachPlayState) => void = () => {}): LadderRun {
  let s = start({ level: "endless", seed: 20, ...o }),
    time = 0;
  const inputs: Script = [],
    changes: TierChange[] = [],
    send = (input: BeachPlayInput) => {
      inputs.push([time, input]);
      s = beachPlayReduce(s, input);
    };
  send({ type: "down", id: 1, x: 180, y: 535 });
  // Ten minutes of play is far more than the match needs, so a broken one fails here instead of hanging.
  for (let frame = 0; s.points[0] < goal || s.pendingTier !== null; frame++) {
    if (frame === 60 * 600) throw new Error(`only ${s.points[0]} points after ten minutes`);
    const soonest = s.balls
      .filter((b) => b.wait === 0 && b.vy > 0 && b.y <= CONTACT_Y[0])
      .sort((a, b) => (CONTACT_Y[0] - a.y) / a.vy - (CONTACT_Y[0] - b.y) / b.vy)[0];
    if (soonest) {
      const x = crossing(soonest),
        giving = s.points[1] < Math.floor((s.points[0] + 1) / 3),
        // Standing left of the ball sends it right, and the other way round.
        aside = s.paddles[1].x < 180 ? -26 : 26,
        target = giving ? (x < 180 ? 310 : 50) : x + aside;
      send({ type: "move", id: 1, x: Math.round(target * 10) / 10, y: 535 });
    }
    const before = s;
    s = beachPlayStep(s, { type: "tick" }, FRAME);
    time += FRAME;
    if (!validBeachPlay(s)) throw new Error(`unreachable state at ${time}`);
    if (s.tier !== before.tier) changes.push({ time, tier: s.tier, points: [s.points[0], s.points[1]], state: s });
    watch(s, before);
  }
  return { inputs, changes, end: s, time };
}
