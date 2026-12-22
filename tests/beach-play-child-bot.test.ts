/**
 * BB1.06 (issue #274): the child-like bot plays 40 whole matches of each setup by touch, against the
 * new pure 3D Beach Ball and against today's 2D one, and the five difficulty targets hold
 * (spec-beach-ball: "Child-like test bot definition & required build-test targets" and Testing
 * Decisions item 7). The product owner's decision on the issue set its 0.70 s looks and 240 s
 * timeout. tests/beach-play-child-broken.test.ts proves these same checks fail when broken.
 *
 * Run with CHILD_TABLE=1 to print the measured numbers.
 */
import { describe, expect, it } from "vitest";
import { BEACH_3D } from "../src/arcade/games/beach-ball/play/choose";
import { courtFor } from "../src/arcade/games/beach-ball/play/court";
import type { LevelId } from "../src/arcade/types";
import { AIM_FRAMES, DRAG_SPEED, FINAL_HOLD, FRAME, SEEDS, TIMEOUT_FRAMES, botSeed, childFrame, newChild, pickBall, play2D, play3D, series, straightAim, type Look, type Series } from "./helpers/beach-child-bot";
import { bibiIsDeterministic, bibiTiresAndRests, everyTouchIsStill, gentleIsKind, gentleRallyStaysCalm, helperHelps, ladderClimbs, movingTouches, noHarderThanToday, zippyGivesChances, type Trio } from "./helpers/beach-child-checks";

const STRENGTHS = ["gentle", "steady", "zippy"] as const;
/** Each series is played once and shared by the targets that read it. */
const played = new Map<string, Series>();
function once(name: string, play: (seed: number) => ReturnType<typeof play3D>) {
  let r = played.get(name);
  if (!r) {
    played.set(name, (r = series(play)));
    if (process.env.CHILD_TABLE) {
      const t = movingTouches(r.runs);
      console.log(`| ${name} | ${r.wins} | ${r.scored} : ${r.conceded} | ${r.timeouts} | ${r.longestRally} | ${r.longestMatch.toFixed(0)} s | ${t.touches ? `${t.touches - t.moving} of ${t.touches}, fastest ${t.fastest.toFixed(1)} u/s` : ""} |`);
    }
  }
  return r;
}
const trio = (of: (k: 0 | 1 | 2) => Series): Trio => [of(0), of(1), of(2)];
const now = (helper = false) => trio((k) => once(`3D w1-1 ${STRENGTHS[k]}, Helper ${helper ? "on" : "off"}`, (seed) => play3D(seed, { strength: STRENGTHS[k], helper })));
const today = (helper = false) => trio((k) => once(`2D w1-1 ${STRENGTHS[k]}, Helper ${helper ? "on" : "off"}`, (seed) => play2D(seed, { strength: STRENGTHS[k], helper })));
const zippyOn = (level: LevelId) => once(`3D ${level} zippy, Helper off`, (seed) => play3D(seed, { level, strength: "zippy" }));

