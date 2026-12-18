/**
 * BB1.01 (issue #269): the match runs the same whatever the frame rate, serves, scores and ends as
 * the spec says, and keeps today's stars (spec-beach-ball: "Testing Decisions", main seam).
 */
import { describe, expect, it } from "vitest";
import { PADDLE_Y, SERVE_WAIT_TICKS, TICKS_PER_SECOND, WALL_HI, WALL_LO } from "../src/arcade/games/beach-ball/play/constants";
import {
  beachPlayEngine,
  beachPlayResult,
  beachPlayStep,
  validBeachPlay,
  wonBy,
  type BeachPlayInput,
  type BeachPlayState,
} from "../src/arcade/games/beach-ball/play/engine";
import { play, rally, send, settled, start, tick, type Options, type Script, type Seen } from "./helpers/beach-play";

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

/** Where a ball now moving toward `seat` crosses that seat's paddle line, folded off the side walls. */
function landing(x: number, y: number, vx: number, vy: number, seat: 0 | 1) {
  const line = PADDLE_Y[seat] + (seat === 0 ? -24 : 24),
    span = WALL_HI - WALL_LO,
    u = (((x + (vx * (line - y)) / vy - WALL_LO) % (2 * span)) + 2 * span) % (2 * span);
  return WALL_LO + (u > span ? 2 * span - u : u);
}

/**
 * A sparse match: inputs come only every 0.95 s to 1.75 s, so a frame-slicing pattern takes its long
 * steps while the ball is live. At each input time every paddle aims where the ball coming toward it
 * will cross its line, and some aims are thrown wide so goals are scored as well. It also returns
 * how many wall bounces the match had, counted tick by tick.
 */
