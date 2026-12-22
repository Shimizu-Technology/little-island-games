import { describe, expect, it } from "vitest";
import fixtures from "./fixtures/puzzle-feel.json";
import { createReef, reefLevel, reefResult, reefTransition, validReef } from "../src/arcade/games/reef-builder/engine";
import { allLevelIds, type LevelId } from "../src/arcade/types";
describe("deterministic planning receipts for every puzzle level", () => {
  // Canoe Cargo's levels are proved by its own bot and seed pool (npm run arcade:certify; tests/cargo-worlds.test.ts).
  it("covers all 56 Reef Builder levels with fixed seeds and authored par receipts", () => {
    expect(Object.keys(fixtures)).toEqual(["reef"]); expect(fixtures.reef.map(f => f.id)).toEqual(allLevelIds);
  });
  it.each(fixtures.reef)("Reef $id clears within the fixture-based three-star par", f => {
    const level = reefLevel(f.id as LevelId); let a = createReef(level, f.seed, false), b = createReef(level, f.seed, true);
    for (const move of f.moves) { a = reefTransition(a, { type: "place", ...move }); b = reefTransition(b, { type: "place", ...move }); expect(a.board).toEqual(b.board); expect(validReef(a)).toBe(true); }
    expect(a.moves).toBe(f.count); expect(a.score).toBe(f.score); expect(a.lines).toBe(f.lines); expect(level.greatMoves).toBe(f.count); expect(reefResult(a)).toMatchObject({ cleared: true, stars: 3 });
    expect(reefResult({ ...a, moves: level.goodMoves })?.stars).toBe(2); expect(reefResult({ ...a, moves: level.goodMoves + 1 })?.stars).toBe(1);
  });
});
