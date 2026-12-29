/**
 * BB1.12 (issue #280): a round whose result was fixed by `onEnd` is saved at most once, and is saved before the screen leaves it.
 *
 * A child plays to the end of a round on the real arcade screen, and something interrupts the beat between the end of
 * play and the result card: the Pause sheet's "Back to level map", the header's leave, the app going to the background
 * and back, or the app going to the background and never coming back. Every path saves the round exactly once, with the
 * same stars, score, facts, Helper flag and dare credit as a round that finished with nothing in the way.
 *
 * Palm Patrol's Crown celebration (PP1.18, issue #421) is the same kind of beat, on a level with no dare.
 *
 * Crab Crossing and Reef Builder play on their real boards with real taps and drawn frames. Beach Ball's 3D board is not
 * built yet (BB1.13), so a small stand-in board takes its place: it fixes its result with `onEnd(fixed)` and runs a 1.60 s
 * celebration that freezes while paused and finishes at once on Resume, the way the spec says Beach Ball's will. Lagoon
 * Run plays on its real board with its own controls. Every save is counted where it reaches the store, so a second save
 * would show even where the store itself would refuse a repeated round.
 */
import React, { createContext, useEffect, useRef } from "react";
import { readFileSync } from "node:fs";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadePlays } from "../src/arcade/plays";
import { arcadeGames } from "../src/arcade/registry";
import { arcadeDareBank, daresFor, dareRef } from "../src/arcade/dares";
import { dareMarked } from "../src/arcade/saveAction";
import type { ArcadeAction } from "../src/arcade/progress";
import { StarReveal } from "../src/arcade/Juice";
import { StoreProvider, useStore } from "../src/state/Store";
import { emptySave, parseSave, type Save } from "../src/state/validation";
import { progressFor } from "../src/state/challengeDrafts";
import { unpack } from "../src/state/saveBits";
import { addLearner, selectLearner } from "../src/learn/learners";
import { HOP_AND_REACT, nextGoal, planCrossing } from "../src/arcade/games/crab-crossing/crossing/bot";
import { crossingWorld, type CrossingState } from "../src/arcade/games/crab-crossing/crossing/engine";
import { REACTION_TICKS, TICKS_PER_SECOND } from "../src/arcade/games/crab-crossing/crossing/tuning";
import { runFrame, type RunInput, type RunState } from "../src/arcade/games/lagoon-run/track/engine";
import type { Direction } from "../src/arcade/games/grid/rules";
import type { GLFrame } from "../src/arcade/kit3d/GLStage";
import { PatrolRun } from "../src/arcade/games/palm-patrol/play/controller";
import { CROWN_BEAT_TICKS, END_BEAT_TICKS } from "../src/arcade/games/palm-patrol/patrol/tuning";
import type { PatrolSurfaceProps } from "../src/arcade/games/palm-patrol/play/touchSurface";
import { groveFraming, groveToScreen } from "../src/arcade/games/palm-patrol/three/view";
import { aimFor, real as patrol } from "./helpers/patrol";
import type { ArcadeResult } from "../src/arcade/types";
import { reefRecordKey } from "../src/state/reefRecords";
import { withReef3D } from "../src/arcade/games/reef-builder/play/entry";
import { reef3DParts } from "../src/arcade/games/reef-builder/play/Round3D";
import { double } from "./helpers/reef-record-double";
import { boardFrameOf, dragCoral } from "./helpers/reef-3d-finger";
import { reefBeforeWin } from "./reef-3d-finish-scenario";

const gl = vi.hoisted(() => ({ stages: [] as { testID?: string; onFrame: GLFrame; active: boolean }[], crossing: null as null | { state: unknown }, lagoon: null as unknown, sand: null as null | PatrolSurfaceProps }));
const db = vi.hoisted(() => ({ raw: null as string | null }));
const app = vi.hoisted(() => ({ foreground: null as null | ((value: boolean) => void) }));
// Every finish that reaches the store, in order. The store would also refuse a repeated round, so this is the count to trust.
// While `refuse` is set, the store turns a finish away, as a full or failing device would.
const saves = vi.hoisted(() => ({ finishes: [] as Extract<ArcadeAction, { type: "finish" }>[], refuse: false }));
// The stand-in Beach Ball board's controls: the test ends the match, and the board reports what it was given.
const beach = vi.hoisted(() => ({ win: null as null | ((winner: 0 | 1, rally: number) => void), helper: null as null | boolean }));