function sparse(o: Options, seconds: number) {
  let s = start(o),
    r = (o.seed ?? 7) * 104729 + 3,
    at = 0;
  const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647;
  const script: Script = [];
  const add = (input: BeachPlayInput) => {
    script.push([at / TICKS_PER_SECOND, input]);
    s = beachPlayStep(s, input, 0);
  };
  const ids: [number, number] = [1, 2],
    seen = { walls: 0 };
  let next = 10;
  while (at < seconds * TICKS_PER_SECOND && s.phase === "play") {
    const b = s.balls[0];
    for (const seat of [0, 1] as const) {
      const toward = b.wait === 0 && (seat === 0 ? b.vy > 0 : b.vy < 0),
        wide = rnd() < 0.25 ? (rnd() < 0.5 ? -130 : 130) : 0,
        // Meeting the ball off the paddle's middle angles the return, so it banks off the walls.
        bend = (rnd() < 0.5 ? -1 : 1) * (15 + rnd() * 20),
        x = (toward ? landing(b.x, b.y, b.vx, b.vy, seat) : 180) + wide + bend;
      if (seat === 1 && o.mode !== "together") add({ type: "bibi", x });
      else if (seat === 0 || o.mode === "together") {
        const y = seat === 0 ? 540 : 60;
        if (!s.paddles[seat].finger) add({ type: "down", id: ids[seat], x, y });
        else if (rnd() < 0.1) {
          add({ type: "up", id: ids[seat] });
          ids[seat] = next++;
          add({ type: "down", id: ids[seat], x, y });
        } else add({ type: "move", id: ids[seat], x, y });
      }
    }
    // Gaps are whole ticks, and the recording runs tick by tick, so it can count every wall bounce.
    const gap = Math.round((0.95 + rnd() * 0.8) * TICKS_PER_SECOND);
    for (let n = 0; n < gap && s.phase === "play"; n++) {
      const was = s.event;
      s = beachPlayStep(s, { type: "tick" }, 1 / TICKS_PER_SECOND);
      if (s.event > was && s.cue === "wall") seen.walls++;
    }
    at += gap;
  }
  return { script, end: at / TICKS_PER_SECOND + 1.3, walls: seen.walls };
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

  for (const o of [
    { mode: "solo", seed: 21 },
    { mode: "solo", seed: 22, helper: true, strength: "zippy", level: "w5-2" },
    { mode: "together", seed: 23, level: "w4-1" },
  ] as Options[])
    it(`with long steps during live rallies (${o.mode}, seed ${o.seed}${o.helper ? ", Helper" : ""})`, () => {
      const m = sparse(o, 60);
      // Every gap between input times is longer than 0.9 s.
      const times = [...new Set(m.script.map(([at]) => at))];
      for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThan(0.9);
      expect(m.walls).toBeGreaterThan(5);
      const runs = Object.entries(PATTERNS).map(([name, pattern]) => {
        const seen: Seen = { longestLive: 0 };
        return [name, play(start(o), m.script, m.end, pattern, seen), seen] as const;
      });
      const [, first] = runs[0];
      // The match had rallies, paddle saves and goals, whichever way time was sliced.
      expect(first.hits).toBeGreaterThan(5);
      expect(first.points[0] + first.points[1]).toBeGreaterThan(2);
      for (const [name, s, seen] of runs) {
        // Each pattern took its own longest step while a ball was live.
        expect(seen.longestLive, name).toBeCloseTo(Math.max(...PATTERNS[name]), 9);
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
    rally({ x: 60, y: toward === 0 ? 560 : 40, vx: 0, vy: toward === 0 ? 300 : -300 }, o, { points, tick: 40 * SERVE_WAIT_TICKS, score: o.mode === "together" ? (points[0] + points[1]) * 100 : points[0] * 100, event: points[0] + points[1], cue: "point" });
  /** Plays past the winning point and through the 1.60 s celebration. */
  const finish = (s: BeachPlayState) => [0.5, 1, 1].reduce((t, d) => beachPlayStep(t, { type: "tick" }, d), s);

  it("is a solo win at the target with a lead, with today's stars", () => {
    let s = send(nearEnd({}, [4, 0], 1), { type: "bibi", x: 300 });
    s = finish(s);
    expect(s.phase).toBe("cleared");
    expect(s.winner).toBe(0);
    expect(s.cue).toBe("clear");
    expect(beachPlayResult(s)).toEqual({ cleared: true, outcome: "cleared", stars: 3, score: 500, detail: "5 : 0 · best rally 0", facts: { rally: 0 }, helped: false, winner: 0 });
    // A finished match ignores touches and time.
    expect(beachPlayStep(s, { type: "tick" }, 0.5)).toBe(s);
    expect(send(s, { type: "down", id: 1, x: 100, y: 500 })).toBe(s);
    expect(validBeachPlay(s)).toBe(true);
    const two = finish(send(nearEnd({}, [4, 1], 1), { type: "bibi", x: 300 }));
    expect(beachPlayResult(two)!.stars).toBe(2);
    const one = finish(send(nearEnd({ level: "learn-1" }, [4, 3], 1), { type: "bibi", x: 300 }));
    expect(beachPlayResult(one)).toMatchObject({ stars: 1, detail: "10 : 6 · best rally 0" });
  });

  it("is over when Bibi wins", () => {
    const s = finish(nearEnd({ helper: true }, [2, 4], 0));
    expect(s.phase).toBe("over");
    expect(s.winner).toBe(1);
    expect(beachPlayResult(s)).toMatchObject({ cleared: false, outcome: "game-over", stars: 0, helped: true, winner: 1 });
  });

  it("is cleared for either winner in a two-player match", () => {
    const s = finish(nearEnd({ mode: "together", level: "w4-1" }, [5, 6], 0));
    expect(s.phase).toBe("cleared");
    expect(beachPlayResult(s)).toMatchObject({ cleared: true, winner: 1, score: 1200 });
  });

  it("plays on from a tie at the target until one side leads", () => {
    expect(wonBy([5, 5], 5)).toBeNull();
    expect(wonBy([6, 5], 5)).toBe(0);
    expect(wonBy([4, 0], 5)).toBeNull();
    expect(wonBy([30, 0], null)).toBeNull();
    const s = finish(nearEnd({ mode: "together" }, [4, 4], 0));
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
