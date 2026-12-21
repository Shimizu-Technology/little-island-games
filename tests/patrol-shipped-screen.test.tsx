/**
 * PP1.16 (issue #240): Palm Patrol on the real arcade screen and the real store with the switch as it ships. Nothing
 * here touches the switch: a level from each later world, and Number Grove, is picked on the map, shown, played,
 * paused and finished. The round gets the 3D board under the slim bar, "Show me" its 3D words and spoken intro, the
 * Pause sheet its meter, and the result card the launcher. Number Grove's round also records its learning: on its own
 * as independent, with Help or Helper as helped, in a save the previous version's rules accept.
 *
 * The boards are stand-ins: Number Grove's hands back results from the real rules, and Worlds 2 to 6 a written one.
 * Everything from `onResult` on is real.
 */
import React, { createContext } from "react";
import { View } from "react-native";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as previous from "./fixtures/crossing-saves/previous-rules.mjs";
import { ARCADE_CONTROLS_BAR, ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadeGames } from "../src/arcade/registry";
import { emptyArcade, emptyArcadeLearner, emptyGameProgress, openedOutfits, openedWorlds, type GameProgress } from "../src/arcade/progress";
import type { LevelId } from "../src/arcade/types";
import { palmLevels } from "../src/arcade/games/palm-patrol/engine";
import { groveLevel, groveResult, type GroveState } from "../src/arcade/games/palm-patrol/patrol/numberGrove";
import { playGrove } from "../src/arcade/games/palm-patrol/patrol/numberGroveBot";
import { patrolLevel } from "../src/arcade/games/palm-patrol/patrol/levels";
import { groveProvedPool, groveTerminal, GROVE_GOAL } from "../src/arcade/games/palm-patrol/play/numberGrove";
import { GROVE_SPEECH, GROVE_TEACHING, PATROL_GOAL, PATROL_SPEECH, PATROL_TEACHING } from "../src/arcade/games/palm-patrol/play/words";
import { addLearner, selectLearner } from "../src/learn/learners";
import { StoreProvider } from "../src/state/Store";
import { emptySave, parseSave } from "../src/state/validation";

const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const fonts = vi.hoisted(() => ({ loaded: false }));
const db = vi.hoisted(() => ({ raw: null as string | null }));
const heard = vi.hoisted(() => ({ said: [] as string[] }));

