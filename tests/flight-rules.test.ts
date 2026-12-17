/**
 * Hits, hearts, protection, counting trees, fruit, trails, score and stars, and the same flight
 * however time is cut (spec-fruit-bat: Hitting a tree, Protection, Fruit, Goals, Score, Out of hearts).
 * Tests drive the engine as a player does: taps and time in, state and result out.
 */
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFlight, fall, flightEngine, flightResult, flightView, type FlightState } from "../src/arcade/games/fruit-bat-flight/flight/engine";
import { flightLevel } from "../src/arcade/games/fruit-bat-flight/flight/levels";
import { BODY_RX, BOTTOM, GOLDEN_SHARE, LIFT, PROTECT_TICKS, TRAIL_REACH } from "../src/arcade/games/fruit-bat-flight/flight/tuning";
import { rng } from "../src/arcade/games/fruit-bat-flight/flight/course";
import { canonical, drive, exact, frames, holdAt, onCourse, pilot, ragged, real, replay, row, tap, through, tick, W11 } from "./helpers/flight";

const never = () => false;
const ended = (s: FlightState) => ["cleared", "over", "stopped"].includes(s.phase);

describe("same seed, same taps, same flight", () => {
  it("repeats a random flight exactly, Helper off and on", () => {
    for (const helper of [false, true])
      for (const level of [W11, flightLevel("w1-8")!, "endless" as const]) {
        const once = () => {
          const r = rng(42),
            trail: string[] = [];
          let s = createFlight(level, 7, helper);
          for (let i = 0; i < 3000 && !ended(s); i++) {
            if (r() < 0.12) s = flightEngine.reduce(s, tap);
            s = flightEngine.step!(s, tick, r() * 0.05);
            trail.push(JSON.stringify(s));
          }
          return trail;
        };
        expect(once()).toEqual(once());
      }
  });

  /** A tick-by-tick flight that taps at odd moments and flies into some trees. */
  function record(level: typeof W11 | "endless", seed: number, helper: boolean, seconds: number) {
    const r = rng(seed * 31 + 7),
      crash = new Set(level === "endless" ? [2, 23] : [2, 9]),
      aim = through(real, crash);
    return drive(real, createFlight(level, seed, helper), (s) => aim(s) && r() < 0.6, (s) => s.time >= seconds * 240);
  }
  const cuts = { "one-second steps": exact, "60 Hz": frames(60), "144 Hz": frames(144), "ragged steps": ragged } as const;
  for (const [level, seconds] of [
    [W11, 120],
    [flightLevel("w1-8")!, 120],
    ["endless", 100],
  ] as const)
    for (const helper of [false, true])
      it(`does not depend on how time is cut into steps: ${level === "endless" ? "Endless with drift and gusts" : level.id}, Helper ${helper ? "on" : "off"}`, () => {
        const { s: whole, taps } = record(level, 3, helper, seconds);
        expect(new Set(taps.map((t) => t % 4)).size).toBeGreaterThan(1);
        expect(whole.lives.hit).toBeGreaterThan(0);
        if (level === "endless") expect(whole.passed).toBeGreaterThan(40);
        else expect(whole.phase).toBe("cleared");
        // After the last tap, fly on to where the recorded flight stopped (a finished flight ignores the rest).
        const after = (whole.time - taps.at(-1)!) / 240 + (ended(whole) ? 5 : 0);
        for (const cut of Object.values(cuts)) expect(canonical(replay(createFlight(level, 3, helper), taps, cut, after))).toBe(canonical(whole));
      });
});

