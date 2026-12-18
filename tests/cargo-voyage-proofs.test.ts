import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeInputs, encodeInputs, realEngine, replay, type BotInput, type CargoEngine } from "../src/arcade/games/canoe-cargo/cargo/bot";
import { cargoResult, createCargo3D, validCargo3D, voyageMissed, type CargoState } from "../src/arcade/games/canoe-cargo/cargo/engine";
import { POOL, proveVoyageRun, timingProblems, VOYAGE_LEVELS, voyageProblems } from "../src/arcade/games/canoe-cargo/cargo/prove";
import { provedCargo } from "../src/arcade/games/canoe-cargo/cargo/proved";
import { cargoTarget, voyageSum } from "../src/arcade/games/canoe-cargo/cargo/pace";
import { COLS, ROWS } from "../src/arcade/games/canoe-cargo/cargo/tuning";
import type { LevelId } from "../src/arcade/types";

type Pair = { off: string; on: string };
const proofs: { version: 1; levels: Record<string, Record<string, Pair>> } = JSON.parse(readFileSync(new URL("./fixtures/cargo-voyage-proofs.json", import.meta.url), "utf8"));
const runOf = (pair: Pair, helper: boolean) => decodeInputs(helper ? pair.on : pair.off);

/** Replay a saved run, checking every state it passes through and that no full row ever missed the sum. */
function replayChecked(start: CargoState, inputs: readonly BotInput[]): { end: CargoState; invalid: number; missed: number; rows: number } {
  let invalid = 0,
    missed = 0,
    rows = 0;
  const end = replay(realEngine, start, inputs, (s) => {
    if (!validCargo3D(s)) invalid++;
    missed = Math.max(missed, voyageMissed(s));
    rows = Math.max(rows, s.lines);
  });
  return { end, invalid, missed, rows };
}

describe("Number Voyage's proved seed pool", () => {
  it("serves 8 distinct proved seeds on each of learn-1 to learn-8, each with its saved runs", () => {
    expect(VOYAGE_LEVELS).toEqual(Array.from({ length: 8 }, (_, i) => `learn-${i + 1}`));
    expect(Object.keys(proofs.levels)).toEqual([...VOYAGE_LEVELS]);
    for (const level of VOYAGE_LEVELS) {
      const seeds = provedCargo.levels[level];
      expect(seeds).toHaveLength(POOL);
      expect(new Set(seeds).size).toBe(POOL);
      expect(Object.keys(proofs.levels[level]).map(Number).sort()).toEqual([...seeds].sort());
    }
  });

  it.each(VOYAGE_LEVELS)("%s: every served seed earns an actual three-star result, no wave and no missed sum, Helper off and on (replayed)", (level) => {
    let runs = 0;
    for (const seed of provedCargo.levels[level])
      for (const helper of [false, true]) {
        const name = `${level}:${seed} Helper ${helper}`,
          start = createCargo3D(level, seed, helper),
          inputs = runOf(proofs.levels[level][seed], helper),
          { end, invalid, missed, rows } = replayChecked(start, inputs);
        expect(invalid, name).toBe(0);
        expect(voyageProblems(level, helper, end), name).toEqual([]);
        expect(cargoResult(end), name).toMatchObject({ cleared: true, outcome: "cleared", stars: 3, helped: helper });
        expect([end.rescues, missed, end.hearts], name).toEqual([0, 0, 0]);
        // Every full row made the sum, so each one sailed two canoes, and the target was reached.
        expect(end.canoes).toBe(2 * rows);
        expect(end.canoes).toBeGreaterThanOrEqual(cargoTarget(level)!);
        expect(timingProblems(realEngine, start, inputs), name).toEqual([]);
        runs++;
      }
    expect(runs).toBe(POOL * 2);
  });

  it("the bot made these runs: playing the first seed of learn-1, learn-5 and learn-8 again gives exactly the saved inputs", () => {
    for (const level of ["learn-1", "learn-5", "learn-8"] as const) {
      const seed = provedCargo.levels[level][0];
      for (const helper of [false, true]) {
        const saved = proofs.levels[level][seed];
        expect(encodeInputs(proveVoyageRun(level, seed, helper).inputs), `${level} Helper ${helper}`).toBe(helper ? saved.on : saved.off);
      }
    }
  });

  it("a run on the wrong seed, a run cut short, a run that misses a sum and an engine that drops the sum are not proofs (broken cases)", () => {
    const level: LevelId = "learn-3",
      [a, b] = provedCargo.levels[level],
      inputs = runOf(proofs.levels[level][a], false);
    // The wrong seed deals other bundles and numbers.
    expect(voyageProblems(level, false, replay(realEngine, createCargo3D(level, b), inputs)).length).toBeGreaterThan(0);
    // Without its last drop the level never sails.
    const short = replay(realEngine, createCargo3D(level, a), inputs.slice(0, -1));
    expect(voyageProblems(level, false, short)).toContain(`ended in ${short.phase}`);
    // One full row that missed the sum: 2 stars, and the round counts as helped.
    const end = replay(realEngine, createCargo3D(level, a), inputs),
      oneMiss = { ...end, lines: end.lines + 1, canoes: end.canoes + 1, helped: true };
    expect(voyageProblems(level, false, oneMiss)).toEqual(["2 stars", "1 rows missed the sum", "helped true"]);
    // A wave caps the round at 1 star.
    expect(voyageProblems(level, false, { ...end, rescues: 1, helped: true })).toEqual(["1 stars", "1 waves", "helped true"]);
    // An engine that loses track of the sum sails every row once, so the replay misses sums and falls short.
    const sumless: CargoEngine = {
      ...realEngine,
      reduce: (s, input) => {
        const next = realEngine.reduce(s, input);
        return next.lastBonus ? { ...next, canoes: next.canoes - next.lastBonus, lastBonus: 0, helped: true } : next;
      },
    };
    expect(voyageProblems(level, false, replay(sumless, createCargo3D(level, a), inputs)).length).toBeGreaterThan(0);
  });

  it("every served seed's start is a real Number Voyage hold: one opening row and the level's sum", () => {
    for (const level of VOYAGE_LEVELS)
      for (const seed of provedCargo.levels[level]) {
        const s = createCargo3D(level, seed);
        expect(s.board.slice(0, (ROWS - 1) * COLS).every((p) => p === null)).toBe(true);
        expect(s.board.filter(Boolean)).toHaveLength(5);
        expect(voyageSum(level)).toBeGreaterThanOrEqual(9);
      }
  });
});
