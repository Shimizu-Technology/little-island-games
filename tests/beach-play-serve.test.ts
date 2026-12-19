/**
 * BB1.02 (issue #270): the opening faceoff, the 1.80 s point breath with its drop-in ring and
 * catch-up serve, two balls that score on their own, Match point, the tie at the target, and the
 * 1.60 s celebration that fixes the result (spec-beach-ball: "Serve flow, point breath, Match
 * Point, and match-end celebration" and "Testing Decisions" 8 and 9).
 */
import { describe, expect, it } from "vitest";
import { BREATH_TICKS, PARTY_TICKS, SERVE_WAIT_TICKS, STAGGER_TICKS } from "../src/arcade/games/beach-ball/play/constants";
import { courtFor, serveSpot } from "../src/arcade/games/beach-ball/play/court";
import {
  beachPlayFixed,
  beachPlayResult,
  beachPlayStep,
  breathView,
  ribbonShown,
  validBeachPlay,
  type Ball,
  type BeachPlayState,
} from "../src/arcade/games/beach-ball/play/engine";
import { placedAt, rally, send, servedAt, start, tick, type Options } from "./helpers/beach-play";

/** The score, events and cue a match at these points has, with `hits` paddle hits so far. */
function story(o: Options, points: [number, number], hits = 0): Partial<BeachPlayState> {
  const goals = o.mode === "together" ? points[0] + points[1] : points[0];
  return { points, hits, ballRally: hits, score: hits * 10 + goals * 100, event: hits + points[0] + points[1], cue: points[0] + points[1] > 0 ? "point" : hits > 0 ? "paddle" : "ready", tick: 40 * SERVE_WAIT_TICKS };
}

/** A two-ball match under way with both balls live as given; `goals` says which ball ended each point. */
function pair(b0: Partial<Ball>, b1: Partial<Ball>, o: Options, over: Partial<BeachPlayState> = {}, goals?: [number, number]): BeachPlayState {
  const s = start(o),
    points = over.points ?? [0, 0],
    played = points[0] + points[1],
    [g0, g1] = goals ?? [played, 0],
    // A ball that has ended points was last served after the latest of them.
    serve = (b: Ball, g: number) => (g === 0 ? b.serve : servedAt(s, played));
  return placedAt(s, { ...s, ...over, balls: [{ ...s.balls[0], wait: 0, goals: g0, serve: serve(s.balls[0], g0), ...b0 }, { ...s.balls[1], wait: 0, goals: g1, serve: serve(s.balls[1], g1), ...b1 }] });
}

/** Ticks until the score changes, returning the state on the tick the point landed. */
function untilPoint(s: BeachPlayState, limit = 2000) {
  const was = s.points[0] + s.points[1];
  for (let i = 0; i < limit; i++) {
    s = tick(s);
    if (s.points[0] + s.points[1] !== was) return s;
  }
  throw new Error("no point was scored");
}

/** A ball about to leave the top end, so Seat 0 scores, with Bibi standing well away from it. */
const toTop = (o: Options, points: [number, number], hits = 0) => send(rally({ x: 60, y: -10, vx: 0, vy: -300 }, o, story(o, points, hits)), { type: "bibi", x: 300 });
/** A ball about to leave the bottom end, so Seat 1 scores. */
const toBottom = (o: Options, points: [number, number], hits = 0) => rally({ x: 300, y: 610, vx: 0, vy: 300 }, o, story(o, points, hits));

