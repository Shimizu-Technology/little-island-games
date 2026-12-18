/**
 * BB1.01 (issue #269): every reachable state passes validation, and each validation rule refuses a
 * state damaged in just its way.
 */
import { describe, expect, it } from "vitest";
import { BREATH_TICKS, RING_REACH, RING_Y, SERVE_WAIT_TICKS, TICK } from "../src/arcade/games/beach-ball/play/constants";
import { courtFor, ringX, serveSpeed } from "../src/arcade/games/beach-ball/play/court";
import { allLevelIds } from "../src/arcade/types";
import { stressTwists } from "./helpers/beach-stress";
import { beachPlayStep, validBeachPlay, type BeachPlayState } from "../src/arcade/games/beach-ball/play/engine";
import { validState } from "../src/arcade/games/beach-ball/play/validate";
import { rally, send, servedAt, start, tick, type Options } from "./helpers/beach-play";

type Loose = Record<string, any>;
const clone = (s: BeachPlayState): Loose => JSON.parse(JSON.stringify(s));

/** Two players mid-rally: Seat 0 following its finger 1:1 with real speed, Seat 1 gliding. */
function twoPlayer() {
  let s = send(rally({ x: 180, y: 300, vx: 60, vy: 250 }, { mode: "together" }), { type: "down", id: 1, x: 200, y: 500 }, { type: "down", id: 2, x: 60, y: 100 });
  for (let i = 1; i <= 5; i++) s = tick(send(s, { type: "move", id: 1, x: 200 + i, y: 500 }));
  expect(s.paddles[0].pvx).not.toBe(0);
  expect(s.paddles[1].glide).toBe(true);
  return s;
}
const solo = () => send(rally({ x: 150, y: 200, vx: -40, vy: -260 }, { strength: "steady" }), { type: "bibi", x: 100 }, { type: "down", id: 3, x: 150, y: 520 });
const waiting = () => start({ helper: true, level: "w2-4" });
/** Plays past the winning point and through the 1.60 s celebration. */
const finish = (s: BeachPlayState) => [0.5, 1, 1].reduce((t, d) => beachPlayStep(t, { type: "tick" }, d), s);
const won = () => {
  const s = rally({ x: 60, y: 40, vx: 0, vy: -300 }, {}, { points: [4, 1], tick: 20 * SERVE_WAIT_TICKS, score: 400, event: 5, cue: "point" });
  const end = finish(send(s, { type: "bibi", x: 300 }));
  expect(end.phase).toBe("cleared");
  return end;
};
const stopped = () => send(tick(start({ level: "endless" }), 3), { type: "finish" });

describe("every reachable state", () => {
  it("passes validation through random touches across levels, modes, strengths and Helper", () => {
    let r = 4242;
    const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647;
    let count = 0;
    const phases = new Set<string>(),
      holds = new Set<string>();
    for (const o of [
      { level: "w1-1" },
      { level: "w3-5", helper: true },
      { level: "w6-8", strength: "zippy" },
      { level: "learn-3", mode: "together" },
      { level: "endless", mode: "together", helper: true },
      { level: "endless" },
    ] as Options[]) {
      let s = start(o);
      for (let i = 0; i < 6000 && (s.phase === "play" || s.phase === "celebrate"); i++) {
        const pick = rnd(),
          id = Math.floor(rnd() * 4),
          x = rnd() * 420 - 30,
          y = rnd() * 600;
        if (pick < 0.15) s = send(s, { type: "down", id, x, y });
        else if (pick < 0.45) s = send(s, { type: "move", id, x, y });
        else if (pick < 0.5) s = send(s, { type: "up", id });
        else if (pick < 0.7) s = send(s, { type: "bibi", x: s.balls[0].x + (rnd() - 0.5) * 60 });
        else if (pick < 0.7005) s = send(s, { type: "finish" });
        else if (pick < 0.705) s = send(s, { type: "pause" });
        else if (pick < 0.72) s = send(s, { type: "resume" });
        else if (pick < 0.722) s = send(s, { type: "helper", on: rnd() < 0.5 });
        else s = beachPlayStep(s, { type: "tick" }, rnd() * 0.05);
        holds.add(s.hold);
        phases.add(s.phase);
        expect(validBeachPlay(s)).toBe(true);
        count++;
      }
      phases.add(s.phase);
    }
    expect(count).toBeGreaterThan(20000);
    expect([...holds].sort()).toEqual(["count", "none", "paused", "tap"]);
    expect(phases.has("celebrate")).toBe(true);
    for (const make of [twoPlayer, solo, waiting, won, stopped]) expect(validBeachPlay(make()), make.name).toBe(true);
  });
});

