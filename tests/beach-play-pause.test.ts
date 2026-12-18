/**
 * BB1.02 (issue #270): pausing freezes everything and lets go of every finger, coming back to a live
 * rally waits for a tap and a 3, 2, 1 count, coming back to a breath or drop-in goes straight on,
 * coming back to the celebration finishes it, and the Helper switch works mid-match (spec-beach-ball:
 * "Pausing and Helper mid-match" and "Testing Decisions" 3 and 11).
 */
import { describe, expect, it } from "vitest";
import { BREATH_TICKS, COUNT_TICKS, PARTY_TICKS, SERVE_WAIT_TICKS, TICK, TICKS_PER_SECOND } from "../src/arcade/games/beach-ball/play/constants";
import {
  beachPlayFixed,
  beachPlayResult,
  beachPlayStep,
  ribbonShown,
  validBeachPlay,
  type BeachPlayInput,
  type BeachPlayState,
} from "../src/arcade/games/beach-ball/play/engine";
import { play, rally, send, servedAt, settled, start, tick, type Options, type Script } from "./helpers/beach-play";

const step = (s: BeachPlayState, seconds: number) => {
  for (let left = seconds; left > 1e-12; left -= Math.min(1, left)) s = beachPlayStep(s, { type: "tick" }, Math.min(1, left));
  return s;
};
/** Ticks until the score changes, returning the state on the tick the point landed. */
function untilPoint(s: BeachPlayState) {
  const was = s.points[0] + s.points[1];
  for (let i = 0; i < 2000; i++) {
    s = tick(s);
    if (s.points[0] + s.points[1] !== was) return s;
  }
  throw new Error("no point was scored");
}
const story = (points: [number, number], hits = 0): Partial<BeachPlayState> => ({ points, hits, ballRally: hits, score: hits * 10 + points[0] * 100, event: hits + points[0] + points[1], cue: "point", tick: 40 * SERVE_WAIT_TICKS });
/** Mid-rally with Seat 0's finger dragging, so it has real paddle speed. */
function midRally() {
  let s = send(rally({ x: 180, y: 300, vx: 40, vy: 260 }), { type: "down", id: 1, x: 150, y: 520 }, { type: "bibi", x: 90 });
  for (let i = 1; i <= 5; i++) s = tick(send(s, { type: "move", id: 1, x: 150 + 2 * i, y: 520 }));
  expect(s.paddles[0].pvx).not.toBe(0);
  return s;
}
/** A point has just landed at 3–0 and its breath runs. */
const breathing = () => untilPoint(send(rally({ x: 60, y: -10, vx: 0, vy: -300 }, {}, story([2, 0])), { type: "bibi", x: 300 }));
/** The winning point has just landed. */
const celebrating = () => untilPoint(send(rally({ x: 60, y: -10, vx: 0, vy: -300 }, {}, story([4, 1], 2)), { type: "bibi", x: 300 }));

