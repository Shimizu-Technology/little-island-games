/**
 * BB1.01 (issue #269): Beach Ball's off switch (spec-beach-ball: "Off switch and shared-branch
 * rules"; Testing Decisions item 15, Stage 1). With BEACH_3D empty, as it ships, every world,
 * Counting Coast and Free Play play today's exact 2D Beach Ball: today's levels, goals, words,
 * scene, lesson and board, built by today's engine. This test runs on every PR until the phase's
 * last ticket deletes the old 2D code.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { BEACH_3D, playsBeach3D } from "../src/arcade/games/beach-ball/play/choose";
import { beachLevel, beachLevels, createBeach } from "../src/arcade/games/beach-ball/engine";
import { BeachBoard } from "../src/arcade/action/Playfield";
import { Scene } from "../src/arcade/action/Art";
import { Demo } from "../src/arcade/action/Teaching";
import { arcadePlays } from "../src/arcade/plays";
import { beach3DBoard, BeachPauseExtra, resetBeachTally } from "../src/arcade/games/beach-ball/play/entry";
import { beachTally, tallyFrame } from "../src/arcade/games/beach-ball/play/meter";
import { allLevelIds, worldIds, type ArcadeResult, type WorldId } from "../src/arcade/types";

vi.mock("react-native", () => ({ View: () => null }));
vi.mock("../src/arcade/games/reef-builder/View", () => ({ ReefBoard: () => null }));
vi.mock("../src/arcade/games/shell-song/View", () => ({ SongBoard: () => null }));
vi.mock("../src/arcade/games/canoe-cargo/Art", () => ({ CargoScene: () => null }));
vi.mock("../src/arcade/games/canoe-cargo/View", () => ({ CargoBoard: () => null }));
vi.mock("../src/arcade/games/scrolling/Art", () => ({ Scenery: () => null }));
vi.mock("../src/arcade/games/scrolling/Teaching", () => ({ Rehearsal: () => null }));
vi.mock("../src/arcade/games/scrolling/Board", () => ({ ScrollBoard: () => null }));
vi.mock("../src/arcade/games/rail-parade/View", () => ({ RailBoard: () => null }));
vi.mock("../src/arcade/games/rail-parade/play/Board", () => ({ ParadeBoard: () => null }));
vi.mock("../src/arcade/games/rail-parade/play/PauseMeter", () => ({ RailPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/Board", () => ({ CrossingBoard: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseExtra", () => ({ CrossingPauseExtra: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/ShowMe", () => ({ CrossingLesson: () => null }));
vi.mock("../src/arcade/games/grid/Art", () => ({ GridBackdrop: () => null }));
vi.mock("../src/arcade/games/grid/Teaching", () => ({ GridTeaching: () => null }));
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

describe("with BEACH_3D empty, as it ships", () => {
  it("has no world switched on", () => {
    expect([...BEACH_3D]).toEqual([]);
    const src = readFileSync("src/arcade/games/beach-ball/play/choose.ts", "utf8");
    expect(src).toMatch(/BEACH_3D: ReadonlySet<WorldId \| "endless"> = new Set<WorldId \| "endless">\(\);/);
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
