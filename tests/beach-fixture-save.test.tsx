/**
 * BB1.20 (issue #288), review round 1: the watchable 20-point match never writes to the family's saved progress.
 * A test build's real arcade screen starts solo Free Play under a name that is already on a full board, swaps the
 * round for the fixture from the Pause sheet, and lets it play to its own end on the real 3D board. The save, as
 * the store holds it and as it is kept on the device, stays byte for byte what it was when the match began: at
 * the end, after the app goes to the background and back, and after going back to the level map. The names are
 * made up.
 */
import React, { useEffect, useRef, createContext } from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadeGames } from "../src/arcade/registry";
import { emptyArcade, type ArcadeAction } from "../src/arcade/progress";
import { BEACH_3D } from "../src/arcade/games/beach-ball/play/choose";
import type { GLFrame } from "../src/arcade/kit3d/GLStage";
import { worldIds, type WorldId } from "../src/arcade/types";
import { addLearner, selectLearner } from "../src/learn/learners";
import { StoreProvider, useStore } from "../src/state/Store";
import { emptySave, type Save } from "../src/state/validation";

const gl = vi.hoisted(() => ({ stage: null as null | { onFrame: GLFrame; active: boolean } }));
const db = vi.hoisted(() => ({ raw: null as string | null }));
const app = vi.hoisted(() => ({ foreground: null as null | ((value: boolean) => void) }));
// Every action that reaches the store, so a write would show even where it happened to change nothing.
const store = vi.hoisted(() => ({ actions: [] as string[] }));

