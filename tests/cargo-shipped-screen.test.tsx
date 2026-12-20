/**
 * CC1.17 (issue #265): Canoe Cargo on the real arcade screen and the real store with the switch as it ships. Nothing
 * here touches the switch: a level from each later world, and Number Voyage, is picked on the map, shown, played,
 * paused and finished. The round gets the 3D board under the slim bar, "Show me" its 3D words, lesson and spoken
 * intro, the Pause sheet "Show buttons", "Drag feel" and its meter, and the result card the round's line. Number
 * Voyage's round also records its learning: a clean round as independent; a round with a missed sum, a wave rescue
 * or Helper on as helped, never independent; each in a save the previous version's rules accept.
 *
 * The boards are stand-ins: Number Voyage's hands back results from the real rules, and Worlds 2 to 6 a written one.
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
import { cargoLevels } from "../src/arcade/games/canoe-cargo/engine";
import { cargoReduce, cargoResult, createCargo3D, voyageMissed, type CargoState } from "../src/arcade/games/canoe-cargo/cargo/engine";
import { botPlay, realEngine } from "../src/arcade/games/canoe-cargo/cargo/bot";
import { provedCargo } from "../src/arcade/games/canoe-cargo/cargo/proved";
import { voyageSkill, voyageSum } from "../src/arcade/games/canoe-cargo/cargo/pace";
import { cargo3DLevel } from "../src/arcade/games/canoe-cargo/play/choose";
import { cargoWorldNote } from "../src/arcade/games/canoe-cargo/play/notes";
import { CARGO_SPEECH, CARGO_START_SPEECH, CARGO_TEACHING, cargoGoal, VOYAGE_SPEECH, VOYAGE_START_SPEECH, VOYAGE_TEACHING } from "../src/arcade/games/canoe-cargo/play/words";
import { DRAG_FEEL_DETAIL, SHOW_BUTTONS_DETAIL } from "../src/arcade/games/canoe-cargo/play/pauseControls";
import { idx, land, parcel } from "./helpers/cargo";
import { addLearner, selectLearner } from "../src/learn/learners";
import { StoreProvider } from "../src/state/Store";
import { emptySave, parseSave } from "../src/state/validation";

const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const db = vi.hoisted(() => ({ raw: null as string | null }));
const heard = vi.hoisted(() => ({ said: [] as string[] }));

vi.mock("../src/state/storage", () => ({
  storage: {
    get: async () => db.raw,
    set: async (raw: string) => { db.raw = raw; },
    preserve: async () => {},
  },
}));
vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => true }));
vi.mock("react-native", () => {
  class Value { constructor(public value: number) {} setValue(v: number) { this.value = v; } stopAnimation() {} interpolate() { return this; } }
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
    AccessibilityInfo: { sendAccessibilityEvent: () => {}, announceForAccessibility: () => {} },
    StyleSheet: {
      create: (s: object) => s,
      absoluteFill: {},
      flatten: (s: unknown) => Array.isArray(s) ? Object.assign({}, ...s.flat(9).filter(Boolean)) : s,
    },
    PanResponder: { create: () => ({ panHandlers: {} }) },
    PixelRatio: { get: () => 1 },
    Platform: { OS: "ios", select: (o: Record<string, unknown>) => o.ios },
    Animated: {
      createAnimatedComponent: (c: unknown) => c,
      View: "AnimatedView",
      Value,
      timing: () => ({ start: (cb?: (r: { finished: boolean }) => void) => cb?.({ finished: true }), stop() {} }),
      spring: () => ({ start: () => {}, stop() {} }),
    },
    useWindowDimensions: () => viewport,
    AppState: { addEventListener: () => ({ remove() {} }) },
  };
});
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock("react-native-svg", () => ({
  default: "Svg", Circle: "Circle", Defs: "Defs", Ellipse: "Ellipse", G: "G", LinearGradient: "LinearGradient", Path: "Path", Rect: "Rect", Stop: "Stop",
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: "AnimatedView" },
  useSharedValue: (v: unknown) => ({ value: v }),
  useAnimatedStyle: () => ({}),
  cancelAnimation: () => {},
  Easing: { inOut: () => {}, out: () => {}, sin: {}, quad: {} },
  withDelay: () => 0, withRepeat: () => 0, withSequence: () => 0, withSpring: () => 0, withTiming: () => 0,
}));
vi.mock("expo-router", () => { const navigation = { setOptions() {} }; return { router: { replace: vi.fn(), push: vi.fn() }, useNavigation: () => navigation }; });
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/components/Audio", () => ({ AudioPreferences: createContext({}) }));
vi.mock("../src/components/motion", () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => true }));
vi.mock("../src/components/Settings", () => ({ Settings: () => null }));
vi.mock("../src/components/SaveStatus", () => ({ SaveStatus: () => null }));
vi.mock("../src/islander/Companion", () => ({ Companion: "Companion" }));
vi.mock("../src/islander/active", () => ({ useActiveIslanderLook: () => "look" }));
vi.mock("../src/personalization/LearnerChip", () => ({ LearnerChip: () => null }));
vi.mock("../src/badges/ResultCard", () => ({ BadgeResultCard: () => null }));
vi.mock("../src/arcade/PlayScene", () => ({ PlayScene: "PlayScene" }));
// The shared frame around a game's own lesson: its words, Hear and Play, with the lesson drawn inside it.
vi.mock("../src/arcade/PlayTeaching", () => ({
  PlayTeaching: ({ onPlay, onHear, detail, children }: { onPlay: () => void; onHear: () => void; detail: string; children: React.ReactNode }) =>
    <View testID="teach-play" accessibilityHint={detail} onTouchEnd={onPlay} onTouchStart={onHear}>{children}</View>,
}));
vi.mock("../src/arcade/Teaching", () => ({ Teaching: ({ onPlay }: { onPlay: () => void }) => <View testID="teach-2d" onTouchEnd={onPlay} /> }));
vi.mock("../src/arcade/TreasureArt", () => ({ ChestArt: () => null }));
vi.mock("../src/arcade/audio", () => ({ useArcadeAudio: () => ({ say: (key: string) => { heard.said.push(key); }, tone() {} }) }));
vi.mock("../src/arcade/breakClock", () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
vi.mock("../src/arcade/loop", () => ({ useArcadeForeground: () => true }));
vi.mock("../src/arcade/games/fruit-bat-flight/Art", () => ({ ShellMedal: () => null }));
vi.mock("../src/islander/rig/Islander", () => ({ Islander: "Islander", IslanderDesk: "IslanderDesk" }));
// Canoe Cargo's own entry and Pause controls are the app's; only the 3D board, its lesson and the meter are stand-ins.
vi.mock("../src/arcade/games/canoe-cargo/play/Board", () => ({ CargoBoard3D: (props: Record<string, unknown>) => React.createElement("mock-cargo", props) }));
vi.mock("../src/arcade/games/canoe-cargo/play/ShowMe", () => ({ CargoLesson: (props: Record<string, unknown>) => React.createElement("mock-lesson", props) }));
vi.mock("../src/arcade/games/canoe-cargo/play/PauseMeter", () => ({ CargoPauseMeter: (props: Record<string, unknown>) => React.createElement("mock-meter", props) }));
vi.mock("../src/arcade/games/canoe-cargo/Art", () => ({ CargoScene: () => null, CargoCaptain: "CargoCaptain", CargoCanoe: "CargoCanoe", CargoTile: "CargoTile" }));
vi.mock("../src/arcade/games/canoe-cargo/View", () => ({ CargoBoard: (props: Record<string, unknown>) => React.createElement("mock-cargo-2d", props) }));
vi.mock("../src/arcade/games/rail-parade/play/Board", () => ({ ParadeBoard: () => null }));
vi.mock("../src/arcade/games/rail-parade/play/PauseMeter", () => ({ RailPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/Board", () => ({ CrossingBoard: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/reef-builder/View", () => ({ ReefBoard: () => null }));
vi.mock("../src/arcade/games/shell-song/View", () => ({ SongBoard: () => null }));
vi.mock("../src/arcade/games/scrolling/Art", () => ({ Scenery: () => null }));
vi.mock("../src/arcade/games/scrolling/Teaching", () => ({ Rehearsal: () => null }));
vi.mock("../src/arcade/games/scrolling/Board", () => ({ ScrollBoard: () => null }));
vi.mock("../src/arcade/games/grid/Art", () => ({ GridBackdrop: () => null }));
vi.mock("../src/arcade/action/Art", () => ({ Scene: () => null }));
vi.mock("../src/arcade/action/Teaching", () => ({ Demo: () => null, actionInstruction: () => "" }));
vi.mock("../src/arcade/action/Playfield", () => ({ BeachBoard: () => null, PalmBoard: () => null }));

const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const cargo = arcadeGames.find(g => g.id === "canoe-cargo")!;
let root: ReturnType<typeof TestRenderer.create> | undefined;
const all = (type: string) => root!.root.findAll(n => String(n.type) === type);
const pressLabel = (label: string) => act(async () => { root!.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === "function")[0].props.onPress(); });
/** A lazily loaded module (the board, its lesson or the Pause controls) arrives, however slow the computer is. */
const loaded = (load: () => Promise<unknown>) => act(async () => { await load(); });
const loadBoard = () => loaded(() => import("../src/arcade/games/canoe-cargo/play/SavedBoard"));
const loadLesson = () => loaded(() => import("../src/arcade/games/canoe-cargo/play/ShowMe"));
const loadPause = () => loaded(() => import("../src/arcade/games/canoe-cargo/play/pauseControls"));

