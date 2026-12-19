/**
 * Journey 1, "First parade" (p1.08, issue #217), with World 1 switched on in this file (the app
 * ships it on from the checkpoint, p1.11). A child on a profile that has never played Rail Parade opens it and
 * plays W1-1: from the open game, the fourth tap or swipe at most starts the parade. The path is the
 * level, "Show me & play", "I'm ready", then a swipe on the garden. A profile that already finished
 * today's "Show me" is not shown the new one on the way in (no new saved flag), and can play it from
 * How to play. The screen, the sheet, the lesson, the board and the round are the app's own; only
 * the GL surfaces, the 3D stage and the native touch surface are stand-ins that record what they
 * are given.
 */
import React, { createContext, useEffect } from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadeGames } from "../src/arcade/registry";
import { emptyArcade, emptyArcadeLearner, openedOutfits, openedWorlds } from "../src/arcade/progress";
import { railLevels } from "../src/arcade/games/rail-parade/engine";
import type { LevelId } from "../src/arcade/types";
import { StoreProvider } from "../src/state/Store";
import { emptySave } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";
import type { ParadeState } from "../src/arcade/games/rail-parade/parade/engine";
import type { ParadeSurfaceProps } from "../src/arcade/games/rail-parade/play/touchSurface";
import type { GLFrame } from "../src/arcade/kit3d/GLStage";

const motion = vi.hoisted(() => ({ hold: false, held: [] as (() => void)[] }));
const gl = vi.hoisted(() => ({
  stages: [] as { testID?: string; onFrame: GLFrame; active: boolean }[],
  state: null as null | ParadeState,
  outfits: [] as string[],
  surface: null as null | ParadeSurfaceProps,
}));
const sound = vi.hoisted(() => ({ tones: [] as string[] }));
const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