type Break = [string, () => BeachPlayState, (v: Loose) => void];
const BREAKS: Break[] = [
  // The state's shape.
  ["an extra key", waiting, (v) => (v.extra = 1)],
  ["a missing key", waiting, (v) => delete v.cue],
  ["another version", waiting, (v) => (v.version = 2)],
  // This name would rebuild World 2, Level 4's court, so only the level rule refuses it.
  ["an unknown level", waiting, (v) => (v.level = "w2-04")],
  ["an unknown mode", waiting, (v) => (v.mode = "trio")],
  ["an unknown strength", solo, (v) => (v.strength = "turbo")],
  ["a fractional seed", waiting, (v) => (v.seed = 1.5)],
  ["a random state out of range", waiting, (v) => (v.rng = 2 ** 32)],
  ["Helper not a boolean", waiting, (v) => (v.helper = 1)],
  ["Helper on but never counted as helped", waiting, (v) => (v.helped = false)],
  ["an unknown phase", won, (v) => ((v.phase = "party"), (v.cue = "point"))],
  ["a tick past the limit", waiting, (v) => (v.tick = 10 ** 9)],
  ["fractional hits", solo, (v) => (v.hits = 0.5)],
  ["a negative rally", solo, (v) => (v.ballRally = -1)],
  ["a fractional score", solo, (v) => (v.score = 0.5)],
  ["a negative event count", solo, (v) => (v.event = -1)],
  ["three point counts", solo, (v) => (v.points = [0, 0, 0])],
  ["fractional points", solo, (v) => (v.points = [0.5, 0])],
  ["three paddles", solo, (v) => v.paddles.push({ ...v.paddles[0] })],
  ["balls not a list", solo, (v) => (v.balls = {})],
  ["Bibi with an extra key", solo, (v) => (v.bibi.mood = 1)],
  // The clock.
  ["a whole tick left over", solo, (v) => (v.carry = TICK)],
  ["leftover time after the match ended", won, (v) => (v.carry = TICK / 2)],
  // The match's story.
  ["a won match still playing", solo, (v) => ((v.points = [5, 0]), (v.score += 500), (v.tick = 10 * SERVE_WAIT_TICKS), (v.event += 5))],
  ["a winner while playing", solo, (v) => (v.winner = 0)],
  ["a winner that did not win", won, (v) => (v.winner = 1)],
  ["an ended match no one won", won, (v) => ((v.points = [3, 1]), (v.score = 300), (v.balls[0].goals = 4))],
  ["a solo match cleared by Bibi", won, (v) => ((v.points = [1, 5]), (v.winner = 1), (v.score = 100), (v.balls[0].point.seat = 1), (v.balls[0].vy *= -1))],
  ["a two-player match over", () => finish(rally({ x: 60, y: 560, vx: 0, vy: 300 }, { mode: "together" }, { points: [0, 4], tick: 20 * SERVE_WAIT_TICKS, score: 400, event: 4, cue: "point" })), (v) => ((v.phase = "over"), (v.cue = "over"))],
  ["a finished match that overshot its target", won, (v) => ((v.points = [7, 1]), (v.score += 200), (v.event += 2), (v.balls[0].goals += 2))],
  ["a finished match that overshot a tie at its target", () => finish(rally({ x: 60, y: 560, vx: 0, vy: 300 }, { mode: "together", level: "w3-1" }, { points: [5, 5], tick: 30 * SERVE_WAIT_TICKS, score: 1000, event: 10, cue: "point" })), (v) => ((v.points = [5, 8]), (v.score += 200), (v.event += 2), (v.balls[0].goals += 2))],
  ["Finish on a level", stopped, (v) => (v.level = "w1-1")],
  ["a score the hits and points do not add up to", solo, (v) => (v.score += 10)],
  ["a ball rally longer than all the hits", solo, (v) => (v.ballRally = v.hits + 1)],
  ["events but the opening cue", solo, (v) => ((v.event = 3), (v.cue = "ready"))],
  ["a cue with no event", waiting, (v) => (v.cue = "paddle")],
  ["a paddle cue with no hits", solo, (v) => ((v.event = 1), (v.cue = "paddle"))],
  ["a point cue with no points", solo, (v) => ((v.event = 1), (v.cue = "point"))],
  ["fewer events than hits", solo, (v) => ((v.hits = 5), (v.ballRally = 5), (v.score = 50), (v.balls[0].rally = 5), (v.event = 2), (v.cue = "paddle"))],
  ["an unknown cue", solo, (v) => ((v.event = 1), (v.cue = "boing"))],
  ["an ending without its cue", won, (v) => (v.cue = "point")],
  ["an ending cue while playing", solo, (v) => ((v.event = 1), (v.cue = "clear"))],
  // The paddles.
  ["a paddle with an extra key", solo, (v) => (v.paddles[0].spin = 0)],
  ["glide not a boolean", solo, (v) => (v.paddles[0].glide = 0)],
  ["a paddle off its rail", solo, (v) => (v.paddles[0].x = 40)],
  ["a Helper paddle off its wider rail", waiting, (v) => (v.paddles[0].x = 50)],
  ["Bibi off her rail", solo, (v) => (v.paddles[1].x = 330)],
  ["paddle speed past 600 u/s", twoPlayer, (v) => (v.paddles[0].pvx = 601)],
  ["speed with no finger", solo, (v) => ((v.paddles[1].pvx = 5))],
  ["a glide with no finger", solo, (v) => ((v.paddles[1].glide = true))],
  ["a finger with an extra key", twoPlayer, (v) => (v.paddles[0].finger.y = 500)],
  ["a finger id out of range", twoPlayer, (v) => (v.paddles[0].finger.id = 1e10)],
  ["a finger off the rail", twoPlayer, (v) => (v.paddles[0].finger.x = 20)],
  ["a glide with flick speed", twoPlayer, (v) => (v.paddles[1].pvx = 30)],
  ["a glide that should have locked", twoPlayer, (v) => (v.paddles[1].finger.x = v.paddles[1].x + 10)],
  ["one finger on both seats", twoPlayer, (v) => (v.paddles[1].finger.id = v.paddles[0].finger.id)],
  ["a finger held after the end", won, (v) => (v.paddles[0].finger = { id: 1, x: v.paddles[0].x })],
  ["Bibi told to stand off her rail", solo, (v) => (v.bibi.aim = 20)],
  ["a finger on Bibi's seat", solo, (v) => (v.paddles[1].finger = { id: 8, x: v.paddles[1].x })],
  ["Bibi told where to stand in a two-player match", twoPlayer, (v) => (v.bibi.aim = 100)],
  // The balls.
  ["a ball with an extra key", solo, (v) => (v.balls[0].curl = 0)],
  ["a ball speed that is not a number", solo, (v) => (v.balls[0].vx = String(v.balls[0].vx))],
  ["a ball waiting longer than a serve", waiting, (v) => (v.balls[0].wait = SERVE_WAIT_TICKS + 1)],
  ["a fractional wait", waiting, (v) => (v.balls[0].wait = 3.5)],
  ["a ball rally longer than the longest", solo, (v) => (v.balls[0].rally = v.ballRally + 1)],
  ["a ball served at another speed", solo, (v) => (v.balls[0].serve = 250)],
  ["a ball with no along-court speed", solo, (v) => (v.balls[0].vy = 0)],
  ["a ball past the cap", solo, (v) => ((v.balls[0].vx = 0), (v.balls[0].vy = -451))],
  ["a ball past the Helper cap", () => rally({ x: 150, y: 200, vx: 0, vy: -300 }, { helper: true }), (v) => (v.balls[0].vy = -379)],
  ["a waiting ball off the serve spot", waiting, (v) => (v.balls[0].x = 181)],
  ["a waiting ball with hits", waiting, (v) => (v.balls[0].rally = 1)],
  ["a waiting ball at another speed", waiting, (v) => (v.balls[0].vy *= 1.1)],
  ["a serve angled too wide", waiting, (v) => {
    const b = v.balls[0], speed = Math.hypot(b.vx, b.vy);
    b.vx = 0.6 * speed;
    b.vy = Math.sign(b.vy) * 0.8 * speed;
  }],
  ["a ball in a side wall", solo, (v) => (v.balls[0].x = 13)],
  ["a ball past a goal line", solo, (v) => (v.balls[0].y = -15)],
  ["a ball slower than 0.85 of its serve", solo, (v) => ((v.balls[0].vx = 0), (v.balls[0].vy = -200))],
  ["a ball angled past 55.1°", solo, (v) => ((v.balls[0].vx = -300), (v.balls[0].vy = -180))],
  // Helper's slowest serve (176.4 u/s) is the only one whose floor leaves room for this.
  ["a ball stalled along the court", () => rally({ x: 150, y: 200, vx: 0, vy: -180 }, { level: "learn-1", helper: true }), (v) => ((v.balls[0].vx = Math.sqrt(155 ** 2 - 90 ** 2)), (v.balls[0].vy = -90))],
  ["two balls on a one-ball court", solo, (v) => v.balls.push({ ...v.balls[0] })],
  ["a ball moving before its serve wait passed", solo, (v) => (v.tick = SERVE_WAIT_TICKS - 1)],
  ["a ball waiting longer than the clock allows", () => tick(waiting(), 50), (v) => (v.tick = 10)],
  ["points scored faster than serves allow", solo, (v) => ((v.points = [0, 3]), (v.event += 3))],
];

