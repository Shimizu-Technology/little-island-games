/**
 * BB1.05 (issue #273): Free Play's six-tier ladder, the points that count toward it, the tier change
 * that waits for a moment with no live ball, the moving tide that starts with no jump, two-player
 * Free Play's ending and Finish (spec-beach-ball: "Free Play (`level === "endless"`)", Testing
 * Decisions item 12). Every test drives the engine through its public step and reads states.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { BREATH_TICKS, JOIN_TICKS, PARTY_TICKS, SERVE_WAIT_TICKS, STAGGER_TICKS, TIDE_RATE, TIDE_SWING } from "../src/arcade/games/beach-ball/play/constants";
import { courtFor, freeTierAt, freeTierStep, qualifyingPoints, ringX, serveSpeed } from "../src/arcade/games/beach-ball/play/court";
import {
  beachNextServe,
  beachPlayFixed,
  beachPlayResult,
  beachPlayStep,
  bibiResting,
  breathView,
  courtOf,
  live,
  validBeachPlay,
  type Ball,
  type BeachPlayState,
} from "../src/arcade/games/beach-ball/play/engine";
import { idleBibi } from "../src/arcade/games/beach-ball/play/shape";
import { allLevelIds } from "../src/arcade/types";
import { free, LEAVING_BOTTOM, LEAVING_TOP, playLadder, type LadderRun } from "./helpers/beach-free";
import { placedAt, play, send, settled, start, tick, TICK } from "./helpers/beach-play";
import { stressTwists } from "./helpers/beach-stress";

type Loose = Record<string, any>;
const clone = (s: BeachPlayState): Loose => JSON.parse(JSON.stringify(s));
const total = (s: BeachPlayState) => s.points[0] + s.points[1];
const ring = (s: BeachPlayState) => ringX(courtOf(s), s.tideClock);
const quiet = (s: BeachPlayState) => !s.balls.some(live);
/** Bibi's paddle parked at `x` by a script, so she leaves the rest of the court open. */
const parked = (s: BeachPlayState, x: number) => send(s, { type: "bibi", x });

/** Plays one tick at a time until `done`, checking every state, and returns the first state it holds for. */
function until(s: BeachPlayState, done: (t: BeachPlayState) => boolean, each: (t: BeachPlayState) => void = () => {}, limit = 5000) {
  for (let i = 0; i < limit; i++) {
    s = tick(s);
    expect(validBeachPlay(s)).toBe(true);
    each(s);
    if (done(s)) return s;
  }
  throw new Error("it never happened");
}
const untilPoint = (s: BeachPlayState, each?: (t: BeachPlayState) => void) => {
  const was = total(s);
  return until(s, (t) => total(t) !== was, each);
};

/** The issue's tier table, written out: tier, level, speed, balls, wind, spin, gusts, moving tide and float ring. */
const LADDER = [
  [0, "w1-1", 240, 1, 0, 0, false, false, false],
  [1, "w2-2", 258, 1, 12.8, 0, false, false, true],
  [2, "w3-4", 278, 2, 16.8, 0, false, false, true],
  [3, "w4-5", 296, 2, 20.4, 36.6, false, false, true],
  [4, "w5-7", 316, 2, 24.4, 42.6, true, false, true],
  [5, "w6-8", 334, 2, 28, 48, true, true, true],
] as const;

describe("the six tiers", () => {
  it("play the arcade table's own rows at round(k × 47 / 5), with the issue's numbers and no ramp", () => {
    const arcade = allLevelIds.filter((id) => !id.startsWith("learn-"));
    for (const [tier, level, speed, balls, wind, spin, gust, tide, pool] of LADDER) {
      expect(arcade[Math.round((tier * 47) / 5)], `tier ${tier}`).toBe(level);
      expect(freeTierStep(tier)).toBe(arcade.indexOf(level));
      for (const mode of ["solo", "together"] as const) {
        const c = courtFor("endless", mode, tier);
        expect(c, `tier ${tier} ${mode}`).toEqual({ ...courtFor(level, mode), target: mode === "solo" ? null : 7, ramp: 0 });
        expect([c.serve, c.balls, c.wind, c.spin, c.gust, c.tide, c.pool], `tier ${tier} ${mode}`).toEqual([speed, balls, wind, spin, gust, tide, pool]);
        // No ramp: the serve stays at the tier's speed however many points have been played.
        expect([0, 13, 99].map((n) => serveSpeed(c, false, n))).toEqual([speed, speed, speed]);
      }
      // The ring stands in the middle on every tier but the last.
      expect(ringX(courtFor("endless", "solo", tier), 700) === 180).toBe(!tide);
    }
  });

  it("step up every four qualifying points and stop at the last", () => {
    expect([0, 3, 4, 7, 8, 11, 12, 15, 16, 19, 20, 23, 24, 500].map(freeTierAt)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 5, 5]);
    expect(qualifyingPoints("solo", [3, 10])).toBe(3);
    expect(qualifyingPoints("together", [3, 10])).toBe(13);
  });
});