vi.mock("../src/arcade/games/canoe-cargo/play/Backdrop", () => ({ CargoScene: () => null }));
vi.mock("../src/arcade/games/reef-builder/play/choose", async importOriginal => ({
  ...await importOriginal<typeof import("../src/arcade/games/reef-builder/play/choose")>(), REEF_3D: new Set(),
}));
vi.mock("../src/state/storage", () => ({
  storage: { get: async () => db.raw, set: async (raw: string) => { db.raw = raw; }, preserve: async () => {} },
}));
vi.mock("../src/state/reefRecordStorage", async () => ({ reefRecordStorage: (await import("./helpers/reef-record-double")).double.storage }));
vi.mock("../src/arcade/games/reef-builder/three/LagoonWorld", () => ({ LagoonWorld: class { update() {} render() {} dispose() {} } }));
vi.mock("../src/arcade/saveAction", async importOriginal => {
  const real = await importOriginal<typeof import("../src/arcade/saveAction")>();
  return {
    ...real,
    applyArcadeAction: (...args: Parameters<typeof real.applyArcadeAction>) => {
      if (args[1].type === "finish" && saves.refuse) return args[0];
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
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaInsetsContext: createContext(null) }));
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
// Reef Builder's "Show me" is the shared teaching page: here, only its play button.
vi.mock("../src/arcade/Teaching", async () => {
  const { createElement } = await import("react");
  return { Teaching: ({ onPlay }: { onPlay: () => void }) => createElement("Pressable", { onPress: onPlay, accessibilityLabel: "I’m ready" }) };
});
vi.mock("../src/arcade/TreasureArt", () => ({ ChestArt: () => null }));
vi.mock("../src/arcade/audio", () => ({ useArcadeAudio: () => ({ say() {}, tone() {} }) }));
vi.mock("../src/arcade/breakClock", () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
// The app in front, until the test sends it to the background and back.
vi.mock("../src/arcade/loop", async importOriginal => {
  const { useState } = await import("react");
  return { ...await importOriginal<typeof import("../src/arcade/loop")>(), useArcadeForeground: () => { const [front, set] = useState(true); app.foreground = set; return front; } };
});
vi.mock("../src/arcade/games/fruit-bat-flight/Art", () => ({ ShellMedal: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/ShowMe", () => ({ CrossingLesson: () => null }));
vi.mock("../src/arcade/games/shell-song/View", () => ({ SongBoard: () => null }));
vi.mock("../src/arcade/games/scrolling/Art", () => ({ Scenery: () => null }));
vi.mock("../src/arcade/games/scrolling/Teaching", () => ({ Rehearsal: () => null }));
vi.mock("../src/arcade/games/grid/Art", () => ({ GridBackdrop: () => null }));
vi.mock("../src/arcade/action/Art", () => ({ Scene: () => null }));
// The stand-in for Beach Ball's 3D board, loaded lazily in its place: the match ends when the test says, the result is
// fixed with `onEnd(fixed)`, and a 1.60 s celebration holds the result card. The celebration freezes while the board is
// inactive, and coming back finishes it at once, with no count, as the real board does
// (tests/beach-end-beat-save-once.test.tsx plays the real one). Until BB1.25 this stood in for the 2D board.
vi.mock("../src/arcade/games/beach-ball/play/Board", async () => {
  const { useEffect: effect, useRef: ref, useState: state } = await import("react");
  type Fixed = { result: ArcadeResult; helped: boolean; winner: 0 | 1 };
  function BeachBoard3D({ active, helper, onEnd, onResult, onPause }: { active: boolean; helper: boolean; onEnd?: (fixed: Fixed) => void; onResult: (r: ArcadeResult, helped?: boolean, winner?: 0 | 1 | null) => void; onPause?: () => void }) {
    const [over, setOver] = state<Fixed | null>(null), frozen = ref(false), reported = ref(false);
    beach.helper = helper;
    beach.win = (winner, rally) => setOver({ helped: helper, winner, result: { cleared: true, outcome: "cleared", stars: 3, score: 610, detail: "What a splash!", facts: { rally } } });
    effect(() => { if (over) onEnd?.(over); }, [over, onEnd]);
    effect(() => {
      if (!over || reported.current) return;
      if (!active) { frozen.current = true; return; }
      const timer = setTimeout(() => { reported.current = true; onResult(over.result, over.helped, over.winner); }, frozen.current ? 0 : 1600);
      return () => clearTimeout(timer);
    }, [over, active, onResult]);
    // A two-player match has no header, so the board draws its own Pause, as the real one does.
    return onPause ? React.createElement("PressableScale", { accessibilityLabel: "Pause", onPress: onPause }) : null;
  }
  return { BeachBoard3D };
});
vi.mock("../src/arcade/games/beach-ball/play/PauseMeter", () => ({ BeachPauseMeter: () => null }));
vi.mock("../src/arcade/kit3d/GLStage", () => ({
  GLStage: (p: { testID?: string; onFrame: GLFrame; active: boolean }) => {
    gl.stages = [...gl.stages.filter(s => s.testID !== p.testID), p];
    useEffect(() => () => { gl.stages = gl.stages.filter(s => s.testID !== p.testID); }, [p.testID]);
    return null;
  },
}));
// The 3D scenes draw nothing here; they keep the round they were last asked to draw.
vi.mock("../src/arcade/games/crab-crossing/play/scene", () => ({
  CrossingStage: class { update(run: { state: unknown }) { gl.crossing = run; } render() {} dispose() {} },
}));
vi.mock("../src/arcade/games/crab-crossing/play/Surface", () => ({ CrossingSurface: () => null }));
vi.mock("../src/arcade/games/lagoon-run/three/LagoonWorld", () => ({
  LagoonWorld: class { update(state: unknown) { gl.lagoon = state; } render() {} dispose() {} },
}));

// Palm Patrol's real board and rules; the grove draws nothing and the touch surface is kept for the test's finger.
vi.mock("../src/arcade/games/palm-patrol/play/scene", () => ({
  PatrolStage: class { grove = { setAtmosphere() {} }; update() {} render() {} dispose() {} },
}));
vi.mock("../src/arcade/games/palm-patrol/play/Surface", () => ({ PatrolSurface: (p: PatrolSurfaceProps) => { gl.sand = p; return null; } }));
vi.mock("../src/arcade/games/palm-patrol/play/ShowMe", () => ({ PalmLesson: () => null }));

const reefFixtures = (JSON.parse(readFileSync("tests/fixtures/puzzle-feel.json", "utf8")) as { reef: { id: string; seed: number; moves: { slot: number; row: number; col: number }[] }[] }).reef;
const reefFixture = reefFixtures.find(f => f.id === "w1-4")!;
const reefW2Fixture = reefFixtures.find(f => f.id === "w2-4")!;
const reefEmpty = arcadePlays["reef-builder"];
const reefCheckpoint = () => withReef3D(reefEmpty, { ...reef3DParts, on: new Set(["w1", "endless"]) });

const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const latest = { save: null as Save | null, store: null as null | ReturnType<typeof useStore> };
function SaveProbe() { const store = useStore(), { save } = store; useEffect(() => { latest.save = save; latest.store = store; }, [save, store]); return null; }
let root: ReturnType<typeof TestRenderer.create> | undefined;
// The clock moves only here. On the real one, a busy machine could run out a 220 ms beat before the test looked inside it.
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"] });
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  gl.stages = []; gl.crossing = null; gl.lagoon = null; gl.sand = null; latest.save = null; saves.finishes = []; saves.refuse = false; beach.win = null; beach.helper = null;
  double.data.clear();
  // A child on their own profile, with Helper off.
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  db.raw = JSON.stringify({ ...emptySave(), learning });
});
afterEach(async () => {
  // The screen goes while its timers are still this clock's, and the next test starts clean even if it can't go.
  try { if (root) await act(async () => { root!.unmount(); }); } finally {
    root = undefined;
    arcadePlays["reef-builder"] = reefEmpty;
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
  const found = root!.root.findAll(n => (String(n.type) === "Switch" || (typeof n.type === "string" && n.props.accessibilityRole === "switch")) && label.test(String(n.props.accessibilityLabel)));
  expect(found, String(label)).toHaveLength(1);
  // A Dare is a platform switch; a setting row (Helper) is one pressable switch that turns over when pressed.
  await act(async () => { const props = found[0].props; if (props.onValueChange) props.onValueChange(value); else if (props.accessibilityState?.checked !== value) props.onPress(); });
}
const resultCard = () => root!.root.findAll(n => n.props.testID === "arcade-result-card");
const cardStars = () => root!.root.findAllByType(StarReveal).map(n => n.props.stars as number);
const onMap = () => root!.root.findAll(n => n.props.testID === "arcade-world-tabs").length > 0;
const person = () => latest.save!.arcade!.people.tester;
const helperOn = () => person().helper;
async function background() { await act(async () => { app.foreground!(false); }); }
async function foreground() { await act(async () => { app.foreground!(true); }); }
/** What a saved round adds up to, without its round id: the same for every path, interrupted or not. */
const saved = () => saves.finishes.map(({ round: _round, ...rest }) => rest);
/** The dare's completion in the learner's Challenge progress: 2 is helped, 5 is independent. */
function dareCompletion(save: Save, gameId: "crab-crossing" | "reef-builder" | "beach-ball" | "lagoon-run", level: string) {
  const owner = save.learning!.active, dare = daresFor(gameId, level as never)[0];
  const bank = progressFor(save, owner)?.banks.find(b => b[0] === arcadeDareBank[gameId]);
  return { marked: dareMarked(save, owner, dare.slot), completion: bank ? unpack(bank[1], 2, 3)![dareRef(dare).puzzle] : 0 };
}

async function openGame(gameId: string) {
  const game = arcadeGames.find(g => g.id === gameId)!;
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/><SaveProbe/></StoreProvider>); });
}
/** On the level map: the level's world, the level, and its dare when the level has one. */
async function pickLevel(gameId: string, level: string, dare = true) {
  const game = arcadeGames.find(g => g.id === gameId)!;
  const tab = `World ${game.worlds.findIndex(w => level.startsWith(`${w.id}-`)) + 1}`;
  const tabs = root!.root.findAll(n => n.props.testID === "arcade-world-tabs")[0];
  await act(async () => { tabs.findAll(n => typeof n.props.onPress === "function" && textOf(n) === tab)[0].props.onPress(); });
  await act(async () => { root!.root.findAll(n => n.props.testID === `level-${level}` && typeof n.props.onPress === "function")[0].props.onPress(); });
  if (dare) await flip(/^Dare: /, true);
}
async function showMeAndPlay() {
  await press(/Show me & play/);
  await press(/I.m ready/);
  expect(helperOn()).toBe(false);
}

// ── Crab Crossing: the proving bot's hops, made with the arrow buttons ─────────────────────────
function stage(id: string) { return gl.stages.find(s => s.testID === id); }
const crossing = () => (gl.crossing as { state: CrossingState }).state;
async function crossingFrames(ticks: number) {
  // A drawn frame is 1/60 s: four engine ticks.
  await act(async () => {
    while (ticks > 0) {
      const board = stage("crossing-gl")!, n = Math.min(4, ticks);
      expect(board.active).toBe(true);
      board.onFrame({} as never, 390, 844, n / TICKS_PER_SECOND);
      ticks -= n;
    }
  });
}
async function tapArrow(dir: Direction) {
  const arrow = root!.root.findAll(n => n.props.testID === `crossing-arrow-${dir}` && typeof n.props.onPressIn === "function")[0];
  await act(async () => { arrow.props.onPressIn({}); arrow.props.onPress({}); });
}
/** Plays like the proving bot, 0.35 s to react before each hop, until the level ends. */
async function crossTo() {
  if (!gl.crossing) await act(async () => { stage("crossing-gl")!.onFrame({} as never, 390, 844, 0); });
  const world = crossingWorld(crossing()), target = world.finish;
  if (crossing().tick === 0) await crossingFrames(REACTION_TICKS);
  while (crossing().phase === "play" && crossing().furthest < target) {
    const s = crossing(), plan = planCrossing(world, s, nextGoal(world, s.row, target));
    expect(plan, `a way on from row ${s.row}`).not.toBeNull();
    for (const [tick, dir] of plan!) {
      await crossingFrames(tick - crossing().tick);
      await tapArrow(dir);
      await crossingFrames(HOP_AND_REACT);
      if (crossing().phase !== "play" || crossing().lives.hit > s.lives.hit) break;
    }
  }
}

// ── Reef Builder: one move as a child makes it, a tap on the piece and a tap on the cell ────────
async function move({ slot, row, col }: { slot: number; row: number; col: number }) {
  await act(async () => { root!.root.findAll(n => n.props.testID === `coral-piece-${slot}` && typeof n.props.onPress === "function")[0].props.onPress(); });
  const cell = root!.root.findAll(n => typeof n.props.onPressIn === "function" && String(n.props.accessibilityLabel ?? "").startsWith(`Reef row ${row + 1}, column ${col + 1},`))[0];
  expect(cell, `cell ${row},${col}`).toBeDefined();
  await act(async () => { cell.props.onPressIn({}); cell.props.onPressOut?.({}); });
}

// ── Lagoon Run: a careful player, using the run's own controls ──────────────────────────────────
const lagoon = () => gl.lagoon as RunState;
const DT = 1 / 60;
const ACTIONS: RunInput[] = [{ type: "jump" }, { type: "duck" }, { type: "left" }, { type: "right" }];
const harmed = (a: RunState, b: RunState) => b.bumps > a.bumps || b.stumbles > a.stumbles || b.status === "stumbled";
function survives(s: RunState, plan: [number, RunInput][], cap: number) {
  let t = 0, i = 0, cur = s;
  while (t < cap) {
    const now: RunInput[] = [];
    while (i < plan.length && plan[i][0] <= t + 1e-9) now.push(plan[i++][1]);
    const next = runFrame(cur, now, DT);
    if (harmed(cur, next)) return t;
    if (next.status !== "playing") return cap;
    cur = next; t += DT;
  }
  return cap;
}
/** The track engine's careful player (tests/lagoon-track-engine.test.ts): idle unless idling leads to harm. */
function choose(s: RunState): RunInput[] {
  const ALARM = 2.4, CAP = 5, idle = survives(s, [], ALARM);
  if (idle >= ALARM) return [];
  let best: RunInput[] = [], score = idle;
  for (const a of ACTIONS) { const alone = survives(s, [[0, a]], CAP); if (alone > score + DT) { best = [a]; score = alone; } }
  if (score >= ALARM) return best;
  for (const a of ACTIONS) for (const delay of [.1, .2, .3, .4, .5, .6, .7, .8, .9, 1]) for (const b of ACTIONS) {
    const pair = survives(s, [[0, a], [delay, b]], CAP);
    if (pair > score + DT) { best = [a]; score = pair; }
    if (pair >= CAP) return [a];
  }
  return score > idle ? best : [];
}
const RUN_ACTION: Record<string, string> = { right: "increment", left: "decrement", jump: "activate", duck: "magicTap" };
async function runToEnd() {
  await wait(300);
  await act(async () => { stage("lagoon-gl")!.onFrame({} as never, 390, 844, DT); });
  let pause = 0;
  for (let t = 0; t < 120 && lagoon().status === "playing"; t += 1) {
    await act(async () => {
      for (let f = 0; f < 60 && lagoon().status === "playing"; f++) {
        if (pause <= 0) {
          const touch = root!.root.findAll(n => n.props.testID === "run-touch" && typeof n.props.onAccessibilityAction === "function")[0];
          for (const input of choose(lagoon())) touch.props.onAccessibilityAction({ nativeEvent: { actionName: RUN_ACTION[input.type] } });
          pause = DT * 1.5;
        }
        pause -= DT;
        stage("lagoon-gl")!.onFrame({} as never, 390, 844, DT);
      }
    });
  }
}

// ── The games with a beat, each played to the moment its result is fixed ───────────────────────
type Beat = { game: "crab-crossing" | "reef-builder" | "beach-ball" | "lagoon-run"; level: string; beatMs: number; toBeat: () => Promise<void> };
const games: Beat[] = [
  {
    game: "crab-crossing", level: "w2-2", beatMs: 450,
    async toBeat() {
      // The round's entropy: Crab Crossing then plays one of its proved seeds.
      vi.spyOn(Math, "random").mockReturnValue(0.5);
      await openGame("crab-crossing"); await pickLevel("crab-crossing", "w2-2"); await showMeAndPlay();
      await crossTo();
      expect(crossing().phase).toBe("cleared");
    },
  },
  {
    game: "reef-builder", level: "w2-4", beatMs: 220,
    async toBeat() {
      arcadePlays["reef-builder"] = reefCheckpoint();
      // The round's entropy: the screen's seed is then the fixture's.
      vi.spyOn(Math, "random").mockReturnValue((reefW2Fixture.seed + 0.5) / 0x100000000);
      await openGame("reef-builder"); await pickLevel("reef-builder", "w2-4", false); await showMeAndPlay();
      for (const m of reefW2Fixture.moves) await move(m);
    },
  },
  {
    game: "beach-ball", level: "w2-1", beatMs: 1600,
    async toBeat() {
      vi.spyOn(Math, "random").mockReturnValue(0.5);
      await openGame("beach-ball"); await pickLevel("beach-ball", "w2-1"); await showMeAndPlay();
      await act(async () => { beach.win!(0, 7); });
    },
  },
  {
    game: "lagoon-run", level: "w1-3", beatMs: 500,
    async toBeat() {
      // The round's entropy: Lagoon Run then plays seed 0x80000000.
      vi.spyOn(Math, "random").mockReturnValue(0.5);
      await openGame("lagoon-run"); await pickLevel("lagoon-run", "w1-3"); await showMeAndPlay();
      await runToEnd();
      expect(lagoon().status).toBe("cleared");
    },
  },
];

describe.each(games)("$game: a round whose result was fixed by onEnd is saved exactly once", ({ game, level, beatMs, toBeat }) => {
  /** A round finished with nothing in the way: the save every other path must match. */
  async function uninterrupted() {
    await toBeat();
    expect(resultCard()).toHaveLength(0);
    expect(saves.finishes).toHaveLength(0);
    await wait(beatMs + 200);
    expect(resultCard()).toHaveLength(1);
    expect(saves.finishes).toHaveLength(1);
    const finish = saved()[0];
    if (game === "reef-builder") {
      expect(finish).toMatchObject({ game, level });
      expect(finish).not.toHaveProperty("dare");
    } else expect(finish).toMatchObject({ game, level, dare: daresFor(game, level as never)[0].slot, helped: false });
    expect(finish.stars).toBeGreaterThan(0);
    expect(cardStars()).toEqual([finish.stars]);
    if (game !== "reef-builder") expect(dareCompletion(latest.save!, game, level)).toEqual({ marked: true, completion: 5 });
    return { finish, stars: person().games[game]!.stars[level as never] };
  }
  /** Plays a fresh screen to the end with nothing in the way, and returns what it saved. */
  async function baseline() {
    const expected = await uninterrupted();
    await act(async () => { root!.unmount(); });
    root = undefined; saves.finishes = []; latest.save = null; gl.crossing = null; gl.stages = [];
    db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, "Tester", "tester"), "tester") });
    vi.restoreAllMocks();
    return expected;
  }
  function savedAsUninterrupted(expected: Awaited<ReturnType<typeof uninterrupted>>) {
    expect(saved()).toEqual([expected.finish]);
    expect(person().games[game]!.stars[level as never]).toBe(expected.stars);
    expect(person().rounds).toHaveLength(1);
    expect(person().session).toBeUndefined();
    if (game !== "reef-builder") expect(dareCompletion(latest.save!, game, level)).toEqual({ marked: true, completion: 5 });
  }

  it("a normal finish saves once, with the result card", async () => {
    await uninterrupted();
    // Nothing more arrives once the card is open.
    await wait(beatMs + 200);
    expect(saves.finishes).toHaveLength(1);
  });

  it("leaving to the map from the Pause sheet during the beat saves once, and coming back saves nothing more", async () => {
    const expected = await baseline();
    await toBeat();
    await press(/^Pause$/);
    expect(saves.finishes).toHaveLength(0);
    await press(/^Back to level map$/);
    // Saved before the screen left the round.
    expect(onMap()).toBe(true);
    savedAsUninterrupted(expected);
    await wait(beatMs + 200);
    expect(resultCard()).toHaveLength(0);
    // Back to the same level, and the map again: still the one save.
    await pickLevel(game, level, false);
    await press(/^Map$/);
    savedAsUninterrupted(expected);
  });

  it("Pause then Resume during the beat opens the card with the fixed result, saved once", async () => {
    const expected = await baseline();
    await toBeat();
    await press(/^Pause$/);
    await wait(beatMs + 200);
    expect(resultCard()).toHaveLength(0);
    expect(saves.finishes).toHaveLength(0);
    await press(/Resume play/);
    // Beach Ball's celebration finishes at once on Resume, with no count; the other games finish their short beat.
    await wait(game === "beach-ball" ? 50 : beatMs + 200);
    expect(resultCard()).toHaveLength(1);
    expect(cardStars()).toEqual([expected.finish.stars]);
    savedAsUninterrupted(expected);
  });

  it("leaving from the header during the beat saves once", async () => {
    const expected = await baseline();
    await toBeat();
    await press(/^Map$/);
    await press(/Leave round · back to map/);
    expect(onMap()).toBe(true);
    savedAsUninterrupted(expected);
    await wait(beatMs + 200);
    savedAsUninterrupted(expected);
  });

  it("going to the background during the beat saves once; coming back twice and Resume open the card with no second save", async () => {
    const expected = await baseline();
    await toBeat();
    await background();
    savedAsUninterrupted(expected);
    await foreground();
    await background();
    await foreground();
    savedAsUninterrupted(expected);
    expect(resultCard()).toHaveLength(0);
    // Resume finishes the beat and opens the card with the fixed stars.
    await press(/Resume play/);
    await wait(beatMs + 200);
    expect(resultCard()).toHaveLength(1);
    expect(cardStars()).toEqual([expected.finish.stars]);
    savedAsUninterrupted(expected);
  });

  it("going to the background during the beat, then being closed, keeps the save on the device before any return", async () => {
    const expected = await baseline();
    await toBeat();
    await background();
    savedAsUninterrupted(expected);
    const round = saves.finishes[0].round;
    // The phone closes the app while it waits in the background: what was written is what the next launch reads.
    await wait(50);
    await act(async () => { root!.unmount(); });
    root = undefined;
    const kept = parseSave(db.raw!), learner = kept.arcade!.people.tester;
    expect(learner.rounds).toContain(round);
    expect(learner.games[game]!.stars[level as never]).toBe(expected.stars);
    expect(learner.session).toBeUndefined();
    if (game !== "reef-builder") expect(dareCompletion(kept, game, level)).toEqual({ marked: true, completion: 5 });
  });

  it("going to the background, then leaving to the map, saves once", async () => {
    const expected = await baseline();
    await toBeat();
    await background();
    await foreground();
    await press(/^Back to level map$/);
    expect(onMap()).toBe(true);
    savedAsUninterrupted(expected);
  });

  it("Helper switched on during the beat leaves the saved round unhelped, and counts from the next round", async () => {
    const expected = await baseline();
    await toBeat();
    await press(/^Pause$/);
    await flip(/^Helper$/, true);
    expect(helperOn()).toBe(true);
    await background();
    savedAsUninterrupted(expected);
    await foreground();
    await press(/Resume play/);
    await wait(beatMs + 200);
    expect(resultCard()).toHaveLength(1);
    savedAsUninterrupted(expected);
    // The next round starts with Helper.
    await press(/^Play again$/);
    if (game === "crab-crossing") {
      await act(async () => { stage("crossing-gl")!.onFrame({} as never, 390, 844, 0); });
      expect(crossing().helper).toBe(true);
    } else if (game === "beach-ball") expect(beach.helper).toBe(true);
    else if (game === "lagoon-run") {
      await wait(300);
      await act(async () => { stage("lagoon-gl")!.onFrame({} as never, 390, 844, DT); });
      expect(lagoon().helper).toBe(true);
    }
    else expect(root!.root.findAll(n => typeof n.props.onSaveReef === "function")[0].props.helper).toBe(true);
  });
});