/** Ticks until the score changes, returning the state on the tick the point landed. */
function untilPoint(s: BeachPlayState) {
  const was = s.points[0] + s.points[1];
  for (let i = 0; i < 2000; i++) {
    s = tick(s);
    if (s.points[0] + s.points[1] !== was) return s;
  }
  throw new Error("no point was scored");
}
const story = (o: Options, points: [number, number]): Partial<BeachPlayState> => ({
  points,
  score: (o.mode === "together" ? points[0] + points[1] : points[0]) * 100,
  event: points[0] + points[1],
  cue: points[0] + points[1] > 0 ? "point" : "ready",
  tick: 40 * SERVE_WAIT_TICKS,
});
/** A ball about to leave the top end, so Seat 0 scores, with Bibi standing well away from it. */
const toTop = (o: Options, points: [number, number]) => untilPoint(send(rally({ x: 60, y: -10, vx: 0, vy: -300 }, o, story(o, points)), { type: "bibi", x: 300 }));
/** Two balls about to leave the court on the same tick: Ball 2 at the top when `up`, otherwise at the bottom. */
function pairGoal(o: Options, points: [number, number], up: boolean) {
  const s = start(o),
    // A ball that has ended points was last served after the latest of them.
    serve = (goals: number, ball: number) => (goals === 0 ? s.balls[ball].serve : servedAt(s, points[0] + points[1])),
    placed: BeachPlayState = {
      ...s,
      ...story(o, points),
      balls: [
        { ...s.balls[0], wait: 0, goals: points[0], serve: serve(points[0], 0), x: 60, y: -10, vx: 0, vy: -300 },
        { ...s.balls[1], wait: 0, goals: points[1], serve: serve(points[1], 1), x: 300, y: up ? -10 : 610, vx: 0, vy: up ? -300 : 300 },
      ],
    };
  expect(validBeachPlay(placed)).toBe(true);
  return untilPoint(placed);
}
const breath = () => toTop({}, [2, 0]);
const celebrating = () => toTop({}, [4, 1]);
const opening2 = () => start({ level: "w3-1" });
const paused = () => send(solo(), { type: "pause" });
const tapping = () => send(paused(), { type: "resume" });
const counting = () => tick(send(tapping(), { type: "down", id: 5, x: 100, y: 500 }), 100);
const matchCue = () => {
  const s = tick(toTop({}, [3, 0]), 450);
  expect(s.cue).toBe("match");
  return s;
};
/** One more point for `seat`, as a single ball would score it. */
const onePoint = (v: Loose, seat: 0 | 1, ball = 0) => {
  v.points[seat]++;
  v.balls[ball].goals++;
  v.event++;
  if (seat === 0 || v.mode === "together") v.score += 100;
};