vi.mock("../src/state/storage", () => ({
  storage: {
    get: async () => db.raw,
    set: async (raw: string) => { db.raw = raw; },
    preserve: async () => {},
  },
}));
vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => fonts.loaded }));
vi.mock("react-native", () => {
  class Value { constructor(public value: number) {} setValue(v: number) { this.value = v; } }
  return {
    View: "View",
    Image: "Image",
    Text: "Text",
    TextInput: "TextInput",
    ScrollView: "ScrollView",
    Switch: "Switch",
    Pressable: "Pressable",
    Modal: "Modal",
    KeyboardAvoidingView: "KeyboardAvoidingView",
    Keyboard: { dismiss: () => {} },
    BackHandler: { addEventListener: () => ({ remove: () => {} }) },
    AccessibilityInfo: { sendAccessibilityEvent: () => {} },
    StyleSheet: {
      create: (s: object) => s,
      absoluteFill: {},
      flatten: (s: unknown) => Array.isArray(s) ? Object.assign({}, ...s.flat(9).filter(Boolean)) : s,
    },
    PanResponder: { create: () => ({ panHandlers: {} }) },
    Platform: { OS: "ios", select: (o: Record<string, unknown>) => o.ios },
    Animated: {
      createAnimatedComponent: (c: unknown) => c,
      View: "AnimatedView",
      Value,
      timing: () => ({ start: (cb?: (r: { finished: boolean }) => void) => cb?.({ finished: true }) }),
      spring: () => ({ start: () => {} }),
    },
    useWindowDimensions: () => viewport,
    AppState: { addEventListener: () => ({ remove() {} }) },
  };
});
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("react-native-svg", () => ({
  default: "Svg",
  Circle: "Circle",
  Defs: "Defs",
  Ellipse: "Ellipse",
  G: "G",
  LinearGradient: "LinearGradient",
  Path: "Path",
  Rect: "Rect",
  Stop: "Stop",
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: "AnimatedView" },
  useSharedValue: (v: unknown) => ({ value: v }),
  useAnimatedStyle: () => ({}),
  cancelAnimation: () => {},
  Easing: { inOut: () => {}, out: () => {}, sin: {}, quad: {} },
  withDelay: () => 0,
  withRepeat: () => 0,
  withSequence: () => 0,
  withSpring: () => 0,
  withTiming: () => 0,
}));
vi.mock("expo-router", () => { const navigation = { setOptions() {} }; return { router: { replace: vi.fn(), push: vi.fn() }, useNavigation: () => navigation }; });
vi.mock("../src/components/Audio", () => ({ AudioPreferences: createContext({}) }));
vi.mock("../src/components/motion", () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => true }));
vi.mock("../src/components/Settings", () => ({ Settings: () => null }));
vi.mock("../src/components/SaveStatus", () => ({ SaveStatus: () => null }));
vi.mock("../src/islander/Companion", () => ({ Companion: "Companion" }));
vi.mock("../src/personalization/LearnerChip", () => ({ LearnerChip: () => null }));
vi.mock("../src/badges/ResultCard", () => ({ BadgeResultCard: () => null }));
vi.mock("../src/arcade/PlayScene", () => ({ PlayScene: "PlayScene" }));
vi.mock("../src/arcade/PlayTeaching", () => ({
  PlayTeaching: ({ onPlay, onHear, detail }: { onPlay: () => void; onHear: () => void; detail: string }) => <View testID="teach-play" accessibilityHint={detail} onTouchEnd={onPlay} onTouchStart={onHear} />,
}));
vi.mock("../src/arcade/Teaching", () => ({
  Teaching: ({ onPlay }: { onPlay: () => void }) => <View testID="teach-play" onTouchEnd={onPlay} />,
}));
vi.mock("../src/arcade/TreasureArt", () => ({ ChestArt: () => null }));
vi.mock("../src/arcade/audio", () => ({ useArcadeAudio: () => ({ say: (key: string) => { heard.said.push(key); }, tone() {} }) }));
vi.mock("../src/arcade/breakClock", () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
vi.mock("../src/arcade/loop", () => ({ useArcadeForeground: () => true }));
vi.mock("../src/arcade/games/fruit-bat-flight/Art", () => ({ ShellMedal: () => null }));
vi.mock("../src/islander/rig/Islander", () => ({ Islander: "Islander", IslanderDesk: "IslanderDesk" }));
// The app's own list of games and Rail Parade's own entry; only the boards and moving scenery are stand-ins.
vi.mock("../src/arcade/games/palm-patrol/play/Board", () => ({ PatrolBoard: (props: Record<string, unknown>) => React.createElement("mock-patrol", props) }));
vi.mock("../src/arcade/games/palm-patrol/play/GroveBoard", () => ({ NumberGroveBoard: (props: Record<string, unknown>) => React.createElement("mock-grove", props) }));
vi.mock("../src/arcade/games/palm-patrol/play/PauseMeter", () => ({ PalmPauseMeter: (props: Record<string, unknown>) => React.createElement("mock-meter", props) }));
vi.mock("../src/arcade/games/rail-parade/play/Board", () => ({ ParadeBoard: () => null }));
vi.mock("../src/arcade/games/rail-parade/play/PauseMeter", () => ({ RailPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/Board", () => ({ CrossingBoard: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/reef-builder/View", () => ({ ReefBoard: () => null }));
vi.mock("../src/arcade/games/shell-song/View", () => ({ SongBoard: () => null }));
vi.mock("../src/arcade/games/canoe-cargo/Art", () => ({ CargoScene: () => null }));
vi.mock("../src/arcade/games/canoe-cargo/View", () => ({ CargoBoard: () => null }));
vi.mock("../src/arcade/games/scrolling/Art", () => ({ Scenery: () => null }));
vi.mock("../src/arcade/games/scrolling/Teaching", () => ({ Rehearsal: () => null }));
vi.mock("../src/arcade/games/scrolling/Board", () => ({ ScrollBoard: () => null }));
vi.mock("../src/arcade/games/grid/Art", () => ({ GridBackdrop: () => null }));
vi.mock("../src/arcade/action/Art", () => ({ Scene: () => null }));
vi.mock("../src/arcade/action/Teaching", () => ({ Demo: () => null, actionInstruction: () => "" }));
vi.mock("../src/arcade/action/Playfield", () => ({ BeachBoard: () => null, PalmBoard: (props: Record<string, unknown>) => React.createElement("mock-palm-2d", props) }));

const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const palm = arcadeGames.find(g => g.id === "palm-patrol")!;
let root: ReturnType<typeof TestRenderer.create> | undefined;
const all = (type: string) => root!.root.findAll(n => String(n.type) === type);
const launchers = (n: ReactTestInstance) => n.findAll(x => typeof x.type === "string" && typeof x.props.testID === "string" && x.props.testID.startsWith("palm-launcher-art-")).map(x => x.props.testID as string);
const pressLabel = (label: string) => act(async () => { root!.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === "function")[0].props.onPress(); });

/** A made-up child with every world open and the Starlight launcher, saved as the app saves them. */
function saveWith(helper = false) {
  const stars: Partial<Record<LevelId, 1 | 2 | 3>> = Object.fromEntries(palmLevels.filter(l => l.world !== "learn").slice(0, 20).map(l => [l.id, 3]));
  const progress: GameProgress = { ...emptyGameProgress(), stars, openWorlds: openedWorlds(stars), outfit: "starlight", unlockedOutfits: openedOutfits(stars), coached: true };
  const person = { ...emptyArcadeLearner(), helper, games: { "palm-patrol": progress } };
  db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, "Tester", "tester"), "tester"), arcade: { ...emptyArcade(), unlockAll: true, people: { tester: person } } });
}
/** Opens the level from the map, hears and reads "Show me", and starts the round. Returns what the lesson said: the intro as it opens, on Hear, and as the round starts. */
async function startLevel(id: LevelId) {
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={palm} /></StoreProvider>); });
  const tab = id.startsWith("learn-") ? "Discover" : `World ${id[1]}`;
  const tabs = root!.root.findByProps({ testID: "arcade-world-tabs" });
  await act(async () => { tabs.findAll(n => textOf(n) === tab && typeof n.props.onPress === "function")[0].props.onPress(); });
  await act(async () => { root!.root.findByProps({ testID: `level-${id}` }).props.onPress(); });
  const card = root!.root.findByProps({ testID: "arcade-start-card" }).parent!, shown = { text: textOf(card), launchers: launchers(card) };
  heard.said = [];
  await act(async () => { root!.root.findAll(n => textOf(n) === "How to play · show me" && typeof n.props.onPress === "function")[0].props.onPress(); });
  const lesson = root!.root.findAll(n => n.props.testID === "teach-play" && typeof n.props.onTouchEnd === "function")[0];
  const words = lesson.props.accessibilityHint as string;
  await act(async () => { lesson.props.onTouchStart(); });
  await act(async () => { lesson.props.onTouchEnd(); });
  // The 3D board is loaded the first time a round shows it.
  await act(async () => { await new Promise(r => setTimeout(r, 0)); });
  return { card: shown, words, said: [...heard.said] };
}
/** The bar over the round: only Back and Pause, 48 pt tall, with the board's framing starting below it. */
function slimBar(board: ReactTestInstance) {
  const header = root!.root.findAll(n => n.props.testID === "arcade-header" && typeof n.type === "string")[0];
  const style = Object.assign({}, ...[header.props.style].flat(9).filter(Boolean)) as Record<string, unknown>;
  expect(style).toMatchObject({ position: "absolute", height: ARCADE_CONTROLS_BAR });
  expect(textOf(header)).toBe("");
  expect(board.props.overlayTop).toBe(ARCADE_CONTROLS_BAR);
}
/** Pauses and checks the sheet shows the meter for this round. */
async function pauseShowsMeter(id: LevelId) {
  await pressLabel("Pause");
  await act(async () => { await new Promise(r => setTimeout(r, 0)); });
  expect(all("mock-meter").map(m => (m.props.level as { id: string }).id)).toEqual([id]);
}
const saved = () => parseSave(db.raw!);
const tester = () => saved().learning!.people.find(p => p.id === "tester")!;

