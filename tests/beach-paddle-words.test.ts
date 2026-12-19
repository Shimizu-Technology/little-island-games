/**
 * BB1.16 (issue #284): Beach Ball's goal, "Show me" and Helper words, its closet title and its hero text, in three
 * states of its 3D switch: empty, World 1 with Free Play, and all eight entries. World 1 and Free Play have their own
 * interim words while they play in 3D. Worlds 2 to 6 keep today's words in every state, and with
 * the switch empty every word is today's. Today's words are written out here, never read back from the code.
 *
 * BB1.21 (issue #289): Counting Coast has its own goal, "Show me" and Helper words while "learn" plays in 3D, also
 * written out here, and still records no practice credit.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { arcadePlays } from "../src/arcade/plays";
import { closetCopy, closetTitle } from "../src/arcade/presentation";
import { arcadeGames } from "../src/arcade/registry";
import { beachLevels } from "../src/arcade/games/beach-ball/engine";
import { BEACH_COUNT_HELPER, BEACH_FREE_PLAY_HELPER, BEACH_GOAL, BEACH_GOAL_TOGETHER, BEACH_HELPER, BEACH_TEACHING, BEACH_TEACHING_TOGETHER, beachFreePlayHelper, beachGoal, beachHelper, beachTeaching } from "../src/arcade/games/beach-ball/play/cardWords";
import { BEACH_3D } from "../src/arcade/games/beach-ball/play/choose";
import { worldIds, type ArcadeLevel, type WorldId } from "../src/arcade/types";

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

type Mode = WorldId | "endless";
const ALL: readonly Mode[] = [...worldIds, "endless"];
const STATES: readonly (readonly [string, readonly Mode[]])[] = [["empty", []], ["World 1 and Free Play", ["w1", "endless"]], ["all eight entries", ALL]];
const served = BEACH_3D as Set<Mode>;
const play = arcadePlays["beach-ball"];
const beach = arcadeGames.find(g => g.id === "beach-ball")!;
const levels: readonly (ArcadeLevel | "endless")[] = [...beachLevels, "endless"];
const modeOf = (level: ArcadeLevel | "endless"): Mode => (level === "endless" ? level : level.world);

const TODAY_SOLO = "You are ● at the bottom. Drag in your half to return the ball. Hit with the paddle’s edge to angle the ball.";
const TODAY_TOGETHER = "Player 1 is ● at the bottom. Player 2 is ◆ at the top. Drag in your own half. First to the star goal wins!";
const TODAY_HELPER = "A bigger paddle and a slower ball. Same stars.";
/** Counting Coast in 3D, by its count: the goal line alone and together, and the sentences that open "Show me". */
const COUNT = {
  twos: {
    goal: ["Send the ball past Bibi. Count each splash by twos, up to 10!", "Rally from opposite ends. Count each splash by twos, up to 10!"],
    opens: "Every splash is worth 2 points. Count along by twos, with no clock to beat.",
  },
  fives: {
    goal: ["Send the ball past Bibi. Count each splash by fives, up to 25!", "Rally from opposite ends. Count each splash by fives, up to 25!"],
    opens: "Every splash is worth 5 points. Count along by fives, with no clock to beat.",
  },
};
const countOf = (level: ArcadeLevel | "endless") => (level === "endless" || level.world !== "learn" ? undefined : level.index <= 4 ? COUNT.twos : COUNT.fives);
/** The Helper words the shared screen shows for a level, worked out as ArcadeScreen.tsx does. */
function helperOnScreen(level: ArcadeLevel | "endless") {
  const own = play.helperDetail!;
  if (level === "endless" && !(play.helperDetailInFreePlay && typeof own === "function")) return "the screen's own line";
  return typeof own === "function" ? own(modeOf(level) === "learn", level) : own;
}

afterEach(() => served.clear());

it("ships with the switch empty", () => expect([...BEACH_3D]).toEqual([]));

