/**
 * BB1.26 (issue #307): a game that reads the level gets the current one, on the level card and in the Pause sheet.
 *
 * A test entry stands in for one game's lesson and Helper words and reads the level it is given. On the real
 * arcade screen a child opens a level and Free Play, looks at Helper and "Show me" on the level card, starts the
 * round, pauses, and looks at Helper and "How to play" again. Each time the words and the lesson name the
 * level the child chose. Free Play keeps the screen's own Helper line, though the entry is still told the level.
 */
import React, { createContext } from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadeGames } from "../src/arcade/registry";
import { arcadePlays, type ArcadePlay } from "../src/arcade/plays";
import type { ArcadeTeachProps } from "../src/arcade/PlayTeaching";
import type { ArcadeLevel } from "../src/arcade/types";
import { StoreProvider } from "../src/state/Store";
import { emptySave } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";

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
      timing: () => ({ start: (cb?: (r: { finished: boolean }) => void) => cb?.({ finished: true }) }),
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
vi.mock("../src/arcade/Teaching", () => ({ Teaching: () => null }));
vi.mock("../src/arcade/TreasureArt", () => ({ ChestArt: () => null }));
vi.mock("../src/arcade/audio", () => ({ useArcadeAudio: () => ({ say(line: string) { seen.said.push(line); }, tone() {} }) }));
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
const seen = { lesson: [] as string[], helper: [] as string[], said: [] as string[] };
/** The test entry's lesson records the level it is drawn for and draws nothing. */
function LevelLesson(p: ArcadeTeachProps) { seen.lesson.push(nameOf(p.level)); return null; }
const game = arcadeGames.find(g => g.id === "shell-song")!;
const original: ArcadePlay = arcadePlays[game.id];
let root: ReturnType<typeof TestRenderer.create> | undefined;
const wait = (ms: number) => act(async () => { await new Promise(done => setTimeout(done, ms)); });

beforeEach(() => {
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  seen.lesson = []; seen.helper = []; seen.said = [];
  // The test entry is the game's own entry with lesson and Helper words that name the level they are given.
  arcadePlays[game.id] = {
    ...original,
    Teach: LevelLesson,
    teachingDetail: (_learning, _together, level) => `Lesson words for ${nameOf(level)}.`,
    helperDetail: (_learning, level) => { seen.helper.push(nameOf(level)); return `Helper words for ${nameOf(level)}.`; },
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

const pressables = (label: RegExp) => root!.root.findAll(n => typeof n.props.onPress === "function" && !n.props.disabled && (label.test(textOf(n)) || label.test(String(n.props.accessibilityLabel ?? ""))));
async function press(label: RegExp) {
  const found = pressables(label);
  expect(found.length, String(label)).toBeGreaterThan(0);
  await act(async () => { found[0].props.onPress(); });
  // Let a closing sheet finish fading, so the next press finds only what is on screen.
  await wait(400);
}
/** The words under the Helper switch wherever it is drawn now: on the level card or in the Pause sheet. */
const helperWords = () => root!.root.findAll(n => n.props.testID === "toggle-row" && /^Helper/.test(textOf(n))).map(n => textOf(n).replace(/^Helper/, ""));
const screenText = () => textOf(root!.root);

/** Checks the level card, then the round's Pause sheet, for one level, and leaves for the map. */
async function check(level: string, helper: string) {
  // The level card.
  expect(helperWords()).toEqual([helper]);
  seen.lesson = [];
  await press(/How to play · show me/);
  expect(screenText()).toContain(`Lesson words for ${level}.`);
  expect(seen.lesson.length).toBeGreaterThan(0);
  expect(new Set(seen.lesson)).toEqual(new Set([level]));
  await press(/I’m ready · let’s play/);
  // The lesson's button started the round; the Pause sheet.
  await press(/^Pause$/);
  expect(helperWords()).toEqual([helper]);
  seen.lesson = [];
  await press(/^How to play$/);
  expect(screenText()).toContain(`Lesson words for ${level}.`);
  expect(seen.lesson.length).toBeGreaterThan(0);
  expect(new Set(seen.lesson)).toEqual(new Set([level]));
  await press(/I’m ready · let’s play/);
  await press(/^Pause$/);
  await press(/Back to level map/);
}

it("gives a level-reading entry the level the child chose, and Free Play as endless, on the level card and in the Pause sheet", async () => {
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>); });
  await wait(50);

  // A level in the first world.
  await act(async () => { root!.root.findAll(n => n.props.testID === "level-w1-2" && typeof n.props.onPress === "function")[0].props.onPress(); });
  await check("w1-2", "Helper words for w1-2.");
  expect(new Set(seen.helper)).toContain("w1-2");

  // Free Play: the lesson is told "endless", and so is the Helper entry, while the screen keeps its own Free Play line.
  seen.helper = [];
  await press(/Play freely/);
  await check("endless", "Slower play. No level stars in free play.");
  expect(seen.helper).toContain("endless");
  expect(seen.helper.every(name => name === "endless" || name === "no level")).toBe(true);
});

it("starts the round from the level card's lesson, but goes back to the card when the lesson is closed", async () => {
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>); });
  await wait(50);
  await act(async () => { root!.root.findAll(n => n.props.testID === "level-w1-2" && typeof n.props.onPress === "function")[0].props.onPress(); });
  const started = () => pressables(/^Pause$/).length > 0;

  await press(/How to play · show me/);
  await press(/^Close Show me$/);
  expect(started()).toBe(false);
  expect(pressables(/How to play · show me/).length).toBeGreaterThan(0);

  await press(/How to play · show me/);
  // A quick double tap, before the closing sheet has been drawn, starts one round: its opening line is said once.
  const [button] = pressables(/I’m ready · let’s play/);
  seen.said = [];
  await act(async () => { button.props.onPress(); button.props.onPress(); });
  await wait(400);
  expect(started()).toBe(true);
  expect(seen.said).toHaveLength(1);
});
