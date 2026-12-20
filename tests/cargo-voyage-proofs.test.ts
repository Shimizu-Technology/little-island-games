import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeInputs, encodeInputs, realEngine, replay, type BotInput, type CargoEngine } from "../src/arcade/games/canoe-cargo/cargo/bot";
import { cargoResult, createCargo3D, validCargo3D, voyageMissed, type CargoState } from "../src/arcade/games/canoe-cargo/cargo/engine";
import { dealtValues, EASY_AVERAGE_UNDER, EASY_FIRST_BUNDLES, EASY_MOST_BUNDLES, EASY_VOYAGE_LEVELS, easyDealProblems, easyPoolProblems, POOL, proveVoyageRun, timingProblems, VOYAGE_LEVELS, voyageProblems } from "../src/arcade/games/canoe-cargo/cargo/prove";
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

describe("levels 1 to 4 are a short, easy start (issue #439)", () => {
  const EASY = ["learn-1", "learn-2", "learn-3", "learn-4"] as const;

  it("holds exactly levels 1 to 4 to 24 bundles at most, under 18 on average, and a 2 or 3 among the first six", () => {
    expect(EASY_VOYAGE_LEVELS).toEqual(EASY);
    expect([EASY_MOST_BUNDLES, EASY_AVERAGE_UNDER, EASY_FIRST_BUNDLES]).toEqual([24, 18, 6]);
  });

  it.each(EASY)("%s: every served deal is within the limits, Helper off and on (replayed)", (level) => {
    for (const helper of [false, true]) {
      const loads = provedCargo.levels[level].map((seed) => replay(realEngine, createCargo3D(level, seed, helper), runOf(proofs.levels[level][seed], helper)).loads);
      expect(loads).toHaveLength(POOL);
      expect(Math.max(...loads)).toBeLessThanOrEqual(24);
      expect(loads.reduce((n, v) => n + v, 0) / POOL).toBeLessThan(18);
      expect(easyPoolProblems(level, loads)).toEqual([]);
    }
    for (const seed of provedCargo.levels[level]) {
      const first = dealtValues(level, seed, 6),
        s = createCargo3D(level, seed);
      expect(first.some((v) => v > 1), `${level}:${seed}`).toBe(true);
      // The values are the round's own: its first bundle and its two Next previews.
      expect(first.slice(0, 3)).toEqual([s.piece, ...s.next].map((p) => p.value));
    }
  });

  it("the proof itself turns down a three-star deal that is too long or opens with six 1s (broken cases)", () => {
    // Both of these earn three stars, so only the new limits stop them.
    const long = proveVoyageRun("learn-1", 22, false),
      ones = proveVoyageRun("learn-4", 5, false);
    expect([cargoResult(long.state)?.stars, long.ok, long.problems]).toEqual([3, false, ["28 bundles, more than 24"]]);
    expect([cargoResult(ones.state)?.stars, ones.ok, ones.problems]).toEqual([3, false, ["no 2 or 3 in the first 6 bundles"]]);
    expect(easyDealProblems("learn-1", 24, [1, 1, 1, 1, 1, 2])).toEqual([]);
    expect(easyDealProblems("learn-1", 25, [1, 1, 1, 1, 1, 1, 2])).toHaveLength(2);
    expect(easyPoolProblems("learn-3", [17, 18])).toEqual([]);
    expect(easyPoolProblems("learn-3", [18, 18])).toEqual(["18 bundles a deal on average, not under 18"]);
    // Levels 5 to 8 keep the deals they have, which may run longer.
    expect([...easyDealProblems("learn-5", 31, [1, 1, 1, 1, 1, 1]), ...easyPoolProblems("learn-8", [31])]).toEqual([]);
  });

  it("levels 5 to 8, every world and Free Play keep the deals they had", () => {
    const others = Object.entries(provedCargo.levels).filter(([level]) => !(EASY as readonly string[]).includes(level));
    expect(others).toHaveLength(52);
    expect(provedCargo.levels["learn-5"]).toEqual([15451683, 2462381350, 450005581, 4257195848, 3520668167, 3132323770, 3932824529, 3984657148]);
    // A fingerprint of every other level's pool as it was before this change. Update it only when those levels are proved again on purpose.
    expect(createHash("sha256").update(JSON.stringify([others, provedCargo.endless])).digest("hex")).toBe("fbbf912009e879a0afd7a95bd92d4c497adf00ffa71dcf7751dd7f2f2beec46a");
  });
});
