/**
 * Journey 1, "First toss" (PP1.15, issue #239), with World 1 switched on in this file (the app ships World 1 and
 * Endless on since PP1.11). A child on a profile that has never played Palm Patrol opens it and plays W1-1: from the open game,
 * the fourth tap or slide tosses the first coconut net, with no adult help. The path is the level, "Show me & play",
 * "I'm ready", then a touch on the beach. The count is of every tap and slide the child makes after the game opens;
 * waiting for a lazily loaded module or for drawn frames is no tap. The screen, the sheet, the lesson, the board and
 * the round are the app's own; only the GL surfaces, the 3D stages and the native touch surface are stand-ins that
 * record what they are given.
 */
import React, { createContext, useEffect } from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadeGames } from "../src/arcade/registry";
import { emptyArcade, emptyArcadeLearner, openedOutfits, openedWorlds } from "../src/arcade/progress";
import { palmLevels } from "../src/arcade/games/palm-patrol/engine";
import type { LevelId } from "../src/arcade/types";
import { StoreProvider } from "../src/state/Store";
import { emptySave } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";
import type { PatrolView } from "../src/arcade/games/palm-patrol/patrol/view";
import type { PatrolSurfaceProps } from "../src/arcade/games/palm-patrol/play/touchSurface";
import type { GLFrame } from "../src/arcade/kit3d/GLStage";
import { SLIDE_END_X } from "../src/arcade/games/palm-patrol/play/lesson";

const motion = vi.hoisted(() => ({ hold: false, held: [] as (() => void)[] }));
const gl = vi.hoisted(() => ({
  stages: [] as { testID?: string; onFrame: GLFrame; active: boolean }[],
  views: [] as { stage: string; view: { husks?: unknown[] } }[],
  launchers: [] as string[],
  surface: null as null | PatrolSurfaceProps,
}));
const sound = vi.hoisted(() => ({ tones: [] as string[] }));
const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

// World 1 switched on for this file, whatever the app ships with (World 1 and Endless since PP1.11).
vi.mock("../src/arcade/games/palm-patrol/play/switch", () => ({ PALM_3D: new Set(["w1"]) }));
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
// Palm Patrol's World 1 has its own lesson, so the shared teaching page never shows here.
vi.mock("../src/arcade/Teaching", () => ({ Teaching: () => null }));
vi.mock("../src/arcade/TreasureArt", () => ({ ChestArt: () => null }));
vi.mock("../src/arcade/audio", () => ({ useArcadeAudio: () => ({ say() {}, tone(key: string) { sound.tones.push(key); } }) }));
vi.mock("../src/arcade/breakClock", () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
vi.mock("../src/arcade/loop", () => ({ useArcadeForeground: () => true }));
vi.mock("../src/arcade/games/fruit-bat-flight/Art", () => ({ ShellMedal: () => null }));
vi.mock("../src/islander/rig/Islander", () => ({ Islander: "Islander", IslanderDesk: "IslanderDesk" }));
vi.mock("../src/arcade/games/rail-parade/play/PauseMeter", () => ({ RailPauseMeter: () => null }));
vi.mock("../src/arcade/games/palm-patrol/play/PauseMeter", () => ({ PalmPauseMeter: () => null }));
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
vi.mock("../src/arcade/games/palm-patrol/play/scene", () => ({
  PatrolStage: class {
    grove = { setAtmosphere() {} };
    constructor(_look: unknown, setup: { launcher: string }) { gl.launchers.push(setup.launcher); }
    update(view: PatrolView) { gl.views.push({ stage: "patrol", view }); }
    render() {}
    dispose() {}
  },
}));
vi.mock("../src/arcade/games/palm-patrol/play/Surface", () => ({
  PatrolSurface: (p: PatrolSurfaceProps) => {
    gl.surface = p;
    return null;
  },
}));

const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const palm = arcadeGames.find(g => g.id === "palm-patrol")!;
let root: ReturnType<typeof TestRenderer.create> | undefined;

/** A profile that has never played Palm Patrol, or one that has: stars, launcher designs open, one chosen, and today's "Show me" finished. */
function profile(played = false) {
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  const stars: Partial<Record<LevelId, 1 | 2 | 3>> = Object.fromEntries(palmLevels.filter(l => l.world !== "learn").slice(0, 20).map(l => [l.id, 3]));
  const progress = { stars, openWorlds: openedWorlds(stars), best: 12, outfit: "explorer" as const, unlockedOutfits: openedOutfits(stars), coached: true };
  const arcade = played ? { ...emptyArcade(), people: { tester: { ...emptyArcadeLearner(), games: { "palm-patrol": progress } } } } : undefined;
  db.raw = JSON.stringify({ ...emptySave(), learning, ...(arcade ? { arcade } : {}) });
}
const press = async (node: ReactTestInstance) => { await act(async () => { node.props.onPress(); }); };
/** The sheet and the round load the 3D lesson and board the first time they draw them. Waiting for that is no tap. */
const loads = async () => { await act(async () => { await import("../src/arcade/games/palm-patrol/play/ShowMe"); await import("../src/arcade/games/palm-patrol/play/Board"); }); };
const button = (label: RegExp, within: ReactTestInstance = root!.root) => {
  const found = within.findAll(n => typeof n.props.onPress === "function" && label.test(textOf(n)) && !n.props.disabled);
  expect(found.length, String(label)).toBeGreaterThan(0);
  return found[0];
};
const openSheet = () => root!.root.findAll(n => n.props.testID === "sheet-over-game" && n.props.pointerEvents === "auto");
const lessons = () => root!.root.findAll(n => n.props.testID === "palm-lesson");
const surfaces = () => gl.stages.map(s => s.testID).sort();
const open = async () => {
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={palm} /></StoreProvider>); });
  // The game is open, on its map, and nothing waits to be closed.
  expect(root!.root.findAll(n => n.props.testID === "sheet-over-game")).toHaveLength(0);
};
const draw = async (id: string, frames: number) => {
  const stage = gl.stages.find(s => s.testID === id)!;
  for (let i = 0; i < frames; i++) await act(async () => { stage.onFrame({} as never, 390, 782, 1 / 60); });
};
const tossed = () => sound.tones.filter(t => t === "palm-toss").length;

