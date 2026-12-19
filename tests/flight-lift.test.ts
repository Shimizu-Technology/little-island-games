/**
 * Lift and fall, the body, the soft sky and ground, and the hover before the first tap
 * (spec-fruit-bat: Lift and fall, The Islander and the glider, Soft sky and soft ground).
 */
import { describe, expect, it } from "vitest";
import { courseFor } from "../src/arcade/games/fruit-bat-flight/flight/course";
import { createFlight, flightEngine, flightView, type FlightState } from "../src/arcade/games/fruit-bat-flight/flight/engine";
import { flightLevels, type FlightLevel } from "../src/arcade/games/fruit-bat-flight/flight/levels";
import { BODY_RX, BODY_RY, BOTTOM, HELPER_PACE, LIFT, TOP } from "../src/arcade/games/fruit-bat-flight/flight/tuning";
import { onCourse, real, row, run, tap, tick, ticksUntil, W11 } from "./helpers/flight";

const TICK = 1 / 240;
const step = (s: FlightState, dt = TICK) => flightEngine.step!(s, tick, dt);
const press = (s: FlightState) => flightEngine.reduce(s, tap);

/** One lift from a tap: seconds to the top and height gained. */
function measureLift(s: FlightState) {
  s = press(s);
  const y0 = s.y;
  let ticks = 0,
    top = y0;
  while (s.vy > 0) {
    s = step(s);
    ticks++;
    top = Math.max(top, s.y);
  }
  return { seconds: ticks / 240, height: top - y0, after: s };
}

describe("lift and fall (the spec's table)", () => {
  for (const helper of [false, true])
    it(`reaches the top in 0.30 s ± 0.02, 11% of H ± 1 high, Helper ${helper ? "on" : "off"}`, () => {
      const lift = measureLift(createFlight(W11, 1, helper));
      expect(Math.abs(lift.seconds - 0.3)).toBeLessThanOrEqual(0.02);
      expect(Math.abs(lift.height - 0.11)).toBeLessThanOrEqual(0.01);
    });

  it("responds on the tap itself: full upward speed before any time passes", () => {
    const s = press(createFlight(W11, 1));
    expect(s.vy).toBe(LIFT);
    expect(s.phase).toBe("fly");
    expect(flightView(s).sinceLift).toBe(0);
  });

  for (const helper of [false, true])
    it(`falls at ${helper ? "65" : "75"}% of the pull that stops a lift, up to ${helper ? "0.75" : "0.90"} H/s`, () => {
      let s = measureLift(createFlight(W11, 1, helper)).after;
      // The pull while rising, measured over the lift, and while falling, measured after the top.
      const rise = (() => {
        let r = press(createFlight(W11, 1, helper));
        const v0 = r.vy;
        for (let i = 0; i < 24; i++) r = step(r);
        return (v0 - r.vy) / 0.1;
      })();
      expect(rise).toBeCloseTo(2.44, 6);
      const v0 = s.vy;
      for (let i = 0; i < 24; i++) s = step(s);
      expect((v0 - s.vy) / 0.1).toBeCloseTo(2.44 * (helper ? 0.65 : 0.75), 6);
      for (let i = 0; i < 240 && s.y > 0.2; i++) s = step(s);
      expect(s.vy).toBeCloseTo(helper ? -0.75 : -0.9, 9);
    });

  it("sets the upward speed and never adds to it: every lift is the same size", () => {
    const sizes: number[] = [];
    // From a hover, while rising, at the top, and falling at full speed.
    for (const waitTicks of [0, 30, 72, 300]) {
      let s = press(createFlight(W11, 3));
      for (let i = 0; i < waitTicks && s.y > 0.2; i++) s = step(s);
      s = press(s);
      expect(s.vy).toBe(LIFT);
      const y0 = s.y;
      let top = y0;
      while (s.vy > 0) {
        s = step(s);
        top = Math.max(top, s.y);
      }
      sizes.push(top - y0);
    }
    for (const size of sizes) expect(size).toBeCloseTo(sizes[0], 9);
  });

  it("drops no tap while flying, however fast", () => {
    let s = press(createFlight(W11, 4));
    s = run(real, s, (x) => x.vy < -0.5);
    const before = s.event;
    // Ten taps inside one frame, and one tap every tick: every one lifts.
    for (let i = 0; i < 10; i++) {
      s = { ...press(s) };
      expect(s.vy).toBe(LIFT);
    }
    expect(s.event).toBe(before + 10);
    for (let i = 0; i < 20; i++) {
      s = press(step(s));
      expect(s.vy).toBe(LIFT);
      expect(s.sinceLift).toBe(0);
    }
  });

  it("has no hold-to-rise: with no new tap, a lift always turns into a fall", () => {
    let s = press(createFlight(W11, 1));
    const unknown = flightEngine.reduce(s, { type: "hold" } as never);
    expect(unknown).toBe(s);
    s = run(real, s, (x) => x.time >= 240);
    expect(s.vy).toBeLessThan(0);
  });
});