describe("pausing", () => {
  it("freezes every clock, ball and paddle as it is, and lets go of every finger", () => {
    const s = midRally();
    const paused = send(s, { type: "pause" });
    expect(paused.hold).toBe("paused");
    expect(paused.paddles).toEqual([
      { x: s.paddles[0].x, pvx: 0, finger: null, glide: false },
      { x: s.paddles[1].x, pvx: 0, finger: null, glide: false },
    ]);
    expect({ ...paused, hold: s.hold, paddles: s.paddles }).toEqual(s);
    // Time while paused changes nothing at all, not even the leftover fraction of a tick.
    expect(beachPlayStep(paused, { type: "tick" }, 0.5)).toBe(paused);
    expect(step(paused, 5)).toBe(paused);
    // Touches and Bibi's aim are ignored, and pausing twice is the same as once.
    for (const input of [
      { type: "down", id: 4, x: 100, y: 520 },
      { type: "move", id: 1, x: 100, y: 520 },
      { type: "up", id: 1 },
      { type: "bibi", x: 300 },
      { type: "pause" },
    ] as BeachPlayInput[])
      expect(send(paused, input)).toBe(paused);
    expect(validBeachPlay(paused)).toBe(true);
    // Only a running match can be paused.
    const over = tick(celebrating(), PARTY_TICKS);
    expect(send(over, { type: "pause" })).toBe(over);
    expect(send(s, { type: "resume" })).toBe(s);
  });

  it("comes back to a live rally frozen until a tap, then counts 3, 2, 1 for 1.5 s, ignoring touches", () => {
    const paused = send(midRally(), { type: "pause" });
    const back = send(paused, { type: "resume" });
    expect(back.hold).toBe("tap");
    expect(step(back, 3)).toBe(back);
    expect(send(back, { type: "move", id: 1, x: 200, y: 520 })).toBe(back);
    // The tap starts the count and does not take a paddle.
    const counting = send(back, { type: "down", id: 7, x: 260, y: 520 });
    expect(counting).toMatchObject({ hold: "count", count: COUNT_TICKS });
    expect(COUNT_TICKS).toBe(750);
    expect(counting.paddles[0].finger).toBeNull();
    expect(send(counting, { type: "down", id: 8, x: 260, y: 520 })).toBe(counting);
    expect(send(counting, { type: "move", id: 7, x: 100, y: 520 })).toBe(counting);
    const almost = tick(counting, COUNT_TICKS - 1);
    expect(almost).toMatchObject({ hold: "count", count: 1, tick: paused.tick, balls: paused.balls });
    const going = tick(almost);
    expect(going).toMatchObject({ hold: "none", count: 0, tick: paused.tick, balls: paused.balls });
    // The rally goes on from exactly where it froze.
    const moved = tick(going);
    expect(moved.tick).toBe(paused.tick + 1);
    expect(moved.balls[0].y).toBeCloseTo(paused.balls[0].y + paused.balls[0].vy * TICK, 9);
    // Now touches take paddles again.
    expect(send(going, { type: "down", id: 9, x: 200, y: 520 }).paddles[0].finger).toEqual({ id: 9, x: 200 });
    for (const t of [back, counting, almost, going]) expect(validBeachPlay(t)).toBe(true);
  });

  it("restarts the count when paused again during it", () => {
    const counting = tick(send(midRally(), { type: "pause" }, { type: "resume" }, { type: "down", id: 7, x: 260, y: 520 }), 500);
    expect(counting.count).toBe(COUNT_TICKS - 500);
    const again = send(counting, { type: "pause" });
    expect(again).toMatchObject({ hold: "paused", count: 0 });
    const back = send(again, { type: "resume" }, { type: "down", id: 3, x: 200, y: 520 });
    expect(back).toMatchObject({ hold: "count", count: COUNT_TICKS });
    expect(tick(back, COUNT_TICKS - 1).hold).toBe("count");
    expect(tick(back, COUNT_TICKS).hold).toBe("none");
  });

  it("comes back to a point breath, Match point, a drop-in or the opening faceoff with no count, as if it had never paused", () => {
    const cases: [string, BeachPlayState, number][] = [
      ["the breath", breathing(), 100],
      // At 4–0 the Match point ribbon shows from 0.90 s into the breath.
      ["Match point", untilPoint(send(rally({ x: 60, y: -10, vx: 0, vy: -300 }, {}, story([3, 0])), { type: "bibi", x: 300 })), 470],
      ["the drop-in", breathing(), 700],
      ["the opening faceoff", start({ level: "w3-1" }), 350],
    ];
    for (const [name, base, ticks] of cases) {
      const at = tick(base, ticks);
      if (name === "Match point") expect(ribbonShown(at)).toBe(true);
      expect(at.balls.some((b) => b.wait === 0), name).toBe(false);
      const back = send(step(send(at, { type: "pause" }), 2.3), { type: "resume" });
      expect(back.hold, name).toBe("none");
      for (const pattern of [[1 / 60], [0.013, 0.0004, 0.031], [0.9, 0.25]]) {
        let a = back,
          b = at,
          t = 0,
          k = 0;
        while (t < 2.5 - 1e-9) {
          const d = Math.min(pattern[k++ % pattern.length], 2.5 - t);
          a = beachPlayStep(a, { type: "tick" }, d);
          b = beachPlayStep(b, { type: "tick" }, d);
          t += d;
        }
        expect(settled(a), name).toEqual(settled(b));
      }
    }
  });

  it("finishes the celebration at once on coming back, with the result fixed when it began", () => {
    const won = celebrating();
    const fixed = beachPlayFixed(won)!;
    const partWay = tick(won, 300);
    const paused = send(partWay, { type: "pause" });
    // The celebration clock freezes too.
    expect(step(paused, 4)).toBe(paused);
    expect(paused.party).toBe(PARTY_TICKS - 300);
    // Helper switched on the Pause sheet now counts only for the next round.
    const helper = send(paused, { type: "helper", on: true });
    expect(helper).toBe(paused);
    const done = send(helper, { type: "resume" });
    expect(done).toMatchObject({ phase: "cleared", hold: "none", party: 0, count: 0, carry: 0, helper: false, helped: false });
    expect(beachPlayResult(done)).toEqual(fixed.result);
    expect(beachPlayFixed(done)).toEqual(fixed);
    expect(fixed).toMatchObject({ helped: false, winner: 0, result: { stars: 2, score: 520 } });
    for (const t of [paused, done]) expect(validBeachPlay(t)).toBe(true);
  });

  it("lets Free Play finish from the Pause sheet", () => {
    const stopped = send(rally({ x: 150, y: 200, vx: 0, vy: -260 }, { level: "endless" }), { type: "pause" }, { type: "finish" });
    expect(stopped).toMatchObject({ phase: "stopped", hold: "none" });
    expect(validBeachPlay(stopped)).toBe(true);
  });
});