describe("the points that count", () => {
  it("are the child's own in a solo match: ten points for Bibi leave the first tier calm, and the child's fourth steps it up", () => {
    let s = start({ level: "endless" });
    // The child's finger holds the paddle in the corner, so every serve toward them scores for Bibi.
    for (let n = 1; n <= 10; n++) {
      s = send(s, { type: "down", id: 1, x: s.balls[0].vx > 0 ? 43 : 317, y: 535 });
      s = untilPoint(s, (t) => expect([t.tier, t.pendingTier, t.balls.length]).toEqual([0, null, 1]));
      expect(s.points).toEqual([0, n]);
      s = send(s, { type: "up", id: 1 });
    }
    expect(courtOf(s)).toMatchObject({ serve: 240, balls: 1, wind: 0, spin: 0, pool: false, tide: false });
    expect([beachNextServe(s), s.score, s.phase]).toEqual([240, 0, "play"]);
    const third = untilPoint(parked(free("solo", [2, 10], [LEAVING_TOP]), 300));
    expect([third.points, third.tier]).toEqual([[3, 10], 0]);
    const fourth = untilPoint(parked(free("solo", [3, 10], [LEAVING_TOP]), 300));
    expect([fourth.points, fourth.tier]).toEqual([[4, 10], 1]);
  });

  it("are both players' together in a two-player match", () => {
    const scored = untilPoint(free("together", [1, 2], [LEAVING_BOTTOM]));
    expect([scored.points, scored.tier]).toEqual([[1, 3], 1]);
    expect(untilPoint(free("together", [0, 2], [LEAVING_BOTTOM])).tier).toBe(0);
  });
});

describe("a threshold point that leaves no ball live", () => {
  it("applies the tier at once and keeps that ball's whole 1.80 s breath on the new court", () => {
    const before = parked(free("solo", [3, 1], [LEAVING_TOP]), 300),
      scored = untilPoint(before);
    expect([scored.tier, scored.pendingTier]).toEqual([1, null]);
    // The ball waits on the tide-pool court's own lane, at its speed, and still serves the side that conceded.
    const [b] = scored.balls;
    expect(b).toMatchObject({ x: 132, y: 250, wait: BREATH_TICKS, held: false, serve: 258, point: { seat: 0 } });
    expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(258, 9);
    expect(b.vy).toBeLessThan(0);
    expect(breathView(scored, 0)).toMatchObject({ ring: null, scorer: 0, pop: 1 });
    expect(breathView(tick(scored, 499), 0).ring).toBeNull();
    expect(breathView(tick(scored, 500), 0).ring).toBe(3);
    expect(tick(scored, 899).balls[0].wait).toBe(1);
    expect(tick(scored, 900).balls[0].wait).toBe(0);
    expect(tick(scored, 901).balls[0].y).toBeLessThan(250);
  });

  it("brings in the second ball at the third tier, 0.60 s behind the first and served the other way", () => {
    for (const s of [untilPoint(parked(free("solo", [7, 2], [LEAVING_TOP]), 300)), untilPoint(free("together", [2, 5], [LEAVING_BOTTOM]))]) {
      expect([s.tier, s.balls.length]).toEqual([2, 2]);
      expect(s.balls[0]).toMatchObject({ x: 132, y: 250, wait: BREATH_TICKS, serve: 278 });
      expect(s.balls[1]).toMatchObject({ x: 228, y: 350, wait: JOIN_TICKS, serve: 278, goals: 0, point: null, rally: 0, spin: 0 });
      expect(Math.sign(s.balls[1].vy)).toBe(-Math.sign(s.balls[0].vy));
      const rings = (n: number) => [0, 1].map((i) => breathView(tick(s, n), i).ring);
      expect([rings(499), rings(500), rings(799)[1], rings(800)[1]]).toEqual([[null, null], [3, null], null, 3]);
      expect(tick(s, 900).balls.map((b) => b.wait)).toEqual([0, STAGGER_TICKS]);
      expect(tick(s, 1200).balls.map(live)).toEqual([true, true]);
      until(s, (t) => t.balls.every(live));
    }
  });

  it("applies at once when both balls score on the same tick, or when the other ball is already in its breath", () => {
    const both = untilPoint(parked(free("solo", [10, 0], [LEAVING_TOP, { ...LEAVING_TOP, x: 300, goals: 2 }]), 180));
    expect([both.points, both.tier, both.pendingTier]).toEqual([[12, 0], 3, null]);
    expect(both.balls.map((b) => [b.wait, b.held, b.serve])).toEqual([[900, false, 296], [900, false, 296]]);
    // Ball 2 scored 0.60 s ago. The twelfth point changes neither ball's breath.
    let s = parked(free("solo", [10, 0], [{ ...LEAVING_TOP, y: 170 }, { ...LEAVING_TOP, x: 300, goals: 2 }]), 180);
    s = untilPoint(s);
    expect([s.points[0], s.tier, s.pendingTier]).toEqual([11, 2, null]);
    const was = untilPoint(s);
    expect([was.points[0], was.tier, was.pendingTier]).toEqual([12, 3, null]);
    expect(was.balls[0].wait).toBe(BREATH_TICKS);
    const since = was.tick - s.tick;
    expect(since).toBeGreaterThan(250);
    expect(was.balls[1]).toMatchObject({ wait: BREATH_TICKS - since, held: false });
    expect(tick(was, 100).balls.map((b) => b.wait)).toEqual([800, 800 - since]);
  });

  it("never waits on a one-ball tier", () => {
    for (const points of [[3, 0], [7, 0]] as [number, number][]) {
      const s = untilPoint(parked(free("solo", points, [LEAVING_TOP]), 300), (t) => expect(t.pendingTier).toBeNull());
      expect(s.tier).toBe(freeTierAt(points[0] + 1));
    }
  });
});

