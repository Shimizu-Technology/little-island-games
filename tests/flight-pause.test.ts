/**
 * Pausing and coming back, and Helper switched in the middle of a flight
 * (spec-fruit-bat: Pausing; Helper in the middle of a flight; Fairness: "Pausing changes nothing").
 */
import { describe, expect, it } from "vitest";
import { courseFor } from "../src/arcade/games/fruit-bat-flight/flight/course";
import { createFlight, fall, flightEngine, flightView, type FlightInput, type FlightState } from "../src/arcade/games/fruit-bat-flight/flight/engine";
import { BODY_RX, COUNT_TICKS, HELPER_OPEN, LIFT, PROTECT_TICKS, TRAIL_REACH } from "../src/arcade/games/fruit-bat-flight/flight/tuning";
import { canonical, drive, type Engine, onCourse, pilot, real, row, tap, through, tick, W11 } from "./helpers/flight";

const pause = { type: "pause" } as const,
  resume = { type: "resume" } as const;
const never = () => false;
const ended = (s: FlightState) => ["cleared", "over", "stopped"].includes(s.phase);
const TICK = 1 / 240;

/** Replays recorded taps tick by tick; at flying tick `at` (once), pauses, waits, comes back and counts in. */
function flyWithPause(e: Engine, s: FlightState, taps: readonly number[], end: number, at: number | null) {
  let paused = false;
  const left = [...taps];
  for (let i = 0; i < 240 * 600 && !ended(s) && s.time <= end; i++) {
    if (!paused && at !== null && s.time === at && s.phase === "fly") {
      paused = true;
      s = e.reduce(s, pause);
      s = e.step(s, tick, 5);
      s = e.reduce(s, resume);
      s = e.step(s, tick, 2);
      s = e.reduce(s, tap);
      for (let k = 0; k < COUNT_TICKS; k++) s = e.step(s, tick, TICK);
      expect(s.phase).toBe("fly");
      continue;
    }
    while (left.length && left[0] === s.time && (s.phase === "fly" || s.phase === "start" || s.phase === "hover")) {
      left.shift();
      s = e.reduce(s, tap);
    }
    if (s.time === end && s.phase === "fly") break;
    s = e.step(s, tick, TICK);
  }
  return s;
}

