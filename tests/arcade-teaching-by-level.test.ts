/**
 * BB1.26 (issue #307): a game may give its lesson and Helper copy by level, and no game has opted in yet.
 *
 * The arcade screen now passes the current level to `teachingDetail`, to `helperDetail` and to the lesson
 * (`Teach`). Every entry in the registry still takes the short form, so for every game, every level and Free
 * Play, alone and together, the words and the lesson's inputs must be exactly what the short form gives.
 * The "before" values come from the unchanged short calls on the same entries.
 */
import type React from "react";
import { afterAll, describe, expect, it, vi } from "vitest";
import { arcadePlays, type ArcadePlay } from "../src/arcade/plays";
import { FLIGHT_3D } from "../src/arcade/games/fruit-bat-flight/play/switch";
import type { ArcadeTeachProps } from "../src/arcade/PlayTeaching";
import { playableArcadeIds, type ArcadeId, type ArcadeLevel } from "../src/arcade/types";
import { flightShipped, restoreFlightSwitch } from "./helpers/flight-switch";
import { gameMarks, shippedLevelIds, worldOneFirstMarks, type GameMarks } from "./helpers/game-marks";
import { worldOneFirst, WORLD_ONE_FIRST_ID } from "./helpers/world-one-first";
// The table is read in Node, so the native drawings it names are stand-ins that draw nothing.
vi.mock("../src/arcade/games/canoe-cargo/play/Backdrop", () => ({ CargoScene: () => null }));
vi.mock("react-native", () => ({ View: () => null }));
vi.mock("../src/arcade/games/reef-builder/View", () => ({ ReefBoard: () => null }));
vi.mock("../src/arcade/games/shell-song/View", () => ({ SongBoard: () => null }));
vi.mock("../src/arcade/games/scrolling/Art", () => ({ Scenery: () => null }));
vi.mock("../src/arcade/games/scrolling/Teaching", () => ({ Rehearsal: () => null }));
vi.mock("../src/arcade/games/scrolling/Board", () => ({ ScrollBoard: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseExtra", () => ({ CrossingPauseExtra: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/Board", () => ({ CrossingBoard: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/rail-parade/play/Board", () => ({ ParadeBoard: () => null }));
vi.mock("../src/arcade/games/rail-parade/play/PauseMeter", () => ({ RailPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/ShowMe", () => ({ CrossingLesson: () => null }));
vi.mock("../src/arcade/games/grid/Art", () => ({ GridBackdrop: () => null }));
vi.mock("../src/arcade/action/Art", () => ({ Scene: () => null }));
vi.mock("../src/arcade/action/Teaching", () => ({ Demo: () => null, actionInstruction: () => "Goal" }));
vi.mock("../src/arcade/action/Playfield", () => ({ BeachBoard: () => null }));
// Canoe Cargo builds its entry from its switch as plays.tsx loads (its levels and its Free Play opt-in), so its
// switch is emptied before that, as it was when these words were recorded, and its worlds go back at the end.
// Fruit Bat Flight ships World 1 and Endless on (p1.17), whose lesson words follow the level, so its switch is
// emptied the same way (tests/helpers/flight-switch.ts). tests/flight-lesson-switch.test.ts holds its 3D words.
vi.mock("../src/arcade/games/fruit-bat-flight/play/switch", async importOriginal => (await import("./helpers/flight-switch")).emptyFlightSwitch(await importOriginal()));
afterAll(restoreFlightSwitch);

// Beach Ball's switch ships with every world, Counting Coast and Free Play on for the gate build (BB1.24). It is emptied the same way
// before plays.tsx loads, and its modes go back at the end; its 3D lesson, words and Helper lines are held by tests/beach-play-switch.test.ts.
const beachPrior = vi.hoisted(() => ({ worlds: [] as string[] }));
vi.mock("../src/arcade/games/beach-ball/play/choose", async importOriginal => {
  const actual = await importOriginal<typeof import("../src/arcade/games/beach-ball/play/choose")>();
  const served = actual.BEACH_3D as Set<string>;
  beachPrior.worlds = [...served]; served.clear();
  return actual;
});
afterAll(async () => {
  const beach = (await import("../src/arcade/games/beach-ball/play/choose")).BEACH_3D as Set<string>;
  beach.clear(); for (const w of beachPrior.worlds) beach.add(w);
});

const onTone = () => {};

describe("lesson and Helper copy by level", () => {
  it("gives every game the same words and the same lesson as before, for every level and Free Play, alone and together", () => {
    // Rail Parade, Palm Patrol and Canoe Cargo give their levels their own words (tests/rail-lesson-text.test.ts,
    // tests/patrol-lesson-text.test.ts, tests/patrol-entry.test.ts, tests/cargo-lesson-text.test.ts and
    // tests/cargo-play.test.ts), so they are not checked here.
    // Beach Ball's switch was emptied before the play entries were built (above), so its entry is today's own.
    expect(beachPrior.worlds).toEqual(["w1", "w2", "w3", "w4", "w5", "w6", "learn", "endless"]);
    expect(arcadePlays["beach-ball"].helperDetailInFreePlay).toBeUndefined();
    // And Fruit Bat Flight's, so every level reads today's words.
    expect(flightShipped.modes).toEqual(["w1", "endless"]);
    expect(FLIGHT_3D.size).toBe(0);
    const helped = checkEveryGame();
    // Beach Ball's Free Play Helper line is checked, alone and together, not skipped.
    expect(helped.has("beach-ball endless alone")).toBe(true);
    expect(helped.has("beach-ball endless together")).toBe(true);
  });
  it("counts the test World-1-first entry's own World 1 and Free Play, and fails a game that isn't marked and lacks levels", () => {
    const checked = checkGame(WORLD_ONE_FIRST_ID, worldOneFirst(arcadePlays[WORLD_ONE_FIRST_ID]), new Set());
    expect(checked).toBe(lessonCount([WORLD_ONE_FIRST_ID], worldOneFirstMarks()));
    expect(checked).not.toBe(lessonCount([WORLD_ONE_FIRST_ID], gameMarks));
  });
});

/** Rail Parade, Palm Patrol and Canoe Cargo give their levels their own words, so they are not checked here. */
const ownWords: readonly ArcadeId[] = ["rail-parade", "palm-patrol", "canoe-cargo"];
/** Each game's own levels (56, or World 1's 8 for a game marked World-1-first) and Free Play, alone and together. */
const lessonCount = (ids: readonly ArcadeId[], marks: GameMarks) => ids.reduce((n, id) => n + (shippedLevelIds(id, marks).length + 1) * 2, 0);

/** Checks every game, and gives back each place whose Helper words were compared. */
function checkEveryGame() {
  const ids = playableArcadeIds.filter(id => !ownWords.includes(id));
  const helped = new Set<string>();
  const checked = ids.reduce((n, id) => n + checkGame(id, arcadePlays[id], helped), 0);
  // Every playable game but Rail Parade, Palm Patrol and Canoe Cargo: its own levels and Free Play, alone and together.
  expect(checked).toBe(lessonCount(ids, gameMarks));
  return helped;
}

/** Checks one game's entry on each of its levels and Free Play, alone and together, and counts the places checked. */
function checkGame(id: ArcadeId, play: ArcadePlay, helped: Set<string>) {
  let checked = 0;
  const levels: (ArcadeLevel | "endless")[] = [...play.levels, "endless"];
  for (const level of levels) {
    // The screen counts a round as learning only on a learning-world level, never in Free Play.
    const learning = level !== "endless" && level.world === "learn";
    for (const together of [false, true]) {
      const where = `${id} ${level === "endless" ? level : level.id} ${together ? "together" : "alone"}`;
      // The words under the lesson are what the short call gives, and nothing at all when a game has none.
      const teachBefore = play.teachingDetail?.(learning, together) ?? "";
      expect(play.teachingDetail?.(learning, together, level) ?? "", where).toBe(teachBefore);
      // The Helper words are the entry's text, or what its short call gives, or the screen's own line.
      const helperBefore = typeof play.helperDetail === "function" ? play.helperDetail(learning) : play.helperDetail ?? "Slower play. Five hearts. Same stars.";
      const helperAfter = typeof play.helperDetail === "function" ? play.helperDetail(learning, level) : play.helperDetail ?? "Slower play. Five hearts. Same stars.";
      // A game that gives its own Free Play line (helperDetailInFreePlay) answers "endless" differently on purpose;
      // tests/free-play-helper.test.tsx holds every game's Free Play line.
      if (!(level === "endless" && play.helperDetailInFreePlay)) { expect(helperAfter, where).toBe(helperBefore); helped.add(where); }
      // The lesson hands its own drawing exactly the same inputs whether or not it is told the level.
      if (play.Teach) {
        expect(typeof play.Teach, where).toBe("function");
        const lesson = play.Teach as (props: ArcadeTeachProps) => React.ReactNode;
        const goal = play.goal?.(level, together) ?? (level === "endless" ? "Make it your own." : level.goals[0]);
        const before: ArcadeTeachProps = { learning, together, goal, onTone, outfit: "island", active: true };
        expect(lesson({ ...before, level }), where).toEqual(lesson(before));
      }
      checked++;
    }
  }
  return checked;
}