describe("Beach Ball stand-in: a two-player match counts the win exactly once", () => {
  // These matches are on World 2's first level, drawn by the stand-in board.
  const tally = () => [...new Set(root!.root.findAll(n => /^Player 1 \d+ : \d+ Player 2$/.test(textOf(n))).map(textOf))];
  async function startMatch() {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    await openGame("beach-ball"); await pickLevel("beach-ball", "w2-1", false);
    await press(/^2 players$/);
    await showMeAndPlay();
  }

  it("going to the background during the celebration, coming back twice and Resume add one win", async () => {
    await startMatch();
    await act(async () => { beach.win!(0, 3); });
    await background();
    expect(saves.finishes).toHaveLength(1);
    await foreground();
    await background();
    await foreground();
    await press(/Resume play/);
    await wait(200);
    expect(resultCard()).toHaveLength(1);
    expect(tally()).toEqual(["Player 1 1 : 0 Player 2"]);
    expect(saves.finishes).toHaveLength(1);
    // The next match ends with nothing in the way: one more win, one more save.
    await press(/^Play again$/);
    await act(async () => { beach.win!(1, 2); });
    await wait(1800);
    expect(tally()).toEqual(["Player 1 1 : 1 Player 2"]);
    expect(saves.finishes).toHaveLength(2);
  });

  // Rail Parade ends a round this way: Pause or the background cuts its last tumble short, and the result arrives then.
  it("a result that arrives once the app is in the background is saved there, once", async () => {
    await startMatch();
    await background();
    expect(saves.finishes).toHaveLength(0);
    await act(async () => { beach.win!(0, 3); });
    expect(saves.finishes).toHaveLength(1);
    await foreground();
    await press(/Resume play/);
    await wait(200);
    expect(resultCard()).toHaveLength(1);
    expect(tally()).toEqual(["Player 1 1 : 0 Player 2"]);
    expect(saves.finishes).toHaveLength(1);
  });

  it("leaving to the map during the celebration adds one win", async () => {
    await startMatch();
    await act(async () => { beach.win!(0, 3); });
    await press(/^Pause$/);
    await press(/^Back to level map$/);
    expect(saves.finishes).toHaveLength(1);
    await wait(1800);
    await pickLevel("beach-ball", "w2-1", false);
    expect(root!.root.findAll(n => textOf(n) === "Family match · 1 : 0").length).toBeGreaterThan(0);
    expect(saves.finishes).toHaveLength(1);
  });
});

