/**
 * Trees, openings and pace for World 1 and Endless; drift and gusts in Endless; trails
 * (spec-fruit-bat: Trees, openings and pace; Endless; Fruit).
 */
import { describe, expect, it } from "vitest";
import { courseFor, generateCourse, midAt, openAt } from "../src/arcade/games/fruit-bat-flight/flight/course";
import { createFlight, flightView, type FlightState } from "../src/arcade/games/fruit-bat-flight/flight/engine";
import {
  curve,
  edgeSpeed,
  endlessRecipe,
  endlessStep,
  ENDLESS_ENDS,
  flightLevel,
  flightLevels,
  LEVEL_ENDS,
  sunsetForest,
  validRecipe,
  type FlightLevel,
} from "../src/arcade/games/fruit-bat-flight/flight/levels";
import { HELPER_OPEN, HELPER_PACE, LIFT, MIN_TREE_SECONDS, RISE_PULL } from "../src/arcade/games/fruit-bat-flight/flight/tuning";
import { flightLevels as oldLevels } from "../src/arcade/games/scrolling/content";
import { pilot, real } from "./helpers/flight";

/** World 1's levels: Worlds 2 to 6 have their own tests (flight-worlds.test.ts). */
const w1Levels = flightLevels().filter((l) => l.world === "w1");

describe("World 1 follows the table", () => {
  it("starts at W1-1's numbers and sits on the line to W6-8's", () => {
    const w11 = flightLevel("w1-1")!.recipe;
    expect(w11.open).toBeCloseTo(0.38, 9);
    expect(w11.speed).toBeCloseTo(0.25, 9);
    expect(w11.spacing / w11.speed).toBeCloseTo(1.6, 9);
    expect(w11.typical).toBeCloseTo(0.04, 9);
    expect(w11.biggest).toBeCloseTo(0.1, 9);
    const top = sunsetForest(47);
    expect([top.open, top.spacing / top.speed, top.speed, top.typical, top.biggest].map((n) => +n.toFixed(9))).toEqual([0.28, 1.3, 0.28, 0.14, 0.3]);
    for (const level of w1Levels) {
      const d = curve(level.step),
        r = level.recipe;
      expect(r.open).toBeCloseTo(LEVEL_ENDS.open[0] + (LEVEL_ENDS.open[1] - LEVEL_ENDS.open[0]) * d, 9);
      expect(r.speed).toBeCloseTo(LEVEL_ENDS.speed[0] + (LEVEL_ENDS.speed[1] - LEVEL_ENDS.speed[0]) * d, 9);
      // World 1 is still: no drift, breathing, wind or tailwind.
      expect([r.drift, r.breathe, r.gust, r.tailwind]).toEqual([null, null, null, null]);
      expect(validRecipe(r)).toBe(true);
    }
  });

  it("never gets easier from one level to the next, and the speed barely moves", () => {
    for (let i = 1; i < flightLevels().length; i++) {
      const a = flightLevels()[i - 1].recipe,
        b = flightLevels()[i].recipe;
      expect(b.open).toBeLessThanOrEqual(a.open);
      expect(b.spacing / b.speed).toBeLessThanOrEqual(a.spacing / a.speed);
      expect(b.typical).toBeGreaterThanOrEqual(a.typical);
      expect(b.biggest).toBeGreaterThanOrEqual(a.biggest);
    }
    expect(w1Levels.at(-1)!.recipe.speed - w1Levels[0].recipe.speed).toBeLessThan(0.01);
    expect(flightLevels().at(-1)!.recipe.speed - flightLevels()[0].recipe.speed).toBeLessThan(0.03 + 1e-12);
  });

  it("keeps today's level ids, names and tree counts, with goals that say golden fruit", () => {
    for (const level of flightLevels()) {
      const old = oldLevels.find((l) => l.id === level.id)!;
      expect([level.name, level.target]).toEqual([old.name, old.target]);
      expect(level.fruitGoal).toBe(Math.ceil(level.target * 0.85));
      expect(level.goals[2]).toContain(`${level.fruitGoal} golden fruit`);
      expect(level.counting).toBe(false);
    }
    expect(w1Levels.map((l) => l.target)).toEqual([12, 13, 14, 15, 17, 18, 19, 20]);
    expect(flightLevels()).toHaveLength(48);
    expect(flightLevel("learn-1")).toBeUndefined();
  });

  it("carries the level's number of trees and eight more in every seed", () => {
    for (const level of flightLevels()) expect(courseFor(level, 5).total).toBe(level.target + 8);
    expect(courseFor("endless", 5).total).toBe(null);
  });

  it("keeps a steady speed inside a level (one flight, every tick)", () => {
    let last: FlightState | null = null;
    const moves = new Set<string>();
    pilot(createFlight(flightLevel("w1-8")!, 3), real, {
      onState: (s) => {
        if (last && s.time > last.time && s.phase === "fly" && last.phase === "fly") moves.add((((s.x - last.x) * 240) / (s.time - last.time)).toFixed(9));
        last = s;
      },
    });
    expect([...moves]).toEqual([flightLevel("w1-8")!.recipe.speed.toFixed(9)]);
  });
});