describe("the Helper switch mid-match", () => {
  it("widens and narrows the child's paddle on its rail, leaves Bibi's at 86 u, and keeps helped set", () => {
    let s = send(rally({ x: 150, y: 200, vx: 0, vy: -300 }), { type: "bibi", x: 50 }, { type: "down", id: 1, x: 180, y: 520 });
    s = tick(send(s, { type: "move", id: 1, x: 50, y: 520 }));
    expect(s.paddles.map((p) => p.x)).toEqual([50, 50]);
    const on = send(s, { type: "helper", on: true });
    expect(on).toMatchObject({ helper: true, helped: true });
    // The 116 u paddle's rail starts at 58: the paddle and its finger move onto it.
    expect(on.paddles[0]).toMatchObject({ x: 58, finger: { id: 1, x: 58 } });
    expect(on.paddles[1].x).toBe(50);
    expect(validBeachPlay(on)).toBe(true);
    // Bibi moves on the next tick as before, on her own 86 u rail.
    expect(tick(send(on, { type: "bibi", x: 20 })).paddles[1].x).toBe(43);
    const off = send(on, { type: "helper", on: false });
    expect(off).toMatchObject({ helper: false, helped: true });
    expect(off.paddles[0].x).toBe(58);
    expect(validBeachPlay(off)).toBe(true);
    expect(send(off, { type: "helper", on: false })).toBe(off);
  });

  it("changes both paddles in a two-player match, and locks a glide the new rail brings within 18 u", () => {
    // Seat 0 follows its finger to x = 315; Seat 1's finger lands far away, so its paddle glides toward it.
    let s = send(rally({ x: 150, y: 200, vx: 0, vy: -300 }, { mode: "together" }), { type: "down", id: 1, x: 200, y: 520 }, { type: "down", id: 3, x: 0, y: 80 });
    s = tick(send(s, { type: "move", id: 1, x: 315, y: 520 }));
    expect(s.paddles[0].x).toBe(315);
    s = tick(s, 48);
    expect(s.paddles[1].glide).toBe(true);
    expect(s.paddles[1].x - 43).toBeGreaterThan(18);
    expect(s.paddles[1].x - 58).toBeLessThanOrEqual(18);
    const on = send(s, { type: "helper", on: true });
    expect(on.paddles[0]).toMatchObject({ x: 302, finger: { id: 1, x: 302 } });
    expect(on.paddles[1]).toEqual({ x: 58, pvx: 0, finger: { id: 3, x: 58 }, glide: false });
    expect(validBeachPlay(on)).toBe(true);
  });

  it("scales every ball by 0.84 within the new cap, keeps the least speed along the court, and serves waiting balls at the new speed", () => {
    const speed = (b: { vx: number; vy: number }) => Math.hypot(b.vx, b.vy);
    const live = send(rally({ x: 150, y: 200, vx: 120, vy: -280 }), { type: "helper", on: true });
    expect(speed(live.balls[0])).toBeCloseTo(Math.hypot(120, 280) * 0.84, 9);
    expect(live.balls[0].vx / live.balls[0].vy).toBeCloseTo(120 / -280, 12);
    expect(live.balls[0].serve).toBeCloseTo(240 * 0.84, 12);
    // The fastest ball goes from the 450 u/s cap to Helper's 378 u/s cap, and back.
    const fast = send(rally({ x: 150, y: 200, vx: 0, vy: -450 }), { type: "helper", on: true });
    expect(fast.balls[0].vy).toBeCloseTo(-378, 9);
    expect(send(fast, { type: "helper", on: false }).balls[0].vy).toBeCloseTo(-450, 9);
    // A Helper ball crawling along the court at the 92 u/s floor keeps at least 110 u/s once Helper is off.
    const slow = rally({ x: 150, y: 200, vx: Math.sqrt(155 ** 2 - 92 ** 2), vy: -92 }, { level: "learn-1", helper: true });
    const off = send(slow, { type: "helper", on: false });
    expect(off.balls[0].vy).toBe(-110);
    expect(speed(off.balls[0])).toBeCloseTo(155 / 0.84, 9);
    expect(off.balls[0].vx).toBeGreaterThan(0);
    // A ball waiting in its breath or drop-in is served at the new speed.
    // Its serve already sped up with the points played, so it is that speed times 0.84.
    const before = breathing(),
      waiting = send(before, { type: "helper", on: true });
    expect(before.balls[0].serve).toBeGreaterThan(240);
    expect(speed(waiting.balls[0])).toBeCloseTo(before.balls[0].serve * 0.84, 9);
    expect(waiting.balls[0].serve).toBeCloseTo(servedAt(waiting, before.points[0] + before.points[1]), 9);
    expect(waiting.balls[0].wait).toBe(BREATH_TICKS);
    const opening = send(start({ level: "w5-4" }), { type: "helper", on: true });
    for (const b of opening.balls) expect(speed(b)).toBeCloseTo(b.serve, 9);
    for (const t of [live, fast, off, waiting, opening]) expect(validBeachPlay(t)).toBe(true);
  });

  it("works on the Pause sheet, and never changes a clinched round", () => {
    const paused = send(midRally(), { type: "pause" });
    const on = send(paused, { type: "helper", on: true });
    expect(on).toMatchObject({ hold: "paused", helper: true, helped: true });
    expect(validBeachPlay(on)).toBe(true);
    const won = celebrating();
    expect(send(won, { type: "helper", on: true })).toBe(won);
    expect(beachPlayResult(tick(won, PARTY_TICKS))!.helped).toBe(false);
    // A round won with Helper on stays helped whatever happens during its celebration.
    const helped = untilPoint(send(rally({ x: 60, y: -10, vx: 0, vy: -300 }, { helper: true }, story([4, 1], 2)), { type: "bibi", x: 300 }));
    expect(send(helped, { type: "helper", on: false })).toBe(helped);
    expect(beachPlayFixed(helped)!.helped).toBe(true);
    expect(beachPlayResult(tick(helped, PARTY_TICKS))!.helped).toBe(true);
  });
});