describe("Reef Builder with an empty switch: a won reef left during its beat, and the reef still in play", () => {
  const leaveSheetText = () => root!.root.findAll(n => n.props.testID === undefined && String(n.type) === "Text" && /next time|will be saved/.test(textOf(n))).map(textOf);
  async function toLastMove() {
    expect(arcadePlays["reef-builder"].savedRound?.plays3D(arcadePlays["reef-builder"].level("w1-4"))).toBe(false);
    vi.spyOn(Math, "random").mockReturnValue((reefFixture.seed + 0.5) / 0x100000000);
    await openGame("reef-builder"); await pickLevel("reef-builder", "w1-4"); await showMeAndPlay();
    for (const m of reefFixture.moves.slice(0, -1)) await move(m);
    expect(person().session).toBeDefined();
  }
  const expectedOwner = () => ({ epoch: latest.store!.epoch, learner: latest.save!.learning!.active });

  it("(a) leaving saves the win and clears the saved reef in the same step; a stale continue or save is refused", async () => {
    await toLastMove();
    const stale = person().session!, round = stale.round;
    await move(reefFixture.moves[reefFixture.moves.length - 1]);
    await press(/^Pause$/);
    await press(/^Back to level map$/);
    // In the same step as the save: the win is in, and the reef in play is gone.
    expect(person().rounds).toEqual([round]);
    expect(person().session).toBeUndefined();
    expect(pressables(/Continue saved Reef Builder round/)).toHaveLength(0);
    const stars = person().games["reef-builder"]!.stars["w1-4"], dare = dareCompletion(latest.save!, "reef-builder", "w1-4");
    expect(dare).toEqual({ marked: true, completion: 5 });
    expect(saves.finishes).toHaveLength(1);
    // A late reef save or a repeated finish for the won round is turned away, and nothing doubles.
    let saved = true, finished = true;
    await act(async () => {
      saved = latest.store!.arcade({ type: "save-round", session: stale }, expectedOwner());
      finished = latest.store!.arcade({ ...saves.finishes[0] }, expectedOwner());
    });
    expect(saved).toBe(false);
    expect(finished).toBe(false);
    expect(person().session).toBeUndefined();
    expect(person().rounds).toEqual([round]);
    expect(person().games["reef-builder"]!.stars["w1-4"]).toBe(stars);
    expect(dareCompletion(latest.save!, "reef-builder", "w1-4")).toEqual(dare);
    expect(pressables(/Continue saved Reef Builder round/)).toHaveLength(0);
    // The screen adds no save after leaving: the only other finish is the test's own refused one.
    await wait(400);
    expect(saves.finishes).toHaveLength(2);
  });

  it("(b) the leave sheet offers to continue only an unfinished reef", async () => {
    await toLastMove();
    // Mid-play, the reef is saved and can be continued.
    await press(/^Map$/);
    expect(leaveSheetText()).toContain("Your reef is saved. Continue this round from the map next time.");
    await press(/^Keep playing$/);
    // During the clear beat, the round is finished: the sheet says it will be saved, and offers no continue.
    await move(reefFixture.moves[reefFixture.moves.length - 1]);
    await press(/^Map$/);
    expect(leaveSheetText()).toContain("Your finished round will be saved.");
    expect(leaveSheetText().some(t => /Continue this round/.test(t))).toBe(false);
    await press(/Leave round · back to map/);
    expect(person().session).toBeUndefined();
    expect(saves.finishes).toHaveLength(1);
  });

  it("a backup restored after a finished round lets that round be continued, finished and saved again", async () => {
    await toLastMove();
    const round = person().session!.round;
    let backup = "";
    await act(async () => { backup = await latest.store!.backup(); });
    await move(reefFixture.moves[reefFixture.moves.length - 1]);
    await wait(400);
    expect(resultCard()).toHaveLength(1);
    expect(saves.finishes).toHaveLength(1);
    // The family restores the backup taken one move from the end: a new epoch, and the reef in play is back.
    await act(async () => { await latest.store!.restore(backup); });
    await wait(50);
    expect(person().rounds).toEqual([]);
    expect(person().session?.round).toBe(round);
    await press(/Continue saved Reef Builder round/);
    await move(reefFixture.moves[reefFixture.moves.length - 1]);
    await wait(400);
    expect(resultCard()).toHaveLength(1);
    expect(saves.finishes).toHaveLength(2);
    expect(saves.finishes[1].round).toBe(round);
    expect(person().rounds).toEqual([round]);
    expect(person().session).toBeUndefined();
  });

  it("a failed save on leaving keeps the round; leaving from the header after that clears the error on the map", async () => {
    await toLastMove();
    await move(reefFixture.moves[reefFixture.moves.length - 1]);
    saves.refuse = true;
    await press(/^Map$/);
    await press(/Leave round · back to map/);
    // The save failed: the screen stays and offers to keep the result.
    expect(onMap()).toBe(false);
    expect(pressables(/Try saving again/).length).toBeGreaterThan(0);
    // The child chooses the map anyway, from the header. The leave sheet now tells the truth: the finished round
    // is given up, and the reef saved before the last move is what can be continued.
    await press(/^Map$/);
    const said = (pattern: RegExp) => root!.root.findAll(n => String(n.type) === "Text" && pattern.test(textOf(n))).length;
    expect(said(/finished round will be saved/)).toBe(0);
    expect(said(/Your reef is saved\. Continue this round/)).toBeGreaterThan(0);
    await press(/Leave round · back to map/);
    expect(onMap()).toBe(true);
    expect(root!.root.findAll(n => String(n.type) === "Text" && /could not be saved/.test(textOf(n)))).toHaveLength(0);
    expect(pressables(/Try saving again|Save my result/)).toHaveLength(0);
    expect(saves.finishes).toHaveLength(0);
  });
});