describe("pausing", () => {
  const flying = () => pilot(real.reduce(createFlight(W11, 1), tap), real, { maxSeconds: 5 });

  it("freezes everything: height, speed, protection, wind and drift", () => {
    // Endless past tree 40: drifting openings and gusts.
    let s = pilot(createFlight("endless", 1), real, { maxSeconds: 75 });
    expect(s.phase).toBe("fly");
    expect(s.wind).not.toBe(null);
    s = { ...s };
    const paused = real.reduce(s, pause);
    expect(paused.phase).toBe("paused");
    let t = paused;
    for (let i = 0; i < 60; i++) t = real.step(t, tick, 0.5);
    expect(t).toEqual(paused);
    const { phase: _a, back: _b, carry: _c, ...before } = s,
      { phase: _d, back: _e, carry: _f, ...after } = t;
    expect(after).toEqual(before);
    expect(flightView(t).trees).toEqual(flightView(s).trees);
  });

  it("comes back to Tap to fly; that tap starts a 3, 2, 1 count of 1.5 s and does not lift; taps during the count do nothing", () => {
    const s = flying(),
      vy = s.vy;
    let t = real.reduce(real.reduce(s, pause), resume);
    expect(t.phase).toBe("ready");
    expect(real.step(t, tick, 10)).toBe(t);
    t = real.reduce(t, tap);
    expect(t.phase).toBe("count");
    expect(t.vy).toBe(vy);
    const numbers: (number | null)[] = [];
    for (let k = 0; k < COUNT_TICKS; k++) {
      expect(real.reduce(t, tap)).toBe(t);
      numbers.push(flightView(t).count);
      expect([t.time, t.x, t.y, t.vy]).toEqual([s.time, s.x, s.y, s.vy]);
      t = real.step(t, tick, TICK);
    }
    expect(t.phase).toBe("fly");
    expect(COUNT_TICKS / 240).toBe(1.5);
    expect([3, 2, 1].map((n) => numbers.filter((x) => x === n).length)).toEqual([120, 120, 120]);
    // Then the same flight: the next tick moves on from exactly where it was.
    expect(canonical(real.step(t, tick, TICK))).toBe(canonical(real.step(s, tick, TICK)));
  });

  it("starts the count over when paused during it", () => {
    let t = real.reduce(real.reduce(real.reduce(flying(), pause), resume), tap);
    t = real.step(t, tick, 1);
    expect(t.count).toBe(COUNT_TICKS - 240);
    t = real.reduce(real.reduce(t, pause), resume);
    expect(t.phase).toBe("ready");
    t = real.reduce(t, tap);
    expect(t.count).toBe(COUNT_TICKS);
  });

  it("goes back to a hover with no count: before the first tap and after a hit", () => {
    const start = createFlight(W11, 1);
    expect(real.reduce(real.reduce(start, pause), resume)).toEqual(start);
    const e = onCourse(row([0.5, 0.5, 0.5]), 3);
    const hover = drive(e.engine, e.create(1), never, (s) => s.phase === "hover").s;
    const back = e.reduce(e.reduce(hover, pause), resume);
    expect(back).toEqual(hover);
    const flown = e.reduce(back, tap);
    expect([flown.phase, flown.vy, flown.protect]).toEqual(["fly", LIFT, PROTECT_TICKS]);
  });

  it("lets a landing just finish when the flight has already ended, with no tap or count", () => {
    const { states } = drive(real, createFlight(W11, 1), through(real, new Set([0, 1, 2])), never);
    const landing = states.find((s) => s.phase === "landing")!;
    let t = real.reduce(real.reduce(landing, pause), resume);
    expect(t.phase).toBe("landing");
    t = real.step(t, tick, 1);
    t = real.step(t, tick, 1);
    t = real.step(t, tick, 1);
    expect(t.phase).toBe("over");
    expect(real.reduce(t, pause)).toBe(t);
  });

  for (const level of [W11, "endless" as const])
    it(`changes nothing: a flight paused and resumed at any moment, then given the same taps, ends exactly like one never paused (${level === "endless" ? "Endless with gusts" : level.id})`, () => {
      const seconds = level === "endless" ? 70 : 60;
      const { taps, s: whole } = drive(real, createFlight(level, 2), through(real, new Set(level === "endless" ? [3, 30] : [3, 8])), (s) => s.time >= seconds * 240);
      expect(whole.lives.hit).toBe(2);
      const end = whole.time,
        plain = flyWithPause(real, createFlight(level, 2), taps, end, null);
      expect(canonical(plain)).toBe(canonical(whole));
      for (let at = 1; at < end; at += level === "endless" ? 401 : 97) expect(canonical(flyWithPause(real, createFlight(level, 2), taps, end, at))).toBe(canonical(whole));
    });

  it("changes nothing at the awkward moments: protection ending inside a tree, a hit coming, a trail finishing on a hit", () => {
    // Trees 1.2 s apart and no taps after a hover: tree 0 is hit, tree 1 brushed under protection
    // that outlasts 1.2 s, tree 2 hit; a one-fruit trail is finished on the tick tree 2 is hit.
    const trees = row([0.5, 0.5, 0.5, 0.5, 0.5, 0.5], { spacing: 0.3 });
    const rec = drive(onCourse(trees, 3).engine, onCourse(trees, 3).create(1), never, (s) => s.lives.hit === 2).states;
    const k = rec.findIndex((s) => s.lives.hit === 2),
      p = rec[k - 1],
      [y] = fall(p.y, p.vy, false, 0),
      x = p.x + W11.recipe.speed / 240,
      d = Math.hypot(x - p.x, y - p.y),
      reach = (BODY_RX + TRAIL_REACH) * 0.999;
    const e = onCourse(trees, 3, [null, [{ x: x + ((x - p.x) / d) * reach, y: y + ((y - p.y) / d) * reach }]]);
    const { s: whole, taps, states } = drive(e.engine, e.create(1), never, (s) => s.phase === "fly" && s.time >= rec[k].time + 120);
    expect(whole.trees[1]).toMatchObject({ mark: "brushed", trail: { got: 1, state: "done" } });
    expect(whole.lives.hit).toBe(2);
    expect(whole.trails).toBe(1);
    const held = states.findIndex((s) => s.protect === 1);
    const moments = new Set([...Array(30).keys()].map((n) => states[held].time - 15 + n).concat([p.time - 1, p.time, p.time + 1]));
    for (const at of moments) expect(canonical(flyWithPause(e.engine, e.create(1), taps, whole.time, at))).toBe(canonical(whole));
  });

  it("never saves anyone from a hit: paused just before one, the hit still comes on the same flying tick", () => {
    const e = onCourse(row([0.5, 0.5]), 2);
    const { states } = drive(e.engine, e.create(1), never, (s) => s.phase === "hover");
    const before = states.at(-2)!;
    let s = e.reduce(e.reduce(e.reduce(before, pause), resume), tap);
    for (let k = 0; k < COUNT_TICKS; k++) s = e.step(s, tick, TICK);
    s = e.step(s, tick, TICK);
    expect(canonical(s)).toBe(canonical(states.at(-1)!));
  });
});

