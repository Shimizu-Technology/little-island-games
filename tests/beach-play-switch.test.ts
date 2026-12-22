/**
 * BB1.01 (issue #269): Beach Ball's off switch (spec-beach-ball: "Off switch and shared-branch
 * rules"; Testing Decisions item 15, Stage 1). With BEACH_3D empty, every world, Counting Coast
 * and Free Play play today's exact 2D Beach Ball: today's levels, goals, words, scene, lesson and
 * board, built by today's engine. The switch ships with World 1 and Free Play on for the family
 * checkpoint (BB1.19), so this file hands every module an empty switch as it loads, and its last
 * tests load the app with the real switch, as it ships. This test runs on every PR until the
 * phase's last ticket deletes the old 2D code.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { BEACH_3D, playsBeach3D } from "../src/arcade/games/beach-ball/play/choose";
import { beachLevel, beachLevels, createBeach } from "../src/arcade/games/beach-ball/engine";
import { BeachBoard } from "../src/arcade/action/Playfield";
import { Scene } from "../src/arcade/action/Art";
import { Demo } from "../src/arcade/action/Teaching";
import { arcadePlays } from "../src/arcade/plays";
import { closetTitle } from "../src/arcade/presentation";
import { arcadeGames } from "../src/arcade/registry";
import { beach3DBoard, BeachPauseExtra, resetBeachTally } from "../src/arcade/games/beach-ball/play/entry";
import { beachTally, tallyFrame } from "../src/arcade/games/beach-ball/play/meter";
import { allLevelIds, worldIds, type ArcadeResult, type WorldId } from "../src/arcade/types";

// This is the off-switch test, so every module that reads the switch gets an empty one in place of the shipped checkpoint set.
vi.mock("../src/arcade/games/beach-ball/play/choose", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/arcade/games/beach-ball/play/choose")>();
  const empty: ReadonlySet<WorldId | "endless"> = new Set<WorldId | "endless">();
  return { ...actual, BEACH_3D: empty, playsBeach3D: (level: Parameters<typeof actual.playsBeach3D>[0], set = empty) => actual.playsBeach3D(level, set) };
});
vi.mock("react-native", () => ({ View: () => null }));
vi.mock("../src/arcade/games/reef-builder/View", () => ({ ReefBoard: () => null }));
vi.mock("../src/arcade/games/shell-song/View", () => ({ SongBoard: () => null }));
vi.mock("../src/arcade/games/canoe-cargo/Art", () => ({ CargoScene: () => null }));
vi.mock("../src/arcade/games/canoe-cargo/View", () => ({ CargoBoard: () => null }));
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
vi.mock("../src/arcade/action/Art", () => ({ Scene: function Scene() { return null; } }));
vi.mock("../src/arcade/action/Teaching", () => ({ Demo: function Demo() { return null; }, actionInstruction: (palm: boolean, learning: boolean, together?: boolean) => `goal ${palm} ${learning} ${together}` }));
vi.mock("../src/arcade/action/Playfield", () => ({ BeachBoard: function BeachBoard() { return null; }, PalmBoard: () => null }));

type El = { type: unknown; props: Record<string, unknown> };
const play = arcadePlays["beach-ball"];
const family = (mode: "solo" | "together", strength: "gentle" | "steady" | "zippy") => ({ mode, strength, names: ["Player 1", "Player 2"] });
const props = (level: unknown, over: Record<string, unknown> = {}) => ({
  level, seed: 4321, helper: false, active: true, outfit: "sunhat", onResult: vi.fn(), onEnd: vi.fn(), onTone: () => {}, onSay: () => false, debug: false,
  width: 390, height: 700, overlayTop: 0, family: family("solo", "gentle"), scores: [], ...over,
});

describe("with BEACH_3D empty (the off-switch test)", () => {
  it("has no world switched on here, while the app ships World 1 and Free Play for the checkpoint", () => {
    expect([...BEACH_3D]).toEqual([]);
    const src = readFileSync("src/arcade/games/beach-ball/play/choose.ts", "utf8");
    expect(src).toMatch(/BEACH_3D: ReadonlySet<WorldId \| "endless"> = new Set<WorldId \| "endless">\(\["w1", "endless"\]\);/);
  });

  it("sends every world, Counting Coast and Free Play to today's game", () => {
    expect(worldIds).toContain("learn");
    for (const world of worldIds) expect(playsBeach3D({ world }), world).toBe(false);
    for (const level of beachLevels) expect(playsBeach3D(level), level.id).toBe(false);
    expect(playsBeach3D("endless")).toBe(false);
  });

  it("keeps today's levels, names, targets, speeds and goals", () => {
    expect(play.levels).toBe(beachLevels);
    expect(play.levels.map((l) => l.id)).toEqual(allLevelIds);
    for (const id of allLevelIds) expect(play.level(id)).toBe(beachLevel(id));
    expect(beachLevel("w1-1")).toMatchObject({ name: "First splash", target: 5, speed: 250, balls: 1 });
    expect(beachLevel("w4-1")).toMatchObject({ target: 7, speed: 289, spin: 34 });
    expect(beachLevel("w6-8")).toMatchObject({ speed: 336, wind: 28, spin: 48, tide: true, balls: 2 });
    expect(beachLevel("learn-5")).toMatchObject({ name: "High fives", countBy: 5, speed: 222 });
    expect(beachLevel("w2-1").goals).toEqual(["First to 5 points", "Concede at most 1 point", "Win without conceding a point"]);
  });

  it("keeps today's words, scene and lesson", () => {
    expect(play.helperDetail).toBe("A bigger paddle and a slower ball. Same stars.");
    expect(play.clearedTitle).toBe("What a splash!");
    // The level map keeps the registry's own line under every world's name.
    for (const world of worldIds) expect(play.worldNote?.(world), world).toBeUndefined();
    expect(play.familyMatch).toBe(true);
    expect([play.speech(false, false), play.speech(true, false), play.speech(false, true)]).toEqual(["arcade-beach-intro", "arcade-beach-count", "arcade-beach-together"]);
    for (const level of [beachLevel("w1-1"), beachLevel("w3-2"), "endless" as const])
      expect([play.speech(false, false, level), play.speech(false, true, level)]).toEqual(["arcade-beach-intro", "arcade-beach-together"]);
    expect(play.goal!(beachLevel("w3-1"), false)).toBe("goal false false false");
    expect(play.goal!(beachLevel("learn-2"), true)).toBe("goal false true true");
    expect(play.goal!("endless", false)).toBe("goal false false false");
    expect(play.teachingDetail!(false, false)).toBe("You are ● at the bottom. Drag in your half to return the ball. Hit with the paddle’s edge to angle the ball.");
    expect(play.teachingDetail!(false, true)).toBe("Player 1 is ● at the bottom. Player 2 is ◆ at the top. Drag in your own half. First to the star goal wins!");
    // Counting Coast is exposure only: no level of it records practice credit.
    for (let k = 1; k <= 8; k++) expect(play.learningSkill(beachLevel(`learn-${k}` as "learn-1")), `learn-${k}`).toBeNull();
    const scene = (play.Scene as (p: object) => El)({ world: "w1" });
    expect(scene.type).toBe(Scene);
    expect(scene.props).toMatchObject({ palm: false });
    const teach = (play.Teach as (p: object) => El)({ learning: true });
    expect(teach.type).toBe(Demo);
    expect(teach.props).toEqual({ palm: false, learning: true });
  });

  it("plays today's 2D board, built by today's engine, for every level and Free Play, solo and together", () => {
    for (const mode of ["solo", "together"] as const)
      for (const strength of ["gentle", "steady", "zippy"] as const)
        for (const helper of [false, true])
          for (const level of [...beachLevels, "endless" as const]) {
            const p = props(level, { helper, family: family(mode, strength) });
            const board = play.Board(p as never) as unknown as El;
            const name = `${level === "endless" ? level : level.id} ${mode} ${strength} ${helper}`;
            expect(board.type, name).toBe(BeachBoard);
            expect(board.props.initial, name).toEqual(createBeach(level, 4321, helper, mode, strength));
            expect(board.props.names, name).toEqual(["Player 1", "Player 2"]);
          }
    // The old board's result goes up with its winner, and no Helper guess.
    const p = props(beachLevel("w1-1"));
    const board = play.Board(p as never) as unknown as El;
    const result: ArcadeResult = { cleared: true, stars: 3, score: 500, detail: "" };
    (board.props.onResult as (r: ArcadeResult, w: 0 | 1) => void)(result, 1);
    expect(p.onResult).toHaveBeenCalledWith(result, undefined, 1);
  });
});

describe("the 3D board's entry fields, with BEACH_3D empty", () => {
  it("draws no 3D board, no Pause-sheet meter and no header change for any level or Free Play, solo or together", () => {
    expect(play.PauseExtra).toBe(BeachPauseExtra);
    for (const mode of ["solo", "together"] as const)
      for (const level of [...beachLevels, "endless" as const]) {
        const name = `${level === "endless" ? level : level.id} ${mode}`;
        expect(beach3DBoard(props(level, { family: family(mode, "gentle") }) as never), name).toBeNull();
        expect(BeachPauseExtra({ level }), name).toBeNull();
        expect(play.headerMode!(level, { width: 390, height: 844, players: mode === "solo" ? 1 : 2 }), name).toBeUndefined();
        expect(play.familyLearners!(level), name).toBe(false);
      }
  });

  it("falls back from the 3D entry to today's 2D BeachBoard, built by today's engine, for a World level and Free Play, solo and together", () => {
    for (const mode of ["solo", "together"] as const)
      for (const level of [beachLevel("w1-1"), beachLevel("w4-2"), "endless" as const]) {
        const name = `${level === "endless" ? level : level.id} ${mode}`;
        const p = props(level, { family: family(mode, "steady") });
        // The entry's 3D board is off, so the Board field draws the element after its fallback.
        expect(beach3DBoard(p as never), name).toBeNull();
        const board = play.Board(p as never) as unknown as El;
        expect(board.type, name).toBe(BeachBoard);
        expect(board.props.initial, name).toEqual(createBeach(level, 4321, false, mode, "steady"));
        expect(board.props.level, name).toBe(level);
        expect(board.props.active, name).toBe(true);
      }
  });

  it("starts the frame meter's tally again from the level map, which nothing 2D ever counts into", () => {
    tallyFrame(beachTally(), 16);
    expect(beachTally().frames).toBe(1);
    expect(play.onMap).toBe(resetBeachTally);
    play.onMap!();
    expect(beachTally().frames).toBe(0);
  });
});

describe("the router itself", () => {
  it("routes only the worlds a given switch names, like Crab Crossing's", () => {
    const some: ReadonlySet<WorldId | "endless"> = new Set<WorldId | "endless">(["w1", "endless"]);
    expect(playsBeach3D(beachLevel("w1-4"), some)).toBe(true);
    expect(playsBeach3D(beachLevel("w2-1"), some)).toBe(false);
    expect(playsBeach3D(beachLevel("learn-1"), some)).toBe(false);
    expect(playsBeach3D("endless", some)).toBe(true);
    expect(playsBeach3D("endless", new Set<WorldId | "endless">(["learn"]))).toBe(false);
  });
});

describe("the closet and hero words with BEACH_3D empty", () => {
  // These read the modules loaded at the top of the file with the empty switch, so they hold whatever order the tests run in.
  it("keep today's \"Dress Bibi\", even for the checkpoint's hero words, so no comma is ever left behind", () => {
    const game = arcadeGames.find((g) => g.id === "beach-ball")!;
    expect(game.hero).toBe("Bibi the beach ball");
    expect(closetTitle(game)).toBe("Dress Bibi");
    expect(closetTitle({ id: "beach-ball", hero: "Bibi, the beach-paddle opponent" })).toBe("Dress Bibi");
  });
});

describe("as it ships, loaded with the real switch (BB1.19)", () => {
  it("plays World 1 and Free Play in 3D, and Worlds 2 to 6 and Counting Coast exactly as today", async () => {
    vi.doUnmock("../src/arcade/games/beach-ball/play/choose");
    vi.resetModules();
    const choose = await import("../src/arcade/games/beach-ball/play/choose");
    expect([...choose.BEACH_3D]).toEqual(["w1", "endless"]);
    // Everything below comes from the same fresh load, so each part can be compared by identity.
    const shipped = (await import("../src/arcade/plays")).arcadePlays["beach-ball"];
    const entry = await import("../src/arcade/games/beach-ball/play/entry");
    const { BeachBoard: Board2D } = await import("../src/arcade/action/Playfield");
    const { Demo: Demo2D } = await import("../src/arcade/action/Teaching");
    const { closetTitle } = await import("../src/arcade/presentation");
    const { arcadeGames } = await import("../src/arcade/registry");
    const teach = (level: unknown, learning: boolean, together: boolean) =>
      (shipped.Teach as (p: object) => El)({ learning, together, goal: "Goal", onTone: () => {}, outfit: "sunhat", active: true, level });
    const seen = { three: [] as string[], two: 0 };
    for (const level of [...shipped.levels, "endless" as const]) {
      const id = level === "endless" ? level : level.id, learning = level !== "endless" && level.world === "learn";
      for (const mode of ["solo", "together"] as const) {
        const board = shipped.Board(props(level, { family: family(mode, "gentle") }) as never) as unknown as El;
        const lesson = teach(level, learning, mode === "together");
        const extra = (shipped.PauseExtra as unknown as (p: object) => El | null)({ level });
        const name = `${id} ${mode}`;
        if (level === "endless" || level.world === "w1") {
          if (mode === "solo") seen.three.push(id);
          expect((board.props.children as El).type, name).toBe(level === "endless" && mode === "solo" ? entry.BeachFreePlayLazy : entry.BeachBoard3DLazy);
          expect((lesson.props.children as El).type, name).toBe(entry.BeachLessonLazy);
          expect(extra, name).not.toBeNull();
          expect(shipped.familyLearners!(level), name).toBe(true);
          expect(shipped.headerMode!(level, { width: 390, height: 844, players: mode === "solo" ? 1 : 2 }), name).toBe(mode === "solo" ? "controls" : "hidden");
          expect(shipped.speech(false, mode === "together", level), name).toBe(mode === "solo" ? "arcade-beach-intro-3d" : "arcade-beach-together-3d");
        } else {
          if (mode === "solo") seen.two++;
          expect(board.type, name).toBe(Board2D);
          expect(board.props.initial, name).toEqual(createBeach(beachLevel(level.id), 4321, false, mode, "gentle"));
          expect(lesson.type, name).toBe(Demo2D);
          expect(extra, name).toBeNull();
          expect(shipped.familyLearners!(level), name).toBe(false);
          expect(shipped.headerMode!(level, { width: 390, height: 844, players: mode === "solo" ? 1 : 2 }), name).toBeUndefined();
          expect(shipped.speech(learning, mode === "together", level), name)
            .toBe(mode === "together" ? "arcade-beach-together" : learning ? "arcade-beach-count" : "arcade-beach-intro");
        }
      }
    }
    expect(seen).toEqual({ three: ["w1-1", "w1-2", "w1-3", "w1-4", "w1-5", "w1-6", "w1-7", "w1-8", "endless"], two: 48 });
    for (const world of [...worldIds, "endless" as const]) expect(shipped.heroWithIslander!(world), world).toBe(world === "w1" || world === "endless");
    const game = arcadeGames.find((g) => g.id === "beach-ball")!;
    expect(game.hero).toBe("Bibi, the beach-paddle opponent");
    expect(closetTitle(game)).toBe("Paddles");
  });
});