/**
 * The spec's quiet-moment fixture: the child has 19 points on Tier 4, Ball 1 is about to score the
 * 20th, and Ball 2 is rising past the float ring's right side, through x = 180..244 at y = 300.
 */
const nineteen = (over: Partial<Ball> = {}) => parked(free("solo", [19, 6], [LEAVING_TOP, { x: 232, y: 340, vx: 0, vy: -300, goals: 9, ...over }]), 60);

describe("a tier change waiting for a quiet moment", () => {
  it("keeps Tier 4 and its still ring until Ball 2 finishes, then starts Tier 5's tide from x = 180 with no jump", () => {
    const before = nineteen();
    expect([before.tier, courtOf(before).tide, ring(before)]).toEqual([4, false, 180]);
    const twenty = untilPoint(before);
    expect([twenty.points, twenty.tier, twenty.pendingTier]).toEqual([[20, 6], 4, 5]);
    let nearRing = 0,
      held = 0;
    const applied = until(
      twenty,
      (t) => t.tier === 5,
      (t) => {
        if (t.tier === 5) return;
        // The old tier holds while Ball 2 is live: its court, its still ring, and its own speed.
        expect([t.tier, t.pendingTier, t.tideClock, ring(t), t.points[0]]).toEqual([4, 5, 0, 180, 20]);
        expect(courtOf(t)).toMatchObject({ serve: 316, wind: 24.4, spin: 42.6, gust: true, tide: false });
        expect([live(t.balls[1]), t.balls[1].serve]).toEqual([true, 316]);
        if (Math.abs(t.balls[1].y - 300) < 1 && t.balls[1].x > 180 && t.balls[1].x < 244) nearRing++;
        // Ball 1 runs the first 1.00 s of its breath, and then stands just before its drop-in ring.
        const since = t.tick - twenty.tick;
        expect([t.balls[0].wait, t.balls[0].held]).toEqual([Math.max(900 - since, SERVE_WAIT_TICKS), since >= 500]);
        expect(breathView(t, 0).ring).toBeNull();
        if (t.balls[0].held) held++;
      }
    );
    expect(nearRing).toBeGreaterThan(0);
    expect(held).toBeGreaterThan(20);
    // The instant no ball is live, after one extra point, the last tier applies with its tide at 0.
    expect([applied.points, applied.pendingTier, quiet(applied)]).toEqual([[21, 6], null, true]);
    expect([applied.tideClock, ring(applied), courtOf(applied).tide]).toEqual([0, 180, true]);
    expect(applied.balls.map((b) => [b.x, b.y, b.serve])).toEqual([[132, 250, 334], [228, 350, 334]]);
    for (const b of applied.balls) expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(334, 9);

    // The two drop-in rings are 0.60 s apart, and Ball 2, which has just scored, keeps its whole breath.
    const shown: number[][] = [[], []],
      launched = [0, 0];
    let last = ring(applied);
    until(
      applied,
      (t) => t.tick - applied.tick === 2000 || total(t) > total(applied),
      (t) => {
        const since = t.tick - applied.tick;
        expect(t.tideClock).toBe(since);
        // The ring glides from x = 180 at no more than 41.6 u/s.
        expect(ring(t)).toBe(180 + Math.sin(since * TICK * TIDE_RATE) * TIDE_SWING);
        expect(Math.abs(ring(t) - last)).toBeLessThanOrEqual(TIDE_SWING * TIDE_RATE * TICK + 1e-9);
        last = ring(t);
        t.balls.forEach((b, i) => {
          if (b.point !== null && breathView(t, i).ring !== null) shown[i].push(since);
          if (launched[i] === 0 && live(b)) launched[i] = since;
        });
      }
    );
    expect([shown[0][0], shown[1][0]]).toEqual([200, 500]);
    expect(shown[1][0] - shown[0][0]).toBe(STAGGER_TICKS);
    expect(launched).toEqual([600, BREATH_TICKS]);
  });

  it("applies when Bibi ends the rally too, and that point does not count toward the ladder", () => {
    const twenty = untilPoint(nineteen({ x: 40, y: 330, vy: 300 })),
      applied = untilPoint(twenty);
    expect([twenty.pendingTier, applied.points, applied.tier, applied.tideClock]).toEqual([5, [20, 7], 5, 0]);
  });

  it("gives a ball still in the first second of its breath no extra wait", () => {
    const twenty = untilPoint(nineteen({ y: 150 })),
      applied = untilPoint(twenty),
      since = applied.tick - twenty.tick;
    expect(since).toBeLessThan(500);
    expect([applied.tier, applied.balls[0].wait, applied.balls[0].held, applied.balls[1].wait]).toEqual([5, 900 - since, false, 900]);
    expect(tick(applied, 900 - since).balls[0].wait).toBe(0);
  });

  it("waits at most one extra point, where the same two balls on a level take turns and are never both still", () => {
    // Ball 2 climbs so slowly that Ball 1's whole breath ends before it scores.
    const slow: Partial<Ball> = { x: 300, y: 330, vx: 219, vy: -153 },
      level = start({ level: "w4-5" }),
      turns = parked(
        placedAt(level, { ...level, tick: 2000, balls: [{ ...level.balls[0], wait: 0, ...LEAVING_TOP }, { ...level.balls[1], wait: 0, ...slow }] }),
        60
      ),
      one = untilPoint(turns),
      two = untilPoint(one, (t) => expect(quiet(t)).toBe(false));
    expect(two.tick - one.tick).toBeGreaterThan(BREATH_TICKS);
    // On the level, Ball 1 is served again and scores its second point while Ball 2 is still in flight.
    expect([two.points, two.balls.map((b) => b.goals), live(two.balls[1]), quiet(two)]).toEqual([[2, 0], [2, 0], true, false]);

    const threshold = untilPoint(parked(free("solo", [15, 0], [LEAVING_TOP, { ...slow, goals: 7 }]), 60));
    expect([threshold.points[0], threshold.tier, threshold.pendingTier]).toEqual([16, 3, 4]);
    const next = untilPoint(threshold, (t) => expect(live(t.balls[0])).toBe(false));
    expect(next.tick - threshold.tick).toBeGreaterThan(BREATH_TICKS);
    // In Free Play Ball 1 is still held, so the next point is Ball 2's and is the quiet moment.
    expect(next.balls.map((b) => b.goals)).toEqual([threshold.balls[0].goals, threshold.balls[1].goals + 1]);
    expect([total(next), next.tier, next.pendingTier, quiet(next)]).toEqual([total(threshold) + 1, 4, null, true]);
  });

  it("holds the first ball for as long as the other one's rally lasts, and counts no more points for it", () => {
    let s = untilPoint(parked(free("solo", [11, 0], [LEAVING_TOP, { x: 250, y: 300, vx: 0, vy: 250, goals: 3 }]), 180));
    s = send(s, { type: "down", id: 1, x: s.paddles[0].x, y: 535 });
    for (let i = 0; i < 6000; i++) {
      // Both paddles stand under Ball 2, so every return goes straight back.
      s = tick(send(s, { type: "move", id: 1, x: s.balls[1].x, y: 535 }, { type: "bibi", x: s.balls[1].x }));
      expect(validBeachPlay(s)).toBe(true);
    }
    expect([s.points, s.tier, s.pendingTier, s.balls[0].held, s.balls[0].wait]).toEqual([[12, 0], 2, 3, true, SERVE_WAIT_TICKS]);
    expect(s.balls[1].rally).toBeGreaterThan(5);
    s = untilPoint(parked(send(s, { type: "up", id: 1 }), s.balls[1].x < 180 ? 310 : 50));
    expect([s.tier, s.pendingTier]).toEqual([3, null]);
  });

  it("freezes with a pause, follows the Helper switch, and goes on to the new tier's Helper speed", () => {
    const held = tick(untilPoint(nineteen({ y: 350 })), 520);
    expect([held.balls[0].held, held.pendingTier]).toEqual([true, 5]);
    const paused = send(held, { type: "pause" });
    expect(tick(paused, 400).balls).toEqual(held.balls);
    // Ball 2 is still live, so coming back waits for a tap.
    expect(send(paused, { type: "resume" }).hold).toBe("tap");
    let s = send(held, { type: "helper", on: true });
    expect(s.balls[0]).toMatchObject({ held: true, wait: SERVE_WAIT_TICKS });
    expect(s.balls[0].serve).toBeCloseTo(316 * 0.84, 9);
    s = untilPoint(s);
    expect(s.tier).toBe(5);
    for (const b of s.balls) expect(b.serve).toBeCloseTo(334 * 0.84, 9);
    // With no ball live, coming back goes straight on, and the held ball is still let go on time.
    expect(s.balls[0].held).toBe(true);
    const back = send(s, { type: "pause" }, { type: "resume" });
    expect(back.hold).toBe("none");
    expect(tick(back, 199).balls[0].held).toBe(true);
    expect(tick(back, 200).balls[0]).toMatchObject({ held: false, wait: SERVE_WAIT_TICKS });
  });

  it("leaves Bibi's own rules alone: she tires and rests the same on a Free Play tier, until the next point", () => {
    // Her eighth return puts her to rest, and the next ball passes her dimmed paddle.
    const hits = { hits: 8, ballRally: 8, score: 880, event: 16, cue: "paddle" as const },
      s = free("solo", [8, 0], [{ x: 180, y: 200, vx: 0, vy: -278, rally: 8 }, { x: 300, y: 200, vx: 0, vy: 278 }], { ...hits, bibi: { ...idleBibi(), returns: 8 } });
    expect(bibiResting(s.bibi)).toBe(true);
    const scored = untilPoint(s);
    expect([scored.points, scored.hits, scored.bibi.returns, scored.tier]).toEqual([[9, 0], 8, 0, 2]);
  });
});

