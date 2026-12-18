/**
 * BB1.01 (issue #269): the match runs the same whatever the frame rate, serves, scores and ends as
 * the spec says, and keeps today's stars (spec-beach-ball: "Testing Decisions", main seam).
 */
import { describe, expect, it } from "vitest";
import { SERVE_WAIT_TICKS, TICKS_PER_SECOND } from "../src/arcade/games/beach-ball/play/constants";
import {
  beachPlayEngine,
  beachPlayResult,
  beachPlayStep,
  validBeachPlay,
  wonBy,
  type BeachPlayInput,
  type BeachPlayState,
} from "../src/arcade/games/beach-ball/play/engine";
import { play, rally, send, settled, start, tick, type Options, type Script } from "./helpers/beach-play";

/**
 * A recorded match: a simple player bot, frame by frame at 60 Hz, that tracks the ball, sometimes
 * lifts and puts a finger down far away, and sometimes adds a stray second finger.
 */
function record(o: Options, seconds: number): Script {
  let s = start(o),
    r = (o.seed ?? 7) * 7919 + 1;
  const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647;
  const script: Script = [];
  const add = (t: number, input: BeachPlayInput) => {
    script.push([t, input]);
    s = beachPlayStep(s, input, 0);
  };
  const ids: [number, number] = [1, 2];
  let next = 10;
  for (let f = 0; f < seconds * 60 && s.phase === "play"; f++) {
    const t = f / 60,
      b = s.balls[0];
    for (const seat of o.mode === "together" ? [0, 1] : [0]) {
      const y = seat === 0 ? 540 : 60,
        owned = s.paddles[seat].finger;
      if (!owned) add(t, { type: "down", id: ids[seat], x: rnd() * 360, y });
      else if (rnd() < 0.01) {
        add(t, { type: "up", id: ids[seat] });
        ids[seat] = next++;
      } else add(t, { type: "move", id: ids[seat], x: b.x + (rnd() - 0.5) * 60, y: y + (rnd() - 0.5) * 300 });
      if (rnd() < 0.02) add(t, { type: "down", id: next++, x: rnd() * 360, y });
    }
    if (o.mode !== "together") add(t, { type: "bibi", x: b.x + (rnd() - 0.5) * 70 });
    s = beachPlayStep(s, { type: "tick" }, 1 / 60);
  }
  return script;
}

const PATTERNS: Record<string, number[]> = {
  "60 Hz": [1 / 60],
  "120 Hz": [1 / 120],
  "30 Hz": [1 / 30],
  "the tick": [1 / TICKS_PER_SECOND],
  "fine": [0.0007],
  "uneven": [0.013, 0.0004, 0.031, 0.002, 0.0166, 0.05, 0.0001],
  "long frames": [0.9, 0.25],
};

describe("the same seed and touches give the same match", () => {
  for (const o of [
    { mode: "solo", seed: 11 },
    { mode: "solo", seed: 12, helper: true, strength: "zippy" },
    { mode: "together", seed: 13 },
    { mode: "together", seed: 14, helper: true, level: "learn-6" },
  ] as Options[])
    it(`however time is sliced (${o.mode}, seed ${o.seed}${o.helper ? ", Helper" : ""})`, () => {
      const script = record(o, 40);
      const runs = Object.entries(PATTERNS).map(([name, pattern]) => [name, play(start(o), script, 40, pattern)] as const);
      const [, first] = runs[0];
      expect(first.hits).toBeGreaterThan(3);
      expect(first.event).toBeGreaterThan(10);
      for (const [name, s] of runs) {
        expect(settled(s), name).toEqual(settled(first));
        expect(beachPlayResult(s), name).toEqual(beachPlayResult(first));
      }
    });

  it("and a different seed serves differently", () => {
    expect(start({ seed: 1 }).balls[0].vx).not.toBe(start({ seed: 2 }).balls[0].vx);
    expect(start({ seed: 1 })).toEqual(start({ seed: 1 }));
  });
});

describe("the serve", () => {
  it("opens toward Seat 0 from the middle after a 0.80 s wait", () => {
    const s = start();
    expect(s.balls[0]).toMatchObject({ x: 180, y: 300, wait: SERVE_WAIT_TICKS, serve: 240, rally: 0 });
    expect(s.balls[0].vy).toBeGreaterThan(0);
    expect(Math.hypot(s.balls[0].vx, s.balls[0].vy)).toBeCloseTo(240, 9);
    const waited = tick(s, SERVE_WAIT_TICKS);
    expect(waited.balls[0]).toMatchObject({ x: 180, y: 300, wait: 0 });
    expect(tick(waited).balls[0].y).toBeGreaterThan(300);
  });

  it("is 0.84 as fast with Helper on", () => {
    expect(start({ helper: true }).balls[0].serve).toBeCloseTo(240 * 0.84, 12);
    expect(start({ level: "w6-8" }).balls[0].serve).toBe(334);
  });
});