describe("Helper", () => {
  it("adds 0.06 H to every opening and flies at 0.88 of the speed", () => {
    for (const level of [...flightLevels(), "endless" as const]) {
      const course = courseFor(level, 2),
        off = createFlight(level, 2),
        on = createFlight(level, 2, true);
      on.trees.forEach((p, k) => expect(p.open).toBeCloseTo(course.tree(k).open + HELPER_OPEN, 12));
      off.trees.forEach((p, k) => expect(p.open).toBe(course.tree(k).open));
    }
    expect(HELPER_OPEN).toBe(0.06);
    expect(HELPER_PACE).toBe(0.88);
  });
});

describe("time between trees", () => {
  it("is never under 1.15 s, in any level or at any step of Endless", () => {
    for (const level of flightLevels()) expect(level.recipe.spacing / level.recipe.speed).toBeGreaterThanOrEqual(MIN_TREE_SECONDS);
    for (let n = 1; n <= 100; n++) {
      const r = endlessRecipe(n);
      expect(r.spacing / r.speed).toBeGreaterThanOrEqual(MIN_TREE_SECONDS);
      expect(validRecipe(r)).toBe(true);
    }
    // Between real tree centres, at the speed the Islander flies toward each.
    for (const level of [...flightLevels(), "endless" as const]) {
      const course = courseFor(level, 11),
        n = course.total ?? 100;
      for (let i = 1; i < n; i++) expect((course.tree(i).x - course.tree(i - 1).x) / course.recipe(i).speed).toBeGreaterThanOrEqual(MIN_TREE_SECONDS - 1e-12);
    }
  });
});

describe("a recipe that can't be flown", () => {
  it("is refused: no speed, no end, or a wind range back to front", () => {
    const r = sunsetForest(0),
      gust = { strength: 0.1, warn: 1, calm: [3, 5], blow: [1, 2] } as const;
    expect(validRecipe({ ...r, gust })).toBe(true);
    for (const bad of [{ speed: 0 }, { speed: -1 }, { speed: NaN }, { spacing: Infinity }, { biggest: Infinity }, { gust: { ...gust, calm: [5, 3] } }, { gust: { ...gust, calm: [0, 3] } }, { gust: { ...gust, blow: [2, 1] } }, { gust: { ...gust, blow: [0, 1] } }] as Partial<typeof r>[])
      expect(validRecipe({ ...r, ...bad }), JSON.stringify(bad)).toBe(false);
  });
});