describe("two-player Free Play", () => {
  it("applies Tier 3 at 6–6 once no ball is live", () => {
    // Both ways to reach 6–6 with no ball live: on one tick, and with the other ball in its breath.
    const both = untilPoint(free("together", [5, 5], [LEAVING_TOP, { ...LEAVING_BOTTOM, goals: 2 }]));
    expect([both.points, both.tier, both.phase]).toEqual([[6, 6], 3, "play"]);
    const eleven = untilPoint(free("together", [5, 5], [LEAVING_TOP, { x: 40, y: 480, vx: 0, vy: 300, goals: 2 }]));
    expect([eleven.points, eleven.tier]).toEqual([[6, 5], 2]);
    const twelve = untilPoint(eleven);
    expect([twelve.points, twelve.tier, twelve.pendingTier]).toEqual([[6, 6], 3, null]);
    expect(courtOf(twelve)).toMatchObject({ serve: 296, spin: 36.6, target: 7 });
  });

  it("waits at 6–6 while a ball is live, and the next point ends the match on the old tier", () => {
    const six = untilPoint(free("together", [6, 5], [LEAVING_BOTTOM, { x: 40, y: 300, vx: 0, vy: 300, goals: 2 }]));
    expect([six.points, six.tier, six.pendingTier, six.phase]).toEqual([[6, 6], 2, 3, "play"]);
    const won = untilPoint(six);
    expect(won).toMatchObject({ points: [6, 7], tier: 2, pendingTier: null, phase: "celebrate", winner: 1 });
    expect(won.balls.some((b) => b.held)).toBe(false);
    expect(beachPlayFixed(won)!.result).toMatchObject({ cleared: true, outcome: "cleared", stars: 1, detail: "6 : 7 · best rally 0" });
    const done = until(won, (t) => t.phase !== "celebrate");
    expect([done.phase, done.winner]).toEqual(["cleared", 1]);
  });

  it("plays on past 7–7 when both balls tie at opposite ends on one tick, and ends at 8–7", () => {
    const tie = untilPoint(free("together", [6, 6], [LEAVING_TOP, { ...LEAVING_BOTTOM, goals: 3 }]));
    expect(tie).toMatchObject({ points: [7, 7], tier: 3, pendingTier: null, phase: "play", winner: null });
    const lead = untilPoint(free("together", [7, 7], [LEAVING_TOP, { x: 300, y: 300, vx: 0, vy: 300, goals: 4 }]));
    expect(lead).toMatchObject({ points: [8, 7], phase: "celebrate", winner: 0 });
    // Two points for one side on one tick both count before the match is judged.
    expect(untilPoint(free("together", [7, 7], [LEAVING_TOP, { ...LEAVING_TOP, x: 300, goals: 4 }]))).toMatchObject({ points: [9, 7], phase: "celebrate", winner: 0 });
    // Seven points without the lead never come up: 7–6 ends the match, and so does 7–0 on one ball.
    expect(untilPoint(free("together", [6, 0], [LEAVING_TOP]))).toMatchObject({ points: [7, 0], tier: 1, phase: "celebrate", winner: 0 });
    // The eighth point can end the match before the tier it reaches is ever played.
    expect(untilPoint(free("together", [6, 1], [LEAVING_TOP]))).toMatchObject({ points: [7, 1], tier: 1, pendingTier: null, phase: "celebrate" });
  });
});

