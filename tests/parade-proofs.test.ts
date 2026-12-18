/**
 * Rail Parade's proved seeds (spec: Fairness). The full proof of every served seed is too long for
 * CI, so it is a script, `npm run prove:parade`, run whenever the parade's levels, engine, bot or
 * pools change. Here: the stamp that full proof leaves still matches the sources it proved, every
 * garden keeps the layout rules, only proved seeds are served, and Endless seeds are proved again
 * on a sample (tests/parade-regroups.test.ts samples the levels).
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createParade } from "../src/arcade/games/rail-parade/parade/engine";
import { ENDLESS_GARDEN, endlessSeeds, learnLevels, paradeLevels, paradeServedSeed } from "../src/arcade/games/rail-parade/parade/levels";
import { ENDLESS_SEEDS, endlessSeedProblems, HELPERS, layoutProblems, SEEDS_PER_LEVEL } from "../src/arcade/games/rail-parade/parade/prove";
import { PARADE_PROOF_SOURCES, paradeSourceHashes, repoPath, STAMP_FILE, type ParadeStamp } from "../scripts/arcade/parade-stamp";

describe("gardens", () => {
  it.each([...paradeLevels.map((l) => [l.id, l] as const), ...learnLevels.map((l) => [l.id, l] as const), ["endless", ENDLESS_GARDEN] as const])("%s keeps the layout rules", (_, g) => {
    expect(layoutProblems(g)).toEqual([]);
  });
});

describe("the full proof's stamp", () => {
  const stamp = JSON.parse(readFileSync(repoPath(STAMP_FILE), "utf8")) as ParadeStamp;

  it("matches the levels, engine, bot and pools it proved (if not, run npm run prove:parade)", () => {
    expect(stamp.version).toBe(1);
    expect(Object.keys(stamp.sources).sort()).toEqual([...PARADE_PROOF_SOURCES].sort());
    expect(paradeSourceHashes(), "the parade changed since the last full proof: run npm run prove:parade").toEqual(stamp.sources);
  });

  it("hashes every source in the parade folder, so a new file there cannot escape the proof", () => {
    const folder = "src/arcade/games/rail-parade/parade";
    const files = readdirSync(repoPath(folder)).filter((f) => f.endsWith(".ts")).map((f) => `${folder}/${f}`);
    expect(files.length).toBeGreaterThan(0);
    expect([...PARADE_PROOF_SOURCES].sort()).toEqual(files.sort());
  });

  it("covers every served pool, all 48 levels and Endless, a regroup at most chick counts", () => {
    expect(Object.keys(stamp.result.levels).sort()).toEqual(paradeLevels.map((l) => l.id).sort());
    for (const l of paradeLevels) {
      expect(stamp.result.levels[l.id].seeds, l.id).toBe(SEEDS_PER_LEVEL);
      expect(stamp.result.levels[l.id].regroups, l.id).toBeGreaterThanOrEqual(SEEDS_PER_LEVEL * HELPERS.length * Math.ceil(l.target / 2));
    }
    expect(stamp.result.endless.seeds).toBe(ENDLESS_SEEDS);
  });

  it("covers Clever Chicks' eight pools: the bot's runs and the no-trap proof of every served seed", () => {
    expect(Object.keys(stamp.result.learn).sort()).toEqual(learnLevels.map((l) => l.id).sort());
    for (const l of learnLevels) {
      expect(stamp.result.learn[l.id].seeds, l.id).toBe(SEEDS_PER_LEVEL);
      // Every seed walks many resting states; unfolds are reached on every level.
      expect(stamp.result.learn[l.id].states, l.id).toBeGreaterThan(SEEDS_PER_LEVEL * 1000);
      expect(stamp.result.learn[l.id].unfolds, l.id).toBeGreaterThan(0);
    }
  });

  it("goes stale when a proved source changes", () => {
    const hashes = paradeSourceHashes(),
      path = PARADE_PROOF_SOURCES.find((p) => p.endsWith("/bot.ts"))!;
    expect({ ...hashes, [path]: "0".repeat(64) }).not.toEqual(stamp.sources);
  });
});

describe("Endless seeds proved again, a sample", () => {
  // Two served seeds, a different pair as the pool grows; the full proof covers all of them.
  it.each([0, ENDLESS_SEEDS - 1])("seed slot %i: 60 chicks with no bump, played honestly, Helper off and on", (slot) => {
    expect(endlessSeeds).toHaveLength(ENDLESS_SEEDS);
    for (const helper of HELPERS) expect(endlessSeedProblems(endlessSeeds[slot], helper)).toEqual([]);
  });
});

describe("serving", () => {
  it("serves only proved seeds", () => {
    for (const level of [...paradeLevels, ...learnLevels, "endless" as const]) {
      const pool = level === "endless" ? endlessSeeds : level.seeds;
      for (let entropy = 0; entropy < 40; entropy++) expect(pool).toContain(paradeServedSeed(level, entropy));
    }
    expect(() => createParade(paradeLevels[0], 12345)).toThrow(/not proved/);
    expect(() => createParade(learnLevels[0], 12345)).toThrow(/not proved/);
    expect(() => createParade("endless", 12345)).toThrow(/not proved/);
  });
});