it("Reef checkpoint 3D: Continue reaches W1-4 and leaving during the 1.2 s win saves once", async () => {
  arcadePlays["reef-builder"] = reefCheckpoint();
  const { record, move: placed, result } = reefBeforeWin(parseSave(db.raw!), "tester");
  double.data.set(reefRecordKey(record.learner), JSON.stringify(record));
  await openGame("reef-builder");
  await wait(50);
  await press(/Continue saved Reef Builder round/);
  const { ReefBoard3D } = await import("../src/arcade/games/reef-builder/play/Board3D");
  await act(async () => { await import("../src/arcade/games/reef-builder/play/RoundStore"); });
  for (let i = 0; i < 4 && !stage("reef3d-gl"); i++) await wait(100);
  expect(stage("reef3d-gl")).toBeDefined();
  const draw = (n: number) => act(async () => { for (let i = 0; i < n; i++) stage("reef3d-gl")!.onFrame({} as never, 390, 844, 1 / 60); });
  await draw(2);
  const drawn = root!.root.findByType(ReefBoard3D);
  expect(drawn.props.level.id).toBe("w1-4");
  expect(drawn.props.savedReef).toEqual(record.state);
  const touch = drawn.findAll(n => typeof n.props.onTouch === "function")[0];
  await dragCoral((...args) => act(async () => { touch.props.onTouch(...args); }), boardFrameOf(drawn.props.width, drawn.props.height, record.state, drawn.props.textScale), record.state, placed);
  await draw(71);
  expect(saves.finishes).toHaveLength(0);
  await press(/^Map$/);
  await press(/Leave round · back to map/);
  expect(onMap()).toBe(true);
  expect(saves.finishes).toHaveLength(1);
  expect(person().games["reef-builder"]).toMatchObject({ stars: { "w1-4": result.stars }, best: result.score });
  await wait(1300);
  expect(pressables(/Continue saved Reef Builder round/)).toHaveLength(0);
  expect(saves.finishes).toHaveLength(1);
});

