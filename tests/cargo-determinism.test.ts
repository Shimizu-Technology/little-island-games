import { describe, expect, it } from "vitest";
import { cargoDone, cargoFrame, cargoResult, cargoStep, createCargo3D, type CargoInput, type CargoState } from "../src/arcade/games/canoe-cargo/cargo/engine";
import type { CargoLevelId } from "../src/arcade/games/canoe-cargo/cargo/pace";
import { endlessAt, playScript, rng, script, tidyMoves } from "./helpers/cargo";

/** Different ways a screen might cut the same time into steps, in seconds. */
const slicers: Record<string, () => (left: number, i: number) => number> = {
  "60 fps": () => () => 1 / 60,
  "120 fps": () => () => 1 / 120,
  "1 ms": () => () => 0.001,
  "uneven frames": () => (_, i) => (i % 3 === 0 ? 0.0137 : i % 3 === 1 ? 0.0333 : 0.0071),
  "random frames": () => {
    const r = rng(99);
    return () => 0.0005 + r.next() * 0.05;
  },
  "quarter seconds": () => () => 0.25,
  // Up to the longest step the engine takes at once.
  "whole gaps": () => (left) => Math.min(left, 1),
};
const comparable = (s: CargoState) => ({ ...s, carry: Math.round(s.carry * 1e9) + 0 });

describe("determinism", () => {
  const cases: { level: CargoLevelId; helper: boolean; seed: number }[] = [];
  for (const level of ["w1-1", "w3-4", "w6-8", "endless", "learn-3"] as const) for (const helper of [false, true]) cases.push({ level, helper, seed: level.length * 7 + Number(helper) });

  it.each(cases)("gives the same round from the same seed and inputs however time is cut: $level, Helper $helper", ({ level, helper, seed }) => {
    const timed = script(seed * 13 + 5, 160, 30000),
      start = createCargo3D(level, seed, helper);
    const runs = Object.entries(slicers).map(([name, make]) => ({ name, end: playScript(start, timed, 32000, make()) }));
    const [first, ...rest] = runs;
    for (const r of rest) {
      expect(comparable(r.end), r.name).toEqual(comparable(first.end));
      expect(cargoResult(r.end), r.name).toEqual(cargoResult(first.end));
    }
    expect(first.end.tick + first.end.loads).toBeGreaterThan(0);
  });

  it.each(cases)("gives the same round through pauses, counts, rescues and waits however time is cut: $level, Helper $helper", ({ level, helper, seed }) => {
    const timed = script(seed * 17 + 3, 400, 60000, true),
      start = createCargo3D(level, seed, helper);
    const runs = Object.entries(slicers).map(([name, make]) => ({ name, end: playScript(start, timed, 62000, make()) }));
    const [first, ...rest] = runs;
    for (const r of rest) {
      expect(comparable(r.end), r.name).toEqual(comparable(first.end));
      expect(cargoResult(r.end), r.name).toEqual(cargoResult(first.end));
    }
    expect(first.end.loads).toBeGreaterThan(1);
  });

  it("gives the same long tidy round however time is cut, with rows sent along the way", () => {
    for (const level of ["w6-8", "endless", "endless@20"] as const) {
      const ends = Object.entries(slicers).map(([name, make]) => {
        const slice = make();
        let s = level === "endless@20" ? endlessAt(20, 31) : createCargo3D(level, 31, false),
          n = 0;
        for (let k = 0; k < 160 && !cargoDone(s); k++) {
          let left = 0.35;
          while (left > 1e-12 && !cargoDone(s)) {
            const dt = Math.min(left, slice(left, n++));
            s = cargoStep(s, { type: "tick" }, dt);
            left -= dt;
          }
          const moves: CargoInput[] = s.phase === "play" ? tidyMoves(s) : [{ type: "continue" }];
          s = cargoFrame(s, moves, 0);
        }
        return { name, s };
      });
      for (const e of ends.slice(1)) expect(comparable(e.s), `${level} ${e.name}`).toEqual(comparable(ends[0].s));
      // World 6's last level, with its opening rows and tides, sails at its 17-canoe target; Endless runs on past 20 rows.
      expect(ends[0].s.lines, level).toBeGreaterThan(level === "w6-8" ? 16 : 20);
      expect(ends[0].s.bestRows, level).toBeGreaterThanOrEqual(2);
      if (level === "w6-8") expect([ends[0].s.phase, ends[0].s.tides > 2]).toEqual(["cleared", true]);
    }
  });

  it("gives a different round from a different seed", () => {
    const a = createCargo3D("w1-1", 1),
      b = createCargo3D("w1-1", 2);
    expect([a.piece, ...a.next]).not.toEqual([b.piece, ...b.next]);
    expect(createCargo3D("w1-1", 1)).toEqual(a);
  });
});
