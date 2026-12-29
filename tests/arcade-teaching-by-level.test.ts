/**
 * BB1.26 (issue #307): a game may give its lesson and Helper copy by level, and no game has opted in yet.
 *
 * The arcade screen now passes the current level to `teachingDetail`, to `helperDetail` and to the lesson
 * (`Teach`). Every entry in the registry still takes the short form, so for every game, every level and Free
 * Play, alone and together, the words and the lesson's inputs must be exactly what the short form gives.
 * The "before" values come from the unchanged short calls on the same entries.
 */
import type React from "react";
import { describe, expect, it, vi } from "vitest";
import { arcadePlays, type ArcadePlay } from "../src/arcade/plays";
import type { ArcadeTeachProps } from "../src/arcade/PlayTeaching";
import { playableArcadeIds, type ArcadeId, type ArcadeLevel } from "../src/arcade/types";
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
// Canoe Cargo builds its entry from its switch as plays.tsx loads (its levels and its Free Play opt-in), so its
// switch is emptied before that, as it was when these words were recorded, and its worlds go back at the end.
// Fruit Bat Flight has only its 3D game since p1.13: its words are the ride's, and its no-level words are the ride's
// too, so the short form gives the same. tests/flight-ride-words.test.ts holds them.

const onTone = () => {};

describe("lesson and Helper copy by level", () => {
  it("gives every game the same words and the same lesson as before, for every level and Free Play, alone and together", () => {
    // Rail Parade, Palm Patrol, Canoe Cargo and, since BB1.25, Beach Ball give their levels their own words
    // (tests/rail-lesson-text.test.ts, tests/patrol-lesson-text.test.ts, tests/patrol-entry.test.ts,
    // tests/cargo-lesson-text.test.ts, tests/cargo-play.test.ts and tests/beach-paddle-words.test.ts), so they are not
    // checked here. Until BB1.25 Beach Ball was checked here with its switch emptied, which gave the 2D game's words.
    // Fruit Bat Flight is checked as it ships: the ride's words at every level and with none.
    const helped = checkEveryGame();
    // A Free Play Helper line from the screen is checked, alone and together, not skipped.
    expect(helped.has("reef-builder endless alone")).toBe(true);
    expect(helped.has("reef-builder endless together")).toBe(true);
  });
  it("gives Tall Order the same words at every World 1 level, Free Play its own line for unwanted fruit, alone and together, and tells its lesson the level", () => {
    const play = arcadePlays["tall-order"];
    const places: (ArcadeLevel | "endless")[] = [...play.levels, "endless"];
    expect(play.levels.map(l => l.id)).toEqual(shippedLevelIds("tall-order", gameMarks));
    let checked = 0;
    for (const level of places) for (const together of [false, true]) {
      const where = `tall-order ${level === "endless" ? level : level.id} ${together ? "together" : "alone"}`;
      // No learning level: the words are the same at every level; Free Play, which has fruit the card doesn't want,
      // adds a line for them.
      const short = play.teachingDetail?.(false, together) ?? "";
      expect(play.teachingDetail?.(false, together, level) ?? "", where).toBe(level === "endless" ? `${short} A fruit the card doesn’t want bounces off the top.` : short);
      const helper = (lv?: ArcadeLevel | "endless") => typeof play.helperDetail === "function" ? play.helperDetail(false, lv) : play.helperDetail;
      expect(helper(level), where).toBe(helper());
      // The lesson shows that level's own Show me, so it is handed the level the screen has.
      const lesson = play.Teach as (props: ArcadeTeachProps) => React.ReactElement<{ level?: unknown }>;
      const goal = play.goal?.(level, together) ?? (level === "endless" ? "Make it your own." : level.goals[0]);
      expect(lesson({ learning: false, together, goal, onTone, outfit: "island", active: true, level }).props.level, where).toBe(level);
      checked++;
    }
    expect(checked).toBe(lessonCount(["tall-order"], gameMarks));
  });
  it("gives Fruit Splash the same words at every World 1 level, Free Play its own, alone and together, and tells its lesson the level", () => {
    const play = arcadePlays["fruit-splash"];
    const places: (ArcadeLevel | "endless")[] = [...play.levels, "endless"];
    expect(play.levels.map(l => l.id)).toEqual(shippedLevelIds("fruit-splash", gameMarks));
    const world = play.teachingDetail?.(false, false, play.levels[0]) ?? "", free = play.teachingDetail?.(false, false, "endless") ?? "";
    // Free Play's words name the puffer fish to leave alone, so they are World 1's and more.
    expect(free).not.toBe(world);
    let checked = 0;
    for (const level of places) for (const together of [false, true]) {
      const where = `fruit-splash ${level === "endless" ? level : level.id} ${together ? "together" : "alone"}`;
      // No learning level: the words are the same at every World 1 level, and Free Play's are its own.
      expect(play.teachingDetail?.(false, together, level) ?? "", where).toBe(level === "endless" ? free : world);
      const helper = (lv?: ArcadeLevel | "endless") => typeof play.helperDetail === "function" ? play.helperDetail(false, lv) : play.helperDetail;
      expect(helper(level), where).toBe(helper());
      // The lesson plays World 1's Show me or Free Play's, so it is handed the level the screen has.
      const lesson = play.Teach as (props: ArcadeTeachProps) => React.ReactElement<{ level?: unknown }>;
      const goal = play.goal?.(level, together) ?? (level === "endless" ? "Make it your own." : level.goals[0]);
      expect(lesson({ learning: false, together, goal, onTone, outfit: "island", active: true, level }).props.level, where).toBe(level);
      checked++;
    }
    expect(checked).toBe(lessonCount(["fruit-splash"], gameMarks));
  });
  it("counts the test World-1-first entry's own World 1 and Free Play, and fails a game that isn't marked and lacks levels", () => {
    const checked = checkGame(WORLD_ONE_FIRST_ID, worldOneFirst(arcadePlays[WORLD_ONE_FIRST_ID]), new Set());
    expect(checked).toBe(lessonCount([WORLD_ONE_FIRST_ID], worldOneFirstMarks()));
    expect(checked).not.toBe(lessonCount([WORLD_ONE_FIRST_ID], gameMarks));
  });
});

/** Rail Parade, Palm Patrol, Canoe Cargo and Beach Ball give their levels their own words, so they are not checked here. */
const ownWords: readonly ArcadeId[] = ["rail-parade", "palm-patrol", "canoe-cargo", "beach-ball"];
/** Each game's own levels (56, or World 1's 8 for a game marked World-1-first) and Free Play, alone and together. */
const lessonCount = (ids: readonly ArcadeId[], marks: GameMarks) => ids.reduce((n, id) => n + (shippedLevelIds(id, marks).length + 1) * 2, 0);

/** Tall Order and Fruit Splash are new since program/4.0, and their lessons are told the level on purpose; each has its own case above. */
const newGames: readonly ArcadeId[] = ["tall-order", "fruit-splash"];

/** Checks every game, and gives back each place whose Helper words were compared. */
function checkEveryGame() {
  const ids = playableArcadeIds.filter(id => !ownWords.includes(id) && !newGames.includes(id));
  const helped = new Set<string>();
  const checked = ids.reduce((n, id) => n + checkGame(id, arcadePlays[id], helped), 0);
  // This counts every playable game but Rail Parade, Palm Patrol, Canoe Cargo and Beach Ball, each with its own levels and Free Play, alone and together.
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
