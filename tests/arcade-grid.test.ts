import { describe, expect, it } from "vitest";
import { arcadeTransition, emptyArcade, validArcade } from "../src/arcade/progress";

// Rail Parade's levels, movement, hearts and proved routes are held by its 3D tests (tests/parade-*.test.ts);
// Crab Crossing's by tests/crossing-*.test.ts. What stays here is the save rule both games share.
describe("grid progress remains validated and monotone", () => {
  it.each(["rail-parade", "crab-crossing"] as const)(
    "keeps %s stars after a loss and round-trips extended IDs",
    (game) => {
      let s = arcadeTransition({ ...emptyArcade(), unlockAll: true }, "family", {
        type: "finish",
        game,
        level: "w6-8",
        score: 200,
        stars: 3,
        round: "grid-feel-win",
        name: "Family",
      });
      expect(validArcade(s)).toBe(true);
      expect(validArcade(JSON.parse(JSON.stringify(s)))).toBe(true);
      s = arcadeTransition(s, "family", {
        type: "finish",
        game,
        level: "w6-8",
        score: 0,
        stars: 0,
        round: "grid-feel-loss",
        name: "Family",
      });
      expect(s.people.family.games[game]?.stars["w6-8"]).toBe(3);
    }
  );
});