const SERVE_BREAKS: Break[] = [
  // Holding play and the celebration.
  ["an unknown hold", paused, (v) => (v.hold = "asleep")],
  ["a solo match opening toward Bibi", waiting, (v) => (v.opening = 1)],
  ["an opening seat that is not a seat", () => start({ mode: "together" }), (v) => (v.opening = 2)],
  ["a fractional count", counting, (v) => (v.count = 3.5)],
  ["a count longer than 1.5 s", counting, (v) => (v.count = 751)],
  ["a celebration longer than 1.60 s", celebrating, (v) => (v.party = 801)],
  ["a celebration with no clock left", celebrating, (v) => (v.party = 0)],
  ["a celebration clock while playing", solo, (v) => (v.party = 5)],
  ["counting with nothing left to count", counting, (v) => (v.count = 0)],
  ["a count while not counting", solo, (v) => (v.count = 5)],
  ["a pause after the match ended", won, (v) => (v.hold = "paused")],
  ["a pause after Finish", stopped, (v) => (v.hold = "paused")],
  ["a tap awaited with no live ball", breath, (v) => (v.hold = "tap")],
  ["a count during the celebration", celebrating, (v) => ((v.hold = "count"), (v.count = 10))],
  ["a finger held while paused", paused, (v) => (v.paddles[0].finger = { id: 1, x: v.paddles[0].x })],
  ["a finger held while waiting for the tap", tapping, (v) => (v.paddles[0].finger = { id: 1, x: v.paddles[0].x })],
  ["leftover time while paused after the match", won, (v) => ((v.hold = "paused"), (v.carry = TICK / 2))],
  // The winning point.
  ["a won match whose winning ball has moved on", celebrating, (v) => (v.balls[0].wait = 899)],
  ["a won match whose last point went to the loser", celebrating, (v) => ((v.balls[0].point.seat = 1), (v.balls[0].vy *= -1))],
  ["a celebration with the wrong cue", celebrating, (v) => (v.cue = "over")],
  ["a Match point cue with no side at match point", breath, (v) => ((v.cue = "match"), (v.event += 1))],
  // Each ball's serve clock.
  ["a live ball still carrying its point", solo, (v) => (v.balls[0].point = { seat: 0, x: 60 })],
  ["a breath whose point went to a side with no points", breath, (v) => ((v.balls[0].point.seat = 1), (v.balls[0].vy *= -1))],
  ["a breath without its point", breath, (v) => (v.balls[0].point = null)],
  ["an opening drop-in carrying a point", waiting, (v) => (v.balls[0].point = { seat: 0, x: 60 })],
  ["a point with an extra key", breath, (v) => (v.balls[0].point.y = 1)],
  ["a point won by no seat", breath, (v) => (v.balls[0].point.seat = 2)],
  ["a point that left through a side wall", breath, (v) => (v.balls[0].point.x = 10)],
  ["fractional goals", solo, (v) => (v.balls[0].goals = 0.5)],
  ["a breath longer than 1.80 s", breath, (v) => (v.balls[0].wait = 901)],
  ["a breath serving toward the side that scored", breath, (v) => (v.balls[0].vy *= -1)],
  ["an opening serve toward Bibi", waiting, (v) => (v.balls[0].vy *= -1)],
  ["Ball 2's opening serve toward Seat 0", opening2, (v) => (v.balls[1].vy *= -1)],
  ["Ball 2 waiting on Ball 1's lane", opening2, (v) => ((v.balls[1].x = 132), (v.balls[1].y = 250))],
  ["a ball waiting in the middle of a tide-pool court", () => start({ level: "w2-1" }), (v) => ((v.balls[0].x = 180), (v.balls[0].y = 300))],
  ["Ball 2 dropping in with Ball 1", () => tick(opening2(), 100), (v) => (v.balls[1].wait = v.balls[0].wait)],
  ["an opening drop-in that outlasts its clock", () => tick(opening2(), 50), (v) => (v.balls[0].wait += 1)],
  ["a point no ball ended", breath, (v) => (v.balls[0].goals += 1)],
  ["a point scored faster than a breath allows", breath, (v) => (v.tick = SERVE_WAIT_TICKS + 3 * (BREATH_TICKS + 1) - BREATH_TICKS - 1)],
  // Ball 2 has ended two points, so its breath cannot have started before 0.60 s + 0.80 s + two breaths.
  ["Ball 2's point scored faster than its breaths allow", () => pairGoal({ level: "w3-1" }, [1, 1], true), (v) => (v.tick = SERVE_WAIT_TICKS + 300 + 2 * (BREATH_TICKS + 1) - BREATH_TICKS - 1)],
  ["a match with fewer balls than its court", opening2, (v) => v.balls.pop()],
];