describe.each(STATES)("with the switch holding %s", (_, modes) => {
  beforeEach(() => { served.clear(); for (const m of modes) served.add(m); });

  it("gives World 1, Counting Coast and Free Play their 3D words where it holds them, and every other level today's", () => {
    let own = 0;
    for (const level of levels) for (const together of [false, true]) {
      const mode = modeOf(level), where = `${level === "endless" ? level : level.id} ${together ? "together" : "alone"}`;
      const in3D = modes.includes(mode) && (mode === "w1" || mode === "learn" || mode === "endless"), count = countOf(level), plain = together ? BEACH_TEACHING_TOGETHER : BEACH_TEACHING;
      if (in3D) own++;
      expect(play.goal!(level, together), where).toBe(in3D ? (count ? count.goal[together ? 1 : 0] : together ? BEACH_GOAL_TOGETHER : BEACH_GOAL) : `goal false ${mode === "learn"} ${together}`);
      expect(play.teachingDetail!(mode === "learn", together, level), where).toBe(in3D ? (count ? `${count.opens} ${plain}` : plain) : together ? TODAY_TOGETHER : TODAY_SOLO);
      expect(helperOnScreen(level), where).toBe(in3D ? (level === "endless" ? BEACH_FREE_PLAY_HELPER : count ? BEACH_COUNT_HELPER : BEACH_HELPER) : level === "endless" ? "the screen's own line" : TODAY_HELPER);
    }
    // Alone and together: eight World 1 levels and Free Play, and Counting Coast's eight as well with everything on.
    expect(own).toBe(modes.length === 0 ? 0 : modes.length === 2 ? 18 : 34);
  });

  it("records no practice credit for any Counting Coast level", () => {
    for (const level of beachLevels.filter(l => l.world === "learn")) expect(play.learningSkill(level), level.id).toBeNull();
  });

  it("gives today's words when the screen has no level yet", () => {
    for (const learning of [false, true]) {
      expect(play.teachingDetail!(learning, false)).toBe(TODAY_SOLO);
      expect(play.teachingDetail!(learning, true)).toBe(TODAY_TOGETHER);
      expect(typeof play.helperDetail === "function" ? play.helperDetail(learning) : play.helperDetail).toBe(TODAY_HELPER);
    }
  });

  it("titles the closet, and names Bibi's part in the registry", () => {
    const on = modes.length > 0;
    expect(closetTitle(beach)).toBe(on ? "Paddles" : "Dress Bibi");
    expect(closetCopy(beach).verb).toBe(on ? "use" : "wear");
    expect(beach.hero).toBe(on ? "Bibi, the beach-paddle opponent" : "Bibi the beach ball");
  });

  it("keeps the closet's title whatever the registry calls the hero", () => {
    const today = closetCopy(beach);
    for (const hero of ["Bibi the beach ball", "Bibi, the beach-paddle opponent", "Someone else"]) {
      const words = closetCopy({ id: "beach-ball", hero });
      expect(words.title, hero).toBe(modes.length ? "Paddles" : "Dress Bibi");
      expect(words.name("sunhat"), hero).toBe(modes.length ? "Sun-hat paddle" : today.name("sunhat"));
    }
  });
});

describe("the words themselves", () => {
  it("say what the spec asks for", () => {
    expect(BEACH_HELPER).toBe("A bigger paddle, a slower ball and an easier Bibi. Same stars.");
    // Free Play gives no level stars, so its Helper line never promises them.
    expect(BEACH_FREE_PLAY_HELPER).toBe("A bigger paddle, a slower ball and an easier Bibi. No level stars in free play.");
    for (const text of [BEACH_TEACHING, BEACH_TEACHING_TOGETHER]) {
      expect(text).toMatch(/Islanders? stands? on the sand/);
      expect(text).toMatch(/Keep sliding as you hit to bend the ball and speed it up/);
    }
    expect(BEACH_TEACHING).toMatch(/hold still to send it back softly/);
    expect(BEACH_TEACHING_TOGETHER).toMatch(/Held upright, Pause is on the right edge/);
    expect(BEACH_TEACHING).not.toMatch(/Pause/);
  });

  it("say Counting Coast's in full sentences, and keep its Helper line true to the stars", () => {
    expect(BEACH_COUNT_HELPER).toBe("A bigger paddle, a slower ball and an easier Bibi. Same counting and same stars.");
    for (const line of [BEACH_COUNT_HELPER, ...Object.values(COUNT).flatMap(c => [...c.goal, c.opens])]) expect(line).toMatch(/^[A-Z].*[.!]$/);
    const l1 = beachLevels.find(l => l.id === "learn-1")!, only = new Set<Mode>(["learn"]);
    expect([beachGoal(l1, false, only), beachGoal(l1, false), beachGoal(l1, false, new Set<Mode>(["w1", "endless"]))]).toEqual([COUNT.twos.goal[0], undefined, undefined]);
    expect((beachHelper("today", only) as (learning: boolean, level?: ArcadeLevel) => string)(true, l1)).toBe(BEACH_COUNT_HELPER);
  });

  it("follow a set handed to them, one world at a time, without reading the shipped one", () => {
    const w1 = beachLevels.find(l => l.id === "w1-1")!, w2 = beachLevels.find(l => l.id === "w2-1")!;
    const onlyW1 = new Set<Mode>(["w1"]), onlyFree = new Set<Mode>(["endless"]);
    expect(beachGoal(w1, false, onlyW1)).toBe(BEACH_GOAL);
    expect(beachGoal("endless", false, onlyW1)).toBeUndefined();
    expect(beachTeaching("endless", true, onlyFree)).toBe(BEACH_TEACHING_TOGETHER);
    expect(beachTeaching(w1, true, onlyFree)).toBeUndefined();
    expect(beachTeaching(w2, false, new Set<Mode>(ALL))).toBeUndefined();
    expect([beachFreePlayHelper(onlyW1), beachFreePlayHelper(onlyFree), beachFreePlayHelper()]).toEqual([undefined, true, undefined]);
    expect(beachHelper("today")).toBe("today");
    expect((beachHelper("today", onlyW1) as (learning: boolean, level?: ArcadeLevel) => string)(false, w2)).toBe("today");
  });
});