describe("the opening faceoff", () => {
  it("drops Ball 1 onto the middle of an open court through a shrinking 0.80 s ring, then serves it gently toward Seat 0", () => {
    const s = start();
    expect(s.balls).toHaveLength(1);
    expect(s.balls[0]).toMatchObject({ x: 180, y: 300, wait: SERVE_WAIT_TICKS, goals: 0, point: null, rally: 0, serve: 240 });
    expect(s.balls[0].vy).toBeGreaterThan(0);
    expect(SERVE_WAIT_TICKS).toBe(400);
    expect(breathView(s, 0)).toEqual({ ring: 3, scorer: null, splash: null, pop: null });
    expect(breathView(tick(s, 200), 0).ring).toBeCloseTo(2, 12);
    // While the ring shrinks nothing but its clock moves: the ball cannot be hit and cannot score.
    const almost = tick(s, SERVE_WAIT_TICKS - 1);
    expect({ ...almost.balls[0], wait: 0 }).toEqual({ ...s.balls[0], wait: 0 });
    expect(almost.event).toBe(0);
    expect(breathView(almost, 0).ring).toBeCloseTo(1 + 2 / SERVE_WAIT_TICKS, 12);
    const solid = tick(almost);
    expect(solid.balls[0]).toMatchObject({ x: 180, y: 300, wait: 0 });
    expect(breathView(solid, 0).ring).toBeNull();
    expect(tick(solid).balls[0].y).toBeGreaterThan(300);
  });

  it("serves from Ball 1's lane on a tide-pool court", () => {
    expect(courtFor("w2-1", "solo")).toMatchObject({ balls: 1, pool: true });
    expect(start({ level: "w2-1" }).balls[0]).toMatchObject({ x: 132, y: 250, wait: SERVE_WAIT_TICKS });
    expect(serveSpot(courtFor("w1-1", "solo"), 0)).toEqual([180, 300]);
    expect(serveSpot(courtFor("w5-1", "solo"), 1)).toEqual([228, 350]);
  });

  it("drops Ball 2 0.60 s later on the other lane, toward Seat 1, on a two-ball court", () => {
    const s = start({ level: "w3-1" });
    expect(s.balls).toHaveLength(2);
    expect(s.balls[0]).toMatchObject({ x: 132, y: 250, wait: SERVE_WAIT_TICKS });
    expect(s.balls[1]).toMatchObject({ x: 228, y: 350, wait: SERVE_WAIT_TICKS + STAGGER_TICKS });
    expect(s.balls[0].vy).toBeGreaterThan(0);
    expect(s.balls[1].vy).toBeLessThan(0);
    // Ball 2's ring appears 0.60 s in and is solid 0.80 s after that.
    expect(breathView(tick(s, STAGGER_TICKS - 1), 1).ring).toBeNull();
    expect(breathView(tick(s, STAGGER_TICKS), 1).ring).toBe(3);
    const first = tick(s, SERVE_WAIT_TICKS + 1);
    expect(first.balls[0].y).toBeGreaterThan(250);
    expect(first.balls[1]).toMatchObject({ x: 228, y: 350 });
    const second = tick(s, SERVE_WAIT_TICKS + STAGGER_TICKS + 1);
    expect(second.balls[1].y).toBeLessThan(350);
  });

  it("opens toward whichever seat a two-player board asks for, and always toward the child in a solo match", () => {
    const flipped = start({ level: "w3-1", mode: "together", opening: 1 });
    expect(flipped.opening).toBe(1);
    expect(flipped.balls[0].vy).toBeLessThan(0);
    expect(flipped.balls[1].vy).toBeGreaterThan(0);
    expect(start({ mode: "together", opening: 1 }).balls[0].vy).toBeLessThan(0);
    const solo = start({ opening: 1 });
    expect(solo.opening).toBe(0);
    expect(solo.balls[0].vy).toBeGreaterThan(0);
    for (const s of [flipped, solo]) expect(validBeachPlay(s)).toBe(true);
  });
});

