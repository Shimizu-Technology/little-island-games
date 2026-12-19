/**
 * p1.10 (issue #219) extends it to Clever Chicks: a learning round's practice counts as independent
 * only with Helper off and no wrong tile, through the same real chain (the screen's
 * `recordWarmup`/`notePractice` read the board's `helped`).
 *
 * p1.05 rework: a Rail Parade dare round is credited as independent only when Helper was never on,
 * through the app's own chain. The real Arcade screen starts the round, Rail Parade's real
 * `plays.tsx` entry mounts the real 3D board, the board's round plays the proving bot's swipes frame
 * by frame through its own touch layer, the board reports `onResult(result, helped)`, and the screen
 * saves the finish through the real Store. Only the GL surface, the 3D stage and the native touch
 * layer are stand-ins: they record what the board gives them, and the test draws the frames.
 *
 * With the switch empty the old 2D board plays, and its `plays.tsx` entry still counts a round under
 * three stars as helped. That board is a stand-in here that plays a real old round from the board's
 * own starting state; the entry and the screen it reports to are real.
 */
import React, { createContext, useEffect } from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadePlays } from "../src/arcade/plays";
import { arcadeGames } from "../src/arcade/registry";
import { arcadeDareBank, daresFor, dareRef } from "../src/arcade/dares";
import { dareMarked } from "../src/arcade/saveAction";
import { botPlay, type BotInput } from "../src/arcade/games/rail-parade/parade/bot";
import { paradeIn, paradeResult, type ParadeState } from "../src/arcade/games/rail-parade/parade/engine";
import { swipeTo, swipesToTile } from "../src/arcade/games/rail-parade/parade/coach";
import { FOUR, toward, type Direction } from "../src/arcade/games/rail-parade/parade/garden";
import { wordEntry } from "../src/learn/kit/reading";
import type { ParadeLevel } from "../src/arcade/games/rail-parade/parade/levels";
import { RAIL_3D, rail3DLevel } from "../src/arcade/games/rail-parade/play/choose";
import type { ParadeSurfaceProps } from "../src/arcade/games/rail-parade/play/touchSurface";
import { railLevel } from "../src/arcade/games/rail-parade/engine";
import { StoreProvider, useStore } from "../src/state/Store";
import { emptySave, type Save } from "../src/state/validation";
import { progressFor } from "../src/state/challengeDrafts";
import { unpack } from "../src/state/saveBits";
import { addLearner, selectLearner } from "../src/learn/learners";
import type { ArcadeResult, LevelId, WorldId } from "../src/arcade/types";
import type { GLFrame } from "../src/arcade/kit3d/GLStage";

