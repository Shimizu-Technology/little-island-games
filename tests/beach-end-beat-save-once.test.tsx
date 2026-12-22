/**
 * BB1.24 (issue #292): the real 3D Beach Ball board inside the real arcade screen saves a match's result exactly
 * once, however its 1.60 s celebration is interrupted. The switch is the one the app ships for the gate build, so
 * World 1 and a later world both play the 3D beach, and the board comes through plays.tsx, `beach3DBoard`, Suspense
 * and the lazily loaded `BeachBoard3D`. The screen, the Store, the board, its run and the match rules are the app's
 * own. Only what Node can't draw stands in: the GL surface, the 3D beach and the native touch surface, plus the
 * "Show me" lesson, which this file never plays (tests/beach-first-match.test.tsx plays it).
 *
 * A match is brought to its last point by placing a score and a ball on the goal line into the very state object
 * the board last drew (as tests/beach-board.test.tsx does), and every frame after that is drawn by the test. The
 * 2D stand-in's checks stay in tests/arcade-end-beat-save-once.test.tsx until the 2D game is retired (BB1.25).
 */
import React, { createContext, useEffect, useRef } from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GLFrame } from "../src/arcade/kit3d/GLStage";
import type { ArcadeAction } from "../src/arcade/progress";
import type { BeachPlayState } from "../src/arcade/games/beach-ball/play/engine";

const gl = vi.hoisted(() => ({ stages: [] as { testID?: string; onFrame: GLFrame; active: boolean }[], states: [] as unknown[] }));
const db = vi.hoisted(() => ({ raw: null as string | null }));
const app = vi.hoisted(() => ({ foreground: null as null | ((value: boolean) => void) }));
// Every finish that reaches the store, in order. The store would also refuse a repeated round, so this is the count to trust.
const saves = vi.hoisted(() => ({ finishes: [] as Extract<ArcadeAction, { type: "finish" }>[] }));