describe("the point breath on a one-ball court", () => {
  it("shows nothing of the breath once the winning point starts the celebration, or after the match ends", () => {
    const won = untilPoint(toTop({}, [4, 1]));
    expect(won.phase).toBe("celebrate");
    expect(breathView(won, 0)).toEqual({ ring: null, scorer: null, splash: null, pop: null });
    const ended = tick(won, PARTY_TICKS);
    expect(ended.phase).not.toBe("play");
    expect(breathView(ended, 0)).toEqual({ ring: null, scorer: null, splash: null, pop: null });
  });

  it("splashes, pops and ticks the score at once, shows Match point at 0.90 s, drops in at 1.00 s and serves the conceding side at 1.80 s", () => {
    const before = toTop({}, [3, 0]);
    const scored = untilPoint(before);
    expect(scored.points).toEqual([4, 0]);
    expect(scored.score).toBe(before.score + 100);
    expect(scored.cue).toBe("point");
    expect(scored.balls[0]).toMatchObject({ x: 180, y: 300, wait: BREATH_TICKS, goals: 4, rally: 0, point: { seat: 0, x: 60 } });
    // Seat 1 conceded, so the catch-up serve goes to Seat 1.
    expect(scored.balls[0].vy).toBeLessThan(0);
    const at = (n: number) => tick(scored, n);
    expect(breathView(scored, 0)).toEqual({ ring: null, scorer: 0, splash: 60, pop: 1 });
    expect(breathView(at(399), 0).splash).toBe(60);
    expect(breathView(at(400), 0).splash).toBeNull();
    expect(breathView(at(424), 0).pop).toBe(1);
    expect(breathView(at(425), 0).pop).toBeNull();
    // The ribbon starts 0.05 s after the pop clears, with its own cue, and never overlaps the pop.
    expect(ribbonShown(at(449))).toBe(false);
    const ribbon = at(450);
    expect(ribbonShown(ribbon)).toBe(true);
    expect(ribbon.cue).toBe("match");
    expect(ribbon.event).toBe(scored.event + 1);
    expect(breathView(ribbon, 0).pop).toBeNull();
    expect(breathView(at(499), 0).ring).toBeNull();
    expect(breathView(at(500), 0).ring).toBe(3);
    expect(ribbonShown(at(899))).toBe(true);
    const served = at(900);
    expect(served.balls[0]).toMatchObject({ x: 180, y: 300, wait: 0, point: null });
    expect(ribbonShown(served)).toBe(false);
    expect(breathView(served, 0)).toEqual({ ring: null, scorer: null, splash: null, pop: null });
    expect(tick(served).balls[0].y).toBeLessThan(300);
    for (let n = 0; n <= 901; n += 17) expect(validBeachPlay(at(n))).toBe(true);
  });

  it("serves toward Seat 0 when Seat 0 conceded", () => {
    const scored = untilPoint(toBottom({}, [0, 0]));
    expect(scored.points).toEqual([0, 1]);
    expect(scored.balls[0].point).toEqual({ seat: 1, x: 300 });
    expect(scored.balls[0].vy).toBeGreaterThan(0);
    expect(scored.score).toBe(0);
  });

  it("shows no Match point while both sides are two or more points away", () => {
    const scored = untilPoint(toTop({}, [2, 1]));
    expect(scored.points).toEqual([3, 1]);
    const later = tick(scored, 600);
    expect(ribbonShown(later)).toBe(false);
    expect(later.cue).toBe("point");
    // Solo Free Play has no target, so no Match point either, however many points Bibi has. Twelve of
    // the child's own points would be on Free Play's fourth tier (BB1.05), so Bibi holds them here.
    expect(ribbonShown(tick(untilPoint(toTop({ level: "endless" }, [2, 12])), 600))).toBe(false);
  });

  it("shows Match point at a tie one point from the target, and when Seat 1 is a point away", () => {
    // One ball cannot tie at the target itself (4–4 then wins at 5–4), so its deuce is 4–4.
    const deuce = untilPoint(toTop({ mode: "together" }, [3, 4]));
    expect(deuce.points).toEqual([4, 4]);
    expect(ribbonShown(tick(deuce, 450))).toBe(true);
    const bibi = untilPoint(toBottom({}, [0, 3]));
    expect(bibi.points).toEqual([0, 4]);
    expect(ribbonShown(tick(bibi, 450))).toBe(true);
  });

  it("pops +2 or +5 on Counting Coast", () => {
    expect(breathView(untilPoint(toTop({ level: "learn-1" }, [0, 0])), 0).pop).toBe(2);
    expect(breathView(untilPoint(toTop({ level: "learn-5" }, [0, 0])), 0).pop).toBe(5);
  });
});

