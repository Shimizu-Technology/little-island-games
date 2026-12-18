import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCrossing, crossingEngine, crossingResult, crossingScore, crossingView, type CrossingState } from "../src/arcade/games/crab-crossing/crossing/engine";
import { rng } from "../src/arcade/games/crab-crossing/crossing/generator";
import { crossingLevel, crossingLevels } from "../src/arcade/games/crab-crossing/crossing/levels";
import { HOP_TICKS, TICKS_PER_SECOND } from "../src/arcade/games/crab-crossing/crossing/tuning";
import { lane, laneRow, laneS, thing, travelSeconds, type Row } from "../src/arcade/games/crab-crossing/crossing/world";
import { inputsOf, parkedCar, play, proofs, sand, world } from "./helpers/crossing";

const W11 = crossingLevel("w1-1")!;
const tick = { type: "tick" } as const;

function replayWith(s: CrossingState, inputs: readonly (readonly [number, string])[], slice: (seconds: number) => number[]) {
  const to = (target: number) => {
    for (const dt of slice((target - s.tick) / TICKS_PER_SECOND)) s = crossingEngine.step!(s, tick, dt);
  };
  for (const [t, dir] of inputs) {
    to(t);
    s = crossingEngine.reduce(s, { type: "hop", direction: dir as "up" });
  }
  to(s.tick + 240);
  return s;
}
/** Whole steps of at most a second, the longest the engine takes at once. */
const exact = (seconds: number) => {
  const out: number[] = [];
  for (let left = seconds; left > 1e-12; left -= 1) out.push(Math.min(1, left));
  return out;
};
const canonical = (s: CrossingState) => JSON.stringify({ ...s, carry: Math.round(s.carry * 1e6) });

