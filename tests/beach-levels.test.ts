/**
 * BB1.25 (issue #293): Beach Ball's 56 levels moved out of the retired 2D engine unchanged. The fixture is the 2D
 * engine's own table on program/4.0 at d1ed535c, the last build that had it: each level's id, place, world, name,
 * star goals, point target and how Counting Coast counts.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { courtFor } from "../src/arcade/games/beach-ball/play/court";
import { beachLevel, beachLevels } from "../src/arcade/games/beach-ball/play/levels";
import { allLevelIds } from "../src/arcade/types";

const before = JSON.parse(readFileSync("tests/fixtures/beach-levels-before-bb1.25.json", "utf8")) as unknown[];

describe("Beach Ball's level table", () => {
  it("is the 2D engine's table, value for value", () => {
    expect(before).toHaveLength(56);
    expect(beachLevels).toEqual(before);
    expect(beachLevels.map((l) => l.id)).toEqual(allLevelIds);
  });

  it("finds each level by its id", () => {
    for (const l of beachLevels) expect(beachLevel(l.id)).toBe(l);
  });

  it("says the same point target and counting as the court every level plays", () => {
    for (const l of beachLevels) {
      const court = courtFor(l.id, "solo");
      expect([court.target, court.countBy], l.id).toEqual([l.target, l.countBy]);
    }
  });
});