// ── Canoe Cargo (CC1.19, issue #431) ───────────────────────────────────────────────────────────
// Canoe Cargo's board fixes its result with `onEnd(fixed)` when the round is decided. Each round is played by the
// proving bot from the very round the board started, its inputs sent through that round's own controls on drawn frames.
vi.mock("../src/arcade/games/canoe-cargo/play/scene", () => ({ CargoStage: class { update() {} render() {} dispose() {} } }));
vi.mock("../src/arcade/games/canoe-cargo/play/Surface", () => ({ CargoSurface: () => null }));
vi.mock("../src/arcade/games/canoe-cargo/play/ShowMe", () => ({ CargoLesson: () => null }));
vi.mock("../src/arcade/games/canoe-cargo/play/pauseControls", () => ({ CargoPauseControls: () => null }));

describe("Canoe Cargo: a decided round is saved once, as the child saw it, however the ending is left", () => {
  type Run = import("../src/arcade/games/canoe-cargo/play/controller").CargoRun;
  type Input = import("../src/arcade/games/canoe-cargo/cargo/bot").BotInput;
  let cargo3d: typeof import("../src/arcade/games/canoe-cargo/play/controller");
  let bot: typeof import("../src/arcade/games/canoe-cargo/cargo/bot");
  let run: Run | null = null;
  beforeEach(async () => {
    cargo3d = await import("../src/arcade/games/canoe-cargo/play/controller");
    bot = await import("../src/arcade/games/canoe-cargo/cargo/bot");
    run = null;
    // No animation frames come here: the round moves only on the frames each test draws.
    vi.stubGlobal("requestAnimationFrame", () => 0);
    vi.stubGlobal("cancelAnimationFrame", () => {});
  });
  const fresh = async () => {
    await act(async () => { root!.unmount(); });
    root = undefined; saves.finishes = []; latest.save = null; gl.stages = [];
    db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, "Tester", "tester"), "tester") });
    vi.restoreAllMocks();
  };
  const marked = (level: string) => dareMarked(latest.save!, latest.save!.learning!.active, daresFor("canoe-cargo", level as never)[0].slot);

  // ── 3D ──
  const draw = (ms: number) => stage("cargo3d-gl")!.onFrame({} as never, 390, 844, ms / 1000);
  async function start3D(level: string | "endless", dare = false) {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const step = cargo3d.CargoRun.prototype.step;
    vi.spyOn(cargo3d.CargoRun.prototype, "step").mockImplementation(function (this: Run, dt: number) { run = this; return step.call(this, dt); });
    await openGame("canoe-cargo");
    if (level === "endless") await press(/^Play freely$/);
    else if (level.startsWith("learn-")) {
      // The learning world's tab is "Discover", not a world number.
      const tabs = root!.root.findAll(n => n.props.testID === "arcade-world-tabs")[0];
      await act(async () => { tabs.findAll(n => typeof n.props.onPress === "function" && textOf(n) === "Discover")[0].props.onPress(); });
      await act(async () => { root!.root.findAll(n => n.props.testID === `level-${level}` && typeof n.props.onPress === "function")[0].props.onPress(); });
    } else await pickLevel("canoe-cargo", level, dare);
    await press(/Show me & play/);
    await act(async () => { await import("../src/arcade/games/canoe-cargo/play/SavedBoard"); });
    await press(/I.m ready/);
    await act(async () => { await import("../src/arcade/games/canoe-cargo/play/SavedBoard"); });
    await act(async () => { draw(0); });
    expect(run).not.toBeNull();
    expect(run!.state).toMatchObject({ tick: 0, pause: "none", helper: false });
  }
  /** Time passes as the proving bot's replay passes it, a drawn frame at a time, up to `tick`. */
  async function runTo(tick: number) {
    await act(async () => {
      for (let s = run!.state; s.tick < tick && !cargo3d.ending(s) && s.phase !== "wait" && s.pause === "none"; s = run!.state)
        draw(s.phase === "play" ? Math.min(tick - s.tick, 50) : Math.min(tick - s.tick, bot.beatLeft(s)));
    });
  }
  /** Plays the bot's inputs through the round's own controls until the round is decided: its one-second ending begins. */
  async function playToEnding(inputs: readonly Input[]) {
    for (const [tick, action] of inputs) {
      await runTo(tick);
      if (cargo3d.ending(run!.state)) break;
      await act(async () => {
        if (action === "continue") run!.wake(); else if (action === "hold") run!.deck(); else run!.press(action);
      });
    }
    for (let i = 0; i < 200 && !cargo3d.ending(run!.state); i++) await runTo(run!.state.tick + 50);
    expect(saves.finishes).toHaveLength(0);
    expect(resultCard()).toHaveLength(0);
  }
  /** The rest of the ending, on drawn frames. */
  async function endingPlays() {
    await act(async () => { for (let i = 0; i < 30; i++) draw(50); });
    await wait(50);
  }
  async function toWin(level: string, dare = false) {
    await start3D(level, dare);
    // A dare round sends at least as many canoes with one bundle as its dare asks.
    const { inputs, ok } = bot.botPlay(bot.realEngine, run!.state, dare ? { rows: daresFor("canoe-cargo", level as never)[0].value } : {});
    expect(ok).toBe(true);
    await playToEnding(inputs);
    expect(run!.state.phase).toBe("sail");
  }
  async function toLoss() {
    await start3D("endless");
    const { inputs } = bot.botPlay(bot.realEngine, run!.state, { pileUp: () => true });
    await playToEnding(inputs);
    expect(run!.state).toMatchObject({ phase: "settle", hearts: 0 });
  }
  /** The same round with nothing in the way: the save every other path must match. */
  async function baseline(toEnding: () => Promise<void>) {
    await toEnding();
    await endingPlays();
    expect(resultCard()).toHaveLength(1);
    expect(saves.finishes).toHaveLength(1);
    const finish = saved()[0];
    await fresh();
    return finish;
  }

  it("3D: leaving a won level from the Pause sheet or from the header during its ending saves its stars once", async () => {
    const finish = await baseline(() => toWin("w1-2"));
    expect(finish).toMatchObject({ game: "canoe-cargo", level: "w1-2" });
    expect(finish.stars).toBeGreaterThan(0);
    for (const leave of [async () => { await press(/^Pause$/); await press(/^Back to level map$/); }, async () => { await press(/^Map$/); await press(/Leave round · back to map/); }]) {
      await toWin("w1-2");
      await leave();
      expect(onMap()).toBe(true);
      expect(saved()).toEqual([finish]);
      expect(person().games["canoe-cargo"]!.stars["w1-2"]).toBe(finish.stars);
      await wait(2000);
      expect(saved()).toEqual([finish]);
      await fresh();
    }
  });

  it("3D: the background during the ending saves then; coming back and Resume show the card once and save nothing more", async () => {
    const finish = await baseline(() => toWin("w1-2"));
    await toWin("w1-2");
    await background();
    expect(saved()).toEqual([finish]);
    await foreground();
    expect(resultCard()).toHaveLength(0);
    await press(/Resume play/);
    await endingPlays();
    expect(resultCard()).toHaveLength(1);
    expect(cardStars()).toEqual([finish.stars]);
    expect(saved()).toEqual([finish]);
  });

  it("3D: a dare earned in the round is kept when the child leaves during the ending", async () => {
    const finish = await baseline(() => toWin("w1-6", true));
    expect(finish).toMatchObject({ dare: daresFor("canoe-cargo", "w1-6")[0].slot, helped: false });
    expect(finish.facts!.rows).toBeGreaterThanOrEqual(2);
    await toWin("w1-6", true);
    await press(/^Pause$/);
    await press(/^Back to level map$/);
    expect(saved()).toEqual([finish]);
    expect(marked("w1-6")).toBe(true);
  });

  it("3D: Helper switched on during the ending leaves the finished round unhelped, and counts from the next round", async () => {
    const finish = await baseline(() => toWin("w1-6", true));
    await toWin("w1-6", true);
    await press(/^Pause$/);
    await flip(/^Helper$/, true);
    expect(helperOn()).toBe(true);
    // Sent away with Helper now on, the round is saved as it finished: unhelped.
    await background();
    expect(saved()).toEqual([finish]);
    await foreground();
    await press(/Resume play/);
    await endingPlays();
    expect(resultCard()).toHaveLength(1);
    expect(saved()).toEqual([finish]);
    expect(run!.state).toMatchObject({ helper: false, helped: false });
    await press(/^Play again$/);
    await act(async () => { draw(0); });
    expect(run!.state).toMatchObject({ tick: 0, helper: true });
  });

  it("3D: Free Play keeps its score after running out of hearts, left from Pause or sent to the background during the ending", async () => {
    const finish = await baseline(toLoss);
    expect(finish).toMatchObject({ game: "canoe-cargo", level: "endless", stars: 0 });
    expect(finish.score).toBeGreaterThan(0);
    await toLoss();
    await press(/^Pause$/);
    await press(/^Back to level map$/);
    expect(saved()).toEqual([finish]);
    await fresh();
    await toLoss();
    await background();
    expect(saved()).toEqual([finish]);
  });

  it("3D: Free Play's Finish keeps the score once", async () => {
    await start3D("endless");
    const { inputs } = bot.botPlay(bot.realEngine, run!.state, { until: s => s.loads >= 6 });
    for (const [tick, action] of inputs) { await runTo(tick); await act(async () => { if (action === "continue") run!.wake(); else if (action === "hold") run!.deck(); else run!.press(action); }); }
    const score = run!.state.score;
    expect(score).toBeGreaterThan(0);
    await press(/^Finish$/);
    await wait(50);
    expect(saved()).toEqual([expect.objectContaining({ game: "canoe-cargo", level: "endless", stars: 0, score })]);
    await press(/^Map$/);
    await wait(2000);
    expect(saves.finishes).toHaveLength(1);
  });

  it("3D: leaving before the round is decided saves nothing", async () => {
    await start3D("w1-2");
    const { inputs } = bot.botPlay(bot.realEngine, run!.state);
    await playToEnding(inputs.slice(0, 8));
    // Not decided: eight inputs never end a level.
    expect(cargo3d.ending(run!.state)).toBe(false);
    await press(/^Pause$/);
    await press(/^Back to level map$/);
    expect(onMap()).toBe(true);
    expect(saves.finishes).toHaveLength(0);
  });

  it("3D: leaving a won World 2 level from the Pause sheet during its ending saves its stars once", async () => {
    const finish = await baseline(() => toWin("w2-1"));
    expect(finish).toMatchObject({ game: "canoe-cargo", level: "w2-1" });
    expect(finish.stars).toBeGreaterThan(0);
    await toWin("w2-1");
    await press(/^Pause$/);
    await press(/^Back to level map$/);
    expect(onMap()).toBe(true);
    expect(saved()).toEqual([finish]);
    expect(person().games["canoe-cargo"]!.stars["w2-1"]).toBe(finish.stars);
    await wait(2000);
    expect(saved()).toEqual([finish]);
  });

  it("3D: Helper switched on during the ending of World 5's dare round leaves that round unhelped", async () => {
    // W5-2 carries a dare, so its save says whether the round was helped.
    await toWin("w5-2", true);
    await press(/^Pause$/);
    await flip(/^Helper$/, true);
    expect(helperOn()).toBe(true);
    await press(/Resume play/);
    await endingPlays();
    expect(resultCard()).toHaveLength(1);
    expect(saved()).toEqual([expect.objectContaining({ game: "canoe-cargo", level: "w5-2", dare: daresFor("canoe-cargo", "w5-2")[0].slot, helped: false })]);
  });

  /** Every learning note the learner holds, with the round's own id taken out: the same for every path. */
  const notes = () => JSON.stringify(latest.save!.learning!.people.find(p => p.id === latest.save!.learning!.active)!.notes).replace(/arcade-[a-z0-9]+-[a-z0-9]+/g, "round");
  const credits = () => Object.values(latest.save!.learning!.people.find(p => p.id === latest.save!.learning!.active)!.notes).flatMap(n => n.items).filter(i => i.startsWith(saves.finishes[0]?.round ?? "-")).length;

  it("3D: a Number Voyage round with Helper switched on and sent to the background during its ending saves then, with its own helped flag, and records its learning once", async () => {
    await toWin("learn-1");
    await endingPlays();
    expect(resultCard()).toHaveLength(1);
    const [finish] = saved(), learned = notes();
    expect(finish).toMatchObject({ game: "canoe-cargo", level: "learn-1" });
    expect(credits()).toBe(1);
    await fresh();
    await toWin("learn-1");
    await press(/^Pause$/);
    await flip(/^Helper$/, true);
    expect(helperOn()).toBe(true);
    await background();
    expect(saved()).toEqual([finish]);
    expect(credits()).toBe(1);
    expect(notes()).toBe(learned);
    await foreground();
    await press(/Resume play/);
    await endingPlays();
    expect(resultCard()).toHaveLength(1);
    expect(saved()).toEqual([finish]);
    expect(credits()).toBe(1);
    expect(notes()).toBe(learned);
  });
});

