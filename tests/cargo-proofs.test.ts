import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeInputs, encodeInputs, realEngine, replay } from "../src/arcade/games/canoe-cargo/cargo/bot";
import { cargoResult, createCargo3D, validCargo3D } from "../src/arcade/games/canoe-cargo/cargo/engine";
import {
  DARE_ROWS,
  ENDLESS_CAP_ROWS,
  ENDLESS_PROOF_ROWS,
  endlessSeen,
  levelProblems,
  newTideLoads,
  POOL,
  PROVED_LEVELS,
  proveLevelRun,
  recoveryProblems,
  rescueRowsProblems,
  timingProblems,
  todayTideLoads,
} from "../src/arcade/games/canoe-cargo/cargo/prove";
import { provedCargo } from "../src/arcade/games/canoe-cargo/cargo/proved";
import { ENDLESS_TIER_MS } from "../src/arcade/games/canoe-cargo/cargo/pace";
import type { LevelId } from "../src/arcade/types";

type Pair = { off: string; on: string };
const proofs: {
  version: 1;
  levels: Record<string, Record<string, Pair>>;
  recovery: { proved: number; levels: Record<string, { seed: number; off: string[]; on: string[] }> };
  endless: { rows: number; seeds: Record<string, Pair> };
} = JSON.parse(readFileSync(new URL("./fixtures/cargo-proofs.json", import.meta.url), "utf8"));
const runOf = (pair: Pair, helper: boolean) => decodeInputs(helper ? pair.on : pair.off);

describe("World 1's proved seed pool", () => {
  it("serves 8 distinct proved seeds on each of w1-1 to w1-8, and Endless has its fixed proved seeds", () => {
    expect(PROVED_LEVELS).toEqual(Array.from({ length: 8 }, (_, i) => `w1-${i + 1}`));
    expect(Object.keys(provedCargo.levels)).toEqual([...PROVED_LEVELS]);
    for (const level of PROVED_LEVELS) {
      const seeds = provedCargo.levels[level];
      expect(seeds).toHaveLength(POOL);
      expect(new Set(seeds).size).toBe(POOL);
      expect(Object.keys(proofs.levels[level]).map(Number).sort()).toEqual([...seeds].sort());
    }
    expect(provedCargo.endless.map(String).sort()).toEqual(Object.keys(proofs.endless.seeds).sort());
    expect(provedCargo.endless.length).toBeGreaterThanOrEqual(6);
  });

  it.each(PROVED_LEVELS)("%s: every served seed earns an actual three-star result with no rescue, Helper off and on (replayed)", (level) => {
    let runs = 0;
    for (const seed of provedCargo.levels[level])
      for (const helper of [false, true]) {
        const start = createCargo3D(level, seed, helper),
          inputs = runOf(proofs.levels[level][seed], helper),
          end = replay(realEngine, start, inputs, (s) => expect(validCargo3D(s)).toBe(true));
        expect(levelProblems(level, helper, end), `${level}:${seed} Helper ${helper}`).toEqual([]);
        expect(cargoResult(end)).toMatchObject({ cleared: true, stars: 3, helped: helper });
        expect(end.rescues).toBe(0);
        expect(timingProblems(realEngine, start, inputs)).toEqual([]);
        runs++;
      }
    expect(runs).toBe(POOL * 2);
  });

  it('w1-6: every served seed earns "Two canoes at once" (two rows from one bundle), Helper off and on', () => {
    expect(DARE_ROWS).toEqual({ "w1-6": 2 });
    for (const seed of provedCargo.levels["w1-6"])
      for (const helper of [false, true]) {
        const end = replay(realEngine, createCargo3D("w1-6", seed, helper), runOf(proofs.levels["w1-6"][seed], helper));
        expect(end.bestRows, `${seed} Helper ${helper}`).toBeGreaterThanOrEqual(2);
        expect(cargoResult(end)?.facts).toEqual({ rows: end.bestRows });
      }
  });

  it("the bot made these runs: playing the first seed again on w1-1, w1-6 and w1-8 gives exactly the saved inputs", () => {
    for (const level of ["w1-1", "w1-6", "w1-8"] as const) {
      const seed = provedCargo.levels[level][0];
      for (const helper of [false, true]) {
        const saved = proofs.levels[level][seed];
        expect(encodeInputs(proveLevelRun(level, seed, helper).inputs), `${level} Helper ${helper}`).toBe(helper ? saved.on : saved.off);
      }
    }
  });

  it("a run replayed on the wrong seed, or with its last drop missing, is not a proof (broken cases)", () => {
    const [a, b] = provedCargo.levels["w1-8"];
    const wrong = replay(realEngine, createCargo3D("w1-8", b), runOf(proofs.levels["w1-8"][a], false));
    expect(levelProblems("w1-8", false, wrong).length).toBeGreaterThan(0);
    const inputs = runOf(proofs.levels["w1-3"][provedCargo.levels["w1-3"][0]], false);
    const short = replay(realEngine, createCargo3D("w1-3", provedCargo.levels["w1-3"][0]), inputs.slice(0, -1));
    expect(levelProblems("w1-3", false, short)).toContain(`ended in ${short.phase}`);
    // A dare run that never sent two rows at once fails the w1-6 check.
    const level = "w1-6" as LevelId,
      plain = replay(realEngine, createCargo3D(level, 11), runOf(proofs.levels["w1-1"][provedCargo.levels["w1-1"][0]], false));
    expect(levelProblems(level, false, plain).length).toBeGreaterThan(0);
  });
});

