/**
 * p1.04: the recovery proof (spec: Fairness). A real bump at each chick count ends in the regroup,
 * and the bot finishes from that regroup start with no further bump, honestly (it reacts to every
 * real pickup, never within 0.35 s of one, and the served engine replays its swipes to the same end).
 * `npm run prove:parade` proves this on every served seed of all 48 levels; here a sample of each
 * world is proved again, Helper off and on, and the proof is shown to fail when a run fails.
 */
import { describe, expect, it } from "vitest";
import type { LevelId } from "../src/arcade/types";
import { createParade } from "../src/arcade/games/rail-parade/parade/engine";
import { paradeLevel, PARADE_WORLDS } from "../src/arcade/games/rail-parade/parade/levels";
import { HELPERS, levelSeedProblems, proveLevelRun, proveRegroups, regroupAfter, SEEDS_PER_LEVEL } from "../src/arcade/games/rail-parade/parade/prove";

/** Per world, its first and last level, each on a seed slot that moves with the world, so the sample spans the pools. */
const SAMPLE = PARADE_WORLDS.flatMap((w, i) => [
  [`${w.world}-1` as LevelId, i % SEEDS_PER_LEVEL] as const,
  [`${w.world}-8` as LevelId, (SEEDS_PER_LEVEL - 1 - i) % SEEDS_PER_LEVEL] as const,
]);

describe("after a bump, the bot can always finish from the regroup start (a sample of each world)", () => {
  it.each(SAMPLE)("%s seed slot %i: cleared with no bump, then a bump at every chick count, Helper off and on", (id, slot) => {
    const level = paradeLevel(id)!;
    for (const helper of HELPERS) {
      const { problems, regroups } = levelSeedProblems(level, level.seeds[slot], helper);
      expect(problems).toEqual([]);
      expect(regroups).toBeGreaterThanOrEqual(Math.ceil(level.target / 2));
    }
  });
});

describe("the regroup start", () => {
  const level = paradeLevel("w3-4")!,
    seed = level.seeds[0],
    run = proveLevelRun(level, seed, false),
    start = createParade(level, seed, false);

  it("comes from a real bump on the served engine, and none is left once the nest is reached", () => {
    const first = regroupAfter(level, start, run.inputs, 0);
    expect(first.kind).toBe("regroup");
    if (first.kind !== "regroup") return;
    expect(first.state).toMatchObject({ phase: "wait", cue: "regroup" });
    expect(first.state.impact).not.toBeNull();
    expect(first.state.lives).toMatchObject({ hit: 1, hearts: 2 });
    expect(regroupAfter(level, start, run.inputs, level.target)).toEqual({ kind: "nest" });
  });

  it("tells a run that went wrong apart from a straight walk into the nest", () => {
    // The proved swipes cut off after the fourth chick: the parade cannot gather the rest by itself.
    const cut = run.inputs.filter(([ms]) => ms < run.appear[4]),
      late = regroupAfter(level, start, cut, level.target - 1);
    expect(late.kind).toBe("failed");
  });
});

describe("the recovery proof fails when any run fails", () => {
  const level = paradeLevel("w1-2")!,
    seed = level.seeds[0],
    run = proveLevelRun(level, seed, false),
    start = createParade(level, seed, false);

  it("passes on the proved run", () => {
    expect(proveRegroups(level, run, start)).toMatchObject({ ok: true, reason: "" });
  });

  it("fails on a proved run that failed", () => {
    const proof = proveRegroups(level, { ...run, ok: false, reason: "a planted failure" }, start);
    expect(proof.ok).toBe(false);
    expect(proof.reason).toMatch(/a planted failure/);
  });

  it("fails when the regroup runs stop short past halfway, instead of skipping those chick counts", () => {
    // Swipes kept only up to the chick before last: every later chick count can make no regroup start.
    const cut = { ...run, inputs: run.inputs.filter(([ms]) => ms < run.appear[level.target - 2]) },
      proof = proveRegroups(level, cut, start);
    expect(proof.regroups).toBeGreaterThanOrEqual(Math.ceil(level.target / 2));
    expect(proof.ok).toBe(false);
    expect(proof.reason).toMatch(/no regroup start at \d+ chicks/);
  });
});