/**
 * The score rule is exact on both sides of the target. Each case's undamaged state is one more
 * point than the boundary allows away from the damaged one.
 */
const SCORE_BREAKS: Break[] = [
  // One ball: the winner ends on the target exactly, and no tie ever reaches it.
  ["one ball past the target", celebrating, (v) => onePoint(v, 0)],
  ["one ball tied at the target", () => toTop({ mode: "together" }, [3, 4]), (v) => (onePoint(v, 0), onePoint(v, 1))],
  // Two balls: one point past the target from below, or two past a tie, and no further.
  ["two balls two past the target", () => pairGoal({ level: "w3-1", mode: "together" }, [4, 3], true), (v) => onePoint(v, 0, 1)],
  ["two balls three past a tie", () => pairGoal({ level: "w3-1", mode: "together" }, [5, 5], true), (v) => onePoint(v, 0, 1)],
  ["two balls three past a tie in Worlds 4 to 6", () => pairGoal({ level: "w4-1", mode: "together" }, [7, 7], true), (v) => onePoint(v, 0, 1)],
];

describe("BB1.02's rules", () => {
  it("accept the boundary scores themselves", () => {
    expect(celebrating().points).toEqual([5, 1]);
    expect(toTop({ mode: "together" }, [3, 4]).points).toEqual([4, 4]);
    expect(pairGoal({ level: "w3-1", mode: "together" }, [4, 3], true)).toMatchObject({ points: [6, 3], phase: "celebrate" });
    expect(pairGoal({ level: "w3-1", mode: "together" }, [5, 5], true)).toMatchObject({ points: [7, 5], phase: "celebrate" });
    expect(pairGoal({ level: "w3-1", mode: "together" }, [4, 4], false)).toMatchObject({ points: [5, 5], phase: "play" });
    expect(pairGoal({ level: "w4-1", mode: "together" }, [7, 7], true)).toMatchObject({ points: [9, 7], phase: "celebrate" });
    expect(pairGoal({ level: "w4-1" }, [6, 6], false)).toMatchObject({ points: [7, 7], phase: "play" });
    for (const make of [breath, celebrating, opening2, paused, tapping, counting, matchCue]) expect(validBeachPlay(make()), make.name).toBe(true);
    // The fastest each ball's points can come is reachable to the tick.
    expect(validBeachPlay({ ...breath(), tick: SERVE_WAIT_TICKS + 3 * (BREATH_TICKS + 1) - BREATH_TICKS })).toBe(true);
    expect(validBeachPlay({ ...pairGoal({ level: "w3-1" }, [1, 1], true), tick: SERVE_WAIT_TICKS + 300 + 2 * (BREATH_TICKS + 1) - BREATH_TICKS })).toBe(true);
  });

  for (const [name, make, damage] of [...SERVE_BREAKS, ...SCORE_BREAKS])
    it(`refuse ${name}`, () => {
      const base = make();
      expect(validBeachPlay(base), "the undamaged state").toBe(true);
      const v = clone(base);
      damage(v);
      expect(validBeachPlay(v)).toBe(false);
    });
});