const gl = vi.hoisted(() => ({
  stages: [] as { testID?: string; onFrame: GLFrame; active: boolean }[],
  parade: null as unknown,
  surface: null as unknown,
  old: null as null | ArcadeResult,
}));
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
  default: "Svg", Circle: "Circle", Defs: "Defs", Ellipse: "Ellipse", G: "G", Line: "Line", LinearGradient: "LinearGradient", Path: "Path", Polygon: "Polygon", Rect: "Rect", Stop: "Stop",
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
vi.mock("../src/arcade/audio", () => ({ useArcadeAudio: () => ({ say() {}, tone() {} }) }));
vi.mock("../src/arcade/breakClock", () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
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
vi.mock("../src/arcade/games/grid/Art", () => ({ GridBackdrop: () => null }));
vi.mock("../src/arcade/games/grid/Teaching", () => ({ GridTeaching: () => null }));
vi.mock("../src/arcade/action/Art", () => ({ Scene: () => null }));
vi.mock("../src/arcade/action/Teaching", () => ({ Demo: () => null, actionInstruction: () => "" }));
vi.mock("../src/arcade/action/Playfield", () => ({ BeachBoard: () => null, PalmBoard: () => null }));
vi.mock("../src/arcade/kit3d/GLStage", () => ({
  GLStage: (p: { testID?: string; onFrame: GLFrame; active: boolean }) => {
    gl.stages = [...gl.stages.filter(s => s.testID !== p.testID), p];
    useEffect(() => () => { gl.stages = gl.stages.filter(s => s.testID !== p.testID); }, [p.testID]);
    return null;
  },
}));
// The 3D garden draws nothing here; it keeps the round it was last asked to draw.
vi.mock("../src/arcade/games/rail-parade/play/scene", () => ({
  ParadeStage: class {
    garden = { framing: null, sky: null as unknown, setAtmosphere(a: unknown) { this.sky = a; } };
    update(s: unknown) { gl.parade = s; }
    render() {}
    dispose() {}
  },
}));
// The native touch layer: the test swipes through the board's own handlers.
vi.mock("../src/arcade/games/rail-parade/play/Surface", () => ({
  ParadeSurface: (p: unknown) => { gl.surface = p; return null; },
}));
// The old 2D board: a real old round played from the state the entry gives it, then its result.
vi.mock("../src/arcade/games/rail-parade/View", async () => {
  const old = await vi.importActual<typeof import("../src/arcade/games/rail-parade/engine")>("../src/arcade/games/rail-parade/engine");
  const { railPath, railUpcoming } = await vi.importActual<typeof import("./grid-fixtures")>("./grid-fixtures");
  /** Bumped into the top fence once one chick is gathered, then led home by the old route fixture. */
  function oldRound(initial: import("../src/arcade/games/rail-parade/engine").RailState) {
    const tick = { type: "tick" } as const;
    let s = initial, bumped = false;
    for (let move = 0; move < 3000 && s.phase === "play"; move++) {
      if (!bumped && s.collected >= 1) {
        for (let n = 0; n < 12 && s.bumps === 0; n++) s = old.railMove(s, "up");
        bumped = true;
      }
      for (let f = 0; f < 600 && s.respawn > 0; f++) s = old.railStep(s, tick, 1 / 60);
      if (!railPath(s).length) break;
      const turn = railUpcoming(s);
      if (turn) s = old.railTransition(s, { type: "turn", direction: turn });
      const before = s.moves;
      for (let f = 0; f < 30 && s.moves === before && s.phase === "play" && s.respawn === 0; f++) s = old.railStep(s, tick, 1 / 60);
    }
    return old.railResult(s)!;
  }
  return {
    RailBoard: (p: { initial: import("../src/arcade/games/rail-parade/engine").RailState; active: boolean; onResult: (r: ArcadeResult) => void }) => {
      useEffect(() => {
        if (!p.active || gl.old) return;
        gl.old = oldRound(p.initial);
        p.onResult(gl.old);
      });
      return null;
    },
  };
});

const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const latest = { save: null as Save | null };
function SaveProbe() { const { save } = useStore(); useEffect(() => { latest.save = save; }, [save]); return null; }
let root: ReturnType<typeof TestRenderer.create> | undefined;
// These tests start from an empty switch and add the worlds they need; afterwards the shipped worlds go back.
const served = RAIL_3D as Set<WorldId | "endless">, shipped = [...served];
/** What crosses from Rail Parade's `plays.tsx` entry to the Arcade screen: the result and `helped`. */
let reported: [ArcadeResult, boolean | undefined][] = [];

beforeEach(() => {
  served.clear();
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  gl.stages = []; gl.parade = null; gl.surface = null; gl.old = null; latest.save = null; reported = [];
  // A child on their own profile, coached in Rail Parade, with Helper off.
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  db.raw = JSON.stringify({ ...emptySave(), learning });
  // The entry's own Board, watched where it hands its result to the screen; everything passes through unchanged.
  const entry = arcadePlays["rail-parade"], Board = entry.Board;
  vi.spyOn(entry, "Board").mockImplementation(p => Board({ ...p, onResult: (r: ArcadeResult, helped?: boolean, ...rest: unknown[]) => { reported.push([r, helped]); (p.onResult as (...a: unknown[]) => void)(r, helped, ...rest); } }));
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  served.clear(); for (const w of shipped) served.add(w);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// ── The screen, as a child uses it ─────────────────────────────────────────────────────────────
const pressables = (label: RegExp) => root!.root.findAll(n => typeof n.props.onPress === "function" && !n.props.disabled && (label.test(textOf(n)) || label.test(String(n.props.accessibilityLabel ?? ""))));
async function press(label: RegExp) {
  const found = pressables(label);
  expect(found.length, String(label)).toBeGreaterThan(0);
  await act(async () => { found[0].props.onPress(); });
}
const switches = (label: RegExp) => root!.root.findAll(n => String(n.type) === "Switch" && label.test(String(n.props.accessibilityLabel)));
async function flip(label: RegExp, value: boolean) {
  const found = switches(label);
  expect(found, String(label)).toHaveLength(1);
  await act(async () => { found[0].props.onValueChange(value); });
}
const resultCard = () => root!.root.findAll(n => n.props.testID === "arcade-dare-result");
const helperOn = () => latest.save!.arcade!.people.tester.helper;

/** Opens Rail Parade, picks the level and its dare, sets Helper on the card, and starts the round. */
async function startDare(level: LevelId, helper: boolean) {
  const game = arcadeGames.find(g => g.id === "rail-parade")!;
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/><SaveProbe/></StoreProvider>); });
  const tab = `World ${game.worlds.findIndex(w => level.startsWith(`${w.id}-`)) + 1}`;
  const tabs = root!.root.findAll(n => n.props.testID === "arcade-world-tabs")[0];
  await act(async () => { tabs.findAll(n => typeof n.props.onPress === "function" && textOf(n) === tab)[0].props.onPress(); });
  await act(async () => { root!.root.findAll(n => n.props.testID === `level-${level}` && typeof n.props.onPress === "function")[0].props.onPress(); });
  await flip(/^Dare: /, true);
  if (helper) await flip(/^Helper$/, true);
  await press(/Show me & play/);
  await press(/I.m ready/);
  expect(helperOn()).toBe(helper);
}
/** The dare's completion in the learner's Challenge progress: 2 is helped, 5 is independent. */
function dareCompletion(level: LevelId) {
  const save = latest.save!, owner = save.learning!.active, dare = daresFor("rail-parade", level)[0];
  const bank = progressFor(save, owner)!.banks.find(b => b[0] === arcadeDareBank["rail-parade"])!;
  return { marked: dareMarked(save, owner, dare.slot), completion: unpack(bank[1], 2, 3)![dareRef(dare).puzzle] };
}