// World 1 switched on for this file, as the app ships it from the checkpoint (p1.11).
vi.mock("../src/arcade/games/rail-parade/play/choose", async importOriginal => {
  const real = await importOriginal<typeof import("../src/arcade/games/rail-parade/play/choose")>();
  (real.RAIL_3D as Set<string>).add("w1");
  return real;
});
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
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("../src/components/Audio", () => ({ AudioPreferences: createContext({}) }));
vi.mock("../src/components/motion", () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => false }));
vi.mock("../src/components/Settings", () => ({ Settings: () => null }));
vi.mock("../src/components/SaveStatus", () => ({ SaveStatus: () => null }));
vi.mock("../src/islander/Companion", () => ({ Companion: "Companion" }));
vi.mock("../src/personalization/LearnerChip", () => ({ LearnerChip: () => null }));
vi.mock("../src/badges/ResultCard", () => ({ BadgeResultCard: () => null }));
vi.mock("../src/arcade/PlayScene", () => ({ PlayScene: "PlayScene" }));
// Rail Parade's World 1 has its own lesson, so the shared teaching page never shows here.
vi.mock("../src/arcade/Teaching", () => ({ Teaching: () => null }));
vi.mock("../src/arcade/TreasureArt", () => ({ ChestArt: () => null }));
vi.mock("../src/arcade/audio", () => ({ useArcadeAudio: () => ({ say() {}, tone(key: string) { sound.tones.push(key); } }) }));
vi.mock("../src/arcade/breakClock", () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
vi.mock("../src/arcade/loop", () => ({ useArcadeForeground: () => true }));
vi.mock("../src/arcade/games/fruit-bat-flight/Art", () => ({ ShellMedal: () => null }));
vi.mock("../src/islander/rig/Islander", () => ({ Islander: "Islander", IslanderDesk: "IslanderDesk" }));
vi.mock("../src/arcade/games/rail-parade/play/PauseMeter", () => ({ RailPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/Board", () => ({ CrossingBoard: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/ShowMe", () => ({ CrossingLesson: () => null }));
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
vi.mock("../src/arcade/kit3d/GLStage", () => ({
  GLStage: (p: { testID?: string; onFrame: GLFrame; active: boolean }) => {
    gl.stages = [...gl.stages.filter(s => s.testID !== p.testID), p];
    // An unmounted surface draws nothing more, so it leaves the list.
    useEffect(() => () => { gl.stages = gl.stages.filter(s => s.testID !== p.testID); }, [p.testID]);
    return null;
  },
}));
vi.mock("../src/arcade/games/rail-parade/play/scene", () => ({
  ParadeStage: class {
    garden = { framing: null, sky: null, setAtmosphere() {} };
    constructor(setup: { outfit: string }) { gl.outfits.push(setup.outfit); }
    update(state: ParadeState) { gl.state = state; }
    render() {}
    dispose() {}
  },
}));
vi.mock("../src/arcade/games/rail-parade/play/Surface", () => ({
  ParadeSurface: (p: ParadeSurfaceProps) => {
    gl.surface = p;
    return null;
  },
}));

const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const rail = arcadeGames.find(g => g.id === "rail-parade")!;
let root: ReturnType<typeof TestRenderer.create> | undefined;

/** A profile that has never played Rail Parade, or one that has: stars, Rilla's outfits open, one worn, and today's "Show me" finished. */
function profile(played = false) {
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  const stars: Partial<Record<LevelId, 1 | 2 | 3>> = Object.fromEntries(railLevels.filter(l => l.world !== "learn").slice(0, 20).map(l => [l.id, 3]));
  const progress = { stars, openWorlds: openedWorlds(stars), best: 12, outfit: "explorer" as const, unlockedOutfits: openedOutfits(stars), coached: true };
  const arcade = played ? { ...emptyArcade(), people: { tester: { ...emptyArcadeLearner(), games: { "rail-parade": progress } } } } : undefined;
  db.raw = JSON.stringify({ ...emptySave(), learning, ...(arcade ? { arcade } : {}) });
}
const press = async (node: ReactTestInstance) => { await act(async () => { node.props.onPress(); }); };
/** The sheet loads the 3D lesson the first time it draws it (play/lazy.tsx). Waiting for that is no tap or swipe. */
const lessonLoads = async () => { await act(async () => { await import("../src/arcade/games/rail-parade/play/ShowMe"); }); };
const button = (label: RegExp, within: ReactTestInstance = root!.root) => {
  const found = within.findAll(n => typeof n.props.onPress === "function" && label.test(textOf(n)) && !n.props.disabled);
  expect(found.length, String(label)).toBeGreaterThan(0);
  return found[0];
};
const openSheet = () => root!.root.findAll(n => n.props.testID === "sheet-over-game" && n.props.pointerEvents === "auto");
const lessons = () => root!.root.findAll(n => n.props.testID === "parade-lesson");
const surfaces = () => gl.stages.map(s => s.testID).sort();
const open = async () => {
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={rail} /></StoreProvider>); });
  // The game is open, on its map, and nothing waits to be closed.
  expect(root!.root.findAll(n => n.props.testID === "sheet-over-game")).toHaveLength(0);
};
const drawLesson = (frames: number) => {
  const lesson = gl.stages.find(s => s.testID === "parade-lesson-gl")!;
  for (let i = 0; i < frames; i++) lesson.onFrame({} as never, 330, 440, 1 / 60);
};

beforeEach(() => {
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  Object.assign(gl, { stages: [], state: null, outfits: [], surface: null });
  sound.tones = [];
  motion.hold = false;
  motion.held = [];
  Object.assign(viewport, { width: 390, height: 844, fontScale: 1 });
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.unstubAllGlobals();
});