/** A made-up child with every world open, saved as the app saves them. */
function saveWith(helper = false) {
  const stars: Partial<Record<LevelId, 1 | 2 | 3>> = Object.fromEntries(cargoLevels.filter(l => l.world !== "learn").slice(0, 20).map(l => [l.id, 3]));
  const progress: GameProgress = { ...emptyGameProgress(), stars, openWorlds: openedWorlds(stars), outfit: "sunhat", unlockedOutfits: openedOutfits(stars), coached: true };
  const person = { ...emptyArcadeLearner(), helper, games: { "canoe-cargo": progress } };
  db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, "Tester", "tester"), "tester"), arcade: { ...emptyArcade(), unlockAll: true, people: { tester: person } } });
}
/** Opens the level from the map, reads the world's note, hears and reads "Show me", and starts the round. */
async function startLevel(id: LevelId) {
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={cargo} /></StoreProvider>); });
  const tab = id.startsWith("learn-") ? "Discover" : `World ${id[1]}`;
  const tabs = root!.root.findByProps({ testID: "arcade-world-tabs" });
  await act(async () => { tabs.findAll(n => textOf(n) === tab && typeof n.props.onPress === "function")[0].props.onPress(); });
  const map = textOf(root!.root);
  await act(async () => { root!.root.findByProps({ testID: `level-${id}` }).props.onPress(); });
  const card = textOf(root!.root.findByProps({ testID: "arcade-start-card" }).parent!);
  heard.said = [];
  await act(async () => { root!.root.findAll(n => textOf(n) === "How to play · show me" && typeof n.props.onPress === "function")[0].props.onPress(); });
  await loadLesson();
  const frame = root!.root.findAll(n => n.props.testID === "teach-play" && typeof n.props.onTouchEnd === "function")[0];
  const words = frame.props.accessibilityHint as string;
  const lessons = frame.findAll(n => String(n.type) === "mock-lesson").map(n => n.props);
  await act(async () => { frame.props.onTouchStart(); });
  await act(async () => { frame.props.onTouchEnd(); });
  // The 3D board is loaded the first time a round shows it.
  await loadBoard();
  return { map, card, words, lessons, said: [...heard.said] };
}
/** The bar over the round: only Back and Pause, with the board's framing starting below it. */
function slimBar(board: ReactTestInstance) {
  const header = root!.root.findAll(n => n.props.testID === "arcade-header" && typeof n.type === "string")[0];
  const style = Object.assign({}, ...[header.props.style].flat(9).filter(Boolean)) as Record<string, unknown>;
  expect(style).toMatchObject({ position: "absolute", height: ARCADE_CONTROLS_BAR });
  expect(textOf(header)).toBe("");
  expect(board.props.overlayTop).toBe(ARCADE_CONTROLS_BAR);
}
/** Pauses, checks the sheet shows "Show buttons", "Drag feel" and the meter for this round, and resumes. */
async function pauseSheet(id: LevelId) {
  await pressLabel("Pause");
  await loadPause();
  const sheet = textOf(root!.root);
  for (const words of ["Show buttons", SHOW_BUTTONS_DETAIL, "Drag feel", DRAG_FEEL_DETAIL, "Gentle 0.80×", "Standard 1.00×", "Snappy 1.25×"]) expect(sheet, words).toContain(words);
  expect(all("mock-meter").map(m => (m.props.level as { id: string }).id)).toEqual([id]);
  await act(async () => { root!.root.findAll(n => /Resume play/.test(textOf(n)) && typeof n.props.onPress === "function")[0].props.onPress(); });
}
/** The one board on screen: the 3D hold, never today's 2D board, with the family's saved settings. */
function theBoard() {
  expect([all("mock-cargo").length, all("mock-cargo-2d").length]).toEqual([1, 0]);
  const [board] = all("mock-cargo");
  expect(board.props).toMatchObject({ showButtons: false, dragFeel: "standard", outfit: "sunhat" });
  return board;
}
const saved = () => parseSave(db.raw!);
const tester = () => saved().learning!.people.find(p => p.id === "tester")!;

