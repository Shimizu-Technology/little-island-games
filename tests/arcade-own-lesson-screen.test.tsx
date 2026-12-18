/**
 * Canoe Cargo CC1.16 groundwork (part of #264): a game's `ownLesson` picks its lesson per level on the real screen.
 *
 * A test entry sets `Teach` and an `ownLesson` that answers true for the first world and false for the second. On
 * the real arcade screen a child opens "Show me" on a first-world level and sees the entry's lesson inside
 * `PlayTeaching`. On a second-world level the same button shows the screen's built-in `Teaching`, with the props it
 * has always had, and the entry's lesson is not drawn. The screen asks `ownLesson` only about a level the child
 * chose: Free Play is asked as "endless" and shows whichever lesson the entry answers, and with no level, on the
 * map or while the sheet fades out after the child goes back to it, the built-in lesson stays.
 */
import React, { createContext } from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { PlayTeaching, type ArcadeTeachProps } from "../src/arcade/PlayTeaching";
import { Teaching } from "../src/arcade/Teaching";
import { arcadeGames } from "../src/arcade/registry";
import { arcadePlays, type ArcadePlay } from "../src/arcade/plays";
import type { ArcadeLevel } from "../src/arcade/types";
import { StoreProvider } from "../src/state/Store";
import { emptySave } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";