/**
 * A match recorded tick by tick that pauses once in each phase: a live rally (with its tap and
 * count), a point breath, Match point, a drop-in, the opening faceoff and the celebration. Seat 0
 * returns most balls and Bibi misses every third one, so the child wins.
 */
function pausedMatch(o: Options) {
  let s = start(o),
    ticks = 0,
    held = 0;
  const script: Script = [],
    seen = new Set<string>(),
    now = () => (ticks + held) / TICKS_PER_SECOND;
  const add = (input: BeachPlayInput) => {
    script.push([now(), input]);
    s = beachPlayStep(s, input, 0);
  };
  const hold = (n: number) => (held += n);
  const pauseIn = (name: string, rally: boolean) => {
    if (seen.has(name)) return;
    seen.add(name);
    add({ type: "pause" });
    hold(185);
    add({ type: "resume" });
    // With any ball live, coming back waits for a tap: on a two-ball court that includes a breath.
    // Coming back to the celebration finishes it instead.
    expect(s.hold, name).toBe(s.phase === "play" && (rally || s.balls.some((b) => b.wait === 0)) ? "tap" : "none");
    if (name === "celebration") expect(s.phase).toBe("cleared");
    if (s.hold === "tap") {
      hold(105);
      add({ type: "down", id: 99, x: 200, y: 520 });
    }
  };
  let r = 31337;
  const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647;
  let finger = 1;
  for (let n = 0; n < 60 * TICKS_PER_SECOND && s.phase !== "cleared" && s.phase !== "over"; n++) {
    if (s.phase === "celebrate" && s.party === PARTY_TICKS - 200) pauseIn("celebration", false);
    else if (s.phase === "play") {
      if (ticks === 150) pauseIn("opening", false);
      if (ribbonShown(s)) pauseIn("match point", false);
      const breath = s.balls.find((b) => b.point !== null);
      if (breath && breath.wait > SERVE_WAIT_TICKS && breath.wait < BREATH_TICKS - 200) pauseIn("breath", false);
      if (breath && breath.wait < SERVE_WAIT_TICKS - 50) pauseIn("drop-in", false);
      if (s.hits >= 1 && s.balls.every((b) => b.wait === 0)) pauseIn("rally", true);
      if (s.hold === "none") {
        const coming = s.balls.filter((b) => b.wait === 0 && b.vy > 0).sort((a, b) => b.y - a.y)[0];
        if (!s.paddles[0].finger) add({ type: "down", id: finger, x: 180, y: 520 });
        else if (coming && n % 5 === 0) add({ type: "move", id: finger, x: coming.x + (rnd() < 0.15 ? 90 : (rnd() - 0.5) * 30), y: 520 });
        if (n % 40 === 0 && rnd() < 0.2) {
          add({ type: "up", id: finger });
          finger++;
        }
        const away = s.balls.find((b) => b.wait === 0 && b.vy < 0);
        // Bibi returns two balls in three and misses the third.
        if (away && n % 7 === 0) add({ type: "bibi", x: s.hits % 3 !== 2 ? away.x : away.x < 180 ? 310 : 50 });
      }
    }
    s = beachPlayStep(s, { type: "tick" }, TICK);
    if (s.hold === "none" || s.hold === "count" || s.phase === "celebrate") ticks++;
  }
  return { script, end: now() + 0.5, final: s, seen };
}