beforeEach(() => {
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  heard.said = [];
  saveWith();
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.unstubAllGlobals();
});

describe("Worlds 2 to 6 on the arcade screen, as the game ships", () => {
  for (const id of ["w2-1", "w3-4", "w4-2", "w5-1", "w6-8"] as const)
    it(`${id}: world note, 3D card, lesson words and intro, board, slim bar, Pause sheet and result`, async () => {
      const level = cargo3DLevel(cargoLevels.find(l => l.id === id)!)!, shown = await startLevel(id);
      expect(shown.map).toContain(cargoWorldNote(level.world)!);
      expect(shown.card).toContain(cargoGoal(level));
      for (const goal of level.goals) expect(shown.card).toContain(goal);
      expect(shown.words).toBe(CARGO_TEACHING);
      expect(shown.lessons).toEqual([expect.objectContaining({ learning: false, sum: undefined, outfit: "sunhat" })]);
      expect(shown.said).toEqual([CARGO_SPEECH, CARGO_SPEECH, CARGO_START_SPEECH]);
      const board = theBoard();
      expect(board.props).toMatchObject({ level, scenery: [level.world] });
      expect(provedCargo.levels[id]).toEqual(level.seeds);
      slimBar(board);
      await pauseSheet(id);
      await act(async () => { (board.props.onResult as (r: object, helped: boolean) => void)({ cleared: true, outcome: "cleared", stars: 2, score: 1280, detail: `${level.target} canoes sailed · 1 rescue`, facts: { rows: 2 } }, false); });
      const result = root!.root.findByProps({ testID: "arcade-result-screen" });
      expect(textOf(result)).toContain(`${level.target} canoes sailed · 1 rescue`);
      expect(saved().arcade!.people.tester.games["canoe-cargo"]!.stars[id]).toBeGreaterThanOrEqual(2);
      // The arcade worlds teach no facts, so they record no learning.
      expect(tester().notes).toEqual({});
      expect(previous.validArcade(saved().arcade)).toBe(true);
    });
});