describe("the child-like bot", () => {
  const ball = (x: number, y: number, vx: number, vy: number, wait = 0) => ({ x, y, vx, vy, wait });
  const look = (balls: Look["balls"], over: Partial<Look> = {}): Look => ({ balls, paddle: 180, width: 86, contactY: 511, ...over });

  it("plays the spec's 40 seeds, each with its own aim errors, for up to 240 s at 60 Hz", () => {
    expect(SEEDS).toHaveLength(40);
    expect([SEEDS[0], SEEDS[1], SEEDS[2], SEEDS[39]]).toEqual([1001, 8920, 16839, 309842]);
    expect(botSeed(1001)).toBe((1001 ^ 0x9e3779b9) >>> 0);
    expect(TIMEOUT_FRAMES * FRAME).toBeCloseTo(240, 9);
    expect(AIM_FRAMES * FRAME).toBeCloseTo(0.7, 9);
  });

  it("goes only for a live ball coming toward it and not yet past its contact line", () => {
    expect(pickBall(look([ball(180, 300, 0, 240, 5), ball(180, 300, 0, -240), ball(180, 511.1, 0, 240)]))).toBeNull();
    expect(pickBall(look([ball(180, 511, 0, 240)]))).toEqual({ index: 0, eta: 0 });
    // In the 2D engine the contact line is 513 u, so a ball at 512 u is still its to take.
    expect(pickBall(look([ball(180, 512, 0, 240)]))).toBeNull();
    expect(pickBall(look([ball(180, 512, 0, 240)], { contactY: 513 }))!.index).toBe(0);
  });

  it("goes for the soonest ball, breaking a tie by the nearer ball and then the lower index", () => {
    expect(pickBall(look([ball(180, 300, 0, 240), ball(20, 400, 0, 240)]))!.index).toBe(1);
    expect(pickBall(look([ball(100, 300, 0, 240), ball(200, 300, 0, 240)]))!.index).toBe(1);
    expect(pickBall(look([ball(100, 300, 0, 240), ball(260, 300, 0, 240)]))!.index).toBe(0);
  });

  it("aims straight on with no wall bounces, and keeps to the rail", () => {
    expect(straightAim(look([ball(100, 311, 60, 240)]), 0, 10)).toBeCloseTo(160, 9);
    // The straight path runs through the right wall, so it aims at the rail's end and then errs.
    expect(straightAim(look([ball(300, 111, 200, 240)]), 0, -20)).toBe(297);
    expect(straightAim(look([ball(300, 111, 200, 240)]), 0, 20)).toBe(317);
  });

  it("drags at up to 200 u/s, looks again every 0.70 s, and never moves in the final 0.10 s", () => {
    const child = newChild(1001),
      far = look([ball(320, 100, 0, 240)]);
    expect(childFrame(child, far)).toBeCloseTo(180 + DRAG_SPEED * FRAME, 9);
    const aimed = child.target;
    // The ball is suddenly elsewhere, but it does not look again until the 42nd frame.
    for (let k = 1; k < AIM_FRAMES; k++) childFrame(child, look([ball(60, 100, 0, 240)]));
    expect(child.target).toBe(aimed);
    childFrame(child, look([ball(60, 100, 0, 240)]));
    expect(child.target).toBeLessThan(90);
    // A look that falls due inside the final hold is skipped, and the paddle stays still.
    const due = { ...newChild(1001), target: 300 },
      rng = due.rng;
    expect(childFrame(due, look([ball(320, 511 - 240 * FINAL_HOLD + 0.001, 0, 240)]))).toBe(180);
    expect(due.rng).toBe(rng);
    // With no ball to go for it stays where it is.
    expect(childFrame({ ...newChild(1001), target: 300 }, look([ball(320, 300, 0, -240)]))).toBe(180);
  });
});

describe("the five difficulty targets over the same 40 seeds", () => {
  it("measures today's 2D Beach Ball on its own engine, whatever the shipped switch holds", () => {
    // The gate build (BB1.24) ships every world, Counting Coast and Free Play in 3D. play2D drives today's engine directly, so the comparison is unchanged.
    expect([...BEACH_3D]).toEqual(["w1", "w2", "w3", "w4", "w5", "w6", "learn", "endless"]);
  });

  it("1: beats Gentle on w1-1 in at least 80% of matches, and more often than today's Gentle, with no timeout and no rally over 24", () => {
    expect(gentleIsKind(now()[0], today()[0])).toEqual([]);
  });

  it("2: beats Gentle with Helper on in at least 90%, and lets in strictly fewer points with Helper on at every strength", () => {
    expect(helperHelps(now(), now(true))).toEqual([]);
  });

  it("3: scores at least as many points at every strength as against today's 2D Bibi", () => {
    expect(noHarderThanToday(now(), today())).toEqual([]);
  });

  it("4: wins at least 80% on Gentle, 40 to 80% on Steady and at most 15% on Zippy, with no timeout", () => {
    expect(ladderClimbs(now())).toEqual([]);
  });

  it("5: scores at least 40 points over 40 matches against Zippy on w1-1, w6-1 and w6-8, with no timeout", () => {
    for (const level of ["w1-1", "w6-1", "w6-8"] as const) expect(zippyGivesChances(level, level === "w1-1" ? now()[2] : zippyOn(level)), level).toEqual([]);
    if (process.env.CHILD_TABLE) today(true);
  });
});

describe("what the bot's matches show of the engine", () => {
  it("every touch on a one-ball court is a still block, under 40 u/s", () => {
    expect(courtFor("w1-1", "solo").balls).toBe(1);
    for (const r of [...now(), ...now(true)]) expect(everyTouchIsStill(r.runs)).toEqual([]);
  });

  it("Bibi has no random wobble at any strength", () => {
    for (const strength of STRENGTHS) expect(bibiIsDeterministic(strength), strength).toEqual([]);
  });

  it("no hit in a Gentle rally of still blocks changes the ball's speed", () => {
    expect(gentleRallyStaysCalm()).toEqual([]);
  });

  it("Bibi's count starts again on every point, and balls pass through her resting paddle", () => {
    expect(bibiTiresAndRests("steady")).toEqual([]);
  });
});