describe("Finish", () => {
  it("ends a solo match cleanly with its score, no level stars and an outcome of stopped, even while a tier waits", () => {
    const held = tick(untilPoint(nineteen({ y: 350 })), 520);
    for (const s of [held, untilPoint(parked(free("solo", [3, 1], [LEAVING_TOP]), 300)), start({ level: "endless" })]) {
      const end = send(s, { type: "finish" });
      expect(validBeachPlay(end)).toBe(true);
      expect([end.phase, end.score, end.points, end.tier, end.pendingTier, end.balls]).toEqual(["stopped", s.score, s.points, s.tier, s.pendingTier, s.balls]);
      expect(beachPlayResult(end)).toEqual({
        cleared: false,
        outcome: "stopped",
        stars: 0,
        score: s.score,
        detail: `${s.points[0]} : ${s.points[1]} · best rally 0`,
        facts: { rally: 0 },
        helped: false,
        winner: null,
      });
      expect(beachPlayFixed(end)!.result).toEqual(beachPlayResult(end));
      // Nothing moves again after Finish, and no celebration runs.
      expect(beachPlayStep(end, { type: "tick" }, 1)).toBe(end);
      expect(PARTY_TICKS * end.party).toBe(0);
    }
  });
});

describe("the known 20-point ladder match", () => {
  // The seeded match is played once through touches, with Bibi making her own moves.
  let run: LadderRun,
    last = 180,
    jump = 0;
  beforeAll(() => {
    run = playLadder(21, {}, (s, before) => {
      const x = ring(s);
      // The most the ring may move in this frame is its top speed, 41.6 u/s, for the frame's ticks.
      jump = Math.max(jump, Math.abs(x - last) - (s.tick - before.tick) * TICK * TIDE_SWING * TIDE_RATE);
      last = x;
    });
  });

  it("steps through every tier in order with Bibi scoring in between, and the ring never jumps", () => {
    expect(run.changes.map((c) => c.tier)).toEqual([1, 2, 3, 4, 5]);
    const served = run.changes.map((c) => [courtOf(c.state).serve, c.state.balls.length]);
    expect(served).toEqual(LADDER.slice(1).map(([, , speed, balls]) => [speed, balls]));
    run.changes.forEach((c, k) => {
      const extra = c.points[0] - (k + 1) * 4;
      // One-ball tiers wait for no extra point, and two-ball tiers for at most one.
      expect(extra, `tier ${c.tier}`).toBeGreaterThanOrEqual(0);
      expect(extra, `tier ${c.tier}`).toBeLessThanOrEqual(k < 2 ? 0 : 1);
      expect(quiet(c.state)).toBe(true);
    });
    // Bibi scored at least one point before every step but could never bring one on.
    const bibi = run.changes.map((c) => c.points[1]);
    expect(bibi[0]).toBeGreaterThan(0);
    for (let k = 1; k < bibi.length; k++) expect(bibi[k], `step ${k + 1}`).toBeGreaterThan(bibi[k - 1]);
    expect(run.end.points[0]).toBeGreaterThanOrEqual(21);
    // The tide began within one 60 Hz frame of the last step, from x = 180.
    const tide = run.changes[4].state;
    expect(tide.tideClock).toBeLessThan(9);
    expect(Math.abs(ring(tide) - 180)).toBeLessThan(0.8);
    expect(jump).toBeLessThan(1e-9);
    expect(run.end.bibi.scripted).toBe(false);
  });

  it("replays to the same state however time is cut into steps", () => {
    for (const pattern of [[TICK], [1 / 120], [0.004, 0.0131, 0.0007], [1]])
      expect(settled(play(start({ level: "endless", seed: 20 }), run.inputs, run.time, pattern)), `${pattern}`).toEqual(settled(run.end));
  });

  it("finishes with its score kept and no stars", () => {
    const end = send(run.end, { type: "finish" }),
      result = beachPlayResult(end)!;
    expect(result).toMatchObject({ outcome: "stopped", stars: 0, score: end.hits * 10 + end.points[0] * 100 });
  });
});

