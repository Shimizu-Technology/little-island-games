/**
 * The skilled bot wins every Counting Coast match cleanly: 8 levels, 3 strengths, Helper off and on, 40 seeds
 * (spec-beach-ball: "Skilled bot check"). tests/helpers/beach-skilled-sweep.ts says what clean means.
 * Each world has its own file so that no file holds a CI worker for long.
 */
import { describe, expect, it } from "vitest";
import type { LevelId } from "../src/arcade/types";
import { fastSweep } from "./helpers/beach-skilled-fast";

const { sweepLevel, sweepSeeds, verdict } = await fastSweep();

describe("the skilled bot in Counting Coast", () => {
  for (let n = 1; n <= 8; n++)
    it(`wins every match of level ${n} with 3 stars and no stuck ball`, () => {
      const matches = sweepLevel(`learn-${n}` as LevelId);
      expect(matches).toHaveLength(6 * sweepSeeds().length);
      expect(verdict(matches)).toEqual([]);
    });
});