// ── The 3D board's round, drawn frame by frame ─────────────────────────────────────────────────
const board = () => gl.stages.find(s => s.testID === "parade-gl")!;
const parade = () => gl.parade as ParadeState;
const surface = () => gl.surface as ParadeSurfaceProps;
/** One drawn frame of `ms` (0 draws the round without moving time). */
async function frame(ms: number) {
  await act(async () => {
    const b = board();
    expect(b.active).toBe(true);
    b.onFrame({} as never, 390, 844, ms / 1000);
  });
}
/** `ms` of play in frames of at most a second, as the proving bot advances it (parade/bot.ts). */
async function play(ms: number) {
  while (ms > 0) {
    const d = Math.min(1000, ms);
    await frame(d);
    ms -= d;
  }
}
/** The proving bot's swipes from where the round stands, made on the board's own touch layer. */
async function botTo(level: ParadeLevel) {
  await frame(0);
  const run = botPlay(paradeIn(level, level.id), level, parade(), { chicks: level.target });
  expect(run.ok, run.reason).toBe(true);
  let at = parade().time;
  for (const [ms, dir] of run.inputs as BotInput[]) {
    await play(ms - at);
    at = ms;
    // The swipe waits for the next drawn frame, which applies it before it moves time.
    await act(async () => surface().turn(dir));
  }
  await play(run.state.time - at);
  expect(parade()).toMatchObject({ phase: run.state.phase, collected: run.state.collected, time: run.state.time });
}
/** The child stops steering: the parade walks on into something, and the bonk ends in the regroup. */
async function walkIntoABump() {
  await frame(0);
  await act(async () => surface().turn(parade().direction));
  for (let ms = 0; ms < 60000 && !(parade().phase === "wait" && parade().lives.hit > 0); ms += 20) await frame(20);
  expect(parade()).toMatchObject({ phase: "wait", lives: { hit: 1 } });
}
/** The nest's warm moment plays on drawn frames, then the board reports and the result card shows. */
async function toResultCard() {
  for (let f = 0; f < 600 && !resultCard().length; f++) await frame(1000 / 60);
  expect(resultCard()).toHaveLength(1);
}
function level3D(id: LevelId) {
  served.add(railLevel(id).world);
  const l = rail3DLevel(railLevel(id))!;
  expect(l, `${id} is switched on`).not.toBeNull();
  return l;
}

