/**
 * Six worlds, proved fair (spec-fruit-bat: "What makes each world different", "Trees, openings and
 * pace", Goals; p2.05). Each world's own idea and its "also has" column, checked over every seed a
 * level serves; the table's even line from W1-1 to W6-8; the limits on openings, movement and wind,
 * sampled more finely than the engine steps; tree counts; and World 1, Endless and the old cards
 * kept exactly as they were.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeSteps, replay } from "../src/arcade/games/fruit-bat-flight/flight/bot";
import { courseFor, midAt, openAt, type Course, type CourseTree } from "../src/arcade/games/fruit-bat-flight/flight/course";
import { levelDemands } from "../src/arcade/games/fruit-bat-flight/flight/difficulty";
import type { FlightInput, FlightState } from "../src/arcade/games/fruit-bat-flight/flight/engine";
import { curve, FLYING_WORLDS, flightLevel, flightLevels, LEVEL_ENDS, validRecipe, type FlightLevel } from "../src/arcade/games/fruit-bat-flight/flight/levels";
import { provedFlight } from "../src/arcade/games/fruit-bat-flight/flight/proved";
import { engineOn } from "../src/arcade/games/fruit-bat-flight/flight/prove";
import { DT, HELPER_OPEN, MID_HI, MID_LO, MOVE_MAX, OPEN_MIN, TICKS_PER_SECOND } from "../src/arcade/games/fruit-bat-flight/flight/tuning";
import { flightLevels as oldLevels } from "../src/arcade/games/scrolling/content";
import { flightWorlds } from "../src/arcade/registry";
import type { FlightProofs } from "../scripts/arcade/prove-flight";

const proofs: FlightProofs = JSON.parse(readFileSync(new URL("./fixtures/flight-proofs.json", import.meta.url), "utf8"));
const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const inWorld = (w: string) => flightLevels().filter((l) => l.world === w);
/** Every tree of every seed a level serves, the eight extras included. */
function* servedTrees(level: FlightLevel): Generator<{ seed: number; course: Course; i: number; tree: CourseTree }> {
  for (const seed of level.seeds) {
    const course = courseFor(level, seed);
    for (let i = 0; i < course.total!; i++) yield { seed, course, i, tree: course.tree(i) };
  }
}
/** Moments far finer than the engine's 1/240 s tick. */
const FINE = DT / 10;

describe("each world keeps its name and palette, and serves only proved seeds", () => {
  it("names, ids and palettes are today's", () => {
    expect(flightWorlds.map((w) => [w.id, w.name, w.palette ?? null])).toEqual([
      ["w1", "Sunset Forest", null],
      ["w2", "Moonlit Palms", null],
      ["w3", "Firefly Grove", null],
      ["w4", "Trade Wind Ridge", ["#264E65", "#6DADB0", "#F2D99B"]],
      ["w5", "Rainforest Falls", ["#4B426E", "#AA8FB6", "#F4C7A4"]],
      ["w6", "Dawn Canopy", ["#704C45", "#D89D7C", "#FFE5A0"]],
      ["learn", "Number Canopy", null],
    ]);
    expect(flightLevels().map((l) => l.world)).toEqual(FLYING_WORLDS.flatMap((w) => Array(8).fill(w)));
  });

  it("every level serves eight proved seeds, and nothing else", () => {
    for (const level of flightLevels()) {
      expect(level.seeds, level.id).toHaveLength(8);
      expect(level.seeds).toEqual((provedFlight().levels[level.id] ?? []).map((e) => Number(e.split(":")[0]) >>> 0));
      expect(Object.keys(proofs.levels[level.id] ?? {}).map(Number).sort((a, b) => a - b)).toEqual([...level.seeds].sort((a, b) => a - b));
    }
  });
});