describe("Free Play over long matches", () => {
  it("keeps every state valid and every wait within one extra point, at every strength and with Helper", () => {
    let waits = 0;
    for (const [strength, helper] of [["gentle", true], ["steady", false], ["zippy", false]] as const) {
      const run = playLadder(26, { strength, helper, seed: 31 }, (s, before) => {
        if (s.pendingTier === null) return;
        waits++;
        expect(s.points[0]).toBe(s.pendingTier * 4);
        expect(s.balls.length).toBe(2);
        if (before.pendingTier === null) expect(total(s)).toBeGreaterThan(total(before));
      });
      expect(run.changes.map((c) => c.tier), strength).toEqual([1, 2, 3, 4, 5]);
      run.changes.forEach((c) => expect(c.points[0] - c.tier * 4).toBeLessThanOrEqual(c.tier < 3 ? 0 : 1));
    }
    expect(waits).toBeGreaterThan(0);
  });

  it("passes the twist stress driver's checks as it climbs, solo and together", () => {
    for (const [mode, helper] of [["solo", false], ["together", true]] as const) {
      const r = stressTwists("endless", helper, mode, 150_000, 1 / 60);
      expect([r.invalid, r.ringOverlaps, r.slowAlong, r.weakWalls], mode).toEqual([0, 0, 0, 0]);
      // The solo run climbed all the way to the moving tide and through its whole swing.
      if (mode === "solo") expect(r.ringSpan.map(Math.round)).toEqual([116, 244]);
    }
  });
});