describe("a moving opening", () => {
  const r = sunsetForest(0),
    drift = (speed: number) => ({ amp: [0.02, 0.03] as const, speed }),
    breathe = (speed: number) => ({ amp: 0.01, speed });

  it("never moves an edge faster than 0.08 H/s, drift and breathing together", () => {
    for (const [recipe, ok] of [
      [{ ...r, drift: drift(0.08) }, true],
      [{ ...r, drift: drift(0.081) }, false],
      [{ ...r, breathe: breathe(0.16) }, true],
      [{ ...r, breathe: breathe(0.161) }, false],
      [{ ...r, drift: drift(0.06), breathe: breathe(0.04) }, true],
      // Each is under the limit alone; together they are not.
      [{ ...r, drift: drift(0.07), breathe: breathe(0.04) }, false],
      [{ ...r, drift: drift(0.06), breathe: breathe(0.06) }, false],
      // Openings moved by place speed up with a tailwind pulse: 0.079 H/s at 3.5% more is over the limit.
      [{ ...r, heights: "even", drift: drift(0.077), tailwind: { amp: 0.035, period: 6 } }, true],
      [{ ...r, heights: "even", drift: drift(0.079), tailwind: { amp: 0.035, period: 6 } }, false],
    ] as const)
      expect(validRecipe(recipe), JSON.stringify([recipe.drift, recipe.breathe])).toBe(ok);
  });

  it("moves its edges as fast as the limit says, and no faster", () => {
    const recipe = { ...r, drift: drift(0.06), breathe: breathe(0.04) },
      course = generateCourse(() => recipe, 12, 3);
    let fastest = 0;
    for (let i = 0; i < 12; i++) {
      const tree = course.tree(i),
        edge = (t: number, side: 1 | -1) => midAt(tree, t, 0) + (side * openAt(tree, tree.open, t, 0)) / 2;
      for (const side of [1, -1] as const) for (let t = 0; t < 200; t += 0.05) fastest = Math.max(fastest, Math.abs(edge(t + 1e-4, side) - edge(t, side)) / 1e-4);
    }
    expect(edgeSpeed(recipe)).toBeCloseTo(0.08, 12);
    expect(fastest).toBeLessThanOrEqual(edgeSpeed(recipe) + 1e-6);
    expect(fastest).toBeGreaterThan(0.079);
  });
});

