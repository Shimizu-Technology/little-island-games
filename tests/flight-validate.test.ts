/**
 * Validation: every state a real flight can reach passes, and damaged states are refused
 * (spec-fruit-bat: Testing Decisions, "validation of every state a real flight can reach").
 */
import { describe, expect, it } from "vitest";
import { rng } from "../src/arcade/games/fruit-bat-flight/flight/course";
import { createFlight, flightEngine, validFlight, type FlightInput, type FlightState } from "../src/arcade/games/fruit-bat-flight/flight/engine";
import { flightLevels } from "../src/arcade/games/fruit-bat-flight/flight/levels";
import { drive, onCourse, pilot, real, row, tap, through, tick, W11 } from "./helpers/flight";

const never = () => false;

describe("every state a real flight reaches is valid", () => {
  it("in random flights: taps, pauses, coming back, Helper switched, Finish, uneven steps", () => {
    let checked = 0;
    const phases = new Set<string>();
    for (const level of [W11, flightLevels()[4], flightLevels()[7], "endless" as const])
      for (const helper of [false, true])
        for (let seed = 1; seed <= 4; seed++) {
          const r = rng(seed * 977 + (helper ? 1 : 0));
          let s = createFlight(level, seed, helper);
          phases.add(s.phase);
          const aim = through(real);
          for (let i = 0; i < 6000 && !["cleared", "over", "stopped"].includes(s.phase); i++) {
            const roll = r();
            let input: FlightInput = tick;
            if (roll < 0.004) input = { type: "pause" };
            else if (roll < 0.012) input = { type: "resume" };
            else if (roll < 0.014) input = { type: "helper", value: r() < 0.5 };
            else if (roll < 0.016 && level === "endless" && i > 1500) input = { type: "finish" };
            else if (roll < 0.03 || (roll < 0.5 && s.phase === "fly" && aim(s))) input = tap;
            s = input.type === "tick" ? flightEngine.step!(s, tick, r() * 0.04) : flightEngine.reduce(s, input);
            if (!validFlight(s)) throw new Error(`invalid after ${input.type} at ${i}: ${JSON.stringify(s).slice(0, 400)}`);
            checked++;
            phases.add(s.phase);
          }
        }
    expect(checked).toBeGreaterThan(30000);
    expect([...phases].sort()).toEqual(["cleared", "count", "fly", "hover", "landing", "over", "paused", "ready", "start", "stopped"]);
  });

  it("in whole flights flown to the end, every level and Endless, Helper off and on", () => {
    for (const level of [...flightLevels(), "endless" as const])
      for (const helper of [false, true]) {
        let bad = 0;
        const s = pilot(createFlight(level, 9, helper), real, { maxSeconds: level === "endless" ? 120 : 600, onState: (x) => void (validFlight(x) || bad++) });
        expect(bad).toBe(0);
        // The simple pilot clears World 1; later worlds may end it sooner, and every state on the way is still checked.
        if (level === "endless") continue;
        if (level.world === "w1") expect(s.phase).toBe("cleared");
        else expect(["cleared", "over"]).toContain(s.phase);
      }
  });

  it("through hits, brushes, hovers, landings and the end, on a course given as data", () => {
    const e = onCourse(row(Array(10).fill(0.5), { spacing: 0.3 }), 4, [[{ x: 1.0, y: 0.4 }, { x: 1.02, y: 0.38 }, { x: 1.04, y: 0.36 }]]);
    for (const helper of [false, true]) {
      const { states } = drive(e.engine, e.create(1, helper), never, never);
      expect(states.at(-1)!.phase).toBe("over");
      for (const s of states) expect(e.validate(s)).toBe(true);
      expect(states.some((s) => s.trees.some((t) => t.mark === "brushed"))).toBe(true);
    }
  });

  it("is total: anything that is not a flight is refused without throwing", () => {
    for (const v of [null, undefined, 0, "flight", [], {}, { version: 1 }, Object.create(null)]) expect(validFlight(v)).toBe(false);
  });
});

