/**
 * BB1.25 (issue #293): Beach Ball has one path. Every world, Counting Coast and Free Play, solo and together,
 * play the 3D beach, with the 3D lesson, Pause tools, header, saved learners as Player 2 and the intros
 * recorded for the Islander on the sand. The off switch and its test (BB1.01) were retired with the 2D game.
 */
import { describe, expect, it, vi } from "vitest";
import { arcadePlays } from "../src/arcade/plays";
import { closetTitle } from "../src/arcade/presentation";
import { arcadeGames } from "../src/arcade/registry";
import * as entry from "../src/arcade/games/beach-ball/play/entry";
import { beachLevel, beachLevels } from "../src/arcade/games/beach-ball/play/levels";
import { beachTally, tallyFrame } from "../src/arcade/games/beach-ball/play/meter";
import { allLevelIds, worldIds } from "../src/arcade/types";

vi.mock("../src/arcade/games/canoe-cargo/play/Backdrop", () => ({ CargoScene: () => null }));
vi.mock("react-native", () => ({ View: () => null }));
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
vi.mock("../src/arcade/action/Art", () => ({ Scene: function Scene() { return null; } }));

type El = { type: unknown; props: Record<string, unknown> };
const play = arcadePlays["beach-ball"];
const family = (mode: "solo" | "together", strength: "gentle" | "steady" | "zippy") => ({ mode, strength, names: ["Player 1", "Player 2"] });
const props = (level: unknown, over: Record<string, unknown> = {}) => ({
  level, seed: 4321, helper: false, active: true, outfit: "sunhat", onResult: vi.fn(), onEnd: vi.fn(), onTone: () => {}, onSay: () => false, debug: false,
  width: 390, height: 700, overlayTop: 0, family: family("solo", "gentle"), scores: [], ...over,
});

describe("Beach Ball's one path", () => {
  it("plays every world, Counting Coast and Free Play in 3D, solo and together, with the 3D lesson, Pause tools, header, family and intros", () => {
    expect(play.levels).toBe(beachLevels);
    expect(play.levels.map((l) => l.id)).toEqual(allLevelIds);
    const teach = (level: unknown, learning: boolean, together: boolean) =>
      (play.Teach as (p: object) => El)({ learning, together, goal: "Goal", onTone: () => {}, outfit: "sunhat", active: true, level });
    const seen: string[] = [];
    for (const level of [...play.levels, "endless" as const]) {
      const id = level === "endless" ? level : level.id, learning = level !== "endless" && level.world === "learn";
      for (const mode of ["solo", "together"] as const) {
        const board = play.Board(props(level, { family: family(mode, "gentle") }) as never) as unknown as El;
        const lesson = teach(level, learning, mode === "together");
        const extra = (play.PauseExtra as unknown as (p: object) => El | null)({ level });
        const name = `${id} ${mode}`;
        if (mode === "solo") seen.push(id);
        expect((board.props.children as El).type, name).toBe(level === "endless" && mode === "solo" ? entry.BeachFreePlayLazy : entry.BeachBoard3DLazy);
        expect((lesson.props.children as El).type, name).toBe(entry.BeachLessonLazy);
        expect(extra, name).not.toBeNull();
        expect(play.familyLearners!(level), name).toBe(true);
        expect(play.headerMode!(level, { width: 390, height: 844, players: mode === "solo" ? 1 : 2 }), name).toBe(mode === "solo" ? "controls" : "hidden");
        expect(play.speech(learning, mode === "together", level), name)
          .toBe(mode === "together" ? "arcade-beach-together-3d" : learning ? "arcade-beach-count-3d" : "arcade-beach-intro-3d");
      }
    }
    expect(seen).toEqual([...allLevelIds, "endless"]);
    expect(seen).toHaveLength(57);
    // With no level named, the sheet still shows the 3D lesson.
    expect((teach(undefined, false, false).props.children as El).type).toBe(entry.BeachLessonLazy);
    for (const world of [...worldIds, "endless" as const]) expect(play.heroWithIslander!(world), world).toBe(true);
    // Counting Coast still never records practice credit.
    for (let k = 1; k <= 8; k++) expect(play.learningSkill(beachLevel(`learn-${k}` as "learn-1")), `learn-${k}`).toBeNull();
    const game = arcadeGames.find((g) => g.id === "beach-ball")!;
    expect(game.hero).toBe("Bibi, the beach-paddle opponent");
    expect(closetTitle(game)).toBe("Paddles");
  });

  it("shows Back and Pause for one player on a phone or iPad held upright, and no header otherwise", () => {
    for (const level of [...play.levels, "endless" as const]) for (const players of [1, 2] as const) {
      const header = [[390, 844], [844, 390], [820, 1180]].map(([width, height]) => play.headerMode!(level, { width, height, players }));
      expect(header, `${level === "endless" ? level : level.id} ${players}`).toEqual(players === 1 ? ["controls", "hidden", "controls"] : ["hidden", "hidden", "hidden"]);
    }
  });

  it("starts the frame meter's tally again from the level map", () => {
    tallyFrame(beachTally(), 16);
    expect(beachTally().frames).toBe(1);
    expect(play.onMap).toBe(entry.resetBeachTally);
    play.onMap!();
    expect(beachTally().frames).toBe(0);
  });
});
