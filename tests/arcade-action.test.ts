import { describe, expect, it } from "vitest";
import { createBeachPlay } from "../src/arcade/games/beach-ball/play/engine";
import { arcadeLearner, arcadeTransition, emptyArcade, validArcade } from "../src/arcade/progress";
import { emptySave, parseSave } from "../src/state/validation";
// Palm Patrol's 2D engine was retired in PP1.17, and Beach Ball's 2D engine and the shared action kit's camera and
// pointer code in BB1.25. The 3D grove's rules are held by tests/patrol-*.test.ts and the 3D beach's by tests/beach-*.test.ts.
describe("action game saves", () => {
  it("round trips earned progress; loss/retry cannot erase stars; rejects saved live simulations", () => {
    let arcade = emptyArcade();
    for (const game of ["palm-patrol", "beach-ball"] as const) {
      arcade = arcadeTransition(arcade, "family", {
        type: "finish",
        game,
        level: "w1-1",
        stars: 3,
        score: 100,
        round: `round-${game}`,
        name: "Family",
      });
      arcade = arcadeTransition(arcade, "family", {
        type: "finish",
        game,
        level: "w1-1",
        stars: 0,
        score: 120,
        round: `loss-${game}`,
        name: "Family",
      });
      expect(arcadeLearner(arcade).games[game]?.stars["w1-1"]).toBe(3);
    }
    expect(validArcade(arcade)).toBe(true);
    const save = { ...emptySave(), arcade };
    expect(parseSave(JSON.stringify(save))).toEqual(save);
    for (const game of ["palm-patrol", "beach-ball"] as const) {
      const bad = structuredClone(save);
      bad.arcade.people.family.games[game]!.stars["w1-1"] = 4 as never;
      expect(() => parseSave(JSON.stringify(bad))).toThrow();
    }
    expect(() =>
      parseSave(JSON.stringify({ ...save, arcade: { ...arcade, session: createBeachPlay("endless", 3) } }))
    ).toThrow();
  });
});
