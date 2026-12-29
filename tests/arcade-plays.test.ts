import { Suspense } from "react";
import { describe, expect, it, vi } from "vitest";
import speech from "../scripts/arcade-speech.json";
import { arcadeGames } from "../src/arcade/registry";
import { arcadePlays, type ArcadePlay } from "../src/arcade/plays";
import { allLevelIds, arcadeIds, playableArcadeIds, type ArcadeGame, type ArcadeId, type PlayableArcadeId } from "../src/arcade/types";
import { validPracticeSettings } from "../src/practice/types";
import { gameMarks, shippedLevelIds, worldOneFirstMarks, type GameMarks } from "./helpers/game-marks";
import { worldOneFirst, WORLD_ONE_FIRST_ID } from "./helpers/world-one-first";
// Exercise the actual declarative table without loading native renderers in Node.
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

const gameOf = (id: ArcadeId) => arcadeGames.find(game => game.id === id)!;

/** One game's play entry: its level list for its marks, and a title, goals and speech for every level and Free Play. */
function expectPlayEntry(game: ArcadeGame, play: ArcadePlay, marks: GameMarks) {
  for (const level of [...play.levels, "endless" as const]) {
    // A title given as a function is each level's own; every level still gets a real one.
    const title = typeof play.clearedTitle === "function" ? play.clearedTitle(level) : play.clearedTitle;
    expect(typeof title).toBe("string");
    expect(title.length).toBeGreaterThan(0);
    // As it ships, only Fruit Bat's and Tall Order's rounds draw out past the safe areas: Fruit Bat's every one since
    // its step 2 (every mode on; World 1 and Endless at its checkpoint, p1.17), and Tall Order's beach every level and
    // Free Play (play/entry.tsx). `edgeToEdge` is each game's own per-level choice.
    const flight3D = game.id === "fruit-bat-flight" || game.id === "tall-order";
    expect(play.edgeToEdge?.(level) ?? false, `${game.id} ${level === "endless" ? level : level.id}`).toBe(flight3D);
  }
  // All 56 levels, or World 1's eight for a game marked World-1-first (tests/helpers/game-marks.ts).
  expect(play.levels.map(l => l.id), game.id).toEqual(shippedLevelIds(game.id, marks));
  for (const level of play.levels) {
    expect(play.level(level.id)).toEqual(level);
    expect(game.worlds.some(w => w.id === level.world)).toBe(true);
    expect(level.goals).toHaveLength(3);
    expect(play.goal?.(level, false)?.length).toBeGreaterThan(0);
    for (const together of [false, true]) {
      expect(speech).toHaveProperty(play.speech(level.world === "learn", together));
      expect(speech).toHaveProperty((play.startSpeech ?? play.speech)(level.world === "learn", together));
    }
  }
}