/** A World 6 match well under way, with the tide having carried the ring 59 u right of the middle. */
const tideMid = () => tick(start({ level: "w6-3" }), 900);
/** A World 4 return off the paddle's right side, so the ball carries spin. */
const spun = () => {
  let s = rally({ x: 220, y: 505, vx: 0, vy: 300 }, { level: "w4-1" });
  for (let k = 0; k < 40 && s.hits === 0; k++) s = tick(s);
  expect(s.balls[0].spin).toBeGreaterThan(0);
  return s;
};
const nearRing = () => rally({ x: 180, y: 400, vx: 0, vy: -300 }, { level: "w2-1" });
/** Sets a ball's serve to another speed, moving it at that speed too. */
const reserve = (b: Loose, speed: number) => {
  const k = speed / b.serve;
  b.serve = speed;
  b.vx *= k;
  b.vy *= k;
};

/** A Free Play rally on its first tier, with its one ball well past its opening drop-in. */
const freeRally = () => rally({ x: 120, y: 450, vx: 0, vy: -300 }, { level: "endless" }, { tick: 2000 });

const TWIST_BREAKS: Break[] = [
  // A level has only its first tier, and Free Play has not stepped past its first one yet.
  ["a second tier on a level", waiting, (v) => (v.tier = 1)],
  // The ball is moved to the second tier's serve, so only the tier itself is wrong.
  ["a Free Play tier nothing has stepped up to yet", freeRally, (v) => ((v.tier = 1), reserve(v.balls[0], serveSpeed(courtFor("endless", "solo", 1), false)))],
  ["a fractional tier", waiting, (v) => (v.tier = 0.5)],
  // The tide's own clock runs only while the float ring moves, and only in whole ticks.
  ["a tide clock on a ring that stands still", () => tick(start({ level: "w2-1" }), 30), (v) => (v.tideClock = 5)],
  ["a tide clock behind the play clock on World 6", tideMid, (v) => (v.tideClock -= 1)],
  ["a tide clock ahead of the play clock on World 6", tideMid, (v) => (v.tideClock += 1)],
  ["a fractional tide clock", tideMid, (v) => (v.tideClock += 0.5)],
  // No ball may overlap the float ring or touch the napping turtle inside it.
  ["a ball on the turtle, inside the ring", nearRing, (v) => (v.balls[0].y = 330)],
  ["a ball just inside the ring's 44 u reach", nearRing, (v) => (v.balls[0].y = RING_Y + RING_REACH - 0.01)],
  ["a ball overlapping the ring where the tide has carried it", tideMid, (v) => {
    const x = ringX(courtFor("w6-3", "solo"), v.tideClock);
    expect(x).toBeGreaterThan(230);
    // 40 u from the moving ring, but well clear of where a still ring would stand.
    v.balls[0].x = x;
    v.balls[0].y = RING_Y + 40;
    v.balls[0].vy = Math.abs(v.balls[0].vy);
  }],
  ["a ring cue on a court with no ring", solo, (v) => ((v.event = 1), (v.cue = "ring"))],
  // A ball carries spin only on a court with spin, and never more than the court's own.
  ["spin on a court with no spin", solo, (v) => (v.balls[0].spin = 5)],
  ["spin past the court's own", spun, (v) => (v.balls[0].spin = 34.3)],
  ["spin that is not a number", spun, (v) => (v.balls[0].spin = "1")],
  ["a waiting ball with spin", () => start({ level: "w4-2" }), (v) => (v.balls[0].spin = 1)],
  // Each serve is at the speed the points played so far allow.
  ["a serve faster than the points so far allow", breath, (v) => reserve(v.balls[0], servedAt(breath(), v.points[0] + v.points[1] + 1))],
  ["a serve slower than the points so far allow", breath, (v) => reserve(v.balls[0], servedAt(breath(), v.points[0] + v.points[1] - 1))],
  ["an opening serve at a ramped speed", waiting, (v) => reserve(v.balls[0], v.balls[0].serve * 1.01)],
  // Free Play keeps between one ball and as many as its tier has. The second ball here flies well
  // after its own drop-in could have ended, so only the count is wrong.
  ["Free Play with a second ball its tier does not have", freeRally, (v) => v.balls.push({ ...v.balls[0], x: 240 })],
  ["Free Play with no ball", () => start({ level: "endless" }), (v) => (v.balls = [])],
];