beforeEach(() => {
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  Object.assign(gl, { stages: [], views: [], launchers: [], surface: null });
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

describe("Journey 1: from opening Palm Patrol to the first coconut net", () => {
  it("takes four: W1-1, Show me & play, I'm ready, and a touch on the beach, which tosses the first net", async () => {
    profile();
    let taps = 0;
    await open();

    taps++;
    await press(root!.root.findByProps({ testID: "level-w1-1" }));
    taps++;
    await press(button(/Show me & play/, root!.root.findByProps({ testID: "arcade-start-dock" })));
    await loads();
    // The sheet shows the 3D lesson: the real game, with no reading needed, and it makes no sound.
    expect(openSheet()[0].findAllByProps({ testID: "palm-lesson" }).length).toBeGreaterThan(0);
    expect(surfaces()).toEqual(["palm-lesson-gl"]);
    await draw("palm-lesson-gl", 60);
    // A second in, the lesson's thumb has slid the Islander and a net has caught a swooping beetle.
    const shown = gl.views.at(-1)!.view as PatrolView;
    expect(shown.islander.x).toBe(SLIDE_END_X);
    expect(shown.beetles.some(b => b.netted !== null)).toBe(true);
    expect(lessons()[0].findAll(n => n.props.testID === "palm-lesson-thumb").length).toBeGreaterThan(0);
    expect(sound.tones).toEqual([]);
    // The sheet takes a moment to close over the game: hold that moment.
    motion.hold = true;
    taps++;
    await press(button(/I.m ready/));
    // Only the game's own grove draws: the lesson let go of its surface as the sheet began to close.
    await loads();
    expect(surfaces()).toEqual(["patrol-gl"]);
    motion.hold = false;
    await act(async () => { motion.held.splice(0).forEach(done => done()); });
    expect(surfaces()).toEqual(["patrol-gl"]);

    // Playing W1-1, no net tossed yet: the next touch on the beach is the child's fourth, and it tosses.
    await draw("patrol-gl", 2);
    expect(tossed()).toBe(0);
    expect(gl.surface?.active).toBe(true);
    taps++;
    // The child puts a thumb down on the sand under their Islander, in the middle of the beach.
    await act(async () => { gl.surface!.down(1, 195); });
    await draw("patrol-gl", 1);
    expect(tossed()).toBe(1);
    expect((gl.views.at(-1)!.view.husks ?? []).length).toBe(1);
    expect(taps).toBe(4);
  });

  it("tosses on that same fourth touch even when it lands far across the beach: the Islander runs there, then tosses", async () => {
    profile();
    await open();
    await press(root!.root.findByProps({ testID: "level-w1-1" }));
    await press(button(/Show me & play/, root!.root.findByProps({ testID: "arcade-start-dock" })));
    await loads();
    await press(button(/I.m ready/));
    await loads();
    await draw("patrol-gl", 2);
    await act(async () => { gl.surface!.down(1, 30); });
    for (let i = 0; i < 30 && !tossed(); i++) await draw("patrol-gl", 1);
    // Its first net leaves from where the thumb landed, at the left of the beach: none was wasted on the way there.
    expect(tossed()).toBe(1);
    const husks = (gl.views.at(-1)!.view.husks ?? []) as { x: number }[];
    expect(husks).toHaveLength(1);
    expect(husks[0].x).toBeLessThan(60);
  });
});

describe("a profile that already finished today's Show me", () => {
  it("goes straight to the round, with no lesson on the way in", async () => {
    profile(true);
    await open();
    await press(root!.root.findByProps({ testID: "level-w1-1" }));
    await press(button(/Let.s play/, root!.root.findByProps({ testID: "arcade-start-dock" })));
    await loads();
    expect(openSheet()).toHaveLength(0);
    expect(lessons()).toHaveLength(0);
    expect(surfaces()).toEqual(["patrol-gl"]);
  });

  it("can play the new lesson from How to play, with Coco's launcher in the saved design", async () => {
    profile(true);
    await open();
    await press(root!.root.findByProps({ testID: "level-w1-1" }));
    await press(button(/How to play · show me/));
    await loads();
    expect(openSheet()[0].findAllByProps({ testID: "palm-lesson" }).length).toBeGreaterThan(0);
    expect(surfaces()).toEqual(["palm-lesson-gl"]);
    await draw("palm-lesson-gl", 1);
    expect(gl.launchers).toEqual(["explorer"]);
    // Watching it again changes nothing saved: "I'm ready" closes the sheet and leaves the card.
    await press(button(/I.m ready/));
    expect(openSheet()).toHaveLength(0);
    expect(surfaces()).toEqual([]);
  });
});
