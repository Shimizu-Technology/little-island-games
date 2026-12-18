/**
 * p1.10 (issue #219): Clever Chicks' served seeds proved again, a sample (the full proof is
 * `npm run prove:parade`, whose stamp tests/parade-proofs.test.ts checks). The learning bot clears
 * two served seeds of every level with no wrong tile, Helper off and on, played honestly on the
 * served engine; and the no-trap proof walks every resting state of one counting seed and one
 * spelling seed. Rotates with the pools, so a new pool is sampled afresh.
 */
import { describe, expect, it } from "vitest";
import { learnLevels, paradeLevel, type LearnLevel } from "../src/arcade/games/rail-parade/parade/levels";
import { HELPERS, learnSeedProblems, noTrapProblems, SEEDS_PER_LEVEL } from "../src/arcade/games/rail-parade/parade/prove";

describe("Clever Chicks' bot runs, a sample", () => {
  it.each(learnLevels.map((l) => [l.id, l] as const))("%s: two served seeds, no wrong tile, three stars, Helper off and on", (_, level) => {
    expect(level.seeds).toHaveLength(SEEDS_PER_LEVEL);
    for (const slot of [0, SEEDS_PER_LEVEL - 1]) for (const helper of HELPERS) expect(learnSeedProblems(level, level.seeds[slot], helper)).toEqual([]);
  });
});

describe("Clever Chicks' no-trap proof, a sample", () => {
  // A counting level of four tiles and a spelling level, each one served seed, every resting state.
  it.each([["learn-1", 1], ["learn-6", 2]] as const)("%s seed slot %i: every resting state is valid, can move, and can reach the right tile", (id, slot) => {
    const level = paradeLevel(id) as LearnLevel,
      proof = noTrapProblems(level, level.seeds[slot]);
    expect(proof.problems).toEqual([]);
    expect(proof.states).toBeGreaterThan(5000);
    expect(proof.unfolds).toBeGreaterThan(0);
    expect(proof.finishes).toBeGreaterThan(0);
  });
});