const PATTERNS: Record<string, number[]> = {
  "60 Hz": [1 / 60],
  "120 Hz": [1 / 120],
  "30 Hz": [1 / 30],
  "the tick": [1 / TICKS_PER_SECOND],
  "uneven": [0.013, 0.0004, 0.031, 0.002, 0.0166, 0.05, 0.0001],
  "long frames": [0.9, 0.25],
};

describe("pausing in every phase", () => {
  for (const o of [{ seed: 3 }, { seed: 4, level: "w3-2" }, { seed: 5, level: "w4-6", helper: true }, { seed: 6, mode: "together", level: "w3-1" }] as Options[])
    it(`gives the same match however time is sliced (${o.level ?? "w1-1"}, ${o.mode ?? "solo"}, seed ${o.seed})`, () => {
      const m = pausedMatch(o);
      expect([...m.seen].sort()).toEqual(["breath", "celebration", "drop-in", "match point", "opening", "rally"]);
      expect(m.final.phase).toBe("cleared");
      expect(m.final.hits).toBeGreaterThan(2);
      for (const [name, pattern] of Object.entries(PATTERNS)) {
        const s = play(start(o), m.script, m.end, pattern);
        expect(settled(s), name).toEqual(settled(m.final));
        expect(beachPlayResult(s), name).toEqual(beachPlayResult(m.final));
      }
    });
});