describe("Endless", () => {
  it("gets harder in six even steps, one every ten trees, to tree 60, then holds", () => {
    const at = (n: number) => endlessRecipe(n);
    const steps = [0, 10, 20, 30, 40, 50, 60].map(at);
    for (const key of ["open", "speed", "typical", "biggest"] as const) {
      const diffs = steps.slice(1).map((r, i) => r[key] - steps[i][key]);
      for (const d of diffs) expect(d).toBeCloseTo(diffs[0], 9);
      expect(diffs[0]).not.toBe(0);
    }
    const seconds = steps.map((r) => r.spacing / r.speed);
    for (let i = 1; i < 7; i++) expect(seconds[i] - seconds[i - 1]).toBeCloseTo(seconds[1] - seconds[0], 9);
    // Start and top match the table.
    for (const [r, end] of [
      [at(1), 0],
      [at(60), 1],
    ] as const) {
      expect(r.open).toBeCloseTo(ENDLESS_ENDS.open[end], 9);
      expect(r.speed).toBeCloseTo(ENDLESS_ENDS.speed[end], 9);
      expect(r.spacing / r.speed).toBeCloseTo(ENDLESS_ENDS.seconds[end], 9);
      expect(r.typical).toBeCloseTo(ENDLESS_ENDS.typical[end], 9);
      expect(r.biggest).toBeCloseTo(ENDLESS_ENDS.biggest[end], 9);
    }
    for (const n of [61, 80, 200, 5000]) expect({ ...at(n) }).toEqual({ ...at(60) });
    // The step changes exactly at trees 10, 20, ... 60.
    expect([9, 10, 19, 20, 59, 60, 61].map(endlessStep)).toEqual([0, 1, 1, 2, 5, 6, 6]);
  });

  it("begins a stretch at trees 10, 20, ... 60, counting the first tree as 1, so the first stretch is nine trees", () => {
    const course = courseFor("endless", 7);
    // Tree by its number, as the course serves it: its step, opening, drift and gusts.
    const at = (n: number) => [endlessStep(n), +course.tree(n - 1).open.toFixed(9), course.tree(n - 1).drift !== null, course.recipe(n - 1).gust !== null];
    expect(at(1)).toEqual([0, 0.36, false, false]);
    expect(at(9)).toEqual([0, 0.36, false, false]);
    expect(at(10)).toEqual([1, 0.35, false, false]);
    expect(at(19)).toEqual([1, 0.35, false, false]);
    expect(at(20)).toEqual([2, 0.34, true, false]);
    expect(at(39)).toEqual([3, 0.33, true, false]);
    expect(at(40)).toEqual([4, 0.32, true, true]);
    expect(at(59)).toEqual([5, 0.31, true, true]);
    expect(at(60)).toEqual([6, 0.3, true, true]);
  });

  it("drifts every tree from tree 20 by 0.02 to 0.03 H each way, never faster than 0.08 H/s, and no earlier tree", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const course = courseFor("endless", seed);
      for (let i = 0; i < 120; i++) {
        const tree = course.tree(i);
        if (i + 1 < 20) expect(tree.drift).toBe(null);
        else {
          expect(tree.drift!.amp).toBeGreaterThanOrEqual(0.02);
          expect(tree.drift!.amp).toBeLessThanOrEqual(0.03);
          expect((2 * Math.PI * tree.drift!.amp) / tree.drift!.period).toBeLessThanOrEqual(0.08);
        }
      }
    }
  });

  it("moves an opening only if it drifts from the moment it is placed: a placed tree never starts to drift", () => {
    const course = courseFor("endless", 4);
    // Every held tree's opening, as the view sees it, on a long flight across tree 20.
    const seen = new Map<number, Set<string>>();
    pilot(createFlight("endless", 4), real, {
      maxSeconds: 60,
      onState: (s) =>
        flightView(s).trees.forEach((t) => {
          if (!seen.has(t.index)) seen.set(t.index, new Set());
          seen.get(t.index)!.add(t.mid.toFixed(12));
        }),
    });
    expect(Math.max(...seen.keys())).toBeGreaterThan(30);
    for (const [i, mids] of seen) {
      if (i + 1 < 20) expect([...mids]).toEqual([course.tree(i).mid.toFixed(12)]);
      else expect(mids.size).toBeGreaterThan(1);
    }
  });

  it("blows a gust at least every 10 s from tree 40, with at least 1 s of warning, and none before", () => {
    for (const seed of [1, 2, 3]) {
      const course = courseFor("endless", seed);
      const gate = course.tree(38).x; // passing tree 39's centre: approaching tree 40
      let started = -1,
        coming = -1,
        lastBlow = -1;
      const gaps: number[] = [],
        warnings: number[] = [],
        pulls: [number, number][] = [];
      let prev: FlightState | null = null;
      pilot(createFlight("endless", seed), real, {
        maxSeconds: 160,
        onState: (s) => {
          if (started < 0 && s.x <= gate) expect(s.wind).toBe(null);
          else if (started < 0) started = s.time;
          // In a gust, a fall that isn't at its fastest is pulled 8% less when pushed up, 8% more when pushed down.
          if (prev && s.wind?.mode === "blowing" && prev.wind?.mode === "blowing" && s.time === prev.time + 4 && prev.vy < 0 && s.vy < prev.vy && s.vy > -0.8 && s.y > 0.1)
            pulls.push([s.wind.dir, (prev.vy - s.vy) / (4 / 240) / (2.44 * 0.75)]);
          const was = prev?.wind?.mode,
            now = s.wind?.mode;
          if (now === "coming" && was !== "coming") coming = s.time;
          if (now === "blowing" && was !== "blowing") {
            warnings.push(s.time - coming);
            gaps.push(s.time - (lastBlow < 0 ? started : lastBlow));
            lastBlow = s.time;
          }
          prev = s;
        },
      });
      expect(gaps.length).toBeGreaterThan(3);
      for (const g of gaps) expect(g / 240).toBeLessThanOrEqual(10);
      for (const w of warnings) expect(w / 240).toBeGreaterThanOrEqual(1);
      expect(pulls.length).toBeGreaterThan(5);
      for (const [dir, ratio] of pulls) expect(ratio).toBeCloseTo(1 - dir * 0.08, 6);
    }
  });

  it("changes only the fall in a gust, by at most 10%", async () => {
    const { fall } = await import("../src/arcade/games/fruit-bat-flight/flight/engine");
    for (const helper of [false, true]) {
      // Rising is untouched: the same tick from a lift with and without wind.
      expect(fall(0.5, LIFT, helper, 0.1)).toEqual(fall(0.5, LIFT, helper, 0));
      expect(fall(0.5, LIFT, helper, -0.1)).toEqual(fall(0.5, LIFT, helper, 0));
      // Falling: the pull and the fastest fall change by the gust's share.
      for (const gust of [0.08, -0.08]) {
        const pull = (g: number) => -fall(0.5, 0, helper, g, 0.01)[1] / 0.01;
        expect(pull(gust) / pull(0)).toBeCloseTo(1 + gust, 9);
        let v = 0;
        for (let i = 0; i < 400; i++) v = fall(0.5, v, helper, gust)[1];
        let base = 0;
        for (let i = 0; i < 400; i++) base = fall(0.5, base, helper, 0)[1];
        expect(v / base).toBeCloseTo(1 + gust, 9);
        expect(Math.abs(gust)).toBeLessThanOrEqual(0.1);
      }
      expect(RISE_PULL).toBe(2.44);
    }
    expect(courseFor("endless", 1).recipe(45).gust!.strength).toBeLessThanOrEqual(0.1);
  });
});

