/**
 * BB1.16 (issue #284): Beach Ball's goal, "Show me" and Helper words, its closet title and its hero text, in three
 * states of its 3D switch: empty, World 1 with Free Play, and all eight entries. World 1 and Free Play have their own
 * words while they play in 3D (BB1.23, issue #291, has the final ones), and with the switch empty every word is today's. Today's words are written
 * out here, never read back from the code.
 *
 * BB1.20 (issue #288): Worlds 2 to 6 have their own words while they play in 3D, also written out here, and the
 * level map's note under each. The 48 levels, their names, their point targets and the world names stay as they were.
 *
 * BB1.21 (issue #289): Counting Coast has its own goal, "Show me" and Helper words while "learn" plays in 3D, also
 * written out here, and still records no practice credit.
 */
import { createHash } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { arcadePlays } from "../src/arcade/plays";
import { closetCopy, closetTitle } from "../src/arcade/presentation";
import { arcadeGames, beachWorlds } from "../src/arcade/registry";
import { beachLevels } from "../src/arcade/games/beach-ball/engine";
import { BEACH_COUNT_HELPER, BEACH_FREE_PLAY_HELPER, BEACH_GOAL, BEACH_GOAL_TOGETHER, BEACH_HELPER, BEACH_HELPER_LATER, BEACH_HELPER_TWO_BALLS, BEACH_TEACHING, BEACH_TEACHING_TOGETHER, BEACH_FREE_PLAY_TEACHING_TOGETHER, beachFreePlayHelper, beachGoal, beachHelper, beachTeaching, beachWorldNote } from "../src/arcade/games/beach-ball/play/cardWords";
import { BEACH_3D } from "../src/arcade/games/beach-ball/play/choose";
import { allLevelIds, worldIds, type ArcadeLevel, type WorldId } from "../src/arcade/types";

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

type Mode = WorldId | "endless";
const ALL: readonly Mode[] = [...worldIds, "endless"];
const STATES: readonly (readonly [string, readonly Mode[]])[] = [["empty", []], ["World 1 and Free Play", ["w1", "endless"]], ["all eight entries", ALL]];
const served = BEACH_3D as Set<Mode>, shipped = [...served];
const play = arcadePlays["beach-ball"];
const beach = arcadeGames.find(g => g.id === "beach-ball")!;
const levels: readonly (ArcadeLevel | "endless")[] = [...beachLevels, "endless"];
const modeOf = (level: ArcadeLevel | "endless"): Mode => (level === "endless" ? level : level.world);

const TODAY_SOLO = "You are ● at the bottom. Drag in your half to return the ball. Hit with the paddle’s edge to angle the ball.";
const TODAY_TOGETHER = "Player 1 is ● at the bottom. Player 2 is ◆ at the top. Drag in your own half. First to the star goal wins!";
const TODAY_HELPER = "A bigger paddle and a slower ball. Same stars.";
/** Worlds 2 to 6 in 3D: the goal line alone and together, the sentence that opens "Show me", Helper's line and the map's note. */
const LATER: Partial<Record<Mode, { goal: readonly [string, string]; twist: string; helper: string; note: string }>> = {
  w2: {
    goal: ["The breeze bends the ball. Send it past Bibi!", "The breeze bends the ball. Rally from opposite ends!"],
    twist: "A sea breeze pushes the ball sideways, and the ball bounces off the float ring where the turtle naps.",
    helper: BEACH_HELPER_LATER, note: "A sea breeze blows, and a float ring circles the napping turtle.",
  },
  w3: {
    goal: ["Watch two balls at once. Send both balls past Bibi!", "Watch two balls at once. Rally from opposite ends!"],
    twist: "Two balls are in play at once. Watch the one that will reach you first.",
    helper: BEACH_HELPER_TWO_BALLS, note: "Two balls at once. Keep your eye on both!",
  },
  w4: {
    goal: ["Hit with the edge to curve your shots. Send both balls past Bibi!", "Hit with the edge to curve your shots. Rally from opposite ends!"],
    twist: "Hit with your paddle’s edge, or slide fast as you hit, and the ball spins so its path curves.",
    helper: BEACH_HELPER_TWO_BALLS, note: "Edge hits and fast slides make the balls curve.",
  },
  w5: {
    goal: ["The wind keeps turning around. Send both balls past Bibi!", "The wind keeps turning around. Rally from opposite ends!"],
    twist: "The wind blows both balls the same way, then turns around.",
    helper: BEACH_HELPER_TWO_BALLS, note: "Gusts push both balls one way, then the other.",
  },
  w6: {
    goal: ["The float ring moves with the tide. Send both balls past Bibi!", "The float ring moves with the tide. Rally from opposite ends!"],
    twist: "The float ring glides from side to side with the tide. Send your shots through the wider gap.",
    helper: BEACH_HELPER_TWO_BALLS, note: "The float ring glides with the tide. Both balls bounce off it!",
  },
};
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

// Every test here starts from an empty switch and turns on only the modes it names, so each one passes on its own.
// The shipped worlds go back once the file is done.
beforeEach(() => served.clear());
afterAll(() => { served.clear(); for (const m of shipped) served.add(m); });

// The app ships World 1 and Free Play on for the family checkpoint (BB1.19), as the set read when this file loaded shows.
it("ships with World 1 and Free Play on for the checkpoint", () => expect(shipped).toEqual(["w1", "endless"]));

