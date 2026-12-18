/**
 * Journey 1, "First hop" (p1.12, issue #177): a child on a profile that has never played Crab Crossing
 * opens the game and plays W1-1. From the open game, the fourth tap at most is the first hop: the
 * level, "Show me & play", "I'm ready", then a tap on the crossing itself. The screen, the sheet, the
 * lesson, the board and the round are the app's own; only the GL surfaces, the 3D stage and the
 * native touch surface are stand-ins that record what they are given.
 */
import React, { createContext, useEffect } from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadeGames } from "../src/arcade/registry";
import { StoreProvider } from "../src/state/Store";
import { emptySave } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";
import type { CrossingRound } from "../src/arcade/games/crab-crossing/play/scene";
import type { CrossingSurfaceProps } from "../src/arcade/games/crab-crossing/play/touchSurface";
import type { GLFrame } from "../src/arcade/kit3d/GLStage";

const motion = vi.hoisted(() => ({ hold: false, held: [] as (() => void)[] }));
const gl = vi.hoisted(() => ({ stages: [] as { testID?: string; onFrame: GLFrame; active: boolean }[], rounds: new Map<string, unknown>(), surface: null as null | { active: boolean; down: (id: number, x: number, y: number, t: number) => void; up: (id: number) => void } }));
const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const fonts = vi.hoisted(() => ({ loaded: false }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

vi.mock("../src/state/storage", () => ({
  storage: {
    get: async () => db.raw,
    set: async (raw: string) => { db.raw = raw; },
    preserve: async () => {},
  },
}));
vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => fonts.loaded }));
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
      // Animations land at once, unless the test holds them to look at a sheet while it is still closing.
      timing: () => ({ start: (cb?: (r: { finished: boolean }) => void) => {
        if (motion.hold) motion.held.push(() => cb?.({ finished: true }));
        else cb?.({ finished: true });
      } }),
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
vi.mock("../src/components/motion", () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => false }));
vi.mock("../src/components/Settings", () => ({ Settings: () => null }));
vi.mock("../src/components/SaveStatus", () => ({ SaveStatus: () => null }));
vi.mock("../src/islander/Companion", () => ({ Companion: "Companion" }));
vi.mock("../src/personalization/LearnerChip", () => ({ LearnerChip: () => null }));
vi.mock("../src/badges/ResultCard", () => ({ BadgeResultCard: () => null }));
vi.mock("../src/arcade/PlayScene", () => ({ PlayScene: "PlayScene" }));
// Crab Crossing has its own lesson, so the shared teaching page never shows here.
vi.mock("../src/arcade/Teaching", () => ({ Teaching: () => null }));
vi.mock("../src/arcade/TreasureArt", () => ({ ChestArt: () => null }));
vi.mock("../src/arcade/audio", () => ({ useArcadeAudio: () => ({ say() {}, tone() {} }) }));
vi.mock("../src/arcade/breakClock", () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
vi.mock("../src/arcade/loop", () => ({ useArcadeForeground: () => true }));
vi.mock("../src/arcade/games/fruit-bat-flight/Art", () => ({ ShellMedal: () => null }));
vi.mock("../src/islander/rig/Islander", () => ({ Islander: "Islander", IslanderDesk: "IslanderDesk" }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/View", () => ({ CrabBoard: () => null }));
vi.mock("../src/arcade/games/reef-builder/View", () => ({ ReefBoard: () => null }));
vi.mock("../src/arcade/games/shell-song/View", () => ({ SongBoard: () => null }));
vi.mock("../src/arcade/games/canoe-cargo/Art", () => ({ CargoScene: () => null }));
vi.mock("../src/arcade/games/canoe-cargo/View", () => ({ CargoBoard: () => null }));
vi.mock("../src/arcade/games/scrolling/Art", () => ({ Scenery: () => null }));
vi.mock("../src/arcade/games/scrolling/Teaching", () => ({ Rehearsal: () => null }));
vi.mock("../src/arcade/games/scrolling/Board", () => ({ ScrollBoard: () => null }));
vi.mock("../src/arcade/games/rail-parade/View", () => ({ RailBoard: () => null }));
vi.mock("../src/arcade/games/grid/Art", () => ({ GridBackdrop: () => null }));
vi.mock("../src/arcade/games/grid/Teaching", () => ({ GridTeaching: () => null }));
vi.mock("../src/arcade/action/Art", () => ({ Scene: () => null }));
vi.mock("../src/arcade/action/Teaching", () => ({ Demo: () => null, actionInstruction: () => "" }));
vi.mock("../src/arcade/action/Playfield", () => ({ BeachBoard: () => null, PalmBoard: () => null }));

vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/arcade/kit3d/GLStage", () => ({
  GLStage: (p: { testID?: string; onFrame: GLFrame; active: boolean }) => {
    gl.stages = [...gl.stages.filter(s => s.testID !== p.testID), p];
    // An unmounted surface draws nothing more, so it leaves the list.
    useEffect(() => () => { gl.stages = gl.stages.filter(s => s.testID !== p.testID); }, [p.testID]);
    return null;
  },
}));
vi.mock("../src/arcade/games/crab-crossing/play/scene", () => ({
  CrossingStage: class {
    update(round: CrossingRound) { gl.rounds.set("last", round); }
    render() {}
    dispose() {}
  },
}));
vi.mock("../src/arcade/games/crab-crossing/play/Surface", () => ({
  CrossingSurface: (p: CrossingSurfaceProps) => {
    gl.surface = p;
    return null;
  },
}));
vi.mock("../src/arcade/games/crab-crossing/audioRuntime", () => ({ useCrabCues: () => () => {} }));