describe("two balls", () => {
  it("score on their own: a point on Ball 1 never pauses or resets Ball 2's live rally", () => {
    const o: Options = { level: "w3-1" };
    // Ball 1 has a rally of 2 and is about to score; Ball 2 has a rally of 3 and is coming to Seat 0's still paddle.
    const fixture = (b0: Partial<Ball>) =>
      send(pair({ x: 60, y: -10, vx: 0, vy: -300, rally: 2, ...b0 }, { x: 180, y: 400, vx: 0, vy: 250, rally: 3 }, o, { ...story(o, [0, 0], 5), ballRally: 3 }), { type: "bibi", x: 300 }, { type: "down", id: 1, x: 180, y: 520 });
    const scoring = fixture({});
    // The same match with Ball 1 still far from the goal, so it does not score in this window.
    const calm = fixture({ y: 300, vy: -250 });
    let a = scoring,
      b = calm;
    for (let i = 0; i < 400; i++) {
      a = tick(a);
      b = tick(b);
      expect(a.balls[1], `tick ${i}`).toEqual(b.balls[1]);
    }
    expect(a.points).toEqual([1, 0]);
    expect(a.balls[0].wait).toBeGreaterThan(0);
    expect(b.points).toEqual([0, 0]);
    // Ball 2 was returned during Ball 1's breath: its rally went on from 3 to 4.
    expect(a.balls[1].rally).toBe(4);
    expect(a.balls[1].vy).toBeLessThan(0);
    // The longest rally is one ball's own, never the two balls' rallies added together.
    expect(a.ballRally).toBe(4);
    expect(a.hits).toBe(6);
    expect(validBeachPlay(a)).toBe(true);
  });

  it("clear the Match point ribbon when the other ball scores, so that point's own pop plays first", () => {
    const o: Options = { level: "w3-1" };
    // Ball 1 scores for Seat 0 at once (4–0); Ball 2 passes wide of Seat 0's paddle about 1.2 s later (4–1).
    let s = send(pair({ x: 60, y: -10, vx: 0, vy: -300 }, { x: 40, y: 250, vx: 0, vy: 300 }, o, story(o, [3, 0]), [3, 0]), { type: "bibi", x: 300 });
    s = untilPoint(s);
    expect(s.points).toEqual([4, 0]);
    s = tick(s, 450);
    expect(ribbonShown(s)).toBe(true);
    s = untilPoint(s);
    expect(s.points).toEqual([4, 1]);
    const since = BREATH_TICKS - s.balls[0].wait;
    expect(since).toBeGreaterThan(450);
    expect(since).toBeLessThan(BREATH_TICKS);
    // Ball 2's new point takes over at once: the ribbon is gone and Ball 2's own pop shows.
    expect(ribbonShown(s)).toBe(false);
    // The splash shows where Ball 2 itself left. World 3's wind moves it from where it was placed,
    // so the test checks it is Ball 2's own point on its own side, not an exact x.
    const own = breathView(s, 1);
    expect(own).toMatchObject({ ring: null, scorer: 1, pop: 1 });
    expect(own.splash).toBe(s.balls[1].point!.x);
    expect(Math.abs(own.splash! - 40)).toBeLessThan(30);
    expect(breathView(s, 0).splash).toBeNull();
    expect(s.balls[1]).toMatchObject({ x: 228, y: 350, wait: BREATH_TICKS, goals: 1 });
    expect(s.balls[1].vy).toBeGreaterThan(0);
    for (let n = 1; n < 450; n++) {
      s = tick(s);
      expect(ribbonShown(s), `${n} ticks into Ball 2's breath`).toBe(false);
    }
    s = tick(s);
    expect(ribbonShown(s)).toBe(true);
    expect(s.cue).toBe("match");
    expect(breathView(s, 1).pop).toBeNull();
  });

  it("both resolve before the match is judged: opposite goals on one tick at 4–4 tie at 5–5 and play on", () => {
    const o: Options = { level: "w3-1", mode: "together" };
    const both = (points: [number, number], goals: [number, number], up: 0 | 1, level = o.level) =>
      pair({ x: 60, y: -10, vx: 0, vy: -300 }, { x: 300, y: up ? -10 : 610, vx: 0, vy: up ? -300 : 300 }, { ...o, level }, story({ ...o, level }, points), goals);
    const tie = untilPoint(both([4, 4], [4, 4], 0));
    expect(tie.points).toEqual([5, 5]);
    expect(tie.phase).toBe("play");
    expect(tie.winner).toBeNull();
    // A tie at the target is deuce, so the ribbon shows after both balls' pops.
    expect(ribbonShown(tick(tie, 449))).toBe(false);
    expect(ribbonShown(tick(tie, 450))).toBe(true);
    // From the tie, the next lead wins: 6–5.
    const lead = untilPoint(pair({ x: 60, y: -10, vx: 0, vy: -300 }, { x: 40, y: 300, vx: 0, vy: 300 }, o, story(o, [5, 5]), [5, 5]));
    expect(lead.points).toEqual([6, 5]);
    expect(lead.phase).toBe("celebrate");
    expect(lead.winner).toBe(0);
    // In Worlds 4 to 6 the target is 7: 7–7 plays on and 8–7 wins.
    const seven = untilPoint(both([6, 6], [6, 6], 0, "w4-1"));
    expect(seven.points).toEqual([7, 7]);
    expect(seven.phase).toBe("play");
    const eight = untilPoint(pair({ x: 60, y: -10, vx: 0, vy: -300 }, { x: 40, y: 300, vx: 0, vy: 300 }, { ...o, level: "w4-1" }, story({ ...o, level: "w4-1" }, [7, 7]), [7, 7]));
    expect(eight).toMatchObject({ points: [8, 7], phase: "celebrate", winner: 0 });
    // Two points for one side on one tick both count before the match is judged.
    const double = untilPoint(both([4, 4], [4, 4], 1));
    expect(double).toMatchObject({ points: [6, 4], phase: "celebrate", winner: 0 });
    expect(beachPlayFixed(double)!.result).toMatchObject({ detail: "6 : 4 · best rally 0", stars: 1, score: 1000 });
  });
});