describe("Rail Parade's dare credit, from the board to the save", () => {
  it("w1-5 switched on: two stars after a bump with Helper off is independent", async () => {
    const level = level3D("w1-5");
    await startDare("w1-5", false);
    await walkIntoABump();
    await botTo(level);
    const r = paradeResult(parade())!;
    expect(r).toMatchObject({ cleared: true, stars: 2, helped: false });
    expect(r.facts?.streak).toBeGreaterThanOrEqual(6);
    await toResultCard();
    // The board reported the engine's own `helped`, not a guess from the two stars.
    expect(reported).toHaveLength(1);
    expect(reported[0][0]).toMatchObject({ cleared: true, stars: 2 });
    expect(reported[0][1]).toBe(false);
    expect(dareCompletion("w1-5")).toEqual({ marked: true, completion: 5 });
  });

  it("w4-3 switched on: three stars with Helper on from the start is helped", async () => {
    const level = level3D("w4-3");
    await startDare("w4-3", true);
    await botTo(level);
    expect(paradeResult(parade())).toMatchObject({ cleared: true, stars: 3, helped: true, facts: { streak: level.target } });
    await toResultCard();
    expect(reported).toHaveLength(1);
    expect(reported[0][0]).toMatchObject({ cleared: true, stars: 3 });
    expect(reported[0][1]).toBe(true);
    expect(dareCompletion("w4-3")).toEqual({ marked: true, completion: 2 });
  });

  it("w1-5 switched on: three stars with Helper switched on and off again on the Pause sheet is helped", async () => {
    const level = level3D("w1-5");
    await startDare("w1-5", false);
    await frame(0);
    await press(/^Pause$/);
    await flip(/^Helper$/, true);
    await flip(/^Helper$/, false);
    expect(helperOn()).toBe(false);
    await press(/Resume play/);
    await botTo(level);
    expect(paradeResult(parade())).toMatchObject({ cleared: true, stars: 3, helped: true, facts: { streak: level.target } });
    await toResultCard();
    expect(reported).toHaveLength(1);
    expect(reported[0][0]).toMatchObject({ cleared: true, stars: 3 });
    expect(reported[0][1]).toBe(true);
    expect(dareCompletion("w1-5")).toEqual({ marked: true, completion: 2 });
  });

  it("with the switch empty, the old board's two-star w1-5 round still counts as helped", async () => {
    expect([...RAIL_3D]).toEqual([]);
    await startDare("w1-5", false);
    await act(async () => {});
    expect(gl.stages.find(s => s.testID === "parade-gl")).toBeUndefined();
    expect(gl.old).toMatchObject({ cleared: true, stars: 2 });
    expect(resultCard()).toHaveLength(1);
    expect(reported).toEqual([[gl.old, true]]);
    expect(dareCompletion("w1-5").completion).toBe(2);
  });
});