beforeEach(() => {
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fonts.loaded = true;
  saveWith();
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.unstubAllGlobals();
});

describe("Worlds 2 to 6 on the arcade screen, as the game ships", () => {
  for (const id of ["w2-1", "w3-4", "w4-2", "w5-1", "w6-8"] as const)
    it(`${id}: 3D card, lesson words and intro, board, slim bar, Pause meter and result`, async () => {
      const level = patrolLevel(id)!, lesson = await startLevel(id);
      expect(lesson.card.text).toContain(PATROL_GOAL);
      for (const goal of level.goals) expect(lesson.card.text).toContain(goal);
      expect(lesson.card.launchers).toEqual(["palm-launcher-art-starlight"]);
      expect(lesson.words).toBe(PATROL_TEACHING);
      expect(lesson.said).toEqual([PATROL_SPEECH, PATROL_SPEECH, PATROL_SPEECH]);
      const [board] = all("mock-patrol");
      expect([all("mock-patrol").length, all("mock-grove").length, all("mock-palm-2d").length]).toEqual([1, 0, 0]);
      expect(board.props).toMatchObject({ level, scenery: [level.world], outfit: "starlight" });
      slimBar(board);
      await pauseShowsMeter(id);
      await act(async () => { (board.props.onResult as (r: object, helped: boolean) => void)({ cleared: true, outcome: "cleared", stars: 2, score: 280, detail: "Beetles netted 7 · 80% aim · 1 heart lost", facts: { aim: 80 } }, false); });
      const result = root!.root.findByProps({ testID: "arcade-result-screen" });
      expect(launchers(result)).toEqual(["palm-launcher-art-starlight"]);
      expect(textOf(result)).toContain("Beetles netted 7 · 80% aim · 1 heart lost");
      // The arcade worlds teach no facts, so they record no learning.
      expect(tester().notes).toEqual({});
      expect(previous.validArcade(saved().arcade)).toBe(true);
    });
});