describe("Helper in the middle of a flight", () => {
  const helper = (value: boolean): FlightInput => ({ type: "helper", value });

  for (const level of [W11, "endless" as const])
    it(`keeps the tree at the Islander and the next seven as they are, and changes later ones (${level === "endless" ? "Endless" : "W1-1"})`, () => {
      let s = pilot(createFlight(level, 5), real, { maxSeconds: 6.6 });
      const v = flightView(s);
      const ahead = v.trees.filter((t) => t.mark === "ahead");
      expect(ahead.length).toBe(8);
      s = real.reduce(real.reduce(s, pause), helper(true));
      expect(flightView(s).trees).toEqual(v.trees);
      expect(flightView(s).fruit).toEqual(v.fruit);
      s = real.reduce(real.reduce(s, resume), tap);
      for (let k = 0; k < COUNT_TICKS; k++) s = real.step(s, tick, TICK);
      // Fly on: every tree that was held keeps its opening; every tree placed after the switch is wider.
      const course = courseFor(level, 5),
        kept = new Set(v.trees.map((t) => t.index));
      s = pilot(s, real, { maxSeconds: 12 });
      const later = flightView(s).trees.filter((t) => !kept.has(t.index));
      expect(later.length).toBeGreaterThan(0);
      for (const t of flightView(s).trees) expect(t.open).toBeCloseTo(course.tree(t.index).open + (kept.has(t.index) ? 0 : HELPER_OPEN), 12);
      expect(s.helped).toBe(true);
    });

  it("leaves fruit already placed where it is", () => {
    let s = pilot(createFlight(W11, 8), real, { maxSeconds: 4 });
    const before = flightView(s).fruit;
    s = real.reduce(s, helper(true));
    expect(flightView(s).fruit).toEqual(before);
    s = real.reduce(s, helper(false));
    expect(flightView(s).fruit).toEqual(before);
  });

  it("changes the speed and the fall when the flight carries on", () => {
    let s = real.reduce(createFlight(W11, 1), tap);
    s = real.step(s, tick, 0.5);
    const on = real.reduce(s, helper(true));
    const a = real.step(s, tick, TICK),
      b = real.step(on, tick, TICK);
    expect((b.x - on.x) / (a.x - s.x)).toBeCloseTo(0.88, 9);
    expect((on.vy - b.vy) / (s.vy - a.vy)).toBeCloseTo(0.65 / 0.75, 9);
  });

  it("marks the round as helped for good, even if Helper is turned off again", () => {
    let s = real.reduce(createFlight(W11, 1), tap);
    s = real.reduce(s, helper(true));
    s = real.reduce(s, helper(false));
    expect([s.helper, s.helped]).toEqual([false, true]);
    s = pilot(s);
    expect(flightEngine.result(s)).toMatchObject({ helped: true });
  });

  for (const level of [W11, "endless" as const])
    it(`ends the flight if Helper goes off after three or more hits, and keeps it going after two (${level === "endless" ? "Endless" : "W1-1"})`, () => {
      const hits = (n: number) => {
        const crash = new Set([1, 2, 3, 4].slice(0, n));
        return drive(real, createFlight(level, 3, true), through(real, crash), (s) => s.lives.hit === n && s.phase === "fly").s;
      };
      const three = real.reduce(real.reduce(hits(3), pause), helper(false));
      expect(three).toMatchObject({ phase: "over", end: "helper", helper: false, helped: true });
      expect(flightEngine.result(three)).toMatchObject({ outcome: "game-over", stars: 0 });
      const two = real.reduce(real.reduce(hits(2), pause), helper(false));
      expect(two).toMatchObject({ phase: "paused", helper: false });
      expect(two.lives).toMatchObject({ hearts: 1, maxHearts: 3, hit: 2 });
      // Switching back on: the hits still count.
      expect(real.reduce(two, helper(true)).lives).toMatchObject({ hearts: 3, maxHearts: 5, hit: 2 });
    });
});