// ── Clever Chicks: practice credit ─────────────────────────────────────────────────────────────
/** Opens Rail Parade's Discover tab, picks a Clever Chicks level, sets Helper on the card, and starts. */
async function startLearn(level: LevelId, helper: boolean) {
  const game = arcadeGames.find(g => g.id === "rail-parade")!;
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/><SaveProbe/></StoreProvider>); });
  const tabs = root!.root.findAll(n => n.props.testID === "arcade-world-tabs")[0];
  await act(async () => { tabs.findAll(n => typeof n.props.onPress === "function" && textOf(n) === "Discover")[0].props.onPress(); });
  await act(async () => { root!.root.findAll(n => n.props.testID === `level-${level}` && typeof n.props.onPress === "function")[0].props.onPress(); });
  if (helper) await flip(/^Helper$/, true);
  await press(/Show me & play/);
  await press(/I.m ready/);
  expect(helperOn()).toBe(helper);
}
/** One swipe on the board's own surface, then drawn frames until the garden rests again. */
async function swipe(d: Direction) {
  await act(async () => surface().turn(d));
  for (let i = 0; i < 30; i++) {
    await frame(1000 / 60);
    if (parade().phase !== "step") break;
  }
}
/** Steps once onto the wrong tile, by the shortest way next to it. */
async function oneWrongTile(level: ParadeLevel) {
  await frame(0);
  const e = paradeIn(level, level.id), seen = new Set<string>();
  type Node = { s: ParadeState; path: Direction[] };
  const queue: Node[] = [{ s: parade(), path: [] }];
  for (let i = 0; i < queue.length; i++) {
    const { s, path } = queue[i], decoy = s.learn!.decoy!;
    const into = FOUR.find(d => { const p = toward(s.body[0], d); return p.col === decoy.col && p.row === decoy.row; });
    if (into) {
      for (const d of [...path, into]) await swipe(d);
      expect(parade().learn!.wrong).toBe(1);
      return;
    }
    for (const d of FOUR) {
      const t = swipeTo(e, s, d), k = t.body.map(p => `${p.col},${p.row}`).join(" ");
      if (t.time === s.time || t.collected !== s.collected || seen.has(k)) continue;
      seen.add(k);
      queue.push({ s: t, path: [...path, d] });
    }
  }
  throw new Error("no way to the wrong tile");
}
/** Every tile in order, each swipe on the board's own surface. */
async function gatherAll(level: ParadeLevel) {
  await frame(0);
  const e = paradeIn(level, level.id);
  for (let n = 0; n < 300 && parade().phase === "wait"; n++) await swipe(swipesToTile(e, parade())![0]);
  expect(parade().phase).toBe("cleared");
}
async function toLearnResult() {
  for (let f = 0; f < 600 && !root!.root.findAll(n => n.props.testID === "arcade-result-card").length; f++) await frame(1000 / 60);
  expect(root!.root.findAll(n => n.props.testID === "arcade-result-card").length).toBeGreaterThan(0);
}
const practiced = (skill: string) => latest.save!.practiceNotes?.[skill];

describe("Clever Chicks' practice credit, from the board to the save", () => {
  it("learn-1 switched on: Helper off and no wrong tile is independent practice", async () => {
    const level = level3D("learn-1");
    await startLearn("learn-1", false);
    await gatherAll(level);
    expect(paradeResult(parade())).toMatchObject({ cleared: true, stars: 3, helped: false, detail: `${level.target} answers · 0 wrong tiles` });
    await toLearnResult();
    expect(reported).toHaveLength(1);
    expect(reported[0][0]).toMatchObject({ cleared: true, stars: 3, detail: `${level.target} answers · 0 wrong tiles` });
    expect(reported[0][1]).toBe(false);
    expect(practiced("num.count-on")).toEqual({ independent: 1, helped: 0 });
  });

  it("learn-5 switched on: one wrong tile with Helper off is helped practice, two stars", async () => {
    const level = level3D("learn-5"), skill = wordEntry(railLevel("learn-5").word!)!.skill;
    await startLearn("learn-5", false);
    await oneWrongTile(level);
    await gatherAll(level);
    expect(paradeResult(parade())).toMatchObject({ cleared: true, stars: 2, helped: true });
    await toLearnResult();
    expect(reported).toHaveLength(1);
    expect(reported[0][0]).toMatchObject({ cleared: true, stars: 2, detail: "3 answers · 1 wrong tile" });
    expect(reported[0][1]).toBe(true);
    expect(practiced(skill)).toEqual({ independent: 0, helped: 1 });
  });

  it("learn-1 switched on: Helper on from the card, no wrong tile, is helped practice with three stars", async () => {
    const level = level3D("learn-1");
    await startLearn("learn-1", true);
    await gatherAll(level);
    expect(paradeResult(parade())).toMatchObject({ cleared: true, stars: 3, helped: true });
    await toLearnResult();
    expect(reported[0][1]).toBe(true);
    expect(practiced("num.count-on")).toEqual({ independent: 0, helped: 1 });
  });
});