vi.mock("../src/state/storage", () => ({
  storage: { get: async () => db.raw, set: async (raw: string) => { db.raw = raw; }, preserve: async () => {} },
}));
vi.mock("../src/arcade/saveAction", async importOriginal => {
  const real = await importOriginal<typeof import("../src/arcade/saveAction")>();
  return { ...real, applyArcadeAction: (...args: Parameters<typeof real.applyArcadeAction>) => { store.actions.push((args[1] as ArcadeAction).type); return real.applyArcadeAction(...args); } };
});
vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => false }));
vi.mock("react-native", () => {
  class Value { constructor(public value: number) {} setValue(v: number) { this.value = v; } stopAnimation() {} interpolate() { return this; } }
  return {
    View: "View", Image: "Image", Text: "Text", TextInput: "TextInput", ScrollView: "ScrollView", Switch: "Switch",
    Pressable: "Pressable", Modal: "Modal", KeyboardAvoidingView: "KeyboardAvoidingView",
    Keyboard: { dismiss: () => {} },
    BackHandler: { addEventListener: () => ({ remove: () => {} }) },
    AccessibilityInfo: { isScreenReaderEnabled: async () => false, addEventListener: () => ({ remove() {} }), sendAccessibilityEvent: () => {}, announceForAccessibility: () => {} },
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
  default: "Svg", Circle: "Circle", Defs: "Defs", Ellipse: "Ellipse", G: "G", LinearGradient: "LinearGradient", Path: "Path", Rect: "Rect", Stop: "Stop", Text: "SvgText",
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: "AnimatedView", createAnimatedComponent: (c: unknown) => c },
  createAnimatedComponent: (c: unknown) => c,
  useSharedValue: (value: unknown) => useRef({ value, set(next: unknown) { this.value = next; } }).current,
  useAnimatedRef: () => useRef(null),
  useAnimatedReaction: () => {},
  useAnimatedStyle: () => ({}),
  useDerivedValue: (f: () => unknown) => ({ value: f() }),
  measure: () => null,
  runOnJS: (f: (...args: unknown[]) => unknown) => f,
  cancelAnimation: () => {},
  Easing: { linear: "linear", quad: "quad", cubic: "cubic", sin: "sin", out: (f: unknown) => f, in: (f: unknown) => f, inOut: (f: unknown) => f },
  withDelay: (_: number, a: unknown) => a, withRepeat: (a: unknown) => a, withSequence: (...a: unknown[]) => a[0], withSpring: (v: number) => v, withTiming: (v: number) => v,
}));
vi.mock("react-native-gesture-handler", () => {
  const chain: Record<string, unknown> = new Proxy({}, { get: () => () => chain });
  return { GestureDetector: ({ children }: { children: React.ReactNode }) => children, Gesture: new Proxy({}, { get: () => () => chain }) };
});
vi.mock("expo-router", () => { const navigation = { setOptions() {} }; return { router: { replace: vi.fn(), push: vi.fn() }, useNavigation: () => navigation }; });
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: { lagoonMeasurement: true } } } }));
vi.mock("expo-haptics", () => ({ selectionAsync: async () => {}, impactAsync: async () => {}, notificationAsync: async () => {}, ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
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
vi.mock("../src/arcade/TreasureArt", () => ({ ChestArt: () => null }));
vi.mock("../src/arcade/audio", () => ({ useArcadeAudio: () => ({ say() {}, tone() {} }) }));
vi.mock("../src/arcade/breakClock", () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
vi.mock("../src/arcade/loop", async importOriginal => {
  const { useState } = await import("react");
  return { ...await importOriginal<typeof import("../src/arcade/loop")>(), useArcadeForeground: () => { const [front, set] = useState(true); app.foreground = set; return front; } };
});
vi.mock("../src/arcade/games/fruit-bat-flight/Art", () => ({ ShellMedal: () => null }));
vi.mock("../src/arcade/games/fruit-bat-flight/FlightCanvasBoard", () => ({ FlightCanvasBoard: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/ShowMe", () => ({ CrossingLesson: () => null }));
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
vi.mock("../src/arcade/games/beach-ball/play/Surface", () => ({ BeachSurface: () => null }));
vi.mock("../src/arcade/kit3d/GLStage", () => ({ GLStage: (p: { onFrame: GLFrame; active: boolean }) => { gl.stage = p; return null; } }));
vi.mock("../src/arcade/games/beach-ball/three/BeachWorld", () => ({ BeachWorld: class { setAtmosphere() {} update() {} render() {} dispose() {} } }));

const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const latest = { save: null as Save | null };
function SaveProbe() { const { save } = useStore(); useEffect(() => { latest.save = save; }, [save]); return null; }
let root: ReturnType<typeof TestRenderer.create> | undefined;
const served = BEACH_3D as Set<WorldId | "endless">;
const NAMES = ["Wren Atoll", "Pela Reef", "Sol Tide", "Juno Shore", "Mika Palm"];

beforeEach(() => {
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  for (const world of [...worldIds, "endless" as const]) served.add(world);
  // The child's own name is on the board with the lowest score, where the fixture's would both raise it and reorder the board.
  const learning = selectLearner(addLearner(undefined, NAMES[0], "tester"), "tester");
  const scores = NAMES.map((name, i) => ({ game: "beach-ball" as const, name, score: 100 + i * 100 })).reverse();
  db.raw = JSON.stringify({ ...emptySave(), learning, arcade: { ...emptyArcade(), scores } });
  gl.stage = null; latest.save = null; store.actions = [];
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  served.clear();
  vi.unstubAllGlobals();
});

const settle = async (ms = 0) => { for (let i = 0; i < 20; i++) await act(async () => { await new Promise(done => setTimeout(done, ms)); }); };
const buttons = (label: RegExp) => root!.root.findAll(n => typeof n.props.onPress === "function" && !n.props.disabled && (label.test(textOf(n)) || label.test(String(n.props.accessibilityLabel ?? ""))));
async function press(label: RegExp) {
  const found = buttons(label);
  expect(found.length, String(label)).toBeGreaterThan(0);
  await act(async () => { found[0].props.onPress(); });
}
const has = (id: string) => root!.root.findAll(n => n.props.testID === id).length > 0;
async function draw(frames: number) {
  await act(async () => { for (let i = 0; i < frames; i++) gl.stage!.onFrame({} as never, 390, 763, gl.stage!.active ? 1 / 60 : 0); });
}

it("plays the whole fixture and goes back to the map with the save byte for byte as it was", async () => {
  const game = arcadeGames.find(g => g.id === "beach-ball")!;
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/><SaveProbe/></StoreProvider>); });
  await settle();
  await press(/Play freely/);
  if (buttons(/Let.s play/).length) await press(/Let.s play/);
  else { await press(/Show me & play/); await press(/I.m ready/); }
  await settle(10);
  await vi.waitFor(() => { if (!has("beach-board")) throw new Error("The board has not mounted yet."); });
  await draw(60);
  await press(/^Pause/);
  await settle(10);
  expect(has("beach-fixture")).toBe(true);
  // Starting any round visits the game and remembers the name. From here on, nothing more may be written.
  const before = JSON.stringify(latest.save), kept = db.raw;
  expect(latest.save!.arcade!.scores.map(s => s.name)).toEqual([...NAMES].reverse());
  store.actions = [];
  const unchanged = (where: string) => {
    expect(JSON.stringify(latest.save), where).toBe(before);
    expect(db.raw, where).toBe(kept);
    expect(store.actions, where).toEqual([]);
  };

  await press(/Watch the 20-point match/);
  await press(/Resume play/);
  for (let second = 0; second < 400 && !has("beach-test-summary") && !has("arcade-result-card"); second++) await draw(60);
  await settle();
  unchanged("at the end of the match");
  expect(has("beach-test-summary")).toBe(true);
  expect(has("arcade-result-card")).toBe(false);

  await act(async () => { app.foreground!(false); });
  await settle();
  await act(async () => { app.foreground!(true); });
  await settle();
  unchanged("after the background");

  if (buttons(/Resume play/).length) await press(/Resume play/);
  await press(/Open Pause to go back to the map/);
  await press(/Back to level map/);
  await settle();
  expect(has("beach-board")).toBe(false);
  unchanged("back on the map");
});