describe("damaged states are refused", () => {
  /** A flight in progress, with a hit behind it, a trail taken and protection running out. */
  const flying = (() => {
    const { states } = drive(real, createFlight(W11, 2), through(real, new Set([1])), (s) => s.passed >= 4 && s.protect === 0 && s.trees.some((t) => t.trail && t.trail.got > 0));
    return states.at(-1)!;
  })();
  const hovering = drive(real, createFlight(W11, 2), through(real, new Set([1])), (s) => s.phase === "hover").s;
  const endless = pilot(createFlight("endless", 3), real, { maxSeconds: 75 });

  it("starts from valid states", () => {
    for (const s of [flying, hovering, endless, createFlight(W11, 1)]) expect(validFlight(s)).toBe(true);
    expect(flying.lives.hit).toBe(1);
    expect(endless.wind).not.toBe(null);
  });

  const cases: [string, (s: FlightState) => unknown, () => FlightState][] = [
    ["an extra field", (s) => ({ ...s, extra: 1 }), () => flying],
    ["a missing field", ({ score: _score, ...s }) => s, () => flying],
    ["another version", (s) => ({ ...s, version: 2 }), () => flying],
    ["a level not served", (s) => ({ ...s, level: "w2-1" }), () => flying],
    ["a seed out of range", (s) => ({ ...s, seed: -1 }), () => flying],
    ["Helper on but not helped", (s) => ({ ...s, helper: true, helped: false, lives: { ...s.lives, maxHearts: 5, hearts: 4 } }), () => flying],
    ["an unknown phase", (s) => ({ ...s, phase: "dancing" }), () => flying],
    ["a pause target while flying", (s) => ({ ...s, back: "fly" }), () => flying],
    ["an end while flying", (s) => ({ ...s, end: "finish" }), () => flying],
    ["a whole tick left over", (s) => ({ ...s, carry: 1 / 240 }), () => flying],
    ["a broken clock", (s) => ({ ...s, time: 1.5 }), () => flying],
    ["above the clouds", (s) => ({ ...s, y: 0.99 }), () => flying],
    ["a lift that adds", (s) => ({ ...s, vy: 0.733 * 1.5 }), () => flying],
    ["a fall faster than the fastest", (s) => ({ ...s, vy: -2 }), () => flying],
    ["a position that is not a number", (s) => ({ ...s, x: Number.NaN }), () => flying],
    ["too much protection", (s) => ({ ...s, protect: 1000 }), () => flying],
    ["a count while flying", (s) => ({ ...s, count: 10 }), () => flying],
    ["a heart given back", (s) => ({ ...s, lives: { ...s.lives, hearts: s.lives.hearts + 1 } }), () => flying],
    ["a hit that costs nothing", (s) => ({ ...s, lives: { ...s.lives, hit: 0 } }), () => flying],
    ["more golden fruit than trees passed", (s) => ({ ...s, golden: s.passed + 1 }), () => flying],
    ["a score that is not trees and trails", (s) => ({ ...s, score: s.score + 1 }), () => flying],
    ["more trees passed than the level has", (s) => ({ ...s, passed: 99, score: 99 + s.trails }), () => flying],
    ["an opening that changed size on screen", (s) => ({ ...s, trees: s.trees.map((t, k) => (k === s.trees.length - 1 ? { ...t, open: t.open + 0.06 } : t)) }), () => flying],
    ["a cleared tree still ahead", (s) => ({ ...s, trees: s.trees.map((t) => (t.mark === "passed" ? { ...t, mark: "ahead" } : t)) }), () => flying],
    ["a tree passed before it is reached", (s) => ({ ...s, trees: s.trees.map((t, k) => (k === s.trees.length - 1 ? { ...t, mark: "passed" } : t)) }), () => flying],
    ["golden fruit taken from a tree not reached", (s) => ({ ...s, trees: s.trees.map((t, k) => (k === s.trees.length - 1 ? { ...t, golden: "taken" } : t)) }), () => flying],
    ["a hit tree whose golden fruit counts", (s) => ({ ...s, golden: s.golden + 1 }), () => hovering],
    ["a hit tree whose golden fruit is still in its opening", (s) => ({ ...s, trees: s.trees.map((t) => (t.mark === "hit" ? { ...t, golden: "on" } : t)) }), () => flying],
    [
      "a trail with a fruit that does not exist",
      (s) => ({ ...s, trees: s.trees.map((t) => (t.trail ? { ...t, trail: { ...t.trail, got: 64 } } : t)) }),
      () => flying,
    ],
    ["a window missing the last tree", (s) => ({ ...s, trees: s.trees.slice(0, -1) }), () => flying],
    ["a window shifted", (s) => ({ ...s, first: s.first + 1 }), () => flying],
    ["inside a trunk with no protection", (s) => ({ ...s, y: 0.04, edge: null }), () => hovering],
    ["a hover away from the middle of the opening", (s) => ({ ...s, y: s.y + 0.05 }), () => hovering],
    ["a hover somewhere else along the flight", (s) => ({ ...s, x: s.x + 0.01 }), () => hovering],
    ["a hover with protection already running", (s) => ({ ...s, protect: 100 }), () => hovering],
    ["no record of the tree that was hit", (s) => ({ ...s, hit: null }), () => hovering],
    ["resting on a cloud it is not touching", (s) => ({ ...s, edge: "cloud" }), () => flying],
    ["a gust that never changes", (s) => ({ ...s, wind: { ...s.wind!, left: 0 } }), () => endless],
    ["a gust from nowhere", (s) => ({ ...s, wind: { ...s.wind!, dir: 2 } }), () => endless],
    ["a cue with no event", (s) => ({ ...s, event: 0 }), () => flying],
    ["a start that has already moved", (s) => ({ ...s, x: 0.1 }), () => createFlight(W11, 1)],
    ["a cleared level that is not", (s) => ({ ...s, phase: "cleared", end: "cleared", carry: 0 }), () => flying],
    ["a Finish in a level", (s) => ({ ...s, phase: "stopped", end: "finish", carry: 0 }), () => flying],
    ["out of hearts with hearts left", (s) => ({ ...s, phase: "over", end: "hearts", carry: 0, landed: 240 }), () => flying],
  ];
  for (const [name, damage, from] of cases)
    it(`refuses ${name}`, () => {
      const s = from();
      expect(validFlight(s)).toBe(true);
      expect(validFlight(damage(structuredClone(s)))).toBe(false);
    });

  it("refuses a state on a course it does not belong to", () => {
    const e = onCourse(row([0.5, 0.5, 0.5]), 3);
    expect(e.validate(flying)).toBe(false);
    expect(validFlight(e.reduce(e.create(1), tap))).toBe(false);
  });
});