/** What each lesson was drawn with: the entry's own lesson by level, and the built-in one by its props. */
const seen = vi.hoisted(() => ({ lesson: [] as string[], builtIn: [] as Record<string, unknown>[], asked: [] as string[] }));
/** While `hold` is set, a closing animation waits in `pending`, so a sheet stays drawn as it fades out. */
const fade = vi.hoisted(() => ({ hold: false, pending: [] as (() => void)[] }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

vi.mock("../src/state/storage", () => ({
  storage: { get: async () => db.raw, set: async (raw: string) => { db.raw = raw; }, preserve: async () => {} },
}));
vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => false }));
vi.mock("react-native", () => {
  class Value { constructor(public value: number) {} setValue(v: number) { this.value = v; } stopAnimation() {} interpolate() { return this; } }
  return {
    View: "View", Image: "Image", Text: "Text", TextInput: "TextInput", ScrollView: "ScrollView", Switch: "Switch",
    Pressable: "Pressable", Modal: "Modal", KeyboardAvoidingView: "KeyboardAvoidingView",
    Keyboard: { dismiss: () => {} },
    BackHandler: { addEventListener: () => ({ remove: () => {} }) },
    AccessibilityInfo: { sendAccessibilityEvent: () => {}, announceForAccessibility: () => {} },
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
      timing: (_value: unknown, to?: { toValue?: number }) => ({ start: (cb?: (r: { finished: boolean }) => void) => {
        if (fade.hold && to?.toValue === 0) fade.pending.push(() => cb?.({ finished: true })); else cb?.({ finished: true });
      } }),
      spring: () => ({ start: () => {} }),
    },
    useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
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
vi.mock("react-native-gesture-handler", () => {
  const chain: Record<string, unknown> = new Proxy({}, { get: () => () => chain });
  return { GestureDetector: ({ children }: { children: React.ReactNode }) => children, Gesture: { Pan: () => chain } };
});
vi.mock("expo-router", () => { const navigation = { setOptions() {} }; return { router: { replace: vi.fn(), push: vi.fn() }, useNavigation: () => navigation }; });
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/components/Audio", () => ({ AudioPreferences: createContext({}) }));
vi.mock("../src/components/motion", () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => false }));
vi.mock("../src/components/Settings", () => ({ Settings: () => null }));
vi.mock("../src/components/SaveStatus", () => ({ SaveStatus: () => null }));
vi.mock("../src/islander/Companion", () => ({ Companion: "Companion" }));
vi.mock("../src/islander/active", () => ({ useActiveIslanderLook: () => ({ skinTone: "honey", hairStyle: "ponytail", hairColor: "espresso", outfit: "island", hat: "none", accessory: "none" }) }));
vi.mock("../src/islander/rig/Islander", () => ({ Islander: "Islander", IslanderDesk: "IslanderDesk" }));
vi.mock("../src/personalization/LearnerChip", () => ({ LearnerChip: () => null }));
vi.mock("../src/badges/ResultCard", () => ({ BadgeResultCard: () => null }));
vi.mock("../src/arcade/PlayScene", () => ({ PlayScene: "PlayScene" }));
vi.mock("../src/arcade/Teaching", () => ({ Teaching: (p: Record<string, unknown>) => { seen.builtIn.push(p); return null; } }));
vi.mock("../src/arcade/TreasureArt", () => ({ ChestArt: () => null }));
vi.mock("../src/arcade/audio", () => ({ useArcadeAudio: () => ({ say() {}, tone() {} }) }));
vi.mock("../src/arcade/breakClock", () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
// The app stays in front for the whole test.
vi.mock("../src/arcade/loop", () => ({ useArcadeForeground: () => true }));
vi.mock("../src/arcade/games/fruit-bat-flight/Art", () => ({ ShellMedal: () => null }));
vi.mock("../src/arcade/games/fruit-bat-flight/FlightCanvasBoard", () => ({ FlightCanvasBoard: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/ShowMe", () => ({ CrossingLesson: () => null }));
vi.mock("../src/arcade/games/crab-crossing/audioRuntime", () => ({ useCrabCues: () => () => {} }));
vi.mock("../src/arcade/games/reef-builder/View", () => ({ ReefBoard: () => null }));
vi.mock("../src/arcade/games/shell-song/View", () => ({ SongBoard: () => null }));
vi.mock("../src/arcade/games/canoe-cargo/Art", () => ({ CargoScene: () => null }));
vi.mock("../src/arcade/games/canoe-cargo/View", () => ({ CargoBoard: () => null }));
vi.mock("../src/arcade/games/scrolling/Art", () => ({ Scenery: () => null }));
vi.mock("../src/arcade/games/scrolling/Teaching", () => ({ Rehearsal: () => null }));
vi.mock("../src/arcade/games/rail-parade/View", () => ({ RailBoard: () => null }));
vi.mock("../src/arcade/games/grid/Art", () => ({ GridBackdrop: () => null }));
vi.mock("../src/arcade/games/grid/Teaching", () => ({ GridTeaching: () => null }));
vi.mock("../src/arcade/action/Art", () => ({ Scene: () => null }));
vi.mock("../src/arcade/action/Teaching", () => ({ Demo: () => null, actionInstruction: () => "" }));
vi.mock("../src/arcade/action/Playfield", () => ({ BeachBoard: () => null, PalmBoard: () => null }));
vi.mock("../src/arcade/kit3d/GLStage", () => ({ GLStage: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/scene", () => ({ CrossingStage: class { update() {} render() {} dispose() {} } }));
vi.mock("../src/arcade/games/crab-crossing/play/Surface", () => ({ CrossingSurface: () => null }));
vi.mock("../src/arcade/games/lagoon-run/three/LagoonWorld", () => ({ LagoonWorld: class { update() {} render() {} dispose() {} } }));

const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const nameOf = (level?: ArcadeLevel | "endless") => level === undefined ? "no level" : level === "endless" ? level : level.id;
/** The test entry's lesson records the level it is drawn for and draws nothing. */
function WorldLesson(p: ArcadeTeachProps) { seen.lesson.push(nameOf(p.level)); return null; }
const game = arcadeGames.find(g => g.id === "shell-song")!;
/** What the test entry answers for Free Play. */
const answer = { endless: true };
const original: ArcadePlay = arcadePlays[game.id];
let root: ReturnType<typeof TestRenderer.create> | undefined;
const wait = (ms: number) => act(async () => { await new Promise(done => setTimeout(done, ms)); });

beforeEach(() => {
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  seen.lesson = []; seen.builtIn = []; seen.asked = []; fade.hold = false; fade.pending = []; answer.endless = true;
  // The test entry is the game's own entry with a lesson for the first world only, and for Free Play as `answer` says.
  // It records each level it is asked about, so a call without a level would show as "no level".
  arcadePlays[game.id] = {
    ...original,
    Teach: WorldLesson,
    ownLesson: level => { seen.asked.push(nameOf(level)); return level === "endless" ? answer.endless : level.world === "w1"; },
  };
  // A child on their own profile, with Helper off.
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  db.raw = JSON.stringify({ ...emptySave(), learning });
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  arcadePlays[game.id] = original;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const pressables = (match: (n: ReactTestInstance) => boolean) => root!.root.findAll(n => typeof n.props.onPress === "function" && !n.props.disabled && match(n));
async function press(found: ReactTestInstance[], what: string) {
  expect(found.length, what).toBeGreaterThan(0);
  await act(async () => { found[0].props.onPress(); });
  // Let a closing sheet finish fading, so the next press finds only what is on screen.
  await wait(400);
}
/** Opens one level from the map: its world's tab, then the level. */
async function openLevel(id: string, world: string, tab: string) {
  const tabs = root!.root.findAll(n => n.props.testID === "arcade-world-tabs")[0];
  await press(tabs.findAll(n => typeof n.props.onPress === "function" && textOf(n).trim() === tab), `${world} tab`);
  await press(pressables(n => n.props.testID === `level-${id}`), id);
}
const framed = () => root!.root.findAll(n => n.type === PlayTeaching);
/** The "Show me" sheet as the screen draws it now: its element, and whether it is still drawn on screen. */
const showMe = () => {
  const sheets = root!.root.findAll(n => n.props.title === "Show me" && n.props.overGame === true && typeof n.type !== "string");
  expect(sheets.length).toBe(1);
  return { lesson: sheets[0].props.children as React.ReactElement, drawn: sheets[0].findAll(n => n.props.testID === "sheet-over-game").length > 0 };
};
const showMeButton = () => pressables(n => /How to play · show me/.test(textOf(n)));
const closeButton = () => pressables(n => n.props.accessibilityLabel === "Close Show me");
const mapButton = () => pressables(n => n.props.accessibilityLabel === "Map");

it("shows the entry's lesson in PlayTeaching where ownLesson is true, and the built-in lesson with today's props where it is false", async () => {
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>); });
  await wait(50);
  // On the level map there is no level: the sheet is handed the built-in lesson, and the entry is not asked.
  expect(showMe().lesson.type).toBe(Teaching);
  expect(seen.asked).toEqual([]);

  // A first-world level: the entry's own lesson, inside the shared frame.
  await openLevel("w1-2", "w1", "World 1");
  await press(pressables(n => /How to play · show me/.test(textOf(n))), "Show me on w1-2");
  expect(framed().length).toBe(1);
  expect(framed()[0].findAll(n => n.type === WorldLesson).length).toBe(1);
  expect(new Set(seen.lesson)).toEqual(new Set(["w1-2"]));
  expect(seen.builtIn).toEqual([]);
  await press(closeButton(), "Close Show me");
  await press(mapButton(), "Back to the map");

  // A second-world level: the built-in lesson, with the same props the screen has always given it.
  seen.lesson = [];
  await openLevel("w2-3", "w2", "World 2");
  await press(pressables(n => /How to play · show me/.test(textOf(n))), "Show me on w2-3");
  expect(framed()).toEqual([]);
  expect(seen.lesson).toEqual([]);
  expect(seen.builtIn.length).toBeGreaterThan(0);
  const props = seen.builtIn.at(-1)!;
  expect(Object.keys(props).sort()).toEqual(["game", "learning", "onHear", "onPlay"]);
  expect(props.game).toBe(game);
  expect(props.learning).toBe(false);
  expect(typeof props.onHear).toBe("function");
  expect(typeof props.onPlay).toBe("function");
});

it("keeps the built-in lesson while Show me fades out after the child goes back to the map, and never asks without a level", async () => {
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>); });
  await wait(50);
  await openLevel("w2-3", "w2", "World 2");
  await press(showMeButton(), "Show me on w2-3");
  expect(showMe().lesson.type).toBe(Teaching);

  // The child closes Show me and taps Map at once, while the sheet is still fading out.
  fade.hold = true;
  await press(closeButton(), "Close Show me");
  await press(mapButton(), "Back to the map");
  const fading = showMe();
  expect(fading.drawn).toBe(true);
  expect(fading.lesson.type).toBe(Teaching);
  expect(framed()).toEqual([]);
  expect(seen.lesson).toEqual([]);

  // The fade ends and the sheet goes.
  fade.hold = false;
  await act(async () => { for (const done of fade.pending.splice(0)) done(); });
  expect(showMe().drawn).toBe(false);
  expect(showMe().lesson.type).toBe(Teaching);
  expect(seen.lesson).toEqual([]);
  expect(seen.asked.length).toBeGreaterThan(0);
  expect(new Set(seen.asked)).toEqual(new Set(["w2-3"]));
});

it("asks about Free Play as endless and shows whichever lesson the entry answers", async () => {
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>); });
  await wait(50);

  // The entry answers true for Free Play: its own lesson, inside the shared frame, told it is Free Play.
  answer.endless = true;
  await press(pressables(n => /^Play freely$/.test(textOf(n).trim())), "Play freely");
  await press(showMeButton(), "Show me in Free Play");
  expect(framed().length).toBe(1);
  expect(framed()[0].findAll(n => n.type === WorldLesson).length).toBe(1);
  expect(new Set(seen.lesson)).toEqual(new Set(["endless"]));
  expect(seen.builtIn).toEqual([]);
  await press(closeButton(), "Close Show me");
  await press(mapButton(), "Back to the map");

  // The entry answers false for Free Play: the built-in lesson, with the props the screen has always given it.
  answer.endless = false; seen.lesson = [];
  await press(pressables(n => /^Play freely$/.test(textOf(n).trim())), "Play freely");
  await press(showMeButton(), "Show me in Free Play");
  expect(framed()).toEqual([]);
  expect(seen.lesson).toEqual([]);
  const props = seen.builtIn.at(-1)!;
  expect(Object.keys(props).sort()).toEqual(["game", "learning", "onHear", "onPlay"]);
  expect(props.game).toBe(game);
  expect(props.learning).toBe(false);
  expect(new Set(seen.asked)).toEqual(new Set(["endless"]));
});