describe("same seed, same inputs, same run", () => {
  it("repeats a random-input run exactly, Helper off and on", () => {
    for (const helper of [false, true])
      for (const level of [W11, crossingLevel("w1-6")!, "endless" as const]) {
        const runOnce = () => {
          const r = rng(42);
          let s = createCrossing(level, level === "endless" ? 7 : level.seeds[0], helper);
          const trail: string[] = [];
          for (let i = 0; i < 400 && (s.phase === "play" || s.phase === "ending"); i++) {
            if (r.next() < 0.4) s = crossingEngine.reduce(s, { type: "hop", direction: r.pick(["up", "up", "left", "right", "down"] as const) });
            s = crossingEngine.step!(s, tick, r.next() * 0.06);
            trail.push(JSON.stringify(s));
          }
          return trail;
        };
        expect(runOnce()).toEqual(runOnce());
      }
  });

  it("does not depend on how time is cut into steps", () => {
    const seed = W11.seeds[0],
      inputs = inputsOf(proofs.levels["w1-1"][seed].off),
      r = rng(9);
    const frames = (hz: number) => (seconds: number) => {
      const out: number[] = [];
      let n = Math.round(seconds * hz);
      while (n-- > 0) out.push(1 / hz);
      const rest = seconds - out.length / hz;
      if (rest > 1e-12) out.push(rest);
      return out;
    };
    const ragged = (seconds: number) => {
      const w = Array.from({ length: Math.ceil(seconds * 2) + Math.floor(r.next() * 9) }, () => r.next() + 0.01),
        sum = w.reduce((a, b) => a + b, 0);
      return w.map((x) => (x / sum) * seconds);
    };
    const runs = [exact, frames(60), frames(120), frames(240), ragged].map((slice) => canonical(replayWith(createCrossing(W11, seed), inputs, slice)));
    for (const run of runs.slice(1)) expect(run).toBe(runs[0]);
    expect(JSON.parse(runs[0]).phase).toBe("cleared");
  });

  describe("never reads the clock or Math.random", () => {
    afterEach(() => vi.restoreAllMocks());
    it("plays a whole level without calling them", () => {
      const random = vi.spyOn(Math, "random"),
        now = vi.spyOn(Date, "now"),
        perf = vi.spyOn(performance, "now");
      const seed = W11.seeds[1],
        s = replayWith(createCrossing(W11, seed, true), inputsOf(proofs.levels["w1-1"][seed].on), exact);
      expect(s.phase).toBe("cleared");
      expect(random).not.toHaveBeenCalled();
      expect(now).not.toHaveBeenCalled();
      expect(perf).not.toHaveBeenCalled();
    });
    it("has no clock or random call in its source", () => {
      const dir = new URL("../src/arcade/games/crab-crossing/crossing/", import.meta.url);
      for (const file of readdirSync(dir)) expect(readFileSync(new URL(file, dir), "utf8"), file).not.toMatch(/Math\.random\(|Date\.now\(|performance\.now\(|new Date\(/);
    });
  });
});

describe("hops", () => {
  it("takes 0.15 s, with progress linear in time, and turns the Islander", () => {
    const p = play(world([sand()])).hop("right");
    expect(crossingView(p.s).hop?.progress).toBe(0);
    expect(p.s.facing).toBe("right");
    p.ticks(HOP_TICKS / 2);
    expect(crossingView(p.s).hop?.progress).toBe(0.5);
    p.ticks(HOP_TICKS / 2 - 1);
    expect(p.s.hop).not.toBeNull();
    p.ticks(1);
    expect(p.s.hop).toBeNull();
    expect(p.s.x).toBe(5);
    expect(HOP_TICKS / TICKS_PER_SECOND).toBeCloseTo(0.15, 12);
  });

  it("queues two hops made during a hop and drops only a third", () => {
    const p = play(world([])).hop("up", "up", "up", "up");
    expect(p.s.queue).toEqual(["up", "up"]);
    p.wait(1);
    expect(p.s.row).toBe(3);
    expect(p.s.furthest).toBe(3);
  });

  it("never loses a hop made while fewer than two are queued", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const r = rng(seed),
        p = play(world([]));
      let accepted = 0;
      for (let i = 0; i < 300; i++) {
        if (r.next() < 0.3) {
          if (!p.s.hop || p.s.queue.length < 2) accepted++;
          p.hop("up");
        }
        p.wait(r.next() * 0.08);
      }
      p.wait(2);
      expect(p.s.row).toBe(accepted);
    }
  });

  it("is blocked by trees and boulders with a soft bump and no penalty", () => {
    const p = play(world([sand(), sand([4]), sand()]));
    p.hop("up");
    expect(p.s.hop).toBeNull();
    expect(p.s.cue).toBe("blocked");
    expect([p.s.row, p.s.x, p.s.lives.hearts, p.s.lives.hit, p.s.lives.invulnerable]).toEqual([0, 4, 3, 0, 0]);
    // A queued hop that is blocked does not eat the one queued after it.
    p.hop("right", "down", "up").wait(1);
    expect([p.s.row, p.s.x]).toEqual([1, 5]);
    p.walk("left");
    expect([p.s.row, p.s.x, p.s.cue]).toEqual([1, 5, "blocked"]);
    expect(p.s.lives.hit).toBe(0);
  });

  it("keeps the Islander inside the 9 columns and above the start row", () => {
    const p = play(world([]));
    p.walk("down");
    expect(p.s.row).toBe(0);
    for (let i = 0; i < 6; i++) p.walk("left");
    expect(p.s.x).toBe(0);
    for (let i = 0; i < 12; i++) p.walk("right");
    expect(p.s.x).toBe(8);
    expect(p.s.lives.hit).toBe(0);
  });

  it("lets a child hop back 8 rows behind the furthest row, and no further", () => {
    const p = play(world([]));
    for (let i = 0; i < 10; i++) p.walk("up");
    for (let i = 0; i < 8; i++) p.walk("down");
    expect(p.s.row).toBe(2);
    p.walk("down");
    expect(p.s.row).toBe(2);
    expect(p.s.cue).toBe("blocked");
    expect(crossingView(p.s)).toMatchObject({ furthestRow: 10, lastRestRow: 2, backLimitRow: 2, counting: false });
  });
});

describe("hits", () => {
  // A car 3 squares left of the middle, moving right at 1 square a second: it reaches the
  // Islander at column 4 about 1.85 s in and is past at about 4.15 s.
  const road = () => world([sand(), laneRow("road", lane(1, 1, 40, [thing("car", -3)])), sand()]);

  it("cost one heart and return the Islander to an open square on the last rest strip, protected for 1.2 s", () => {
    const p = play(road()).walk("up");
    expect(p.s.row).toBe(1);
    let at = p.s.tick;
    while (p.s.lives.hit === 0 && p.s.tick < 600) p.ticks(1);
    at = p.s.tick;
    expect(at / TICKS_PER_SECOND).toBeGreaterThan(1.8);
    expect(p.s).toMatchObject({ row: 0, x: 4, lastRest: 0, cue: "car", impact: { kind: "car", row: 1 } });
    expect(p.s.lives).toMatchObject({ hearts: 2, maxHearts: 3, invulnerable: 1.2 });
    // Straight back into the car's path: protected, so nothing happens until 1.2 s have passed.
    p.walk("up");
    expect(p.s.row).toBe(1);
    while (p.s.tick < at + 287) p.ticks(1);
    expect(p.s.lives.hearts).toBe(2);
    expect(p.s.row).toBe(1);
    p.ticks(2);
    expect(p.s.lives.hearts).toBe(1);
    expect(p.s.row).toBe(0);
  });

  it("a bump on the very tick a hop lands counts no row, stretch or shell", () => {
    const rows = [...Array.from({ length: 10 }, () => sand()), laneRow("road", lane(1, 1, 40, [thing("car", -3)]), [4])];
    const landings = new Set<boolean>();
    // Every moment to hop from row 9 in front of the car, one tick apart.
    for (let wait = 0; wait < 480; wait++) {
      const p = play(world(rows));
      p.s = { ...p.s, row: 9, furthest: 9, lastRest: 9, stretch: 9 };
      p.ticks(wait).hop("up").ticks(HOP_TICKS);
      const { hit } = p.s.lives;
      landings.add(hit > 0);
      expect(p.s, `${wait}`).toMatchObject(hit ? { cue: "car", furthest: 9, clean: 0, shells: 0, stretch: 0, row: 9 } : { cue: "shell", furthest: 10, clean: 1, shells: 1, row: 10 });
    }
    expect([...landings].sort()).toEqual([false, true]);
  });

  it("starts with three hearts, five with Helper", () => {
    expect(play(road()).s.lives.hearts).toBe(3);
    expect(play(road(), null, true).s.lives.hearts).toBe(5);
    const p = play(world([sand(), parkedCar(4)]), null, true).walk("up");
    expect(p.s.lives.hearts).toBe(4);
  });

  it("puts the Islander on the open square nearest where they were hit", () => {
    // Row 1's column 3 is a boulder; a car parked at column 2 on row 2 reaches column 3.
    const p = play(world([sand(), sand([3]), laneRow("road", lane(1, 1e-9, 40, [thing("car", -2)]))])).walk("up", "up");
    expect([p.s.row, p.s.lives.hit]).toEqual([2, 0]);
    p.walk("left");
    expect(p.s).toMatchObject({ row: 1, x: 4, cue: "car", lastRest: 1 });
  });

  it("splash during protection returns the Islander to the rest strip at no cost", () => {
    const p = play(world([sand(), parkedCar(4), laneRow("water", lane(1, 0.5, 40, [thing("log4", 15)]))])).walk("up");
    expect(p.s).toMatchObject({ row: 0, cue: "car", lives: { hearts: 2, hit: 1 } });
    // Protected, the car is passed through; the open water beyond still sends them back.
    p.walk("up", "up");
    expect(p.s).toMatchObject({ row: 0, cue: "safe", impact: { kind: "splash", row: 2 }, lives: { hearts: 2, hit: 1 } });
    expect(p.s.lives.invulnerable).toBeGreaterThan(0);
  });

  it("splash in open water", () => {
    const p = play(world([sand(), laneRow("water", lane(1, 0.5, 40, [thing("log4", 15)]))])).walk("up");
    expect(p.s).toMatchObject({ row: 0, cue: "splash", impact: { kind: "splash", row: 1 } });
    expect(p.s.lives.hearts).toBe(2);
  });

  it("splash when a log carries the Islander off the edge", () => {
    const water = laneRow("water", lane(1, 1, 40, [thing("log4", 0)]));
    const p = play(world([sand(), water])).walk("up");
    expect(p.s.ride).not.toBeNull();
    const offset = p.s.ride!.offset;
    while (p.s.lives.hit === 0 && p.s.tick < 2000) {
      expect(p.s.x - (4 + laneS(water.lane!, water.lane!.things[0], travelSeconds(p.s.travel)))).toBeCloseTo(offset, 9);
      p.ticks(1);
    }
    expect(p.s).toMatchObject({ row: 0, cue: "splash", impact: { kind: "splash", row: 1 } });
    expect(p.s.impact!.x).toBeGreaterThan(8.5);
    expect(p.s.lives.hearts).toBe(2);
  });

  it("ends the round about a second after the last heart, keeping the Endless score", () => {
    const q = play(world([sand(), sand(), sand(), parkedCar(4)])).walk("up", "up");
    for (let i = 0; i < 2; i++) q.walk("up").wait(1.3);
    expect(q.s).toMatchObject({ row: 2, lives: { hearts: 1 } });
    q.hop("up");
    while (q.s.phase === "play") q.ticks(1);
    expect(q.s.phase).toBe("ending");
    expect(crossingResult(q.s)).toBeNull();
    q.ticks(TICKS_PER_SECOND - 1);
    expect(q.s.phase).toBe("ending");
    q.ticks(1);
    expect(q.s.phase).toBe("over");
    expect(crossingResult(q.s)).toMatchObject({ cleared: false, outcome: "game-over", stars: 0, score: 20 });
    const level = play(world([sand(), parkedCar(4)], 12), W11);
    for (let i = 0; i < 3; i++) level.walk("up").wait(1.3);
    expect(crossingResult(level.s)).toMatchObject({ cleared: false, outcome: "game-over", stars: 0 });
  });
});

describe("Helper", () => {
  const kinds: Row[] = [
    sand(),
    laneRow("road", lane(1, 2, 80, [thing("car", -20)])),
    laneRow("road", lane(-1, 1.5, 80, [thing("bus", -20)])),
    laneRow("tram", lane(1, 9, 400, [thing("tram", -100)])),
    laneRow("water", lane(1, 0.7, 80, [thing("raft", -20)])),
    laneRow("water", lane(-1, 0.6, 80, [thing("log3", -20)])),
    laneRow("water", lane(1, 0.8, 80, [thing("log4", -20)])),
    laneRow("water", lane(-1, 0.9, 80, [thing("canoe", -20)])),
  ];
  it("moves cars, the bus, trams, logs, rafts and canoes at 0.8 of their speed", () => {
    const moved = (helper: boolean) => {
      const p = play(world(kinds), null, helper).wait(2);
      return kinds.slice(1).map((r) => laneS(r.lane!, r.lane!.things[0], travelSeconds(p.s.travel)) - laneS(r.lane!, r.lane!.things[0], 0));
    };
    const off = moved(false),
      on = moved(true);
    kinds.slice(1).forEach((r, i) => {
      expect(off[i]).toBeCloseTo(r.lane!.speed * 2, 9);
      expect(on[i] / off[i]).toBeCloseTo(0.8, 12);
    });
  });
  it("switching Helper mid-round keeps every lane where it was", () => {
    const p = play(world(kinds)).wait(1.5);
    const before = p.s.travel;
    p.helper(true);
    expect(p.s.travel).toBe(before);
    p.wait(1);
    expect(p.s.travel - before).toBe(0.8 * TICKS_PER_SECOND * 5);
  });
});

describe("score, goals and clean stretches", () => {
  it("scores 10 a new row; rows crossed again are not new", () => {
    const p = play(world([]));
    for (let i = 0; i < 4; i++) p.walk("up");
    p.walk("down", "down", "up", "up");
    expect([p.s.furthest, crossingScore(p.s)]).toEqual([4, 40]);
    p.walk("up");
    expect(crossingScore(p.s)).toBe(50);
  });

  it("counts a clean stretch for 10 new rows with no bump, and a bump resets it", () => {
    const rows: Row[] = Array.from({ length: 30 }, () => sand());
    rows[13] = parkedCar(4);
    const p = play(world(rows));
    for (let i = 0; i < 12; i++) p.walk("up");
    expect([p.s.clean, p.s.stretch]).toEqual([1, 2]);
    p.walk("up");
    expect(p.s.cue).toBe("car");
    expect([p.s.clean, p.s.stretch, p.s.row]).toEqual([1, 0, 12]);
    p.wait(1.3);
    // Rows walked again after the hit are not new.
    p.walk("down", "up");
    expect(p.s.stretch).toBe(0);
    p.walk("left", "left", "up");
    expect([p.s.furthest, p.s.stretch]).toEqual([13, 1]);
    for (let i = 0; i < 9; i++) p.walk("up");
    expect([p.s.clean, p.s.stretch]).toEqual([2, 0]);
    expect(crossingResult(p.finish().s)?.facts).toEqual({ clean: 2, shells: 0 });
  });

  // W1-1 asks for 10 shells. A short course: shells at column 4 on rows 1 to 11, and a parked car
  // at column 6 on row 5.
  const course = () => {
    const rows: Row[] = [sand()];
    for (let r = 1; r <= 11; r++) rows.push(r === 5 ? parkedCar(6, [4]) : sand([], [4]));
    return world(rows, 12);
  };
  const up = (n: number) => Array.from({ length: n }, () => "up" as const);

  it("gives three stars for the distance with no bumps and the shell count", () => {
    const p = play(course(), W11).walk(...up(12));
    expect(p.s.shells).toBe(11);
    expect(crossingResult(p.s)).toMatchObject({ cleared: true, outcome: "cleared", stars: 3, score: 120, helped: false });
  });
  it("gives two stars with no bumps but too few shells", () => {
    const p = play(course(), W11).walk("left", ...up(12));
    expect(crossingResult(p.s)).toMatchObject({ cleared: true, stars: 2 });
  });
  it("gives two stars with one bump, one star with two", () => {
    const one = play(course(), W11).walk(...up(4), "right", "right", "up").wait(1.3).walk("left", "left", ...up(8));
    expect(one.s.shells).toBeGreaterThanOrEqual(10);
    expect(crossingResult(one.s)).toMatchObject({ cleared: true, stars: 2 });
    const two = play(course(), W11).walk(...up(4), "right", "right", "up").wait(1.3).walk("up").wait(1.3).walk("left", "left", ...up(8));
    expect(two.s.lives.hit).toBe(2);
    expect(crossingResult(two.s)).toMatchObject({ cleared: true, stars: 1 });
  });
  it("says the round was helped only when Helper was on, whatever the stars", () => {
    expect(crossingResult(play(course(), W11, true).walk(...up(12)).s)).toMatchObject({ stars: 3, helped: true });
    expect(crossingResult(play(course(), W11).helper(true).helper(false).walk(...up(12)).s)).toMatchObject({ stars: 3, helped: true });
    expect(crossingResult(play(course(), W11).walk("left", ...up(12)).s)).toMatchObject({ stars: 2, helped: false });
  });
  it("lets Endless finish with its score; a level has no Finish", () => {
    const p = play(world([])).walk("up", "up", "up").finish();
    expect(crossingResult(p.s)).toMatchObject({ cleared: false, outcome: "stopped", stars: 0, score: 30, helped: false });
    const q = play(course(), W11).walk("up").finish();
    expect(q.s.phase).toBe("play");
  });
  it("goals on the card read the same numbers the engine plays", () => {
    for (const level of crossingLevels) {
      expect(level.goals[0]).toContain(String(level.distance));
      expect(level.goals[1]).toContain(String(level.distance));
      expect(level.goals[2]).toContain(String(level.shellGoal));
    }
  });
});