describe("each world's own idea and its 'also has' column, over every served seed", () => {
  it("Sunset Forest: no opening moves, and no wind or tailwind", () => {
    for (const level of inWorld("w1")) {
      expect([level.recipe.gust, level.recipe.tailwind]).toEqual([null, null]);
      for (const { tree } of servedTrees(level)) expect([tree.drift, tree.breathe]).toEqual([null, null]);
    }
  });

  it("Moonlit Palms: at least 7 in 10 openings change direction from the one before; nothing moves", () => {
    for (const level of inWorld("w2")) {
      expect([level.recipe.gust, level.recipe.tailwind]).toEqual([null, null]);
      for (const seed of level.seeds) {
        const course = courseFor(level, seed),
          mids = Array.from({ length: course.total! }, (_, i) => course.tree(i).mid);
        let turns = 0,
          pairs = 0;
        for (let i = 2; i < mids.length; i++) {
          pairs++;
          // A turn is a change of direction; two level steps in a row are not one.
          if ((mids[i] - mids[i - 1]) * (mids[i - 1] - mids[i - 2]) < 0) turns++;
        }
        expect(turns / pairs, `${level.id}:${seed}`).toBeGreaterThanOrEqual(0.7);
        for (let i = 0; i < mids.length; i++) expect([course.tree(i).drift, course.tree(i).breathe]).toEqual([null, null]);
      }
    }
  });

  it("Firefly Grove: every opening drifts by 0.02 to 0.03 H each way; nothing breathes, no wind or tailwind", () => {
    for (const level of inWorld("w3")) {
      expect([level.recipe.gust, level.recipe.tailwind]).toEqual([null, null]);
      for (const { tree } of servedTrees(level)) {
        expect(tree.drift!.amp).toBeGreaterThanOrEqual(0.02);
        expect(tree.drift!.amp).toBeLessThanOrEqual(0.03);
        expect(tree.breathe).toBe(null);
      }
    }
  });

  it("Trade Wind Ridge: gusts, and the openings still drift by 0.02 to 0.03 H; nothing breathes, no tailwind", () => {
    for (const level of inWorld("w4")) {
      expect(level.recipe.gust).not.toBe(null);
      expect(level.recipe.tailwind).toBe(null);
      for (const { tree } of servedTrees(level)) {
        expect(tree.drift!.amp).toBeGreaterThanOrEqual(0.02);
        expect(tree.drift!.amp).toBeLessThanOrEqual(0.03);
        expect(tree.breathe).toBe(null);
      }
    }
  });

  it("Rainforest Falls: every opening breathes by 0.01 H each way and drifts by 0.03 to 0.04 H, with gusts; no tailwind", () => {
    for (const level of inWorld("w5")) {
      expect(level.recipe.gust).not.toBe(null);
      expect(level.recipe.tailwind).toBe(null);
      for (const { tree } of servedTrees(level)) {
        expect(tree.breathe!.amp).toBeCloseTo(0.01, 12);
        expect(tree.drift!.amp).toBeGreaterThanOrEqual(0.03);
        expect(tree.drift!.amp).toBeLessThanOrEqual(0.04);
      }
    }
  });

  it("Dawn Canopy: a tailwind pulse of 2% to 3.5% of the speed, with drift, gusts and breathing", () => {
    for (const level of inWorld("w6")) {
      expect(level.recipe.gust).not.toBe(null);
      expect(level.recipe.tailwind!.amp).toBeGreaterThanOrEqual(0.02);
      expect(level.recipe.tailwind!.amp).toBeLessThanOrEqual(0.035 + 1e-12);
      for (const { tree } of servedTrees(level)) {
        expect(tree.breathe!.amp).toBeCloseTo(0.01, 12);
        expect(tree.drift!.amp).toBeGreaterThanOrEqual(0.03);
        expect(tree.drift!.amp).toBeLessThanOrEqual(0.04);
      }
    }
  });

  it("Dawn Canopy: no other world has a smaller opening or a bigger typical height change", () => {
    const of = (w: string) => {
      const d = inWorld(w).map((l) => levelDemands(l)!);
      return { narrowest: Math.min(...d.map((x) => x.narrowest)), typical: Math.max(...d.map((x) => x.typical)) };
    };
    const dawn = of("w6");
    for (const w of FLYING_WORLDS.slice(0, 5)) {
      expect(of(w).narrowest, w).toBeGreaterThan(dawn.narrowest);
      expect(of(w).typical, w).toBeLessThan(dawn.typical);
    }
  });
});

describe("openings, spacing, speed and height change run evenly from W1-1 to W6-8", () => {
  it("every level sits on the line between the table's two ends, and nothing gets easier", () => {
    const lerp = (key: keyof typeof LEVEL_ENDS, t: number) => LEVEL_ENDS[key][0] + (LEVEL_ENDS[key][1] - LEVEL_ENDS[key][0]) * t;
    flightLevels().forEach((level, k) => {
      const r = level.recipe,
        t = curve(level.step);
      expect(level.step).toBe(k);
      expect(r.open).toBeCloseTo(lerp("open", t), 12);
      expect(r.speed).toBeCloseTo(lerp("speed", t), 12);
      expect(r.spacing / r.speed).toBeCloseTo(lerp("seconds", t), 12);
      expect(r.typical).toBeCloseTo(lerp("typical", t), 12);
      expect(r.biggest).toBeCloseTo(lerp("biggest", t), 12);
      expect(validRecipe(r), level.id).toBe(true);
    });
    const ends = [flightLevels()[0].recipe, flightLevels()[47].recipe].map((r) => [r.open, r.spacing / r.speed, r.speed, r.typical, r.biggest].map((n) => +n.toFixed(9)));
    expect(ends).toEqual([
      [0.38, 1.6, 0.25, 0.04, 0.1],
      [0.28, 1.3, 0.28, 0.14, 0.3],
    ]);
  });

  it("every served seed of Worlds 2 to 6 has the typical change and never more than the biggest", () => {
    for (const level of flightLevels().filter((l) => l.world !== "w1"))
      for (const seed of level.seeds) {
        const course = courseFor(level, seed),
          changes = Array.from({ length: course.total! }, (_, i) => Math.abs(course.tree(i).mid - (i ? course.tree(i - 1).mid : 0.5))),
          mean = changes.reduce((a, b) => a + b, 0) / changes.length;
        expect(Math.max(...changes), `${level.id}:${seed}`).toBeLessThanOrEqual(level.recipe.biggest + 1e-12);
        // Every size from none to twice the typical is drawn once; only an edge can shorten one.
        expect(mean / level.recipe.typical, `${level.id}:${seed}`).toBeGreaterThan(0.9);
        expect(mean / level.recipe.typical, `${level.id}:${seed}`).toBeLessThan(1 + 1e-9);
      }
  });
});

