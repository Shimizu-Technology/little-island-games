/**
 * p1.04: the recovery proof (spec: Fairness). On every served seed of all 48 levels, Helper off and
 * on, a real bump at each chick count ends in the regroup, and the bot finishes from that regroup
 * start with no further bump. The bot stays honest there too: it reacts to every real pickup, never
 * within 0.35 s of one, and the served engine replays its swipes to the same end.
 */
import { describe, expect, it } from "vitest";
import { createParade, paradeResult, validParade } from "../src/arcade/games/rail-parade/parade/engine";
import { paradeLevel, paradeLevels } from "../src/arcade/games/rail-parade/parade/levels";
import { HELPERS, proveLevelRun, proveRegroups, regroupAfter } from "../src/arcade/games/rail-parade/parade/prove";
import { START_LENGTH } from "../src/arcade/games/rail-parade/parade/tuning";
import { served } from "./helpers/parade";

const WRITE = process.env.LITTLE_ISLAND_WRITE_PARADE_PROOFS === "1";

describe.skipIf(WRITE)("after a bump, the bot can always finish from the regroup start", () => {
  it.each(paradeLevels.map((l) => [l.id, l] as const))("%s: every served seed, Helper off and on, a bump at every chick count", (_, level) => {
    for (const seed of level.seeds)
      for (const helper of HELPERS) {
        const start = createParade(level, seed, helper),
          proof = proveRegroups(level, proveLevelRun(level, seed, helper), start),
          where = `${level.id}:${seed} helper ${helper}`;
        expect(proof.ok, `${where}: ${proof.reason}`).toBe(true);
        expect(proof.regroups, where).toBeGreaterThanOrEqual(Math.ceil(level.target / 2));
        for (const { chicks, start: from, run } of proof.runs) {
          // A real regroup: waiting for a swipe, three in a line, one bump spent, the chicks kept.
          expect(validParade(from)).toBe(true);
          expect(from, `${where} at ${chicks}`).toMatchObject({ phase: "wait", cue: "regroup", lives: { hit: 1 } });
          expect(from.body).toHaveLength(START_LENGTH);
          expect(from.collected).toBeGreaterThanOrEqual(chicks);
          const end = served(run, from);
          expect(paradeResult(end), `${where} at ${chicks}`).toMatchObject({ cleared: true, stars: 2, end: "nest" });
        }
      }
  });
});

describe("the regroup start", () => {
  it("comes from a real bump on the served engine, and none is left once the nest is reached", () => {
    const level = paradeLevel("w3-4")!,
      seed = level.seeds[0],
      run = proveLevelRun(level, seed, false),
      start = createParade(level, seed, false);
    const first = regroupAfter(level, start, run.inputs, 0)!;
    expect(first).toMatchObject({ phase: "wait", cue: "regroup" });
    expect(first.impact).not.toBeNull();
    expect(first.lives).toMatchObject({ hit: 1, hearts: 2 });
    expect(regroupAfter(level, start, run.inputs, level.target)).toBeNull();
  });
});