vi.mock("../src/arcade/games/canoe-cargo/play/Backdrop", () => ({ CargoScene: () => null }));
vi.mock("../src/state/storage", () => ({
  storage: { get: async () => db.raw, set: async (raw: string) => { db.raw = raw; }, preserve: async () => {} },
}));
vi.mock("../src/arcade/saveAction", async importOriginal => {
  const real = await importOriginal<typeof import("../src/arcade/saveAction")>();
  return {
    ...real,
    applyArcadeAction: (...args: Parameters<typeof real.applyArcadeAction>) => {
      const next = real.applyArcadeAction(...args);
      if (args[1].type === "finish") saves.finishes.push(args[1]);
      return next;
    },
  };
});
vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => false }));
vi.mock("react-native", () => {
  class Value { constructor(public value: number) {} setValue(v: number) { this.value = v; } stopAnimation() {} interpolate() { return this; } }
  return {
    View: "View", Image: "Image", Text: "Text", TextInput: "TextInput", ScrollView: "ScrollView", Switch: "Switch",
    Pressable: "Pressable", Modal: "Modal", KeyboardAvoidingView: "KeyboardAvoidingView",
    Keyboard: { dismiss: () => {} },
    BackHandler: { addEventListener: () => ({ remove: () => {} }) },
    AccessibilityInfo: { sendAccessibilityEvent: () => {}, announceForAccessibility: () => {}, isScreenReaderEnabled: async () => false, addEventListener: () => ({ remove() {} }) },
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
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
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
// The app in front, until the test sends it to the background and back.
vi.mock("../src/arcade/loop", async importOriginal => {
  const { useState } = await import("react");
  return { ...await importOriginal<typeof import("../src/arcade/loop")>(), useArcadeForeground: () => { const [front, set] = useState(true); app.foreground = set; return front; } };
});
vi.mock("../src/arcade/games/fruit-bat-flight/Art", () => ({ ShellMedal: () => null }));
vi.mock("../src/arcade/games/fruit-bat-flight/FlightCanvasBoard", () => ({ FlightCanvasBoard: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/reef-builder/View", () => ({ ReefBoard: () => null }));
vi.mock("../src/arcade/games/shell-song/View", () => ({ SongBoard: () => null }));
vi.mock("../src/arcade/games/scrolling/Art", () => ({ Scenery: () => null }));
vi.mock("../src/arcade/games/scrolling/Teaching", () => ({ Rehearsal: () => null }));
vi.mock("../src/arcade/games/scrolling/Board", () => ({ ScrollBoard: () => null }));
vi.mock("../src/arcade/games/grid/Art", () => ({ GridBackdrop: () => null }));
// Today's 2D pictures, lesson and board. With the shipped switch no Beach Ball level draws them, and the test checks it.
vi.mock("../src/arcade/action/Art", () => ({ Scene: () => null }));
vi.mock("../src/arcade/action/Teaching", () => ({ Demo: () => null, actionInstruction: () => "" }));
vi.mock("../src/arcade/action/Playfield", () => ({ BeachBoard: function BeachBoard() { return null; } }));
// The GL surface, the 3D beach, the touch surface and the lesson draw nothing here.
vi.mock("../src/arcade/kit3d/GLStage", () => ({
  GLStage: (p: { testID?: string; onFrame: GLFrame; active: boolean }) => {
    gl.stages = [...gl.stages.filter(s => s.testID !== p.testID), p];
    useEffect(() => () => { gl.stages = gl.stages.filter(s => s.testID !== p.testID); }, [p.testID]);
    return null;
  },
}));
vi.mock("../src/arcade/games/beach-ball/three/BeachWorld", () => ({ BeachWorld: class { setAtmosphere() {} update() {} render() {} dispose() {} } }));
vi.mock("../src/arcade/games/beach-ball/play/Surface", () => ({ BeachSurface: () => null }));
vi.mock("../src/arcade/games/beach-ball/play/ShowMe", () => ({ BeachLesson: () => null }));
// The scene builder is real; the test only keeps each state it was given, to place the last point into the match.
vi.mock("../src/arcade/games/beach-ball/play/scene", async importOriginal => {
  const actual = await importOriginal<typeof import("../src/arcade/games/beach-ball/play/scene")>();
  return { ...actual, beachScene: (s: BeachPlayState, o: Parameters<typeof actual.beachScene>[1]) => { gl.states.push(s); return actual.beachScene(s, o); } };
});

const { ArcadeGameScreen } = await import("../src/arcade/ArcadeScreen");
const { arcadeGames } = await import("../src/arcade/registry");
const { StoreProvider, useStore } = await import("../src/state/Store");
const { emptySave, parseSave } = await import("../src/state/validation");
const { addLearner, selectLearner } = await import("../src/learn/learners");
const { StarReveal } = await import("../src/arcade/Juice");
const { BEACH_3D } = await import("../src/arcade/games/beach-ball/play/choose");
const { BeachBoard } = await import("../src/arcade/action/Playfield");
const { ballAt } = await import("../src/arcade/games/beach-ball/play/shape");
// The 3D board loads lazily the first time a round draws it. Its module loads once here, on the real clock, so the
// screen's lazy board can resolve while this file's clock stands still.
await import("../src/arcade/games/beach-ball/play/Board");
await import("../src/arcade/games/beach-ball/play/PauseMeter");

type Save = ReturnType<typeof emptySave>;
const FRAME = 1 / 60;
const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const latest = { save: null as Save | null };
function SaveProbe() { const { save } = useStore(); useEffect(() => { latest.save = save; }, [save]); return null; }
let root: ReturnType<typeof TestRenderer.create> | undefined;
// The clock moves only here, so a busy machine can't run out the celebration before the test looks inside it.
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"] });
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  gl.stages = []; gl.states = []; latest.save = null; saves.finishes = [];
  // A child on their own profile, with Helper off.
  db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, "Tester", "tester"), "tester") });
});
afterEach(async () => {
  try { if (root) await act(async () => { root!.unmount(); }); } finally {
    root = undefined;
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

// ── The screen, as a child uses it ─────────────────────────────────────────────────────────────
const pressables = (label: RegExp) => root!.root.findAll(n => typeof n.props.onPress === "function" && !n.props.disabled && (label.test(textOf(n)) || label.test(String(n.props.accessibilityLabel ?? ""))));
async function press(label: RegExp) {
  const found = pressables(label);
  expect(found.length, String(label)).toBeGreaterThan(0);
  await act(async () => { found[0].props.onPress(); });
}
async function flip(label: RegExp, value: boolean) {
  const found = root!.root.findAll(n => String(n.type) === "Switch" && label.test(String(n.props.accessibilityLabel)));
  expect(found, String(label)).toHaveLength(1);
  await act(async () => { found[0].props.onValueChange(value); });
}
const byTestID = (id: string) => root!.root.findAll(n => n.props.testID === id && typeof n.type === "string");
const resultCard = () => root!.root.findAll(n => n.props.testID === "arcade-result-card");
const cardStars = () => root!.root.findAllByType(StarReveal).map(n => n.props.stars as number);
const onMap = () => root!.root.findAll(n => n.props.testID === "arcade-world-tabs").length > 0;
const person = () => latest.save!.arcade!.people.tester;
async function background() { await act(async () => { app.foreground!(false); }); }
async function foreground() { await act(async () => { app.foreground!(true); }); }
/** What a saved round adds up to, without its round id: the same for every path, interrupted or not. */
const saved = () => saves.finishes.map(({ round: _round, ...rest }) => rest);
const tally = () => [...new Set(root!.root.findAll(n => /^Player 1 \d+ : \d+ Player 2$/.test(textOf(n))).map(textOf))];

const beach = arcadeGames.find(g => g.id === "beach-ball")!;
const stage = () => gl.stages.find(s => s.testID === "beach-gl");
/**
 * Frames from the GL surface: a 60th of a second each while the board is active, and no time while it is paused.
 * They stop once the board has gone, as it does when the result card takes its place.
 */
async function frames(count: number) {
  for (let i = 0; i < count && stage(); i++) await act(async () => { const s = stage()!; s.onFrame({} as never, 390, 844, s.active ? FRAME : 0); });
}
/** Lazily loaded modules arrive on the clock; waiting for them is no tap. */
async function settle(until: () => boolean) {
  for (let i = 0; i < 300 && !until(); i++) await wait(10);
  expect(until()).toBe(true);
}
async function openGame() {
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={beach}/><SaveProbe/></StoreProvider>); });
  await settle(() => root!.root.findAll(n => n.props.testID === "arcade-world-tabs").length > 0);
}
/** On the level map: the level's world, the level, then "2 players" for a family match, and the level's dare when asked. */
async function pickLevel(level: string, together: boolean, dare = false) {
  const tab = `World ${beach.worlds.findIndex(w => level.startsWith(`${w.id}-`)) + 1}`;
  const tabs = root!.root.findAll(n => n.props.testID === "arcade-world-tabs")[0];
  await act(async () => { tabs.findAll(n => typeof n.props.onPress === "function" && textOf(n) === tab)[0].props.onPress(); });
  await act(async () => { root!.root.findAll(n => n.props.testID === `level-${level}` && typeof n.props.onPress === "function")[0].props.onPress(); });
  if (together) await press(/^2 players$/);
  if (dare) await flip(/^Dare: /, true);
}
/** "Show me & play", then "I'm ready": the real 3D board loads, and a third of a second of the match is played. */
async function play(level: string, together: boolean, dare = false) {
  await pickLevel(level, together, dare);
  await press(/Show me & play/);
  await press(/I.m ready/);
  await settle(() => !!stage());
  expect(byTestID("beach-board")).toHaveLength(1);
  expect(root!.root.findAllByType(BeachBoard)).toHaveLength(0);
  await frames(20);
  expect(person().helper).toBe(false);
}
const goalBall = (scorer: 0 | 1) => ballAt(180, scorer === 0 ? -13.9 : 613.9, 0, scorer === 0 ? -300 : 300, 0, 240, 0, null);
/**
 * The match point is placed into the state the board last drew, with one ball crossing the goal line, so the next
 * frame scores the winning point and the 1.60 s celebration begins. Nothing more is saved yet.
 */