describe("post-rescue recovery (replayed)", () => {
  it("the script proved recovery from a rescue forced after every possible load count on every served seed", () => {
    // Each level's first seed keeps every point here; the script proved all eight seeds the same way.
    const kept = PROVED_LEVELS.reduce((n, l) => n + proofs.recovery.levels[l].off.length + proofs.recovery.levels[l].on.length, 0);
    expect(proofs.recovery.proved).toBeGreaterThanOrEqual(kept * 6);
  });

  it.each(PROVED_LEVELS)("%s: from a rescue forced after 0, 1, 2 … loads, the bot clears the rest with no further rescue", (level) => {
    const saved = proofs.recovery.levels[level];
    expect(saved.seed).toBe(provedCargo.levels[level][0]);
    for (const helper of [false, true]) {
      const points = helper ? saved.on : saved.off,
        loads = replay(realEngine, createCargo3D(level, saved.seed, helper), runOf(proofs.levels[level][saved.seed], helper)).loads;
      // One point for every load count from 0 up to the level's own proof run.
      expect(points).toHaveLength(loads);
      points.forEach((text, at) => {
        const start = createCargo3D(level, saved.seed, helper),
          inputs = decodeInputs(text),
          end = replay(realEngine, start, inputs);
        expect(recoveryProblems(end), `${level} Helper ${helper} after ${at} loads`).toEqual([]);
        expect(cargoResult(end)).toMatchObject({ cleared: true, stars: 2 });
        expect(rescueRowsProblems(realEngine, start, inputs)).toEqual([]);
        expect(timingProblems(realEngine, start, inputs)).toEqual([]);
      });
    }
  });

  it("a replay that never reached its rescue, or reached a second one, is not a recovery (broken cases)", () => {
    const saved = proofs.recovery.levels["w1-4"],
      start = createCargo3D("w1-4", saved.seed),
      plainRun = runOf(proofs.levels["w1-4"][saved.seed], false);
    expect(rescueRowsProblems(realEngine, start, plainRun)).toEqual(["no rescue wait was reached"]);
    expect(recoveryProblems(replay(realEngine, start, plainRun))[0]).toMatch(/^0 rescues/);
  });
});

describe(`Endless: ${ENDLESS_PROOF_ROWS - ENDLESS_CAP_ROWS} rows past the ${ENDLESS_CAP_ROWS}-row cap with no rescue (replayed)`, () => {
  it.each(provedCargo.endless.map((seed) => [seed]))("seed %i, Helper off and on: every tier, every tide pattern, gentler than today", (seed) => {
    for (const helper of [false, true]) {
      const start = createCargo3D("endless", seed, helper),
        inputs = runOf(proofs.endless.seeds[seed], helper),
        end = replay(realEngine, start, inputs, (s) => expect(validCargo3D(s)).toBe(true));
      expect(end.lines, `Helper ${helper}`).toBeGreaterThanOrEqual(ENDLESS_PROOF_ROWS);
      expect(end.rescues).toBe(0);
      expect(timingProblems(realEngine, start, inputs)).toEqual([]);
      const seen = endlessSeen(realEngine, start, inputs);
      expect(seen.tiers).toEqual(ENDLESS_TIER_MS.map((_, i) => i));
      // No tide in the first tier, then wide 4, shifting 3 and narrow 2 in order.
      const patterns = [...new Set(seen.tides.map((t) => `${t.width}${t.shift ? "s" : ""}`))];
      expect(patterns).toEqual(["4", "3s", "2"]);
      expect(Math.min(...seen.tides.map((t) => t.lines))).toBeGreaterThanOrEqual(10);
      for (const tide of seen.tides.filter((t) => t.loads >= 0)) {
        // Measured loads between tide rows: at least the new cadence, and more than today's at the same row count.
        expect(tide.loads).toBeGreaterThanOrEqual(newTideLoads(tide.lines, helper)!);
        expect(tide.loads).toBeGreaterThan(todayTideLoads(tide.lines, helper));
      }
    }
  });

  it("a run cut short is not a proof (broken case)", () => {
    const seed = provedCargo.endless[0],
      inputs = runOf(proofs.endless.seeds[seed], false);
    const end = replay(realEngine, createCargo3D("endless", seed), inputs.slice(0, Math.floor(inputs.length / 2)));
    expect(end.lines).toBeLessThan(ENDLESS_PROOF_ROWS);
  });
});