describe("BB1.03's rules", () => {
  for (const [name, make, damage] of TWIST_BREAKS)
    it(`refuse ${name}`, () => {
      const base = make();
      expect(validBeachPlay(base), "the undamaged state").toBe(true);
      const v = clone(base);
      damage(v);
      expect(validBeachPlay(v)).toBe(false);
    });

  it("accept every state reached on every level and Free Play, solo and together, Helper off and on", () => {
    let ticks = 0;
    for (const level of [...allLevelIds, "endless" as const])
      for (const [mode, helper] of [["solo", false], ["together", true]] as const) {
        const r = stressTwists(level, helper, mode, 1500, level.endsWith("-8") ? 1 / 60 : TICK);
        expect(r.invalid, `${level} ${mode} ${helper}`).toBe(0);
        ticks += r.ticks;
      }
    expect(ticks).toBeGreaterThanOrEqual(57 * 2 * 1500);
  });
});

describe("each damaged state is refused", () => {
  for (const [name, make, damage] of BREAKS)
    it(name, () => {
      const base = make();
      expect(validBeachPlay(base), "the undamaged state").toBe(true);
      const v = clone(base);
      damage(v);
      expect(validBeachPlay(v)).toBe(false);
    });

  it("refuses things that are not states at all", () => {
    for (const v of [null, undefined, 3, "state", [], { version: 1 }]) {
      expect(validBeachPlay(v)).toBe(false);
      expect(validState(v)).toBe(false);
    }
  });
});