describe.each(STATES)("with the switch holding %s", (_, modes) => {
  beforeEach(() => { served.clear(); for (const m of modes) served.add(m); });

  it("gives every level its 3D words where it holds that level, and every other level today's", () => {
    let own = 0;
    for (const level of levels) for (const together of [false, true]) {
      const mode = modeOf(level), where = `${level === "endless" ? level : level.id} ${together ? "together" : "alone"}`;
      const in3D = modes.includes(mode), later = LATER[mode], count = countOf(level), seat = together ? 1 : 0;
      if (in3D) own++;
      const plain = together ? (mode === "endless" ? BEACH_FREE_PLAY_TEACHING_TOGETHER : BEACH_TEACHING_TOGETHER) : BEACH_TEACHING, opens = count?.opens ?? later?.twist;
      expect(play.goal!(level, together), where).toBe(!in3D ? `goal false ${mode === "learn"} ${together}` : (count ?? later)?.goal[seat] ?? (together ? BEACH_GOAL_TOGETHER : BEACH_GOAL));
      expect(play.teachingDetail!(mode === "learn", together, level), where).toBe(!in3D ? (together ? TODAY_TOGETHER : TODAY_SOLO) : opens ? `${opens} ${plain}` : plain);
      expect(helperOnScreen(level), where).toBe(in3D ? (level === "endless" ? BEACH_FREE_PLAY_HELPER : count ? BEACH_COUNT_HELPER : later?.helper ?? BEACH_HELPER) : level === "endless" ? "the screen's own line" : TODAY_HELPER);
    }
    // Alone and together: World 1's eight levels and Free Play, then all 56 levels and Free Play.
    expect(own).toBe(modes.length === 0 ? 0 : modes.length === 2 ? 18 : 114);
  });

  it("puts each later world's own note under its name on the level map only while it plays in 3D", () => {
    for (const world of worldIds) expect(play.worldNote!(world), world).toBe(modes.includes(world) ? LATER[world]?.note : undefined);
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
  it("say World 1's and Free Play's final words, with the Islander on the sand, the flick and the two-player Pause", () => {
    expect([BEACH_GOAL, BEACH_GOAL_TOGETHER]).toEqual(["Slide your Islander’s paddle. Flick to angle the ball past Bibi!", "Slide your Islander’s paddle. Flick to angle the ball to the other end!"]);
    expect(BEACH_HELPER).toBe("Your Islander holds a bigger paddle, the ball is slower and Bibi is easier to beat. Same stars.");
    // Free Play gives no level stars, so its Helper line never promises them.
    expect(BEACH_FREE_PLAY_HELPER).toBe("Your Islander holds a bigger paddle, the ball is slower and Bibi is easier to beat. No level stars in free play.");
    expect(BEACH_TEACHING).toBe("You are ● at the bottom. Your Islander stands on the sand and holds your paddle. Drag to slide it in front of the ball. Flick sideways as you hit, and the ball flies off faster and at an angle. Hold still to send it back softly.");
    const together = "Player 1 is ● at the bottom. Player 2 is ◆ at the top. Your Islanders stand on the sand, one at each end. Drag in your own half. Flick sideways as you hit, and the ball flies off faster and at an angle. Held upright, Pause is on the right edge, halfway between you.";
    expect(BEACH_TEACHING_TOGETHER).toBe(`${together} First to the star goal wins!`);
    // Two-player Free Play has no star goal, so it names the points it is played to.
    expect(BEACH_FREE_PLAY_TEACHING_TOGETHER).toBe(`${together} First to 7 points wins!`);
  });

  it("keep the Helper lines of Worlds 2 to 6 as they were", () => {
    expect([BEACH_HELPER_LATER, BEACH_HELPER_TWO_BALLS]).toEqual(["A bigger paddle, a slower ball and an easier Bibi. Same stars.", "A bigger paddle, slower balls and an easier Bibi. Same stars."]);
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
    expect(beachTeaching("endless", true, onlyFree)).toBe(BEACH_FREE_PLAY_TEACHING_TOGETHER);
    expect(beachTeaching(w1, true, onlyFree)).toBeUndefined();
    expect(beachTeaching(w2, false, new Set<Mode>(["w2"]))).toBe(`${LATER.w2!.twist} ${BEACH_TEACHING}`);
    expect(beachTeaching(w2, false, onlyW1)).toBeUndefined();
    expect([beachWorldNote("w2", onlyW1), beachWorldNote("w2", new Set<Mode>(["w2"])), beachWorldNote("w2")]).toEqual([undefined, LATER.w2!.note, undefined]);
    expect([beachFreePlayHelper(onlyW1), beachFreePlayHelper(onlyFree), beachFreePlayHelper()]).toEqual([undefined, true, undefined]);
    expect(beachHelper("today")).toBe("today");
    expect((beachHelper("today", onlyW1) as (learning: boolean, level?: ArcadeLevel) => string)(false, w2)).toBe("today");
  });
});

describe("what the new words leave alone", () => {
  it("keeps all 48 arcade levels' ids, names and star goals, and the world names and details, exactly as they were", () => {
    const arcade = beachLevels.filter(l => l.world !== "learn");
    expect(arcade.map(l => l.id)).toEqual(allLevelIds.filter(id => !id.startsWith("learn-")));
    const print = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 16);
    expect(print(arcade.map(l => [l.id, l.name, l.goals]))).toBe("c5e99fd770ac11e7");
    expect(print(beachWorlds.map(w => [w.id, w.name, w.detail, w.stars]))).toBe("a1f2230ec72c4fc3");
  });

  it("says every new line in full sentences that end", () => {
    for (const words of Object.values(LATER)) for (const line of [...words.goal, words.twist, words.helper, words.note]) expect(line).toMatch(/^[A-Z].*[.!]$/);
  });
});