/** Moves a state's balls to another tier's serve speed, so only the tier itself is wrong. */
const retier = (v: Loose, tier: number) => {
  v.tier = tier;
  for (const b of v.balls) {
    const k = courtFor("endless", v.mode, tier).serve / b.serve;
    b.serve *= k;
    b.vx *= k;
    b.vy *= k;
  }
};
/** One more point for `seat`, ended by this ball. */
const add = (v: Loose, seat: 0 | 1, ball: number) => {
  v.points[seat]++;
  v.balls[ball].goals++;
  v.event++;
  v.cue = "point";
  if (seat === 0 || v.mode === "together") v.score += 100;
};
const ASIDE: Partial<Ball> = { x: 300, y: 200, vx: 0, vy: 290 };
/** Two balls live on the solo tier these points reach. */
const pair = (points: [number, number]) => free("solo", points, [{ ...ASIDE, x: 60 }, { ...ASIDE, goals: 1 }]);
const holding = () => tick(untilPoint(nineteen({ y: 350 })), 520);
const released = () => untilPoint(holding());
const joining = () => untilPoint(parked(free("solo", [7, 0], [LEAVING_TOP]), 300));
const wonPair = () => untilPoint(free("together", [6, 5], [LEAVING_TOP, { ...ASIDE, goals: 1 }]));
const wonSingle = () => untilPoint(free("together", [6, 1], [LEAVING_TOP]));
const wonAtTierThree = () => {
  // Ball 2 is 1.00 s into the breath of the twelfth point when Ball 1 wins the match.
  const s = free("together", [6, 6], [LEAVING_TOP, { ...ASIDE, goals: 3 }]),
    [x, y] = [228, 350],
    waiting: Ball = { ...s.balls[1], x, y, vx: 0, vy: 296, wait: 400 + 4, point: { seat: 1, x: 300 } },
    won = until({ ...s, balls: [s.balls[0], waiting] }, (t) => t.phase === "celebrate");
  return { ...won, balls: [won.balls[0], { ...won.balls[1], wait: SERVE_WAIT_TICKS }] };
};