describe("Number Grove on the arcade screen, as the game ships", () => {
  /** Plays the level with the real rules from a proved seed and returns what the 3D board hands the screen. */
  const played = (id: LevelId, plan: { helpOn?: number[]; wrongOn?: number[] } = {}, helper = false) => {
    const level = groveLevel(id)!, run = playGrove(level, groveProvedPool(level)[0], helper, { hand: "tap", ...plan }), s: GroveState = run.state, r = groveResult(s)!;
    expect(run.problems).toEqual([]);
    return { result: groveTerminal(r, s.matched, s.misses), helped: r.helped };
  };
  async function finish(id: LevelId, end: ReturnType<typeof played>) {
    const [board] = all("mock-grove");
    expect([all("mock-patrol").length, all("mock-grove").length, all("mock-palm-2d").length]).toEqual([0, 1, 0]);
    expect(board.props).toMatchObject({ level: groveLevel(id), outfit: "starlight" });
    slimBar(board);
    await pauseShowsMeter(id);
    await act(async () => { (board.props.onResult as (r: object, helped: boolean) => void)(end.result, end.helped); });
    return root!.root.findByProps({ testID: "arcade-result-screen" });
  }
  const note = (skill: string) => `quick-practice:easy:${skill}`;

  for (const [id, skill] of [["learn-1", "num.add-within-20"], ["learn-4", "num.subtract-within-20"]] as const)
    it(`${id}: 3D card, lesson, board and result, and one independent record for ${skill}`, async () => {
      const lesson = await startLevel(id), end = played(id, {}, all("mock-grove")[0].props.helper as boolean);
      expect(end.helped).toBe(false);
      expect(lesson.card.text).toContain(GROVE_GOAL);
      expect(lesson.words).toBe(GROVE_TEACHING);
      expect(lesson.said).toEqual([GROVE_SPEECH, GROVE_SPEECH, GROVE_SPEECH]);
      const result = await finish(id, end);
      expect(launchers(result)).toEqual(["palm-launcher-art-starlight"]);
      expect(textOf(result)).toContain(end.result.detail);
      expect(Object.keys(tester().notes)).toEqual([note(skill)]);
      expect(tester().notes[note(skill)]).toMatchObject({ independent: 1, helped: 0 });
      expect(tester().notes[note(skill)].rounds).toHaveLength(1);
      expect(saved().arcade!.people.tester.games["palm-patrol"]!.stars[id]).toBe(3);
      expect(previous.validArcade(saved().arcade)).toBe(true);
    });

  for (const [why, plan] of [["Help was used once", { helpOn: [1] }], ["one answer was wrong first", { wrongOn: [1] }]] as const)
    it(`records the round as helped, never independent, when ${why}`, async () => {
      await startLevel("learn-1");
      const end = played("learn-1", { ...("helpOn" in plan ? { helpOn: [...plan.helpOn] } : { wrongOn: [...plan.wrongOn] }) });
      expect(end.helped).toBe(true);
      await finish("learn-1", end);
      expect(tester().notes[note("num.add-within-20")]).toMatchObject({ independent: 0, helped: 1, days: [], rounds: [] });
      expect(previous.validArcade(saved().arcade)).toBe(true);
    });

  it("records the round as helped when Helper was on", async () => {
    saveWith(true);
    await startLevel("learn-7");
    // The round plays with the Helper the screen gave the board, not one written here.
    const end = played("learn-7", {}, all("mock-grove")[0].props.helper as boolean);
    expect(end.helped).toBe(true);
    await finish("learn-7", end);
    expect(tester().notes[note("num.subtract-within-20")]).toMatchObject({ independent: 0, helped: 1, days: [], rounds: [] });
    expect(previous.validArcade(saved().arcade)).toBe(true);
  });
});