describe("Palm Patrol W1-8: leaving during the Crown's celebration saves its result exactly once", () => {
  const level = "w1-8", BEAT_MS = 1200;
  /** The round being played, and frames of it: a careful player holds a finger under the next beetle. */
  let run: PatrolRun | null = null;
  const frames = (ms: number) => act(async () => { for (let t = 0; t < ms; t += 1000 / 60) stage("patrol-gl")!.onFrame({} as never, 390, 844, 1 / 60); });
  async function start(freePlay = false) {
    run = null;
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const step = PatrolRun.prototype.step;
    vi.spyOn(PatrolRun.prototype, "step").mockImplementation(function (this: PatrolRun, dt: number) { run = this; return step.call(this, dt); });
    await openGame("palm-patrol");
    if (freePlay) await press(/^Play freely$/); else await pickLevel("palm-patrol", level, false);
    await press(/Show me & play/);
    await act(async () => { await import("../src/arcade/games/palm-patrol/play/ShowMe"); await import("../src/arcade/games/palm-patrol/play/Board"); });
    await press(/I.m ready/);
    await frames(1);
  }
  /** Plays until the round's end beat starts. With `quit`, the child takes the finger away at the first dive. */
  async function playOn(quit = false) {
    const width = 390, height = 844, framing = groveFraming(width, height);
    let down = false, sitting = false;
    for (let i = 0; i < 60 * 8 && run!.state.phase === "play"; i++) await act(async () => {
      for (let f = 0; f < 15 && run!.state.phase === "play"; f++) {
        if (quit && !sitting && run!.state.beetles.some(b => b.mode === "dive")) { sitting = true; gl.sand!.up(1); }
        const aim = sitting ? null : aimFor(patrol, run!.state);
        if (aim) { const x = groveToScreen(framing, aim.x, 0).x; if (down) gl.sand!.move(1, x); else gl.sand!.down(1, x); down = true; }
        stage("patrol-gl")!.onFrame({} as never, width, height, 1 / 60);
      }
    });
  }
  async function toBeat() {
    await start();
    await playOn();
    expect(run!.state).toMatchObject({ phase: "clearing", end: "cleared" });
    expect(run!.state.beat).toBeGreaterThan(CROWN_BEAT_TICKS - 10);
    expect(saves.finishes).toHaveLength(0);
    expect(resultCard()).toHaveLength(0);
  }
  async function uninterrupted() {
    await toBeat();
    // A third of the way from its end, the celebration still holds the card.
    await frames(BEAT_MS * 2 / 3);
    expect(resultCard()).toHaveLength(0);
    await frames(BEAT_MS / 2);
    expect(resultCard()).toHaveLength(1);
    const finish = saved()[0];
    expect(saved()).toHaveLength(1);
    expect(finish).toMatchObject({ game: "palm-patrol", level });
    expect(finish.stars).toBeGreaterThan(0);
    expect(cardStars()).toEqual([finish.stars]);
    return finish;
  }
  async function baseline() {
    const finish = await uninterrupted();
    await act(async () => { root!.unmount(); });
    root = undefined; saves.finishes = []; latest.save = null; gl.sand = null; gl.stages = [];
    db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, "Tester", "tester"), "tester") });
    vi.restoreAllMocks();
    return finish;
  }

  it("leaving from the Pause sheet saves the fixed result once", async () => {
    const finish = await baseline();
    await toBeat();
    await press(/^Pause$/);
    expect(saves.finishes).toHaveLength(0);
    await press(/^Back to level map$/);
    expect(onMap()).toBe(true);
    expect(saved()).toEqual([finish]);
    expect(person().games["palm-patrol"]!.stars[level]).toBe(finish.stars);
    await wait(BEAT_MS * 2);
    expect(saves.finishes).toHaveLength(1);
  });

  it("the background saves it once, and Resume then opens the card with the same stars", async () => {
    const finish = await baseline();
    await toBeat();
    await background();
    expect(saved()).toEqual([finish]);
    await foreground();
    expect(resultCard()).toHaveLength(0);
    // The celebration finishes at once on the way back, with no count.
    await press(/Resume play/);
    await wait(50);
    expect(resultCard()).toHaveLength(1);
    expect(cardStars()).toEqual([finish.stars]);
    expect(saved()).toEqual([finish]);
  });

  it("Helper switched on during the celebration leaves the finished round unhelped, and counts from the next round", async () => {
    const finish = await baseline();
    await toBeat();
    await press(/^Pause$/);
    await flip(/^Helper$/, true);
    expect(helperOn()).toBe(true);
    await press(/Resume play/);
    await wait(50);
    expect(resultCard()).toHaveLength(1);
    expect(saved()).toEqual([finish]);
    // Only a dare's save says whether a round was helped, and no World 1 dare level ends in a beat: the round itself tells.
    expect(run!.state).toMatchObject({ helper: false, helped: false });
    await press(/^Play again$/);
    await frames(1);
    expect(run!.state.helper).toBe(true);
  });

  /** World 1 has no dives and cannot be lost, so this plays Free Play. The child stops at the first dive: the hearts run out and the one-second ending plays. */
  async function toLoss() {
    await start(true);
    await playOn(true);
    expect(run!.state).toMatchObject({ phase: "ending", end: "hearts" });
    expect(run!.state.beat).toBeGreaterThan(END_BEAT_TICKS - 10);
    expect(saves.finishes).toHaveLength(0);
    expect(resultCard()).toHaveLength(0);
  }
  it("a round that runs out of hearts saves once too, left from Pause or sent to the background during its ending", async () => {
    await toLoss();
    await frames(2000);
    expect(resultCard()).toHaveLength(1);
    const [finish] = saved();
    expect(saved()).toHaveLength(1);
    for (const leave of [async () => { await press(/^Pause$/); await press(/^Back to level map$/); }, background]) {
      await act(async () => { root!.unmount(); });
      root = undefined; saves.finishes = []; latest.save = null; gl.sand = null; gl.stages = [];
      db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, "Tester", "tester"), "tester") });
      vi.restoreAllMocks();
      await toLoss();
      await leave();
      await wait(50);
      expect(saved()).toEqual([finish]);
      if (leave !== background) continue;
      // Coming back and finishing the beat opens the card and saves nothing more.
      await foreground();
      await press(/Resume play/);
      await wait(50);
      expect(resultCard()).toHaveLength(1);
      expect(saved()).toEqual([finish]);
    }
  });
});
