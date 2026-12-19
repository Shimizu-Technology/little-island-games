/**
 * The skilled bot wins every match of World 6's levels 5 to 8 cleanly: 4 levels, 3 strengths, Helper off and on, 40 seeds
 * (spec-beach-ball: "Skilled bot check"). tests/helpers/beach-skilled-sweep.ts says what clean means.
 * Each half of this world has its own file so that no file holds a CI worker for long.
 */
import { describe, expect, it } from "vitest";
import type { LevelId } from "../src/arcade/types";
import { fault, sweepLevel, sweepSeeds } from "./helpers/beach-skilled-sweep";

describe("the skilled bot in World 6, levels 5 to 8", () => {
  for (let n = 5; n <= 8; n++)
    it(`wins every match of level ${n} with 3 stars and no stuck ball`, () => {
      const matches = sweepLevel(`w6-${n}` as LevelId);
      expect(matches).toHaveLength(6 * sweepSeeds().length);
      expect(matches.map(fault).filter((f) => f !== null)).toEqual([]);
    });
});
