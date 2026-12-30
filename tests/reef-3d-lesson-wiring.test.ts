/**
 * RB1.17 (issue #591): `withReef3D`'s level-based `speech`, `Teach` and `ownLesson`, against the own-entry wrapper
 * rules (spec *Off switch and shared code*):
 * - (a) with `REEF_3D` empty, the entry speaks today's 2D keys and has no lesson of its own, so the screen draws its own
 *   `Teaching.tsx` lesson for every level (plays.tsx's real entry, by value);
 * - (b) each decides by level, with mixed switches: a 3D level hears `arcade-reef-intro-3d` (`arcade-reef-ten-3d` in
 *   Make Ten) and a 2D level today's `arcade-reef-intro` / `arcade-reef-ten`; a 3D world level and 3D Free Play show
 *   Reef Builder's own lesson, and a 2D level, and Make Ten until RB1.21, the screen's. A level with the own lesson
 *   shows the world intro's words under it (`teachingDetail`), word for word the spoken line's;
 * - the entry decides `ownLesson` from the level alone, so the lesson's own table (lessonModes.ts) never loads with the
 *   arcade: the two give the same answer for every level.
 * The keys are written out by value here, as tests/arcade-speech-keys.test.ts writes every game's; no other game's keys
 * or `UNRECORDED` lines are read. That shared table pins Reef Builder's rows with `REEF_3D` empty, as it ships; once the
 * switch lists a level, Reef's keys depend on the level (as Canoe Cargo's do), and this file holds its 3D keys.
 */
import { describe, expect, it, vi } from "vitest";
import { reefLevel, reefLevels } from "../src/arcade/games/reef-builder/engine";
import { withReef3D } from "../src/arcade/games/reef-builder/play/entry";
import type { ArcadeTeachProps } from "../src/arcade/PlayTeaching";
import type { ArcadeBoardProps, ArcadePlay } from "../src/arcade/plays";
import type { ArcadeLevel, WorldId } from "../src/arcade/types";

vi.mock("../src/arcade/games/reef-builder/play/choose", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/arcade/games/reef-builder/play/choose")>(),
  REEF_3D: new Set(),
}));

