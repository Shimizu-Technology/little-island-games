/**
 * The skilled bot wins every match of World 4's levels 1 to 4 cleanly: 4 levels, 3 strengths, Helper off and on, 40 seeds
 * (spec-beach-ball: "Skilled bot check"). tests/helpers/beach-skilled-sweep.ts says what clean means, and what a
 * two-ball match could be forgiven if the allowance there were ever turned on.
 * Each half of this world has its own file so that no file holds a CI worker for long.
 */
import { describe, expect, it } from "vitest";
import type { LevelId } from "../src/arcade/types";
import { sweepLevel, sweepSeeds, tooMany, verdict, type Match } from "./helpers/beach-skilled-sweep";

describe("the skilled bot in World 4, levels 1 to 4", () => {
  const played: Match[] = [];
  for (let n = 1; n <= 4; n++)
    it(`wins every match of level ${n} with 3 stars and no stuck ball`, () => {
      const matches = sweepLevel(`w4-${n}` as LevelId);
      played.push(...matches);
      expect(matches).toHaveLength(6 * sweepSeeds().length);
      expect(verdict(matches)).toEqual([]);
    });
  it("misses no more matches than one file may", () => {
    expect(played).toHaveLength(4 * 6 * sweepSeeds().length);
    expect(tooMany(played)).toEqual([]);
  });
});