describe("openings never under 27% of the playfield, and never moving too fast (sampled finer than a tick)", () => {
  /**
   * An opening at phase `tau` of its waves: seconds of flying for one that moves on the clock, or
   * for one that moves by place (`pace`), the Islander `tau` seconds of pace away from its tree.
   */
  const at = (tree: CourseTree, open: number, tau: number) => {
    const x = tree.pace ? tree.x + tau * tree.pace : 0,
      mid = midAt(tree, tau, x),
      size = openAt(tree, open, tau, x);
    return { lo: mid - size / 2, hi: mid + size / 2, size, mid };
  };
  /** How much faster than its phase an opening really moves: by place, at the fastest the tailwind flies. */
  const rate = (level: FlightLevel, tree: CourseTree) => (tree.pace ? (level.recipe.speed * (1 + (level.recipe.tailwind?.amp ?? 0))) / tree.pace : 1);

  it("at every moment, moving or breathing, Helper off and on, with its middle between 25% and 75% of H", () => {
    // The extremes are gathered sample by sample and checked once, naming the tree that set each.
    let narrowest = { size: Infinity, at: "" },
      narrowestOn = { size: Infinity, at: "" },
      lowest = { mid: Infinity, at: "" },
      highest = { mid: -Infinity, at: "" },
      samples = 0;
    for (const level of flightLevels())
      for (const { seed, i, tree } of servedTrees(level)) {
        const where = `${level.id}:${seed} tree ${i}`;
        // Its size, over a whole breath, at a tenth of a tick, Helper off and on.
        for (let t = 0; t <= (tree.breathe?.period ?? DT); t += FINE, samples++) {
          const { size } = at(tree, tree.open, t),
            on = at(tree, tree.open + HELPER_OPEN, t).size;
          if (size < narrowest.size) narrowest = { size, at: where };
          if (on < narrowestOn.size) narrowestOn = { size: on, at: where };
        }
        // Its middle, over a whole drift, at half a tick.
        for (let t = 0; t <= (tree.drift?.period ?? DT); t += DT / 2) {
          const { mid } = at(tree, tree.open, t);
          if (mid < lowest.mid) lowest = { mid, at: where };
          if (mid > highest.mid) highest = { mid, at: where };
        }
      }
    expect(samples).toBeGreaterThan(1e6);
    expect(narrowest.size, narrowest.at).toBeGreaterThanOrEqual(OPEN_MIN - 1e-12);
    expect(narrowestOn.size, narrowestOn.at).toBeGreaterThanOrEqual(OPEN_MIN - 1e-12);
    expect(lowest.mid, lowest.at).toBeGreaterThanOrEqual(MID_LO - 1e-12);
    expect(highest.mid, highest.at).toBeLessThanOrEqual(MID_HI + 1e-12);
    // Dawn Canopy's last level breathes down to the limit itself.
    expect(narrowest.size).toBeCloseTo(0.27, 6);
  });

  it("an edge never moves faster than 0.08 H/s, at the fastest the glider flies", () => {
    let fastest = 0;
    for (const level of flightLevels())
      for (const { tree } of servedTrees(level)) {
        if (!tree.drift && !tree.breathe) continue;
        const span = Math.max(tree.drift?.period ?? 0, tree.breathe?.period ?? 0),
          k = rate(level, tree);
        for (let t = 0; t <= span; t += DT / 2) {
          const a = at(tree, tree.open, t),
            b = at(tree, tree.open, t + FINE);
          fastest = Math.max(fastest, (Math.abs(b.lo - a.lo) / FINE) * k, (Math.abs(b.hi - a.hi) / FINE) * k);
        }
      }
    // Dawn Canopy's fastest: drift 0.03 H/s and breathing 0.015 H/s on one edge, quickened by its tailwind pulse.
    expect(fastest).toBeGreaterThan(0.045);
    expect(fastest).toBeLessThanOrEqual(MOVE_MAX);
  });

  it("Worlds 3 to 6 move their openings by the Islander's place, so a level plays the same every time", () => {
    for (const level of flightLevels().filter((l) => l.recipe.drift))
      for (const { tree } of servedTrees(level)) expect(tree.pace).toBe(level.recipe.speed);
  });
});