describe("the hover before the first tap", () => {
  it("waits as long as the child likes, with nothing moving", () => {
    const s = createFlight(W11, 1);
    expect(s.phase).toBe("start");
    let t = s;
    for (let i = 0; i < 60; i++) t = step(t, 0.5);
    expect(t).toEqual(s);
    expect(flightView(t).hovering).toBe(true);
  });

  /** Seconds from the first tap until the body could first touch the first tree, and until it reaches its centre. */
  function firstTree(level: FlightLevel | "endless", seed: number, helper: boolean) {
    const tree = courseFor(level, seed).tree(0);
    let s = press(createFlight(level, seed, helper)),
      front = 0;
    // Keep near the opening's middle so nothing is hit on the way.
    while (s.x < tree.x) {
      if (s.y < tree.mid - 0.03 && s.vy <= 0) s = press(s);
      s = step(s);
      if (!front && s.x >= tree.x - tree.width / 2 - BODY_RX) front = s.time / 240;
    }
    return { front, centre: s.time / 240 };
  }
  for (const helper of [false, true])
    it(`brings the first tree 3 to ${helper ? 4 : 3.5} s after the first tap, Helper ${helper ? "on" : "off"}`, () => {
      for (const level of [...flightLevels(), "endless" as const])
        for (const seed of [1, 2, 3]) {
          const { front, centre } = firstTree(level, seed, helper);
          for (const t of [front, centre]) {
            expect(t).toBeGreaterThanOrEqual(3);
            expect(t).toBeLessThanOrEqual(helper ? 4 : 3.5);
          }
        }
    });

  it("flies at 0.88 of the speed with Helper", () => {
    const pace = (helper: boolean) => {
      const s = step(press(createFlight(W11, 1, helper)), 1);
      return s.x / (s.time / 240);
    };
    expect(pace(false)).toBeCloseTo(W11.recipe.speed, 9);
    expect(pace(true)).toBeCloseTo(W11.recipe.speed * HELPER_PACE, 9);
  });
});

describe("the body and the trees", () => {
  it("counts only the body for a touch: an oval at most 6% of H high and wide", () => {
    expect(2 * BODY_RX).toBeLessThanOrEqual(0.06);
    expect(2 * BODY_RY).toBeLessThanOrEqual(0.06);
    const v = flightView(createFlight(W11, 1));
    expect(v.body).toEqual({ rx: BODY_RX, ry: BODY_RY });
  });

  it("makes every trunk 6 to 9% of H across, with every opening's middle between 25% and 75% of H, at every moment", () => {
    for (const level of [...flightLevels(), "endless" as const])
      for (let seed = 1; seed <= 20; seed++) {
        const course = courseFor(level, seed),
          n = course.total ?? 120;
        for (let i = 0; i < n; i++) {
          const tree = course.tree(i),
            reach = tree.drift ? tree.drift.amp : 0;
          expect(tree.width).toBeGreaterThanOrEqual(0.06);
          expect(tree.width).toBeLessThanOrEqual(0.09);
          expect(tree.mid - reach).toBeGreaterThanOrEqual(0.25 - 1e-12);
          expect(tree.mid + reach).toBeLessThanOrEqual(0.75 + 1e-12);
        }
      }
  });
});

describe("soft sky and soft ground", () => {
  const sky = (e: ReturnType<typeof onCourse>, s: FlightState) => {
    let top = 0;
    for (let i = 0; i < 600; i++) {
      s = e.reduce(s, tap);
      for (let k = 0; k < 4; k++) {
        s = e.step(s, tick, 1 / 240);
        top = Math.max(top, s.y);
      }
    }
    expect(top).toBe(TOP);
    // One more tap at the clouds: the cloud stops it within a tick.
    return e.step(e.reduce(s, tap), tick, 1 / 240);
  };

  for (const helper of [false, true])
    it(`stops the glider at the clouds and lets it brush the leaves, never costing a heart (Helper ${helper ? "on" : "off"})`, () => {
      // An open sky with one far tree: nothing to hit for a long time.
      const e = onCourse(row([0.5], { first: 40 }), 1);
      let s = sky(e, e.create(1, helper));
      expect(s.y).toBe(TOP);
      expect(s.vy).toBeLessThanOrEqual(LIFT);
      expect(s.edge).toBe("cloud");
      // The cloud only stops the rise: the glider falls away from it again.
      s = e.step(s, tick, 0.05);
      expect(s.y).toBeLessThan(TOP);
      expect(s.edge).toBe(null);
      s = ticksUntil(e.engine, s, (x) => x.y === BOTTOM);
      expect(s.edge).toBe("leaves");
      s = e.step(s, tick, 5);
      expect(s.y).toBe(BOTTOM);
      expect(s.vy).toBe(0);
      expect(s.phase).toBe("fly");
      expect(s.lives.hit).toBe(0);
      expect(s.lives.hearts).toBe(s.lives.maxHearts);
      // A tap from the leaves lifts at once.
      s = e.reduce(s, tap);
      expect(s.vy).toBe(LIFT);
      s = e.step(s, tick, 0.1);
      expect(s.y).toBeGreaterThan(BOTTOM);
    });

  it("is the same in Endless", () => {
    let s = press(createFlight("endless", 9));
    s = run(real, s, (x) => x.y === BOTTOM, 3);
    expect(s.y).toBe(BOTTOM);
    expect(s.lives.hit).toBe(0);
  });

  it("lets nobody fly over or under a tree: the trunks fill the height above and below the opening", () => {
    for (const edge of ["cloud", "leaves"] as const) {
      // The highest and lowest openings there can be, as wide as Helper makes W1-1's.
      for (const mid of [0.25, 0.75]) {
        const e = onCourse(row([mid], { open: W11.recipe.open }), 1);
        // Keep pressing against the edge: tap every frame at the top, never at the bottom.
        let s = e.reduce(e.create(1, true), tap);
        for (let f = 0; f < 600 && s.phase === "fly"; f++) {
          if (edge === "cloud") s = e.reduce(s, tap);
          s = e.step(s, tick, 1 / 60);
        }
        expect(s.phase).toBe("hover");
        expect(s.lives.hit).toBe(1);
      }
    }
  });
});