async function toCelebration(winner: 0 | 1, target: number) {
  const s = gl.states[gl.states.length - 1] as BeachPlayState, before = saves.finishes.length;
  expect(s.phase).toBe("play");
  Object.assign(s, { points: winner === 0 ? [target - 1, 0] : [0, target - 1], balls: [goalBall(winner)] });
  await frames(1);
  expect((gl.states[gl.states.length - 1] as BeachPlayState).phase).not.toBe("play");
  expect(saves.finishes).toHaveLength(before);
  expect(resultCard()).toHaveLength(0);
}
/** The rest of the celebration, on drawn frames: the board reports the result, and the screen opens its card. */
async function celebrationPlays() {
  await frames(105);
  await wait(50);
}
/** A fresh screen on the same fresh profile, for the next path. */
async function fresh() {
  await act(async () => { root!.unmount(); });
  root = undefined; saves.finishes = []; latest.save = null; gl.stages = []; gl.states = [];
  db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, "Tester", "tester"), "tester") });
}

describe("Beach Ball's real 3D board in the arcade screen, as the gate build ships it", () => {
  it("plays every world, Counting Coast and Free Play in 3D", () => {
    expect([...BEACH_3D]).toEqual(["w1", "w2", "w3", "w4", "w5", "w6", "learn", "endless"]);
  });

  for (const [level, target] of [["w1-1", 5], ["w5-1", 7]] as const) {
    describe(`a solo match on ${level}`, () => {
      /** The same match with nothing in the way: the save every other path must match. */
      async function baseline() {
        await openGame();
        await play(level, false);
        await toCelebration(0, target);
        await celebrationPlays();
        expect(resultCard()).toHaveLength(1);
        expect(saves.finishes).toHaveLength(1);
        const finish = saved()[0];
        expect(finish).toMatchObject({ game: "beach-ball", level, stars: 3 });
        // An unhelped round writes no helped flag at all.
        expect(finish.helped).not.toBe(true);
        expect(cardStars()).toEqual([3]);
        // Nothing more arrives once the card is open.
        await frames(60);
        await wait(2000);
        expect(saves.finishes).toHaveLength(1);
        await fresh();
        return finish;
      }
      function savedOnce(finish: ReturnType<typeof saved>[number]) {
        expect(saved()).toEqual([finish]);
        expect(person().games["beach-ball"]!.stars[level]).toBe(finish.stars);
        expect(person().rounds).toHaveLength(1);
      }

      it("leaving to the map from the Pause sheet during the celebration saves once, and coming back saves nothing more", async () => {
        const finish = await baseline();
        await openGame();
        await play(level, false);
        await toCelebration(0, target);
        await frames(30);
        await press(/^Pause$/);
        expect(saves.finishes).toHaveLength(0);
        await press(/^Back to level map$/);
        expect(onMap()).toBe(true);
        savedOnce(finish);
        await wait(2000);
        expect(resultCard()).toHaveLength(0);
        await pickLevel(level, false);
        await press(/^Map$/);
        savedOnce(finish);
      });

      it("going to the background during the celebration saves then, and is on the device; coming back and Resume open the card with no second save", async () => {
        const finish = await baseline();
        await openGame();
        await play(level, false);
        await toCelebration(0, target);
        await frames(30);
        await background();
        savedOnce(finish);
        const round = saves.finishes[0].round;
        await wait(50);
        expect(parseSave(db.raw!).arcade!.people.tester.rounds).toContain(round);
        // Paused frames move nothing.
        await frames(120);
        expect(resultCard()).toHaveLength(0);
        await foreground();
        await background();
        await foreground();
        savedOnce(finish);
        await press(/Resume play/);
        await frames(2);
        await wait(50);
        expect(resultCard()).toHaveLength(1);
        expect(cardStars()).toEqual([finish.stars]);
        savedOnce(finish);
      });
    });
  }

  describe("W2-1 with its dare chosen, where a saved round says whether Helper was used", () => {
    it("Helper switched on during the celebration leaves the saved match unhelped, and counts from the next match", async () => {
      // The same match with nothing in the way: one save, with the dare and no Helper.
      await openGame();
      await play("w2-1", false, true);
      await toCelebration(0, 5);
      await celebrationPlays();
      expect(resultCard()).toHaveLength(1);
      const finish = saved()[0];
      expect(saved()).toHaveLength(1);
      expect(finish).toMatchObject({ game: "beach-ball", level: "w2-1", stars: 3, helped: false });
      expect(finish.dare).toBeTypeOf("number");
      await fresh();

      await openGame();
      await play("w2-1", false, true);
      await toCelebration(0, 5);
      await frames(30);
      await press(/^Pause$/);
      await flip(/^Helper$/, true);
      expect(person().helper).toBe(true);
      await press(/Resume play/);
      await frames(2);
      await wait(50);
      expect(resultCard()).toHaveLength(1);
      expect(saved()).toEqual([finish]);
      expect(person().rounds).toHaveLength(1);
      // The next match starts with Helper on, so its save is a helped one.
      await press(/^Play again$/);
      await settle(() => !!stage());
      await frames(20);
      expect((gl.states[gl.states.length - 1] as BeachPlayState).helper).toBe(true);
      await toCelebration(0, 5);
      await celebrationPlays();
      expect(saves.finishes).toHaveLength(2);
      expect(saved()[1]).toMatchObject({ game: "beach-ball", level: "w2-1", helped: true });
    });
  });

  describe("a two-player match on w1-1, where the header is hidden and Pause is the board's own", () => {
    it("draws the board's own Pause and hides the header's", async () => {
      await openGame();
      await play("w1-1", true);
      expect(byTestID("beach-pause")).toHaveLength(1);
      expect(pressables(/^Map$/)).toHaveLength(0);
    });

    it("leaving to the map from the board's Pause during the celebration adds one win and saves once", async () => {
      await openGame();
      await play("w1-1", true);
      await toCelebration(0, 5);
      await frames(30);
      await act(async () => { byTestID("beach-pause")[0].props.onPress(); });
      expect(saves.finishes).toHaveLength(0);
      await press(/^Back to level map$/);
      expect(onMap()).toBe(true);
      expect(saves.finishes).toHaveLength(1);
      expect(saved()[0]).toMatchObject({ game: "beach-ball", level: "w1-1" });
      expect(saved()[0].helped).not.toBe(true);
      await wait(2000);
      await pickLevel("w1-1", false);
      expect(root!.root.findAll(n => textOf(n) === "Family match · 1 : 0").length).toBeGreaterThan(0);
      expect(saves.finishes).toHaveLength(1);
    });

    it("the match tally counts a win once through a background during the celebration, coming back twice and Resume, and the next match adds one more", async () => {
      await openGame();
      await play("w1-1", true);
      await toCelebration(0, 5);
      await frames(30);
      await background();
      expect(saves.finishes).toHaveLength(1);
      await foreground();
      await background();
      await foreground();
      await press(/Resume play/);
      await frames(2);
      await wait(50);
      expect(resultCard()).toHaveLength(1);
      expect(tally()).toEqual(["Player 1 1 : 0 Player 2"]);
      expect(saves.finishes).toHaveLength(1);
      // The next match ends with nothing in the way: one more win for Player 2, and one more save.
      await press(/^Play again$/);
      await settle(() => !!stage());
      await frames(20);
      await toCelebration(1, 5);
      await celebrationPlays();
      expect(tally()).toEqual(["Player 1 1 : 1 Player 2"]);
      expect(saves.finishes).toHaveLength(2);
    });
  });
});