describe("Journey 1: from opening Rail Parade to the first parade move", () => {
  it("takes four: W1-1, Show me & play, I'm ready, and a swipe on the garden", async () => {
    profile();
    let taps = 0;
    await open();

    taps++;
    await press(root!.root.findByProps({ testID: "level-w1-1" }));
    taps++;
    await press(button(/Show me & play/, root!.root.findByProps({ testID: "arcade-start-dock" })));
    await lessonLoads();
    // The sheet shows the 3D lesson: the real parade, with no reading needed, and its sounds are its own to keep.
    expect(openSheet()[0].findAllByProps({ testID: "parade-lesson" }).length).toBeGreaterThan(0);
    expect(surfaces()).toEqual(["parade-lesson-gl"]);
    drawLesson(240);
    expect(gl.state?.level).toBe("w1-1");
    // Four seconds in, the lesson has played out: two chicks have joined, and it made no sound.
    expect(gl.state?.collected).toBe(2);
    expect(gl.state?.body).toHaveLength(5);
    expect(sound.tones).toEqual([]);
    // The sheet takes a moment to close over the game: hold that moment.
    motion.hold = true;
    taps++;
    await press(button(/I.m ready/));
    expect(root!.root.findAll(n => n.props.testID === "sheet-over-game").length).toBeGreaterThan(0);
    // Only the game's own garden draws: the lesson let go of its surface as the sheet began to close.
    expect(surfaces()).toEqual(["parade-gl"]);
    motion.hold = false;
    await act(async () => { motion.held.splice(0).forEach(done => done()); });
    expect(surfaces()).toEqual(["parade-gl"]);

    // Playing W1-1, waiting for the first swipe: the next swipe on the garden starts the parade.
    const board = gl.stages.find(s => s.testID === "parade-gl")!;
    await act(async () => { board.onFrame({} as never, 390, 844, 1 / 60); });
    expect(gl.state?.level).toBe("w1-1");
    expect(gl.state?.phase).toBe("wait");
    expect(gl.surface?.active).toBe(true);
    taps++;
    await act(async () => { gl.surface!.down(1, 200, 500); gl.surface!.move(1, 240, 500); gl.surface!.up(1); });
    await act(async () => { board.onFrame({} as never, 390, 844, 1 / 60); });
    expect(gl.state?.phase).toBe("step");
    expect(gl.state?.cue).toBe("go");
    expect(gl.state?.direction).toBe("right");
    expect(taps).toBeLessThanOrEqual(4);
  });
});

describe("a profile that already finished today's Show me", () => {
  it("goes straight to the round, with no lesson on the way in", async () => {
    profile(true);
    await open();
    await press(root!.root.findByProps({ testID: "level-w1-1" }));
    await press(button(/Let.s play/, root!.root.findByProps({ testID: "arcade-start-dock" })));
    expect(openSheet()).toHaveLength(0);
    expect(lessons()).toHaveLength(0);
    expect(surfaces()).toEqual(["parade-gl"]);
  });

  it("can play the new lesson from How to play, with Rilla in the saved outfit", async () => {
    profile(true);
    await open();
    await press(root!.root.findByProps({ testID: "level-w1-1" }));
    await press(button(/How to play · show me/));
    await lessonLoads();
    expect(openSheet()[0].findAllByProps({ testID: "parade-lesson" }).length).toBeGreaterThan(0);
    expect(surfaces()).toEqual(["parade-lesson-gl"]);
    drawLesson(1);
    expect(gl.outfits).toEqual(["explorer"]);
    // Watching it again changes nothing saved: "I'm ready" closes the sheet and leaves the card.
    await press(button(/I.m ready/));
    expect(openSheet()).toHaveLength(0);
    expect(surfaces()).toEqual([]);
    // And from the Pause sheet in the round.
    await press(button(/Let.s play/, root!.root.findByProps({ testID: "arcade-start-dock" })));
    await press(root!.root.findAll(n => n.props.accessibilityLabel === "Pause" && typeof n.props.onPress === "function")[0]);
    await press(button(/^How to play$/));
    expect(openSheet().some(s => s.findAllByProps({ testID: "parade-lesson" }).length > 0)).toBe(true);
  });
});