describe("Number Voyage on the arcade screen, as the game ships", () => {
  type End = { result: ReturnType<typeof cargoResult> & object; state: CargoState };
  /** Plays the level with the real rules from its first proved seed, as the board would, and returns what it hands the screen. */
  function played(id: LevelId, how: "clean" | "missed sum" | "wave", helper = false): End {
    let s = createCargo3D(id, provedCargo.levels[id][0], helper);
    if (how === "missed sum") {
      // A bottom row of 1s one short, finished with a twin bundle worth 2 in its last column: the row misses the sum.
      const board = s.board.map(() => null) as CargoState["board"];
      for (let c = 0; c < 8; c++) board[idx(13, c)] = parcel(false, 1);
      s = land(cargoReduce({ ...s, board, high: false, piece: { ...s.piece, bundle: 0, turn: 1, value: 2 }, col: 7, row: 0 }, { type: "drop" }));
      expect(voyageMissed(s)).toBe(1);
    }
    const run = botPlay(realEngine, s, how === "wave" ? { pileUp: sight => sight.rescues === 0 } : {});
    expect(run.ok, run.reason).toBe(true);
    expect(run.state.phase).toBe("cleared");
    // Each round is helped for its own reason alone, so neither can stand in for the other.
    expect({ missed: voyageMissed(run.state) > 0, wave: run.state.rescues > 0 }).toEqual({ missed: how === "missed sum", wave: how === "wave" });
    return { result: cargoResult(run.state)!, state: run.state };
  }
  async function finish(id: LevelId, end: End) {
    const board = theBoard();
    expect(board.props).toMatchObject({ level: cargo3DLevel(cargoLevels.find(l => l.id === id)!), scenery: ["w1"] });
    slimBar(board);
    await pauseSheet(id);
    await act(async () => { (board.props.onResult as (r: object, helped: boolean) => void)(end.result, end.result.helped); });
    return root!.root.findByProps({ testID: "arcade-result-screen" });
  }
  const noteOf = (skill: string) => {
    const keys = Object.keys(tester().notes);
    expect(keys).toHaveLength(1);
    expect(keys[0].endsWith(`:${skill}`), keys[0]).toBe(true);
    return tester().notes[keys[0]];
  };

  for (const id of ["learn-1", "learn-5", "learn-8"] as const)
    it(`${id}: 3D card, lesson with the level's own sum, board and result, and one independent record for ${voyageSkill(id)}`, async () => {
      const shown = await startLevel(id), end = played(id, "clean", all("mock-cargo")[0].props.helper as boolean);
      const level = cargo3DLevel(cargoLevels.find(l => l.id === id)!)!;
      expect(end.result).toMatchObject({ cleared: true, stars: 3, helped: false });
      expect(shown.card).toContain(cargoGoal(level));
      for (const goal of level.goals) expect(shown.card).toContain(goal);
      expect(shown.words).toBe(VOYAGE_TEACHING);
      expect(shown.lessons).toEqual([expect.objectContaining({ learning: true, sum: voyageSum(id), outfit: "sunhat" })]);
      expect(shown.said).toEqual([VOYAGE_SPEECH, VOYAGE_SPEECH, VOYAGE_START_SPEECH]);
      const result = await finish(id, end);
      expect(textOf(result)).toContain(end.result.detail);
      expect(noteOf(voyageSkill(id)!)).toMatchObject({ independent: 1, helped: 0 });
      expect(noteOf(voyageSkill(id)!).rounds).toHaveLength(1);
      expect(saved().arcade!.people.tester.games["canoe-cargo"]!.stars[id]).toBe(3);
      expect(previous.validArcade(saved().arcade)).toBe(true);
    });

  for (const how of ["missed sum", "wave"] as const)
    it(`records a round with a ${how} as helped, never independent`, async () => {
      await startLevel("learn-1");
      const end = played("learn-1", how);
      expect(end.result.helped).toBe(true);
      await finish("learn-1", end);
      expect(noteOf("num.add-within-10")).toMatchObject({ independent: 0, helped: 1, days: [], rounds: [] });
      expect(previous.validArcade(saved().arcade)).toBe(true);
    });

  it("records the round as helped when Helper was on", async () => {
    saveWith(true);
    await startLevel("learn-3");
    // The round plays with the Helper the screen gave the board, not one written here.
    const end = played("learn-3", "clean", all("mock-cargo")[0].props.helper as boolean);
    expect(end.result.helped).toBe(true);
    await finish("learn-3", end);
    expect(noteOf("num.add-within-20")).toMatchObject({ independent: 0, helped: 1, days: [], rounds: [] });
    expect(previous.validArcade(saved().arcade)).toBe(true);
  });
});