describe("one play table for the arcade", () => {
  it("covers every playable game with all 56 level identities, or World 1's for a World-1-first game, and registered speech", () => {
    // Every playable game has an entry; a switched-off game may have one early, and no entry names an unknown game.
    for (const id of playableArcadeIds) expect(arcadePlays[id], id).toBeDefined();
    for (const key of Object.keys(arcadePlays)) expect(arcadeIds as readonly string[]).toContain(key);
    for (const id of playableArcadeIds) expectPlayEntry(gameOf(id), arcadePlays[id], gameMarks);
  });
  it("lets the test World-1-first entry ship World 1 only, and fails a game that isn't marked and lacks levels", () => {
    const fake = worldOneFirst(arcadePlays[WORLD_ONE_FIRST_ID]);
    expect(fake.levels.map(l => l.id)).toEqual(allLevelIds.slice(0, 8));
    expectPlayEntry(gameOf(WORLD_ONE_FIRST_ID), fake, worldOneFirstMarks());
    expect(() => expectPlayEntry(gameOf(WORLD_ONE_FIRST_ID), fake, gameMarks)).toThrow(WORLD_ONE_FIRST_ID);
  });
  it("preserves every learning skill, subject, and practice range", () => {
    for (const [id, play] of Object.entries(arcadePlays)) {
      for (const level of play.levels.filter(l => l.world === "learn")) {
        const credit = play.learningSkill(level);
        if (id === "beach-ball") { expect(credit).toBeNull(); continue; }
        expect(credit).not.toBeNull();
        expect(validPracticeSettings(credit!.config)).toBe(true);
        expect(credit!.skill).toMatch(/^(num|read)\./);
        if (id === "fruit-bat-flight" || id === "lagoon-run") {
          expect(credit).toEqual({ skill: `num.${level.index >= 5 && level.index % 2 === 0 ? "subtract" : "add"}-within-${level.index < 5 ? 10 : 20}`, config: { enabled: true, subject: "math", operation: "mixed", limit: level.index < 5 ? 10 : 20 } });
        } else {
          expect(credit!.config.limit).toBe(10);
        }
        if (id === "palm-patrol") expect(credit!.skill).toBe(level.index === 4 || level.index >= 7 ? "num.subtract-within-20" : "num.add-within-20");
        if (id === "crab-crossing") expect(credit!.skill).toBe("num.number-line");
        if (id === "reef-builder") expect(credit!.skill).toBe("num.make-ten");
        if (id === "shell-song") expect(credit!.config.subject).toBe("reading");
      }
    }
  });

  it("plays Crab Crossing's 3D crossing in all six worlds, Number Lagoon and Endless, with the chosen name's mark", async () => {
    const { CrossingBoard } = await import("../src/arcade/games/crab-crossing/play/Board");
    const play = arcadePlays["crab-crossing"];
    const base = { seed: 7, helper: false, active: true, outfit: "island", onResult: () => {}, onTone: () => {}, onSay: () => false, debug: false, width: 390, height: 700, family: { mode: "solo", strength: "gentle", names: ["Kai", "Bibi"] }, scores: [{ game: "crab-crossing", name: "Kai", score: 210 }] } as unknown as Parameters<typeof play.Board>[0];
    const board = (props: Parameters<typeof play.Board>[0]) => play.Board(props) as unknown as { type: unknown; props: { bestRow?: number | null } };
    const w1 = board({ ...base, level: play.level("w1-3") });
    expect(w1.type).toBe(CrossingBoard);
    expect(w1.props.bestRow).toBeNull();
    const learn = board({ ...base, level: play.level("learn-3") });
    expect(learn.type).toBe(CrossingBoard);
    expect(learn.props.bestRow).toBeNull();
    const endless = board({ ...base, level: "endless" });
    expect(endless.type).toBe(CrossingBoard);
    expect(endless.props.bestRow).toBe(21);
    expect(board({ ...base, level: "endless", family: { ...base.family, names: ["Noa", "Bibi"] } }).props.bestRow).toBeNull();
    for (const id of ["w2-2", "w3-1", "w4-5", "w5-3", "w6-8"] as const) {
      const level = play.level(id);
      expect(board({ ...base, level }).type, id).toBe(CrossingBoard);
      expect([...level.goals, play.goal?.(level, false)].join(" "), id).not.toMatch(/burrow/i);
    }
    expect(board({ ...base, level: play.level("learn-3") }).type).toBe(CrossingBoard);
    expect(play.level("learn-3").goals.join(" ")).not.toMatch(/burrow|hops?\b|bump/i);
    expect(play.goal?.(play.level("w1-1"), false)).not.toMatch(/burrow/i);
    expect(play.goal?.(play.level("learn-3"), false)).toMatch(/Count on by 2/);
    expect(play.goal?.("endless", false)).not.toMatch(/burrow/i);
    // The crossings keep their sea title; Number Lagoon, which is counting, gets its own.
    const title = play.clearedTitle as Exclude<typeof play.clearedTitle, string>;
    expect(title(play.level("w1-1"))).toBe("Home by the sea!");
    expect(title("endless")).toBe("Home by the sea!");
    expect(title(play.level("learn-3"))).toBe("You counted home!");
    // Helper's words on the card and the pause sheet: nothing is slow in Number Lagoon, and it has no hearts.
    const helper = play.helperDetail as (learning: boolean) => string;
    expect(helper(true)).toMatch(/next stone/i);
    expect(helper(true)).not.toMatch(/slow|heart/i);
    expect(helper(false)).toMatch(/slower.*five hearts/i);
    // The frame meter adds up over restarts and starts again only on the level map.
    const { resetCrossingTally } = await import("../src/arcade/games/crab-crossing/play/meter");
    const { CrossingPauseExtra } = await import("../src/arcade/games/crab-crossing/play/PauseExtra");
    expect(play.onMap).toBe(resetCrossingTally);
    expect(play.PauseExtra).toBe(CrossingPauseExtra);
    expect((board({ ...base, level: "endless" }).props as { outfit?: string }).outfit).toBe("island");
  });

  it("shows Crab Crossing's lesson as a round of the real game, and leaves every other game's lesson as it was", async () => {
    const { CrossingLesson } = await import("../src/arcade/games/crab-crossing/play/ShowMe");
    const { LazyParadeLesson } = await import("../src/arcade/games/rail-parade/play/lazy");
    const { Rehearsal } = await import("../src/arcade/games/scrolling/Teaching");
    const { LazyFlightLesson } = await import("../src/arcade/games/fruit-bat-flight/play/lessonEntry");
    const { BeachLessonLazy } = await import("../src/arcade/games/beach-ball/play/entry");
    const { CargoLesson3D } = await import("../src/arcade/games/canoe-cargo/play/entry");
    const { PalmLesson3D } = await import("../src/arcade/games/palm-patrol/play/entry");
    const teach = (id: PlayableArcadeId, learning: boolean) => {
      const Teach = arcadePlays[id].Teach;
      if (!Teach) return null;
      const el = (Teach as (p: object) => { type: unknown; props: Record<string, unknown> } | null)({ learning, together: false, goal: "Goal", onTone: () => {}, outfit: "sunhat", active: true });
      if (!el) return null;
      const { onTone: _onTone, ...props } = el.props;
      return { type: el.type, props };
    };
    for (const learning of [false, true]) {
      expect(teach("crab-crossing", learning)).toEqual({ type: CrossingLesson, props: { learning, outfit: "sunhat", active: true } });
      // Rail Parade's lesson is a round of the 3D parade, Clever Chicks' when learning.
      expect(teach("rail-parade", learning)).toEqual({ type: LazyParadeLesson, props: { outfit: "sunhat", active: true, ...(learning ? { learning: true } : {}) } });
      expect(teach("lagoon-run", learning)).toEqual({ type: Rehearsal, props: { game: "lagoon-run", learning } });
      // Fruit Bat's lesson is a round of the 3D ride since p1.13 retired the 2D game, Number Canopy's when learning.
      expect(teach("fruit-bat-flight", learning)).toEqual({ type: LazyFlightLesson, props: { learning, active: true, outfit: "sunhat" } });
      // Palm Patrol's lesson is a round of the 3D grove (PP1.17 retired the 2D one), Number Grove's when learning.
      const palm = teach("palm-patrol", learning) as { type: unknown; props: { fallback: unknown; children: { type: unknown; props: object } } };
      expect([palm.type, palm.props.fallback, palm.props.children.type]).toEqual([Suspense, null, PalmLesson3D]);
      expect(palm.props.children.props).toEqual({ learning, outfit: "sunhat", active: true });
      // Beach Ball's lesson is a round on the 3D beach (BB1.25 retired the 2D one); with no level it is World 1's, by ones.
      const beach = teach("beach-ball", learning) as { type: unknown; props: { fallback: unknown; children: { type: unknown; props: object } } };
      expect([beach.type, beach.props.fallback, beach.props.children.type]).toEqual([Suspense, null, BeachLessonLazy]);
      expect(beach.props.children.props).toEqual({ together: false, countBy: 1, outfit: "sunhat", active: true });
      // Canoe Cargo's lesson is a round in the 3D hold, loaded when first shown; asked with no level, as here, it
      // follows the learning flag and has no sum of its own (tests/cargo-first-bundle.test.tsx shows it by level).
      const cargo = teach("canoe-cargo", learning)!;
      expect(cargo.type).toBe(Suspense);
      expect(cargo.props.fallback).toBeNull();
      const lesson = cargo.props.children as { type: unknown; props: Record<string, unknown> };
      expect(lesson.type).toBe(CargoLesson3D);
      expect(lesson.props).toEqual({ learning, sum: undefined, outfit: "sunhat", active: true, goal: "Goal" });
      const reef = arcadePlays["reef-builder"];
      expect(reef.Teach).toBeDefined();
      expect(reef.ownLesson?.(reef.level("w1-4"))).toBe(true);
      expect(reef.ownLesson?.(reef.level("w2-4"))).toBe(false);
      expect(reef.ownLesson?.("endless")).toBe(true);
      for (const id of ["shell-song"] as const) expect(teach(id, learning), id).toBeNull();
    }
    // The intro keeps its keys; the new words replace the clips in place (tests/arcade-unrecorded.test.tsx).
    const crab = arcadePlays["crab-crossing"];
    expect([crab.speech(false), crab.speech(true)]).toEqual(["arcade-crab-intro", "arcade-crab-learn"]);
  });
});

it("Reef with an empty switch keeps every 2D level and the shared lesson", async () => {
  vi.resetModules();
  vi.doMock("../src/arcade/games/reef-builder/play/choose", async (importOriginal) => ({
    ...await importOriginal<typeof import("../src/arcade/games/reef-builder/play/choose")>(),
    REEF_3D: new Set(),
  }));
  try {
    const { arcadePlays: empty } = await import("../src/arcade/plays");
    const { reefLevels } = await import("../src/arcade/games/reef-builder/engine");
    const reef = empty["reef-builder"];
    expect(reef.levels).toBe(reefLevels);
    expect(reef.Teach).toBeUndefined();
    expect(reef.ownLesson).toBeUndefined();
    for (const level of [...reefLevels, "endless" as const]) expect(reef.savedRound?.plays3D(level)).toBe(false);
  } finally {
    vi.doUnmock("../src/arcade/games/reef-builder/play/choose");
    vi.resetModules();
  }
});
