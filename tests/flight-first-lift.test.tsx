/**
 * Journey 1, "First flight" (issue #196, spec ~267): a child on a profile that has never played Fruit
 * Bat Flight opens the game with Sunset Forest switched on and plays W1-1. After opening the game, the
 * fourth tap is the first lift: the level, "Show me & play", "I'm ready", then a tap on the forest. The
 * screen, the sheet, the new lesson, the board and the flight are the app's own; only the GL surfaces,
 * the 3D forest and the native touch surface are stand-ins that record what they are given.
 */
import React, { createContext, useEffect } from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadeGames } from "../src/arcade/registry";
import { StoreProvider } from "../src/state/Store";
import { emptySave } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";
import { emptyArcade, emptyArcadeLearner, openedOutfits, openedWorlds } from "../src/arcade/progress";
import { arcadePlays } from "../src/arcade/plays";
import type { FlightView } from "../src/arcade/games/fruit-bat-flight/flight/engine";
import { flightLevel } from "../src/arcade/games/fruit-bat-flight/flight/levels";
import { FLIGHT_3D } from "../src/arcade/games/fruit-bat-flight/play/choose";
import type { FlightSurfaceProps } from "../src/arcade/games/fruit-bat-flight/play/touchSurface";
import { allLevelIds, type LevelId, type Stars, type WorldId } from "../src/arcade/types";
import type { GLFrame } from "../src/arcade/kit3d/GLStage";

