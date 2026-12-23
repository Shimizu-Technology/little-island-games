/**
 * splash p1.03 (issue #471): the result card's next level now comes from each game's own level list
 * (`nextLevelId` in src/arcade/presentation.ts) instead of the next id in `allLevelIds`. This walks every entry in the
 * play table and every level in its list, the last W6 level and the Discover levels included, and checks the new rule
 * gives exactly the old rule's answer, so no game today offers a different next level. A pure test: no screen.
 */
import { describe, expect, it, vi } from "vitest";
import { arcadePlays } from "../src/arcade/plays";
import { nextLevelId } from "../src/arcade/presentation";
import { allLevelIds, type ArcadeId, type LevelId } from "../src/arcade/types";
import { gameMarks, isWorldOneFirst } from "./helpers/game-marks";
// The real play table, without loading native renderers in Node (as tests/arcade-plays.test.ts does).
vi.mock("../src/arcade/games/canoe-cargo/play/Backdrop", () => ({ CargoScene: () => null }));
vi.mock("react-native", () => ({ View: () => null }));
vi.mock("../src/arcade/games/reef-builder/View", () => ({ ReefBoard: () => null }));
vi.mock("../src/arcade/games/shell-song/View", () => ({ SongBoard: () => null }));
vi.mock("../src/arcade/games/scrolling/Art", () => ({ Scenery: () => null }));
vi.mock("../src/arcade/games/scrolling/Teaching", () => ({ Rehearsal: () => null }));
vi.mock("../src/arcade/games/scrolling/Board", () => ({ ScrollBoard: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/Board", () => ({ CrossingBoard: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseExtra", () => ({ CrossingPauseExtra: () => null }));
vi.mock("../src/arcade/games/rail-parade/play/Board", () => ({ ParadeBoard: () => null }));
vi.mock("../src/arcade/games/rail-parade/play/PauseMeter", () => ({ RailPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/ShowMe", () => ({ CrossingLesson: () => null }));
vi.mock("../src/arcade/games/grid/Art", () => ({ GridBackdrop: () => null }));
vi.mock("../src/arcade/action/Art", () => ({ Scene: () => null }));
vi.mock("../src/arcade/action/Teaching", () => ({ Demo: () => null, actionInstruction: () => "Goal" }));
vi.mock("../src/arcade/action/Playfield", () => ({ BeachBoard: () => null }));

/** The old rule: the next id in the arcade's full list of level ids. */
const oldNext = (id: LevelId): LevelId | undefined => allLevelIds[allLevelIds.indexOf(id) + 1];

describe("the next level, from each game's own list", () => {
  /** Every entry with all 56 levels; a World-1-first entry (tests/helpers/game-marks.ts) is checked on its own below. */
  const full = () => Object.entries(arcadePlays).filter(([id]) => !isWorldOneFirst(id as ArcadeId));
  it("gives every level of every game today exactly the old rule's next level", () => {
    const entries = full();
    expect(entries.length).toBeGreaterThan(0);
    let walked = 0;
    for (const [id, play] of entries) {
      const ids = play.levels.map(level => level.id);
      // The walk reaches the ends of the list that matter most: World 6's last level and Discover's levels.
      expect(ids, id).toContain("w6-8");
      expect(ids, id).toContain("learn-1");
      expect(ids, id).toContain("learn-8");
      for (const level of play.levels) {
        expect(nextLevelId(play.levels, level.id), `${id} ${level.id}`).toBe(oldNext(level.id));
        walked++;
      }
    }
    expect(walked).toBe(entries.length * allLevelIds.length);
  });

  it("goes from World 6's last level to Discover's first, and offers nothing after Discover's last", () => {
    for (const [id, play] of full()) {
      expect(nextLevelId(play.levels, "w6-8"), id).toBe("learn-1");
      expect(nextLevelId(play.levels, "learn-8"), id).toBeUndefined();
    }
  });

  it("offers nothing after W1-8 in a World-1-first entry, so never a hidden world", () => {
    for (const id of gameMarks.worldOneFirst) {
      const play = arcadePlays[id]!;
      expect(play.levels.map(level => level.id), id).toEqual(allLevelIds.slice(0, 8));
      expect(nextLevelId(play.levels, "w1-7"), id).toBe("w1-8");
      expect(nextLevelId(play.levels, "w1-8"), id).toBeUndefined();
    }
  });
});