const BREAKS: [string, () => BeachPlayState, (v: Loose) => void][] = [
  // The active and the pending tier.
  ["a tier on a level", () => start({ level: "w2-2" }), (v) => (v.tier = 1)],
  ["a pending tier on a level", () => start({ level: "w2-2" }), (v) => (v.pendingTier = 1)],
  ["a tier above the points", () => pair([9, 0]), (v) => retier(v, 3)],
  ["a tier below the points with nothing pending", () => pair([13, 0]), (v) => retier(v, 2)],
  ["a tier that Bibi's points brought on", () => pair([9, 5]), (v) => retier(v, 3)],
  ["a pending tier the points have not reached", () => pair([9, 0]), (v) => (v.pendingTier = 3)],
  ["a pending tier two steps up", holding, (v) => retier(v, 3)],
  ["a pending tier past the last", () => pair([23, 0]), (v) => {
    add(v, 0, 0);
    Object.assign(v.balls[0], { x: 132, y: 250, vx: 0, vy: -334, wait: 600, point: { seat: 0, x: 60 } });
    v.pendingTier = 6;
  }],
  ["a tier still pending after its extra point", holding, (v) => add(v, 0, 0)],
  ["a pending tier with no live ball", () => tick(untilPoint(parked(free("solo", [10, 0], [LEAVING_TOP, { ...LEAVING_TOP, x: 300, goals: 1 }]), 180)), 5), (v) => (retier(v, 2), (v.pendingTier = 3))],
  ["a pending tier that no scoring ball waits with", () => pair([11, 0]), (v) => (add(v, 0, 0), (v.pendingTier = 3))],
  ["a pending tier on a won match", wonPair, (v) => (v.pendingTier = 3)],
  ["a won match on a tier its last tick could not have played", wonPair, (v) => retier(v, 3)],
  ["a won one-ball match a tier behind", wonSingle, (v) => (add(v, 1, 0), (v.cue = "clear"))],
  // The held ball.
  ["a hold that is not a boolean", () => pair([9, 0]), (v) => (v.balls[0].held = 0)],
  ["a ball in its drop-in ring while a tier is pending", holding, (v) => Object.assign(v.balls[0], { held: false, wait: 399 })],
  ["a ball at its held moment that is not held", holding, (v) => (v.balls[0].held = false)],
  ["a ball held too early in its breath", holding, (v) => (v.balls[0].wait = 450)],
  ["a ball still held when its ring should have started", released, (v) => ((v.balls[1].wait = 700), (v.tideClock = 200))],
  ["a ball held on the first two-ball tier", () => untilPoint(untilPoint(parked(free("solo", [8, 0], [LEAVING_TOP, { x: 40, y: 300, vx: 0, vy: 300 }]), 300))), (v) => Object.assign(v.balls[0], { held: true, wait: SERVE_WAIT_TICKS })],
  ["a ball held two points after its tier applied", () => tick(untilPoint(holdingThree()), 5), (v) => add(v, 0, 0)],
  ["a ball held after the match is won", wonAtTierThree, (v) => (v.balls[1].held = true)],
  // The second ball.
  ["one ball on a two-ball tier", () => pair([9, 0]), (v) => ((v.balls[0].goals += 1), v.balls.pop())],
  ["a second ball that ended points from before it joined", () => pair([9, 0]), (v) => ((v.balls[0].goals = 7), (v.balls[1].goals = 2))],
  ["a second ball that joined before eight points could be scored", () => ({ ...pair([9, 0]), tick: 8809 }), (v) => (v.tick = 8808)],
  ["a second ball still joining a point later", joining, (v) => add(v, 0, 0)],
  ["a joining ball out of step with the first", joining, (v) => (v.balls[1].wait -= 1)],
  ["a joining ball served the same way as the first", joining, (v) => (v.balls[1].vy *= -1)],
  ["a joining ball that outlasts its drop-in", () => tick(joining(), 901), (v) => (v.balls[1].wait = 301)],
  ["a joining ball served toward Bibi", () => tick(joining(), 901), (v) => (v.balls[1].vy *= -1)],
  // The tide's own clock.
  ["a tide clock on a tier whose ring stands still", () => pair([17, 0]), (v) => (v.tideClock = 5)],
  ["a tide clock that started over while balls are live", () => pair([21, 0]), (v) => (v.tideClock = 100)],
  ["a tide clock out of step with the breath it started in", released, (v) => (v.tideClock = 3)],
  ["a tide that began before twenty points could be scored", () => ({ ...pair([21, 0]), tideClock: 60_000 - 12_114 }), (v) => (v.tideClock += 1)],
];
/** Tier 3 is pending with Ball 1 held, and Ball 2 is about to score the extra point. */
function holdingThree() {
  const s = tick(untilPoint(parked(free("solo", [11, 0], [LEAVING_TOP, { x: 300, y: 320, vx: 0, vy: -300, goals: 1 }]), 60)), 505);
  expect([s.pendingTier, s.balls[0].held]).toEqual([3, true]);
  return s;
}

describe("the validator refuses", () => {
  for (const [name, make, damage] of BREAKS)
    it(name, () => {
      const base = make();
      expect(validBeachPlay(base), "the undamaged state").toBe(true);
      const v = clone(base);
      damage(v);
      expect(validBeachPlay(v)).toBe(false);
    });
});