const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const crab = arcadeGames.find(g => g.id === "crab-crossing")!;
let root: ReturnType<typeof TestRenderer.create> | undefined;

beforeEach(() => {
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fonts.loaded = true;
  gl.stages = [];
  gl.rounds.clear();
  gl.surface = null;
  motion.hold = false;
  motion.held = [];
  Object.assign(viewport, { width: 390, height: 844, fontScale: 1 });
  // A profile that has never played Crab Crossing.
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  db.raw = JSON.stringify({ ...emptySave(), learning });
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.unstubAllGlobals();
});

describe("Journey 1: from opening Crab Crossing to the first hop", () => {
  it("takes four taps: W1-1, Show me & play, I'm ready, and the first hop", async () => {
    let taps = 0;
    const press = async (node: ReactTestInstance) => { taps++; await act(async () => { node.props.onPress(); }); };
    const button = (label: RegExp) => {
      const found = root!.root.findAll(n => typeof n.props.onPress === "function" && label.test(textOf(n)) && !n.props.disabled);
      expect(found.length, String(label)).toBeGreaterThan(0);
      return found[0];
    };
    await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={crab} /></StoreProvider>); });
    // The game is open, on its map, and nothing waits to be closed.
    expect(root!.root.findAll(n => n.props.testID === "sheet-over-game")).toHaveLength(0);

    await press(root!.root.findByProps({ testID: "level-w1-1" }));
    const dock = root!.root.findByProps({ testID: "arcade-start-dock" });
    await press(dock.findAll(n => typeof n.props.onPress === "function" && /Show me & play/.test(textOf(n)))[0]);
    // The sheet shows the lesson: the real game, in 3D, with no reading needed.
    const sheet = root!.root.findAll(n => n.props.testID === "sheet-over-game" && n.props.pointerEvents === "auto")[0];
    expect(sheet.findByProps({ testID: "crossing-lesson" })).toBeDefined();
    expect(gl.stages.map(s => s.testID)).toEqual(["crossing-lesson-gl"]);
    // The sheet takes a moment to close over the game: hold that moment.
    motion.hold = true;
    await press(button(/I.m ready/));
    expect(root!.root.findAll(n => n.props.testID === "sheet-over-game").length).toBeGreaterThan(0);
    // Only the game's own crossing draws: the lesson let go of its surface as the sheet began to close.
    expect(gl.stages.map(s => s.testID)).toEqual(["crossing-gl"]);
    motion.hold = false;
    await act(async () => { motion.held.splice(0).forEach(done => done()); });
    expect(gl.stages.map(s => s.testID)).toEqual(["crossing-gl"]);

    // Playing W1-1: the next tap on the crossing is the first hop.
    expect(gl.surface?.active).toBe(true);
    const board = gl.stages.find(s => s.testID === "crossing-gl")!;
    board.onFrame({} as never, 390, 844, 1 / 60);
    const before = gl.rounds.get("last") as CrossingRound;
    expect(before.state.level).toBe("w1-1");
    expect(before.state.hop).toBeNull();
    taps++;
    await act(async () => { gl.surface!.down(1, 200, 500, 0); gl.surface!.up(1); });
    board.onFrame({} as never, 390, 844, 1 / 60);
    const after = gl.rounds.get("last") as CrossingRound;
    expect(after.state.hop?.dir).toBe("up");
    expect(after.state.cue).toBe("hop");
    expect(taps).toBeLessThanOrEqual(4);
    expect(taps).toBe(4);
  });
});