describe("height changes between openings", () => {
  function changes(level: FlightLevel | "endless", from: number, to: number) {
    const out: number[] = [];
    for (let seed = 1; seed <= 200; seed++) {
      const course = courseFor(level, seed);
      for (let i = Math.max(1, from); i < to; i++) out.push(Math.abs(course.tree(i).mid - course.tree(i - 1).mid));
    }
    return out;
  }
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

  it("are about the typical change and never more than the biggest, in every World 1 level", () => {
    for (const level of w1Levels) {
      const c = changes(level, 1, level.target + 8);
      expect(Math.max(...c)).toBeLessThanOrEqual(level.recipe.biggest + 1e-12);
      expect(mean(c) / level.recipe.typical).toBeGreaterThan(0.8);
      expect(mean(c) / level.recipe.typical).toBeLessThan(1.15);
    }
  });

  it("follow Endless's steps: about 5% of H at the start, 13% from tree 60", () => {
    const start = changes("endless", 1, 9),
      top = changes("endless", 60, 90);
    expect(Math.max(...start)).toBeLessThanOrEqual(0.12 + 1e-12);
    expect(Math.max(...top)).toBeLessThanOrEqual(0.28 + 1e-12);
    expect(mean(start) / 0.05).toBeGreaterThan(0.8);
    expect(mean(start) / 0.05).toBeLessThan(1.15);
    expect(mean(top) / 0.13).toBeGreaterThan(0.75);
    expect(mean(top) / 0.13).toBeLessThan(1.15);
  });

  it("keep every opening's middle, as it drifts, between 25% and 75% of H", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const course = courseFor("endless", seed);
      for (let i = 0; i < 100; i++)
        for (let t = 0; t < 20; t += 0.37) {
          // Endless openings go by where the Islander is: t seconds at the step pace either side of the tree.
          const m = midAt(course.tree(i), t, course.tree(i).x + (t - 10) * course.recipe(i).speed);
          expect(m).toBeGreaterThanOrEqual(0.25 - 1e-12);
          expect(m).toBeLessThanOrEqual(0.75 + 1e-12);
        }
    }
  });
});

describe("fruit trails", () => {
  it("are 3 to 5 small fruit in about half of the gaps, clear of the trunks", () => {
    let gaps = 0,
      trails = 0;
    for (const level of [...flightLevels(), "endless" as const])
      for (let seed = 1; seed <= 30; seed++) {
        const course = courseFor(level, seed),
          n = (course.total ?? 60) - 1;
        for (let i = 0; i < n; i++) {
          gaps++;
          const trail = course.trail(i);
          if (!trail) continue;
          trails++;
          expect(trail.length).toBeGreaterThanOrEqual(3);
          expect(trail.length).toBeLessThanOrEqual(5);
          const a = course.tree(i),
            b = course.tree(i + 1);
          for (const p of trail) {
            expect(p.x).toBeGreaterThan(a.x + a.width / 2 + 0.05);
            expect(p.x).toBeLessThan(b.x - b.width / 2 - 0.05);
          }
        }
      }
    expect(trails / gaps).toBeGreaterThan(0.4);
    expect(trails / gaps).toBeLessThan(0.6);
  });

});