describe("the winning point", () => {
  it("stops every ball, fixes the result and celebrates for 1.60 s, ignoring play input, before the result is final", () => {
    let s = send(toTop({ level: "w3-1" }, [4, 0], 3), { type: "down", id: 1, x: 200, y: 520 });
    s = tick(send(s, { type: "move", id: 1, x: 210, y: 520 }));
    expect(s.paddles[0].finger).not.toBeNull();
    const won = untilPoint(s);
    expect(won.phase).toBe("celebrate");
    expect(won.party).toBe(PARTY_TICKS);
    expect(PARTY_TICKS).toBe(800);
    expect(won.winner).toBe(0);
    expect(won.cue).toBe("clear");
    expect(won.paddles.map((p) => [p.finger, p.pvx])).toEqual([[null, 0], [null, 0]]);
    expect(beachPlayResult(won)).toBeNull();
    const fixed = beachPlayFixed(won)!;
    expect(fixed).toEqual({
      result: { cleared: true, outcome: "cleared", stars: 3, score: 530, detail: "5 : 0 · best rally 3", facts: { rally: 3 }, helped: false, winner: 0 },
      helped: false,
      winner: 0,
    });
    // Play input does nothing during the celebration.
    for (const input of [
      { type: "down", id: 2, x: 100, y: 520 },
      { type: "move", id: 1, x: 100, y: 520 },
      { type: "up", id: 1 },
      { type: "bibi", x: 100 },
      { type: "helper", on: true },
    ] as const)
      expect(send(won, input)).toBe(won);
    // Every ball stays where it stopped, including the other ball's live flight, until the celebration ends.
    const late = tick(won, PARTY_TICKS - 1);
    expect(late.phase).toBe("celebrate");
    expect(late.party).toBe(1);
    expect(late.balls).toEqual(won.balls);
    expect(late.tick).toBe(won.tick);
    expect(beachPlayFixed(late)).toEqual(fixed);
    const done = tick(late);
    expect(done.phase).toBe("cleared");
    expect(done.party).toBe(0);
    expect(beachPlayResult(done)).toEqual(fixed.result);
    expect(beachPlayFixed(done)).toEqual(fixed);
    expect(done.cue).toBe("clear");
    expect(done.event).toBe(won.event);
    for (const t of [won, late, done]) expect(validBeachPlay(t)).toBe(true);
  });

  it("is a game over when Bibi wins, and counts every point in a two-player match", () => {
    const lost = untilPoint(toBottom({ helper: true }, [1, 4], 2));
    expect(lost).toMatchObject({ phase: "celebrate", winner: 1, cue: "over" });
    expect(beachPlayFixed(lost)!.result).toEqual({ cleared: false, outcome: "game-over", stars: 0, score: 120, detail: "1 : 5 · best rally 2", facts: { rally: 2 }, helped: true, winner: 1 });
    expect(beachPlayResult(tick(lost, PARTY_TICKS))).toEqual(beachPlayFixed(lost)!.result);
    expect(tick(lost, PARTY_TICKS).phase).toBe("over");
    const together = untilPoint(toBottom({ mode: "together", level: "learn-5" }, [1, 4], 4));
    expect(beachPlayFixed(together)).toEqual({
      result: { cleared: true, outcome: "cleared", stars: 2, score: 640, detail: "5 : 25 · best rally 4", facts: { rally: 4 }, helped: false, winner: 1 },
      helped: false,
      winner: 1,
    });
  });

  it("is fixed the same however time is sliced through the celebration", () => {
    const won = untilPoint(toTop({}, [4, 1]));
    const fixed = beachPlayFixed(won);
    for (const pattern of [[1 / 60], [0.9, 0.25], [0.013, 0.0004, 0.031], [1]]) {
      let s = won,
        k = 0;
      while (s.phase === "celebrate") s = beachPlayStep(s, { type: "tick" }, pattern[k++ % pattern.length]);
      expect(s.phase).toBe("cleared");
      expect(beachPlayResult(s)).toEqual(fixed!.result);
      expect(beachPlayResult(s)!.stars).toBe(2);
      expect(s.carry).toBe(0);
    }
    expect(beachPlayFixed(start())).toBeNull();
    expect(beachPlayFixed(untilPoint(toTop({}, [0, 0])))).toBeNull();
  });
});