describe("never reads the clock or Math.random", () => {
  afterEach(() => vi.restoreAllMocks());
  it("flies a whole level and a stretch of Endless without calling them", () => {
    const random = vi.spyOn(Math, "random"),
      now = vi.spyOn(Date, "now"),
      perf = vi.spyOn(performance, "now");
    expect(pilot(createFlight(W11, 4, true)).phase).toBe("cleared");
    expect(pilot(createFlight("endless", 4), real, { maxSeconds: 70 }).passed).toBeGreaterThan(40);
    expect(random).not.toHaveBeenCalled();
    expect(now).not.toHaveBeenCalled();
    expect(perf).not.toHaveBeenCalled();
  });
  it("has no clock or random call in its source, and nothing from React, three.js or the old engine", () => {
    const dir = new URL("../src/arcade/games/fruit-bat-flight/flight/", import.meta.url);
    for (const file of readdirSync(dir)) {
      const text = readFileSync(new URL(file, dir), "utf8");
      expect(text, file).not.toMatch(/Math\.random\(|Date\.now\(|performance\.now\(|new Date\(/);
      expect(text, file).not.toMatch(/from "(react|react-native|three)"|from "\.\.\/(engine|hull|animation)"/);
    }
  });
});

describe("hitting a tree", () => {
  // Three still trees; target 3 so nothing ends early.
  const e = onCourse(row([0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]), 3);
  /** One tap, then nothing: the glider sinks to the leaves and flies into tree 0's trunk. */
  const crashed = () => drive(e.engine, e.create(1), never, (s) => s.phase === "hover", 240 * 10).s;

  it("costs one heart, then hovers in the middle of that tree's opening until a tap", () => {
    const s = crashed();
    expect(s.phase).toBe("hover");
    expect(s.lives).toMatchObject({ hearts: 2, maxHearts: 3, hit: 1 });
    expect(s.x).toBe(0.85);
    expect(s.y).toBe(0.5);
    expect(s.vy).toBe(0);
    expect(s.trees[0].mark).toBe("hit");
    expect(flightView(s).hovering).toBe(true);
    // The world stops: waiting is free, for as long as it takes.
    let t = s;
    for (let i = 0; i < 60; i++) t = e.step(t, tick, 0.5);
    expect(t).toEqual(s);
  });

  it("gives three hearts, five with Helper, in a level and in Endless", () => {
    for (const helper of [false, true]) {
      expect(createFlight(W11, 1, helper).lives.hearts).toBe(helper ? 5 : 3);
      expect(createFlight("endless", 1, helper).lives.hearts).toBe(helper ? 5 : 3);
    }
  });

  it("starts the flight again with a lift and 1.2 s of protection on the next tap", () => {
    let s = e.reduce(crashed(), tap);
    expect(s.phase).toBe("fly");
    expect(s.vy).toBe(LIFT);
    expect(s.protect).toBe(PROTECT_TICKS);
    expect(flightView(s).protection).toBeCloseTo(1.2, 9);
    // Held clear of every trunk, protection lasts exactly 1.2 s of flying.
    const { states } = drive(e.engine, s, holdAt(0.47), (x) => x.protect === 0);
    s = states.at(-1)!;
    expect(s.time - states[0].time).toBe(PROTECT_TICKS);
    expect(s.lives.hit).toBe(1);
  });

  it("never lets protection end inside a tree: it lasts until the body is clear", () => {
    // Tree 1 sits 1.2 s after tree 0, so 1.2 s after the tap the glider, sinking, is in its trunk.
    const close = onCourse(row([0.5, 0.5, 0.5, 0.5, 0.5, 0.5], { spacing: 0.3 }), 3);
    let s = drive(close.engine, close.create(1), never, (x) => x.phase === "hover").s;
    s = close.reduce(s, tap);
    const { states } = drive(close.engine, s, never, (x) => x.protect === 0 || x.phase !== "fly");
    s = states.at(-1)!;
    const at12 = states.find((x) => x.time === states[0].time + PROTECT_TICKS)!;
    expect(at12.protect).toBe(1);
    expect(close.view(at12).trees.find((t) => t.index === 1)!.mark).toBe("brushed");
    expect(s.time - states[0].time).toBeGreaterThan(PROTECT_TICKS);
    // A tree touched while protected costs no heart and isn't a hit for the stars.
    expect(s.lives.hit).toBe(1);
    expect(s.phase).toBe("fly");
  });

  it("adds nothing for a hit tree or a tree touched while protected; more trees follow until the number is reached", () => {
    // Tree 1 is 1.2 s after tree 0, to be brushed; the rest are W1-1's distance apart.
    const close = onCourse(row(Array(11).fill(0.5)).map((t, i) => ({ ...t, x: i === 0 ? t.x : t.x - 0.1 })), 3);
    let s = drive(close.engine, close.create(1), never, (x) => x.phase === "hover").s;
    s = close.reduce(s, tap);
    s = drive(close.engine, s, never, (x) => x.protect === 0).s;
    expect([s.passed, s.golden, s.score]).toEqual([0, 0, 0]);
    const marks = new Map<number, string>();
    s = drive(close.engine, s, through(close.engine), never).states.reduce((_, x) => {
      close.view(x).trees.forEach((t) => marks.set(t.index, t.mark));
      return x;
    }, s);
    expect(s.phase).toBe("cleared");
    expect(s.passed).toBe(3);
    expect([0, 1, 2, 3, 4].map((i) => marks.get(i))).toEqual(["hit", "brushed", "passed", "passed", "passed"]);
    expect(s.lives.hit).toBe(1);
  });

  it("counts a hit on the last tree as nothing: another tree follows, with its golden fruit", () => {
    const { s } = drive(e.engine, e.create(1), through(e.engine, new Set([2])), never);
    expect(s.phase).toBe("cleared");
    expect(s.passed).toBe(3);
    expect(s.golden).toBe(3);
    expect(s.trees.slice(0, 4).map((t) => t.mark)).toEqual(["passed", "passed", "hit", "passed"]);
  });

  it("never needs more than the eight extra trees a seed carries: four hits with Helper, each followed by a brush", () => {
    // Trees 1.2 s apart: after each hover, no taps; the glider brushes the next tree and hits the one after.
    // Trees 1.2 s apart (at full speed) for the hits and brushes, then room to climb back to the last four.
    const close = onCourse(
      row(Array(12).fill(0.5), { spacing: 0.3 }).map((t, i) => (i < 8 ? t : { ...t, x: t.x + 0.3 * (i - 7), mid: 0.3 })),
      4,
    );
    const marks = new Map<number, string>(),
      seen = (states: FlightState[]) => {
        for (const x of states) close.view(x).trees.forEach((t) => marks.set(t.index, t.mark));
        return states.at(-1)!;
      };
    let s = close.create(1, true);
    for (let hit = 0; hit < 4; hit++) {
      s = seen(drive(close.engine, s, never, (x) => x.phase === "hover" && x.lives.hit === hit + 1).states);
      s = close.reduce(s, tap);
    }
    // The last brush, under the fourth hit's protection.
    s = seen(drive(close.engine, s, never, (x) => x.protect === 0).states);
    expect(s.lives).toMatchObject({ hit: 4, hearts: 1 });
    s = seen(drive(close.engine, s, through(close.engine), never, 240 * 60).states);
    expect(s.phase).toBe("cleared");
    expect([...marks.entries()].sort((a, b) => a[0] - b[0]).map((m) => m[1])).toEqual(["hit", "brushed", "hit", "brushed", "hit", "brushed", "hit", "brushed", "passed", "passed", "passed", "passed"]);
    expect(s.first + s.trees.length).toBe(12);
    expect(s.passed).toBe(4);
  });

  it("is a tap on the same step as a hit: before the step it lifts, after the step it starts the flight from the hover", () => {
    // The glider rises into the trunk above a low opening.
    const low = onCourse(row([0.27, 0.5, 0.5, 0.5]), 3);
    const { states } = drive(low.engine, low.create(1), holdAt(0.5), (x) => x.phase === "hover");
    const before = states.at(-2)!;
    // Tap first, in the step that hits: the tap lifts, then the tree is hit and the hover waits.
    let a = low.reduce(before, tap);
    expect(a.vy).toBe(LIFT);
    a = low.step(a, tick, 1 / 240);
    expect(a.phase).toBe("hover");
    expect(a.lives.hit).toBe(1);
    // Step first, then the tap: the hover ends at once with protection.
    let b = low.step(before, tick, 1 / 240);
    expect(b.phase).toBe("hover");
    b = low.reduce(b, tap);
    expect([b.phase, b.vy, b.protect]).toEqual(["fly", LIFT, PROTECT_TICKS]);
  });
});

describe("golden fruit", () => {
  // A wide opening and a lift whose top meets the trunk's centre, so the body is clear either way.
  /** Lifts every 150 ticks, the last one topping out as the body reaches the trunk's centre. */
  const tapsFor = (helper: boolean) => {
    const last = Math.round((0.85 / (W11.recipe.speed * (helper ? 0.88 : 1))) * 240) - 72,
      out: number[] = [];
    for (let t = last; t > 60; t -= 150) out.unshift(t);
    return out;
  };
  const tapping = (helper: boolean) => (s: FlightState) => tapsFor(helper).includes(s.time);
  /** The height at the trunk's centre, flown with nothing in the way. */
  const crossing = (helper: boolean) => {
    const e = onCourse(row([0.5], { first: 40 }), 1);
    return drive(e.engine, e.create(1, helper), tapping(helper), (s) => s.x >= 0.85).s.y;
  };
  for (const helper of [false, true])
    it(`is taken flying within 0.32 of the opening's height from its middle, and not beyond (Helper ${helper ? "on" : "off"})`, () => {
      const y = crossing(helper),
        open = 0.6 + (helper ? 0.06 : 0);
      for (const [shift, taken] of [
        [-0.001, true],
        [0.001, false],
      ] as const) {
        const e = onCourse(row([y - GOLDEN_SHARE * open - shift], { open: 0.6 }), 1);
        const { s } = drive(e.engine, e.create(1, helper), tapping(helper), never);
        expect(s.phase).toBe("cleared");
        expect(s.lives.hit).toBe(0);
        expect(s.golden).toBe(taken ? 1 : 0);
        // No hits and the golden fruit: three stars; no hits but too few golden fruit: two.
        expect(e.result(s)!.stars).toBe(taken ? 3 : 2);
        expect(flightResult(s)!.facts).toEqual({ fruit: s.golden });
      }
    });

  it("is one per opening, shown in the middle of it, and fades when its tree is hit", () => {
    const e = onCourse(row([0.5, 0.5, 0.5, 0.5]), 3);
    let s = e.create(1);
    const golden = e.view(s).fruit.filter((f) => f.kind === "golden");
    expect(golden.map((f) => [f.x, f.y])).toEqual(e.view(s).trees.map((t) => [t.x, t.mid]));
    s = drive(e.engine, s, never, (x) => x.phase === "hover").s;
    expect(e.view(s).fruit.find((f) => f.kind === "golden" && f.x === 0.85)).toMatchObject({ taken: false, fading: true });
  });
});

describe("fruit trails", () => {
  // Hold near the middle until `stop`, then let go: the glider sinks into tree 1's lower trunk.
  const trees = row([0.5, 0.5, 0.5, 0.5, 0.5]);
  const stop = 1.05;
  const wants = (s: FlightState) => s.x < stop && holdAt(0.47)(s);
  const flown = (e: ReturnType<typeof onCourse>, w: (s: FlightState) => boolean, until: (s: FlightState) => boolean) => drive(e.engine, e.create(1), w, until).states;
  const path = flown(onCourse(trees, 4), wants, (s) => s.lives.hit === 1 && s.phase === "fly" && s.x > 1.5);
  const hitAt = path.findIndex((s) => s.lives.hit === 1);
  const held = flown(onCourse(row([0.5, 0.5, 0.5]), 3), holdAt(0.47), never);
  /** Trail points on a flown path, at these x positions. */
  const along = (states: FlightState[]) => (...xs: number[]) => xs.map((x) => ({ x, y: states.find((s) => s.phase === "fly" && s.x >= x)!.y }));
  const on = along(path);

  it("adds 1 to the score for a whole line, at once", () => {
    const e = onCourse(row([0.5, 0.5, 0.5]), 3, [along(held)(1.0, 1.05, 1.1)]);
    const { states } = drive(e.engine, e.create(1), holdAt(0.47), never);
    const done = states.find((s) => s.trails === 1)!;
    expect(done.cue).toBe("line");
    expect(done.score).toBe(done.passed + 1);
    expect(states.at(-1)!.score).toBe(4);
  });

  it("adds nothing for part of a line, and missing it costs nothing", () => {
    const off = along(held)(1.0, 1.05, 1.1);
    const e = onCourse(row([0.5, 0.5, 0.5]), 3, [[off[0], off[1], { x: 1.1, y: off[2].y + 0.2 }]]);
    const { s } = drive(e.engine, e.create(1), holdAt(0.47), never);
    expect(s.trails).toBe(0);
    expect(s.score).toBe(3);
    expect(s.trees[0].trail).toEqual({ got: 3, state: "missed" });
    expect(s.lives.hit).toBe(0);
  });

  it("ends only the line the child was on when a tree is hit; the line after the hit tree is still there", () => {
    const second = along(path.slice(hitAt + 1))(1.37, 1.42, 1.47);
    const e = onCourse(trees, 4, [on(1.0, 1.02, 1.2), second]);
    const { states } = drive(e.engine, e.create(1), wants, (s) => s.x > 1.6);
    const hit = states.find((s) => s.lives.hit === 1)!;
    expect(hit.trees[0].trail).toEqual({ got: 3, state: "faded" });
    expect(e.view(hit).fruit.filter((f) => f.kind === "trail").slice(0, 3).map((f) => f.fading)).toEqual([false, false, true]);
    const s = states.at(-1)!;
    expect(s.trees[1].trail!.state).toBe("done");
    expect(s.trails).toBe(1);
  });

  it("keeps the point of a line finished on the very step of a hit", () => {
    // Where the body is on the tick it touches tree 1, before the hover moves it; the fruit sits
    // just within reach ahead of it along its path, so it is taken on that tick and not before.
    const before = path[hitAt - 1],
      [y] = fall(before.y, before.vy, false, 0),
      x = before.x + W11.recipe.speed / 240,
      reach = BODY_RX + TRAIL_REACH,
      dx = x - before.x,
      dy = y - before.y,
      d = Math.hypot(dx, dy);
    const e = onCourse(trees, 4, [[...on(1.0, 1.02), { x: x + (dx / d) * reach * 0.999, y: y + (dy / d) * reach * 0.999 }]]);
    const { states } = drive(e.engine, e.create(1), wants, (s) => s.phase === "hover");
    const s = states.at(-1)!,
      prev = states.at(-2)!;
    expect(prev.trails).toBe(0);
    expect(s.lives.hit).toBe(1);
    expect(s.trees[0].trail!.state).toBe("done");
    expect(s.trails).toBe(1);
    expect(s.score).toBe(s.passed + 1);
  });

  it("never counts small fruit toward a star or a dare", () => {
    const e = onCourse(row([0.5, 0.5, 0.5]), 3, [along(held)(1.0, 1.05, 1.1)]);
    const { s } = drive(e.engine, e.create(1), holdAt(0.47), never);
    expect(s.trails).toBe(1);
    expect(flightResult(s)!.facts).toEqual({ fruit: s.golden });
  });
});

describe("goals, score and the end of a flight", () => {
  it("gives three stars for no hits and the golden fruit, two for at most one hit, one otherwise", () => {
    const clean = pilot(createFlight(W11, 1));
    expect(clean.lives.hit).toBe(0);
    expect(clean.golden).toBeGreaterThanOrEqual(W11.fruitGoal);
    expect(flightResult(clean)).toMatchObject({ cleared: true, outcome: "cleared", stars: 3, score: clean.passed + clean.trails, helped: false, end: "cleared" });
    for (const [crash, stars] of [
      [[3], 2],
      [[3, 6], 1],
    ] as const) {
      const { s } = drive(real, createFlight(W11, 1), through(real, new Set(crash)), never);
      expect(s.lives.hit).toBe(crash.length);
      expect(flightResult(s)!.stars).toBe(stars);
    }
    expect(flightResult(clean)!.detail).toBe(`12 palms passed · ${clean.golden} golden fruit · 0 hits`);
  });

  it("gives no stars when out of hearts in a level: the glider floats down, lands, and the result shows about a second later", () => {
    const { states } = drive(real, createFlight(W11, 1), through(real, new Set([0, 1, 2, 3])), never);
    const s = states.at(-1)!;
    expect(s.phase).toBe("over");
    expect(s.end).toBe("hearts");
    expect(flightResult(s)).toMatchObject({ cleared: false, outcome: "game-over", stars: 0 });
    const landing = states.filter((x) => x.phase === "landing");
    expect(landing.length).toBeGreaterThan(0);
    expect(flightResult(landing[0])).toBe(null);
    const landed = states.findIndex((x) => x.phase === "landing" && x.y === BOTTOM);
    expect((states.length - 1 - landed) / 240).toBeCloseTo(1, 1);
    // Taps while landing do nothing.
    expect(real.reduce(landing[0], tap)).toBe(landing[0]);
  });

  it("ends an Endless flight on Finish and keeps the score; Endless never gives level stars", () => {
    let s = pilot(createFlight("endless", 2), real, { maxSeconds: 30 });
    expect(s.passed).toBeGreaterThan(10);
    s = real.reduce(s, { type: "finish" });
    expect(s.phase).toBe("stopped");
    expect(flightResult(s)).toMatchObject({ outcome: "stopped", stars: 0, score: s.passed + s.trails, end: "finish" });
    // Out of hearts in Endless keeps the score too.
    const { s: over } = drive(real, createFlight("endless", 2), through(real, new Set([5, 6, 7])), never);
    expect(over.phase).toBe("over");
    expect(flightResult(over)).toMatchObject({ outcome: "game-over", stars: 0, score: 5 + over.trails });
    // A level has no Finish.
    const level = real.reduce(createFlight(W11, 1), tap);
    expect(real.reduce(level, { type: "finish" })).toBe(level);
  });

  it("scores 1 for each tree passed and 1 for each whole trail, and the card, goals and result read the same numbers", () => {
    const s = pilot(createFlight(flightLevel("w1-4")!, 6));
    expect(s.score).toBe(s.passed + s.trails);
    expect(s.trails).toBeGreaterThan(0);
    const level = flightLevel("w1-4")!;
    expect(level.goals).toEqual([`Pass ${level.target} palms`, "Clear with at most one hit", `No hits · collect ${level.fruitGoal} golden fruit`]);
    expect(flightView(s)).toMatchObject({ passed: level.target, target: level.target, golden: s.golden, score: s.score });
  });
});

describe("what the view reads", () => {
  it("carries the next opening, wind, protection, the count and why the flight ended", () => {
    let s = real.reduce(createFlight(W11, 1), tap);
    const v = flightView(s);
    expect(v.next).toMatchObject({ index: 0, mark: "ahead" });
    expect(v.next!.open).toBeCloseTo(W11.recipe.open, 12);
    expect([v.wind, v.protection, v.count, v.end, v.hovering]).toEqual([null, 0, null, null, false]);
    s = pilot(s);
    expect(flightView(s).end).toBe("cleared");
    expect(flightView(s).next).toBe(null);
  });

  it("gives every tree's opening as it is right now, drift worked in", () => {
    let s = pilot(createFlight("endless", 4), real, { maxSeconds: 40 });
    const v = flightView(s);
    const drifting = v.trees.filter((t) => t.index >= 19);
    expect(drifting.length).toBeGreaterThan(0);
    s = real.step(s, tick, 0.5);
    const w = flightView(s);
    for (const t of drifting) {
      const now = w.trees.find((x) => x.index === t.index);
      if (now) expect(now.mid).not.toBe(t.mid);
    }
  });
});