describe("gusts in the levels that have them, as served", () => {
  it("a gust at least every 10 s, its streaks showing at least 1 s before it blows, in every proved flight Helper off and on", () => {
    let checked = 0;
    for (const level of flightLevels().filter((l) => l.recipe.gust))
      for (const seed of level.seeds)
        for (const helper of [false, true]) {
          const e = engineOn(courseFor(level, seed), level),
            steps = decodeSteps(helper ? proofs.levels[level.id][seed].clear.on : proofs.levels[level.id][seed].clear.off);
          let start = -1,
            coming = -1,
            last = -1,
            prev: FlightState | null = null;
          const gaps: number[] = [],
            warnings: number[] = [];
          const seen = (s: FlightState) => {
            if (start < 0 && s.phase === "fly") start = s.time;
            const was = prev?.wind?.mode,
              now = s.wind?.mode;
            if (now === "coming" && was !== "coming") coming = s.time;
            if (now === "blowing" && was !== "blowing") {
              warnings.push(s.time - coming);
              gaps.push(s.time - (last < 0 ? start : last));
              last = s.time;
            }
            prev = s;
          };
          // Every tick seen: the replay steps up to a second at a time, and the engine flies the same however time is cut.
          const byTick = {
            ...e.engine,
            step: (s: FlightState, input: FlightInput, dt: number) => {
              for (let k = Math.round(dt * TICKS_PER_SECOND); k > 0; k--) {
                s = e.engine.step(s, input, DT);
                seen(s);
              }
              return s;
            },
          };
          replay(byTick, e.create(seed, helper), steps, 0, seen);
          // The calm after the last gust, up to the end of the flight, is no longer than 10 s either.
          gaps.push(prev!.time - last);
          expect(gaps.length, `${level.id}:${seed}`).toBeGreaterThan(2);
          for (const g of gaps) expect(g / TICKS_PER_SECOND, `${level.id}:${seed}`).toBeLessThanOrEqual(10);
          for (const w of warnings) expect(w / TICKS_PER_SECOND, `${level.id}:${seed}`).toBeGreaterThanOrEqual(1);
          checked++;
        }
    expect(checked).toBe(3 * 8 * 8 * 2);
  });
});

describe("what does not change", () => {
  it("the number of trees in every level is today's", () => {
    for (const level of flightLevels()) expect(level.target, level.id).toBe(oldLevels.find((l) => l.id === level.id)!.target);
    expect(flightLevels().map((l) => l.target)).toEqual([
      12, 13, 14, 15, 17, 18, 19, 20, 18, 19, 20, 21, 23, 24, 25, 26, 24, 25, 26, 27, 29, 30, 31, 32, 30, 31, 32, 33, 35, 36, 37, 38, 36, 37, 38, 39, 41, 42, 43, 44, 42, 45,
      47, 50, 52, 55, 57, 60,
    ]);
    expect(flightLevel("w6-8")!.target).toBe(60);
  });

  it("World 1 and Endless: proved data byte for byte as the planning bot first proved it (#207)", () => {
    const w1 = <V>(r: Record<string, V>) => Object.fromEntries(Object.entries(r).filter(([k]) => k.startsWith("w1-")));
    expect(hash({ levels: w1(provedFlight().levels), endless: provedFlight().endless, endlessSeeds: provedFlight().endlessSeeds })).toBe("ad2db97a9426c16ee36f09b4b8e8af45256d10f97682f210f5af9fa539932cd6");
    expect(hash({ levels: w1(proofs.levels), samples: w1(proofs.samples), stretches: proofs.stretches, endless: proofs.endless })).toBe("5e4916d17f64a0eaa8740ca247b631065a5c0de9628f6f97587dcba7e4f239f9");
  });

  it("cards for the worlds still on the old version: today's levels, goals and world notes", () => {
    const old = (id: string) => !id.startsWith("w1");
    expect(hash({ levels: oldLevels.filter((l) => old(l.id)), worlds: flightWorlds.filter((w) => old(w.id)) })).toBe("0cfd589ea00659fddc876239e8173c78c3684c862a6f92ecd3c069b1fc589ed7");
  });
});
