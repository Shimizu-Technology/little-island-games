/**
 * The skilled bot wins every match of World 4's levels 5 to 8: 4 levels, 3 strengths, Helper off and on, 40 seeds
 * (spec-beach-ball: "Skilled bot check"). tests/helpers/beach-skilled-sweep.ts says what clean means, and
 * tests/helpers/beach-skilled-allowed.ts lists the only matches that may miss by one unsavable point.
 * Each half of this world has its own file so that no file holds a CI worker for long.
 */
import { describe, expect, it } from "vitest";
import type { LevelId } from "../src/arcade/types";
import { fastSweep } from "./helpers/beach-skilled-fast";

const { sweepLevel, sweepSeeds, verdict } = await fastSweep();

describe("the skilled bot in World 4, levels 5 to 8", () => {
  for (let n = 5; n <= 8; n++)
    it(`wins every match of level ${n} and misses 3 stars only where the ledger says`, () => {
      const matches = sweepLevel(`w4-${n}` as LevelId);
      expect(matches).toHaveLength(6 * sweepSeeds().length);
      expect(verdict(matches)).toEqual([]);
    });
});