vi.mock("../src/arcade/games/canoe-cargo/play/Backdrop", () => ({ CargoScene: () => null }));
vi.mock("react-native", () => ({ View: "View" }));
vi.mock("../src/arcade/games/reef-builder/View", () => ({ ReefBoard: () => null }));
vi.mock("../src/arcade/games/shell-song/View", () => ({ SongBoard: () => null }));
vi.mock("../src/arcade/games/scrolling/Art", () => ({ Scenery: () => null }));
vi.mock("../src/arcade/games/scrolling/Teaching", () => ({ Rehearsal: () => null }));
vi.mock("../src/arcade/games/scrolling/Board", () => ({ ScrollBoard: () => null }));
vi.mock("../src/arcade/games/rail-parade/play/Board", () => ({ ParadeBoard: () => null }));
vi.mock("../src/arcade/games/rail-parade/play/PauseMeter", () => ({ RailPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/Board", () => ({ CrossingBoard: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseExtra", () => ({ CrossingPauseExtra: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/ShowMe", () => ({ CrossingLesson: () => null }));
vi.mock("../src/arcade/games/grid/Art", () => ({ GridBackdrop: () => null }));
vi.mock("../src/arcade/action/Art", () => ({ Scene: () => null }));

const { arcadePlays } = await import("../src/arcade/plays");
const { REEF_3D } = await import("../src/arcade/games/reef-builder/play/choose");
const { REEF3D_INTRO_WORDS } = await import("../src/arcade/games/reef-builder/play/words");
const { REEF_LESSON_MODES, reefLessonModeOf } = await import("../src/arcade/games/reef-builder/play/lessonModes");
const { reefLessonFor } = await import("../src/arcade/games/reef-builder/play/lesson");

const INTRO_2D = "arcade-reef-intro", TEN_2D = "arcade-reef-ten", INTRO_3D = "arcade-reef-intro-3d", TEN_3D = "arcade-reef-ten-3d";
const all: (ArcadeLevel | "endless")[] = [...reefLevels, "endless"];
const idOf = (l: ArcadeLevel | "endless") => (l === "endless" ? l : l.id);
const learnOf = (l: ArcadeLevel | "endless") => l !== "endless" && l.world === "learn";
const ways = [[false, false], [true, false], [false, true], [true, true]] as const;

/** plays.tsx's entry with a test switch, and stand-in 3D parts. */
const PRODUCTION = arcadePlays["reef-builder"];
const { savedRound: _shipped, ...BASE } = PRODUCTION;
const Board3D = (_: ArcadeBoardProps) => null as never;
const Pause3D = () => null;
const Teach3D = (_: ArcadeTeachProps) => null as never;
const wrapped = (on: Iterable<WorldId | "endless">): ArcadePlay => withReef3D(BASE, { on: new Set(on), Board3D, Pause3D, Teach3D });

describe("(a) with REEF_3D empty", () => {
  it("plays.tsx's real entry speaks today's 2D keys at every level, Free Play and no level, and has no lesson of its own", () => {
    expect(REEF_3D.size).toBe(0);
    for (const level of [...all, undefined]) for (const [learning, together] of ways) {
      // Today's entry reads the learning flag the screen passes (true exactly for a Make Ten level).
      const want = learning ? TEN_2D : INTRO_2D;
      expect(PRODUCTION.speech(learning, together, level), `${level === undefined ? "no level" : idOf(level)} ${learning},${together}`).toBe(want);
    }
    expect(PRODUCTION.Teach).toBeUndefined();
    expect(PRODUCTION.ownLesson).toBeUndefined();
  });

  it("an empty switch keeps speech the very function given, and adds no Teach or ownLesson, even with a 3D lesson to hand", () => {
    const empty = withReef3D(BASE, { on: new Set(), Board3D, Pause3D, Teach3D });
    expect(empty.speech).toBe(BASE.speech);
    expect(empty).not.toHaveProperty("Teach");
    expect(empty).not.toHaveProperty("ownLesson");
    expect(empty).not.toHaveProperty("teachingDetail");
    expect(PRODUCTION).not.toHaveProperty("teachingDetail");
  });
});

describe("(b) speech decides by level", () => {
  it("World 1 and Free Play on: their levels hear the 3D intro, every other level today's 2D keys", () => {
    const mixed = wrapped(["w1", "endless"]);
    let three = 0;
    for (const level of all) for (const [learning, together] of ways) {
      const on = level === "endless" || level.world === "w1";
      const want = on ? INTRO_3D : learning ? TEN_2D : INTRO_2D;
      if (on) three++;
      expect(mixed.speech(learning, together, level), `${idOf(level)} ${learning},${together}`).toBe(want);
    }
    expect(three).toBe(9 * 4);
    // With no level the screen can't tell the world: today's keys.
    expect(mixed.speech(false, false)).toBe(INTRO_2D);
    expect(mixed.speech(true, false)).toBe(TEN_2D);
  });

  it("Make Ten on and World 2 off: Make Ten hears its 3D totals line, World 2 today's intro", () => {
    const mixed = wrapped(["learn", "w3"]);
    for (const [learning, together] of ways) {
      expect(mixed.speech(learning, together, reefLevel("learn-3"))).toBe(TEN_3D);
      expect(mixed.speech(learning, together, reefLevel("w3-2"))).toBe(INTRO_3D);
      expect(mixed.speech(learning, together, reefLevel("w2-2"))).toBe(learning ? TEN_2D : INTRO_2D);
      expect(mixed.speech(learning, together, "endless")).toBe(learning ? TEN_2D : INTRO_2D);
    }
  });
});

describe("(b) the lesson decides by level", () => {
  it("a 3D world level and 3D Free Play show Reef Builder's own lesson; a 2D level and Make Ten keep the screen's", () => {
    const mixed = wrapped(["w1", "learn", "endless"]);
    expect(mixed.Teach).toBe(Teach3D);
    for (const level of all) {
      const own = level === "endless" || level.world === "w1";
      expect(mixed.ownLesson!(level), idOf(level)).toBe(own);
    }
    const free2D = wrapped(["w2"]);
    expect(free2D.ownLesson!("endless")).toBe(false);
    expect(free2D.ownLesson!(reefLevel("w2-5"))).toBe(true);
    expect(free2D.ownLesson!(reefLevel("w1-5"))).toBe(false);
  });

  it("the own lesson shows the world intro's words under it; every other level keeps the screen's (none for Reef)", () => {
    const mixed = wrapped(["w1", "learn", "endless"]);
    for (const level of all) for (const [learning, together] of ways) {
      const own = level === "endless" || level.world === "w1";
      expect(mixed.teachingDetail!(learning, together, level), `${idOf(level)} ${learning},${together}`).toBe(own ? REEF3D_INTRO_WORDS : "");
    }
    expect(mixed.teachingDetail!(false, false)).toBe("");
    // An entry with words of its own keeps them wherever the own lesson isn't shown.
    const worded = withReef3D({ ...BASE, teachingDetail: (learning) => (learning ? "ten" : "two") }, { on: new Set(["w1"]), Board3D, Pause3D, Teach3D });
    expect(worded.teachingDetail!(false, false, reefLevel("w1-2"))).toBe(REEF3D_INTRO_WORDS);
    expect(worded.teachingDetail!(false, false, reefLevel("w2-2"))).toBe("two");
    expect(worded.teachingDetail!(true, false, reefLevel("learn-2"))).toBe("ten");
  });

  it("the entry's own answer, from the level alone, is the lesson table's for every level, whatever is switched on", () => {
    const every = wrapped(["w1", "w2", "w3", "w4", "w5", "w6", "learn", "endless"]);
    for (const level of all) {
      const mode = reefLessonModeOf(level);
      expect(every.ownLesson!(level), idOf(level)).toBe(REEF_LESSON_MODES.has(mode));
      expect(every.ownLesson!(level), idOf(level)).toBe(reefLessonFor(mode) !== null);
    }
  });

  it("no 3D board means no 3D level, so no own lesson anywhere", () => {
    const boardless = withReef3D(BASE, { on: new Set(["w1"]), Teach3D });
    expect(boardless).not.toHaveProperty("ownLesson");
    for (const level of all) expect(boardless.speech(learnOf(level), false, level)).toBe(learnOf(level) ? TEN_2D : INTRO_2D);
  });
});