describe("the end of a match", () => {
  const nearEnd = (o: Options, points: [number, number], toward: 0 | 1) =>
    rally({ x: 60, y: toward === 0 ? 560 : 40, vx: 0, vy: toward === 0 ? 300 : -300 }, o, { points, tick: 20 * SERVE_WAIT_TICKS, score: o.mode === "together" ? (points[0] + points[1]) * 100 : points[0] * 100, event: points[0] + points[1], cue: "point" });

  it("is a solo win at the target with a lead, with today's stars", () => {
    let s = send(nearEnd({}, [4, 0], 1), { type: "bibi", x: 300 });
    s = beachPlayStep(s, { type: "tick" }, 0.5);
    expect(s.phase).toBe("cleared");
    expect(s.winner).toBe(0);
    expect(s.cue).toBe("clear");
    expect(beachPlayResult(s)).toEqual({ cleared: true, outcome: "cleared", stars: 3, score: 500, detail: "5 : 0 · best rally 0", facts: { rally: 0 }, helped: false, winner: 0 });
    // A finished match ignores touches and time.
    expect(beachPlayStep(s, { type: "tick" }, 0.5)).toBe(s);
    expect(send(s, { type: "down", id: 1, x: 100, y: 500 })).toBe(s);
    expect(validBeachPlay(s)).toBe(true);
    const two = beachPlayStep(send(nearEnd({}, [4, 1], 1), { type: "bibi", x: 300 }), { type: "tick" }, 0.5);
    expect(beachPlayResult(two)!.stars).toBe(2);
    const one = beachPlayStep(send(nearEnd({ level: "learn-1" }, [4, 3], 1), { type: "bibi", x: 300 }), { type: "tick" }, 0.5);
    expect(beachPlayResult(one)).toMatchObject({ stars: 1, detail: "10 : 6 · best rally 0" });
  });

  it("is over when Bibi wins", () => {
    const s = beachPlayStep(nearEnd({ helper: true }, [2, 4], 0), { type: "tick" }, 0.5);
    expect(s.phase).toBe("over");
    expect(s.winner).toBe(1);
    expect(beachPlayResult(s)).toMatchObject({ cleared: false, outcome: "game-over", stars: 0, helped: true, winner: 1 });
  });

  it("is cleared for either winner in a two-player match", () => {
    const s = beachPlayStep(nearEnd({ mode: "together", level: "w4-1" }, [5, 6], 0), { type: "tick" }, 0.5);
    expect(s.phase).toBe("cleared");
    expect(beachPlayResult(s)).toMatchObject({ cleared: true, winner: 1, score: 1200 });
  });

  it("plays on from a tie at the target until one side leads", () => {
    expect(wonBy([5, 5], 5)).toBeNull();
    expect(wonBy([6, 5], 5)).toBe(0);
    expect(wonBy([4, 0], 5)).toBeNull();
    expect(wonBy([30, 0], null)).toBeNull();
    const s = beachPlayStep(nearEnd({ mode: "together" }, [4, 4], 0), { type: "tick" }, 0.5);
    expect(s.points).toEqual([4, 5]);
    expect(s.phase).toBe("cleared");
  });

  it("stops Free Play on Finish with no stars, and nowhere else", () => {
    const s = send(start({ level: "endless" }), { type: "finish" });
    expect(s.phase).toBe("stopped");
    expect(beachPlayResult(s)).toMatchObject({ cleared: false, outcome: "stopped", stars: 0, winner: null });
    expect(validBeachPlay(s)).toBe(true);
    expect(send(start(), { type: "finish" }).phase).toBe("play");
    expect(beachPlayResult(start())).toBeNull();
  });

  it("is built and checked through the shared engine shape", () => {
    const s = beachPlayEngine.create({ id: "w3-2", index: 2, world: "w3", name: "", goals: ["", "", ""] }, 99, true);
    expect(s).toMatchObject({ level: "w3-2", seed: 99, helper: true, helped: true, mode: "solo", strength: "gentle" });
    expect(beachPlayEngine.validate(s)).toBe(true);
    expect(beachPlayEngine.result(s)).toBeNull();
    expect(beachPlayEngine.reduce(s, { type: "tick" })).toBe(s);
    expect(beachPlayEngine.step!(s, { type: "tick" }, 1).tick).toBe(500);
  });
});

describe("the state", () => {
  it("only ever moves forward through valid states in a long random match", () => {
    let s: BeachPlayState = start({ mode: "together", level: "w5-3" });
    const script = record({ mode: "together", level: "w5-3", seed: 5 }, 120);
    s = play(s, script, 120, [1 / 60]);
    expect(validBeachPlay(s)).toBe(true);
    expect(s.points[0] + s.points[1]).toBeGreaterThan(0);
  });
});