const motion = vi.hoisted(() => ({ hold: false, held: [] as (() => void)[] }));
const gl = vi.hoisted(() => ({ stages: [] as { testID?: string; onFrame: GLFrame; active: boolean }[], views: [] as { view: unknown; moments: string[] }[], surface: null as null | FlightSurfaceProps }));
const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const fonts = vi.hoisted(() => ({ loaded: false }));
const db = vi.hoisted(() => ({ raw: null as string | null }));
const spoken = vi.hoisted(() => [] as string[]);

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
// Fruit Bat Flight has its own lesson, so the shared teaching page never shows here.
vi.mock("../src/arcade/Teaching", () => ({ Teaching: () => null }));
vi.mock("../src/arcade/TreasureArt", () => ({ ChestArt: () => null }));
// The screen's spoken lines are kept by key, to check which intro each place asks for (none has a clip in tests).
vi.mock("../src/arcade/audio", () => ({ useArcadeAudio: () => ({ say(key: string) { spoken.push(key); return false; }, tone() {} }) }));
vi.mock("../src/arcade/breakClock", () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
vi.mock("../src/arcade/loop", () => ({ useArcadeForeground: () => true }));
vi.mock("../src/arcade/games/fruit-bat-flight/Art", () => ({ ShellMedal: () => null }));
vi.mock("../src/islander/rig/Islander", () => ({ Islander: "Islander", IslanderDesk: "IslanderDesk" }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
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
vi.mock("../src/arcade/games/crab-crossing/play/Board", () => ({ CrossingBoard: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/ShowMe", () => ({ CrossingLesson: () => null }));
vi.mock("../src/arcade/games/fruit-bat-flight/play/scene", () => ({
  FlightStage: class {
    world = { currentView: {} };
    setClearTop() {}
    setRings() {}
    update(view: FlightView, _dt: number, _w: number, _h: number, _r: boolean, _a?: unknown, moments: readonly { cue: string }[] = []) {
      gl.views.push({ view: { ...view }, moments: moments.map(m => m.cue) });
    }
    render() {}
    dispose() {}
  },
}));
vi.mock("../src/arcade/games/fruit-bat-flight/play/Surface", () => ({
  FlightSurface: (p: FlightSurfaceProps) => {
    gl.surface = p;
    return null;
  },
}));
vi.mock("../src/arcade/games/fruit-bat-flight/play/PauseMeter", () => ({ FlightPauseMeter: () => null }));
// The app loads the board with a synchronous require on first use (play/entry.tsx), which Vitest's ESM loader
// can't follow; the stand-in hands over the same real board, imported.
vi.mock("../src/arcade/games/fruit-bat-flight/play/entry", async () => {
  const board = await import("../src/arcade/games/fruit-bat-flight/play/Board");
  const meter = await import("../src/arcade/games/fruit-bat-flight/play/meter");
  return { FlightBoard3D: board.FlightBoard3D, CanopyBoard3D: () => null, FlightPauseMeter: () => null, resetFlightTally: meter.resetFlightTally };
});

const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const bat = arcadeGames.find(g => g.id === "fruit-bat-flight")!;
const served = FLIGHT_3D as Set<WorldId | "endless">;
let root: ReturnType<typeof TestRenderer.create> | undefined;

beforeEach(() => {
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fonts.loaded = true;
  gl.stages = [];
  gl.views = [];
  gl.surface = null;
  spoken.length = 0;
  motion.hold = false;
  motion.held = [];
  Object.assign(viewport, { width: 390, height: 844, fontScale: 1 });
  // The checkpoint: Sunset Forest and Endless switched on, in this test only.
  served.clear();
  served.add("w1");
  served.add("endless");
  // A profile that has never played Fruit Bat Flight.
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  db.raw = JSON.stringify({ ...emptySave(), learning });
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  served.clear();
  vi.unstubAllGlobals();
});

describe("Journey 1: from opening Fruit Bat Flight to the first lift", () => {
  it("takes four taps: W1-1, Show me & play, I'm ready, and the first lift", async () => {
    let taps = 0;
    const press = async (node: ReactTestInstance) => { taps++; await act(async () => { node.props.onPress(); }); };
    const button = (label: RegExp) => {
      const found = root!.root.findAll(n => typeof n.props.onPress === "function" && label.test(textOf(n)) && !n.props.disabled);
      expect(found.length, String(label)).toBeGreaterThan(0);
      return found[0];
    };
    await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={bat} /></StoreProvider>); });
    // The game is open, on its map, and nothing waits to be closed.
    expect(root!.root.findAll(n => n.props.testID === "sheet-over-game")).toHaveLength(0);

    await press(root!.root.findByProps({ testID: "level-w1-1" }));
    const dock = root!.root.findByProps({ testID: "arcade-start-dock" });
    await press(dock.findAll(n => typeof n.props.onPress === "function" && /Show me & play/.test(textOf(n)))[0]);
    // The sheet shows the new lesson: the real flight, in 3D, with no reading needed.
    // The sheet loads the 3D lesson the first time it draws it (play/lessonEntry.tsx). Waiting for that is no tap.
    await act(async () => { await import("../src/arcade/games/fruit-bat-flight/play/ShowMe"); });
    const sheet = root!.root.findAll(n => n.props.testID === "sheet-over-game" && n.props.pointerEvents === "auto")[0];
    expect(sheet.findByProps({ testID: "flight-lesson" })).toBeDefined();
    expect(gl.stages.map(s => s.testID)).toEqual(["flight-lesson-gl"]);
    // The lesson plays the flight: a frame of it draws the Islander from the real rules.
    gl.stages[0].onFrame({} as never, 390, 292, 1 / 60);
    expect((gl.views.at(-1)!.view as FlightView).phase).toBe("start");
    gl.views = [];

    motion.hold = true;
    await press(button(/I.m ready/));
    // Only the game's own forest draws: the lesson let go of its surface as the sheet began to close.
    expect(gl.stages.map(s => s.testID)).toEqual(["flight3d-gl"]);
    motion.hold = false;
    await act(async () => { motion.held.splice(0).forEach(done => done()); });
    expect(gl.stages.map(s => s.testID)).toEqual(["flight3d-gl"]);

    // Playing W1-1: the next tap on the forest is the first lift.
    expect(gl.surface?.active).toBe(true);
    const board = gl.stages.find(s => s.testID === "flight3d-gl")!;
    board.onFrame({} as never, 390, 844, 1 / 60);
    const before = gl.views.at(-1)!.view as FlightView;
    expect(before.phase).toBe("start");
    // W1-1's own flight: its trees to pass, nothing passed yet.
    expect(before.target).toBe(flightLevel("w1-1")!.target);
    expect(before.passed).toBe(0);
    taps++;
    await act(async () => { gl.surface!.tap(); });
    board.onFrame({} as never, 390, 844, 1 / 60);
    const after = gl.views.at(-1)!;
    expect(after.moments).toContain("lift");
    expect((after.view as FlightView).phase).toBe("fly");
    expect((after.view as FlightView).vy).toBeGreaterThan(0);
    expect(taps).toBe(4);
  });
});

describe("the intro each place speaks (issue #196: the screen passes the level to Fruit Bat's speech)", () => {
  const button = (label: RegExp) => {
    const found = root!.root.findAll(n => typeof n.props.onPress === "function" && label.test(textOf(n)) && !n.props.disabled);
    expect(found.length, String(label)).toBeGreaterThan(0);
    return found[0];
  };
  const press = async (node: ReactTestInstance) => { await act(async () => { node.props.onPress(); }); };
  /** Opens a level, then "Show me & play" (the teaching sheet), "Hear how to play" and "I'm ready" (the start). */
  const walk = async (level: string, threeD: boolean) => {
    await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={bat} /></StoreProvider>); });
    // On the map, with no level chosen, nothing is said, and no start or teaching button is offered.
    expect(spoken).toEqual([]);
    expect(root!.root.findAll(n => n.props.testID === "arcade-start-dock")).toHaveLength(0);
    expect(root!.root.findAll(n => typeof n.props.onPress === "function" && /Show me|I.m ready|Hear how to play/.test(textOf(n)))).toHaveLength(0);
    // The level's world tab, then the level.
    const tab = `World ${bat.worlds.findIndex(w => level.startsWith(`${w.id}-`)) + 1}`;
    const tabs = root!.root.findAll(n => n.props.testID === "arcade-world-tabs")[0];
    await press(tabs.findAll(n => typeof n.props.onPress === "function" && textOf(n) === tab)[0]);
    await press(root!.root.findAll(n => n.props.testID === `level-${level}` && typeof n.props.onPress === "function")[0]);
    const dock = root!.root.findByProps({ testID: "arcade-start-dock" });
    await press(dock.findAll(n => typeof n.props.onPress === "function" && /Show me & play/.test(textOf(n)))[0]);
    await act(async () => { await import("../src/arcade/games/fruit-bat-flight/play/ShowMe"); });
    const taught = spoken.length;
    await press(button(/Hear how to play/));
    const heard = spoken.length;
    await press(button(/I.m ready/));
    // The round started: the sheet and the start dock are gone, and the 3D board is up only in a 3D world.
    expect(root!.root.findAll(n => n.props.testID === "sheet-over-game" && n.props.pointerEvents === "auto")).toHaveLength(0);
    expect(root!.root.findAll(n => n.props.testID === "arcade-start-dock")).toHaveLength(0);
    expect(gl.stages.map(s => s.testID)).toEqual(threeD ? ["flight3d-gl"] : []);
    return { teach: spoken.slice(0, taught), hear: spoken.slice(taught, heard), start: spoken.slice(heard) };
  };

  it("a Sunset Forest round, with its world switched on, asks for the new intro at the sheet, Hear how to play and the start", async () => {
    const said = await walk("w1-1", true);
    expect(said).toEqual({ teach: ["arcade-flight3d-intro"], hear: ["arcade-flight3d-intro"], start: ["arcade-flight3d-intro"] });
  });

  it("a round in a world still in 2D (W2 at the checkpoint) asks for today's intro at all three", async () => {
    // A profile with every Sunset Forest level at three stars, so W2 is open, and not yet shown how to play.
    const stars: Partial<Record<LevelId, Stars>> = Object.fromEntries(allLevelIds.filter(id => id.startsWith("w1-")).map(id => [id, 3]));
    const progress = { stars, openWorlds: openedWorlds(stars), best: 0, outfit: "island", unlockedOutfits: openedOutfits(stars), coached: false };
    expect(progress.openWorlds).toContain("w2");
    const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
    const arcade = { ...emptyArcade(), people: { tester: { ...emptyArcadeLearner(), games: { "fruit-bat-flight": progress } } } };
    db.raw = JSON.stringify({ ...emptySave(), learning, arcade });
    const said = await walk("w2-1", false);
    expect(said).toEqual({ teach: ["arcade-flight-intro"], hear: ["arcade-flight-intro"], start: ["arcade-flight-intro"] });
  });

  it("with no level, the start and the teaching lines are today's intro, with the switch on", () => {
    // The screen speaks only once a level is chosen (start() returns before speaking without one, and the
    // teaching buttons sit in the level's own card, dock and Pause sheet), so the no-level answer is asked directly.
    const play = arcadePlays["fruit-bat-flight"];
    expect(served.has("w1")).toBe(true);
    expect((play.startSpeech ?? play.speech)(false, false, undefined)).toBe("arcade-flight-intro");
    expect(play.speech(false, false, undefined)).toBe("arcade-flight-intro");
    expect(play.speech(false, true, undefined)).toBe("arcade-flight-intro");
    expect(play.speech(true, false, undefined)).toBe("arcade-flight-math");
  });
});
