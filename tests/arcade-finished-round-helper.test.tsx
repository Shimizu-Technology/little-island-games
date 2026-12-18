/**
 * PP1.01 (issue #223): a finished round keeps its result when Helper changes.
 *
 * A child plays a dare level of Crab Crossing (w2-2) and Lagoon Run (w1-3) to the end on the real
 * arcade screen and the real boards, with the arrow buttons and the run's own controls, frame by
 * frame. Between the end of play and the result card, Pause and Helper are pressed. The round
 * stays unhelped and keeps its dare, and Helper counts from the next round. Helper switched on in
 * the middle of play still marks the round helped. Only the GL surfaces, the 3D scenes and the
 * native touch layers are stand-ins: they record what they are given, and the test draws the frames.
 */
import React, { createContext, useEffect } from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadeGames } from "../src/arcade/registry";
import { arcadeDareBank, daresFor, dareRef } from "../src/arcade/dares";
import { dareMarked } from "../src/arcade/saveAction";
import { StoreProvider, useStore } from "../src/state/Store";
import { emptySave, type Save } from "../src/state/validation";
import { progressFor } from "../src/state/challengeDrafts";
import { unpack } from "../src/state/saveBits";
import { addLearner, selectLearner } from "../src/learn/learners";
import { HOP_AND_REACT, nextGoal, planCrossing } from "../src/arcade/games/crab-crossing/crossing/bot";
import { crossingWorld, type CrossingState } from "../src/arcade/games/crab-crossing/crossing/engine";
import { REACTION_TICKS, TICKS_PER_SECOND } from "../src/arcade/games/crab-crossing/crossing/tuning";
import { runFrame, type RunInput, type RunState } from "../src/arcade/games/lagoon-run/track/engine";
import type { Direction } from "../src/arcade/games/grid/rules";
import type { GLFrame } from "../src/arcade/kit3d/GLStage";

const gl = vi.hoisted(() => ({ stages: [] as { testID?: string; onFrame: GLFrame; active: boolean }[], crossing: null as null | { state: unknown }, lagoon: null as unknown }));
const db = vi.hoisted(() => ({ raw: null as string | null }));
const app = vi.hoisted(() => ({ foreground: null as null | ((value: boolean) => void) }));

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
vi.mock("../src/arcade/audio", () => ({ useArcadeAudio: () => ({ say() {}, tone() {} }) }));
vi.mock("../src/arcade/breakClock", () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
// The app in front, until the test sends it to the background and back.
vi.mock("../src/arcade/loop", async () => {
  const { useState } = await import("react");
  return { useArcadeForeground: () => { const [front, set] = useState(true); app.foreground = set; return front; } };
});
vi.mock("../src/arcade/games/fruit-bat-flight/Art", () => ({ ShellMedal: () => null }));
vi.mock("../src/arcade/games/fruit-bat-flight/FlightCanvasBoard", () => ({ FlightCanvasBoard: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/ShowMe", () => ({ CrossingLesson: () => null }));
vi.mock("../src/arcade/games/crab-crossing/View", () => ({ CrabBoard: () => null }));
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

const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const latest = { save: null as Save | null };
function SaveProbe() { const { save } = useStore(); useEffect(() => { latest.save = save; }, [save]); return null; }
let root: ReturnType<typeof TestRenderer.create> | undefined;
const wait = (ms: number) => act(async () => { await new Promise(done => setTimeout(done, ms)); });

beforeEach(() => {
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // The round's entropy: Crab Crossing then plays one of its proved seeds, Lagoon Run seed 0x80000000.
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  gl.stages = []; gl.crossing = null; gl.lagoon = null; latest.save = null;
  // A child on their own profile, coached in both games, with Helper off.
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  db.raw = JSON.stringify({ ...emptySave(), learning });
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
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

/** Opens the game, picks the level and its dare, and starts the round from "Show me & play". */
async function startDare(gameId: "crab-crossing" | "lagoon-run", level: string) {
  const game = arcadeGames.find(g => g.id === gameId)!;
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/><SaveProbe/></StoreProvider>); });
  await pickDare(gameId, level);
  await press(/Show me & play/);
  await press(/I.m ready/);
  expect(helperOn()).toBe(false);
}
/** On the level map: the level's world, the level, and its dare. */
async function pickDare(gameId: "crab-crossing" | "lagoon-run", level: string) {
  const game = arcadeGames.find(g => g.id === gameId)!;
  // The map opens on the first world: the child picks the level's world, then the level.
  const tab = `World ${game.worlds.findIndex(w => level.startsWith(`${w.id}-`)) + 1}`;
  const tabs = root!.root.findAll(n => n.props.testID === "arcade-world-tabs")[0];
  await act(async () => { tabs.findAll(n => typeof n.props.onPress === "function" && textOf(n) === tab)[0].props.onPress(); });
  await act(async () => { root!.root.findAll(n => n.props.testID === `level-${level}` && typeof n.props.onPress === "function")[0].props.onPress(); });
  await flip(/^Dare: /, true);
}
/** A GL surface the board has drawn, with the frame callback and whether it is drawing. */
function stage(id: string) { return gl.stages.find(s => s.testID === id); }
/** Pause (or leave the app and come back, which pauses), switch Helper on in the Pause sheet, and play on. */
async function helperFromPause(via: "pause" | "background" = "pause") {
  if (via === "pause") await press(/^Pause$/);
  else {
    await act(async () => { app.foreground!(false); });
    await act(async () => { app.foreground!(true); });
  }
  await flip(/^Helper$/, true);
  expect(helperOn()).toBe(true);
  await press(/Resume play/);
}
/** The dare's completion in the learner's Challenge progress: 2 is helped, 5 is independent. */
function dareCompletion(gameId: "crab-crossing" | "lagoon-run", level: "w2-2" | "w5-3" | "w1-3") {
  const save = latest.save!, owner = save.learning!.active, dare = daresFor(gameId, level)[0];
  const bank = progressFor(save, owner)!.banks.find(b => b[0] === arcadeDareBank[gameId])!;
  return { marked: dareMarked(save, owner, dare.slot), completion: unpack(bank[1], 2, 3)![dareRef(dare).puzzle] };
}

// ── Crab Crossing: the proving bot's hops, made with the arrow buttons ─────────────────────────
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
/** Plays like the proving bot, 0.35 s to react before each hop, until the level ends or `stop` says so. */
async function crossTo(stop: (s: CrossingState) => boolean = () => false) {
  // The first frame draws the crossing before any time passes.
  if (!gl.crossing) await act(async () => { stage("crossing-gl")!.onFrame({} as never, 390, 844, 0); });
  const world = crossingWorld(crossing()), target = world.finish;
  if (crossing().tick === 0) await crossingFrames(REACTION_TICKS);
  while (crossing().phase === "play" && crossing().furthest < target && !stop(crossing())) {
    const s = crossing(), plan = planCrossing(world, s, nextGoal(world, s.row, target));
    expect(plan, `a way on from row ${s.row}`).not.toBeNull();
    for (const [tick, dir] of plan!) {
      await crossingFrames(tick - crossing().tick);
      expect(crossing().tick).toBe(tick);
      await tapArrow(dir);
      await crossingFrames(HOP_AND_REACT);
      if (crossing().phase !== "play" || crossing().lives.hit > s.lives.hit) break;
    }
  }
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
/** Runs until the run ends or `seconds` pass, a second of frames at a time. */
async function runFor(seconds: number) {
  let wait = 0;
  for (let t = 0; t < seconds && lagoon().status === "playing"; t += 1) {
    await act(async () => {
      for (let f = 0; f < 60 && lagoon().status === "playing"; f++) {
        if (wait <= 0) {
          const touch = root!.root.findAll(n => n.props.testID === "run-touch" && typeof n.props.onAccessibilityAction === "function")[0];
          for (const input of choose(lagoon())) touch.props.onAccessibilityAction({ nativeEvent: { actionName: RUN_ACTION[input.type] } });
          wait = DT * 1.5;
        }
        wait -= DT;
        const board = stage("lagoon-gl")!;
        expect(board.active).toBe(true);
        board.onFrame({} as never, 390, 844, DT);
      }
    });
  }
}
/** The run's short ready beat (0.25 s) passes before the first frame draws. */
async function lagoonReady() {
  await wait(300);
  expect(stage("lagoon-gl")?.active).toBe(true);
  await act(async () => { stage("lagoon-gl")!.onFrame({} as never, 390, 844, DT); });
}

describe("A finished round keeps its result when Helper changes", () => {
  it("Crab Crossing: Helper switched on after the last hop leaves the won round unhelped, with its dare, and counts from the next round", async () => {
    await startDare("crab-crossing", "w2-2");
    await crossTo();
    // Play has ended: the level is cleared, and the result card waits for the clear beat.
    expect(crossing().phase).toBe("cleared");
    expect(crossing().helped).toBe(false);
    expect(resultCard()).toHaveLength(0);
    await helperFromPause();
    expect(resultCard()).toHaveLength(0);
    await wait(700);
    expect(resultCard()).toHaveLength(1);
    expect(dareCompletion("crab-crossing", "w2-2")).toEqual({ marked: true, completion: 5 });
    expect(latest.save!.arcade!.people.tester.rounds).toHaveLength(1);
    // The next round starts with Helper: five hearts.
    await press(/^Play again$/);
    await act(async () => { stage("crossing-gl")!.onFrame({} as never, 390, 844, 0); });
    expect(crossing().tick).toBe(0);
    expect(crossing().helper).toBe(true);
    expect(root!.root.findAll(n => n.props.testID === "crossing-hearts")[0].props.accessibilityLabel).toBe("5 of 5 hearts");
  });

  it("Crab Crossing: on the same screen, the round after an ended one counts Helper switched on mid-play", async () => {
    // Round 1 ends, and Helper goes on during its clear beat: round 1 stays unhelped.
    await startDare("crab-crossing", "w2-2");
    await crossTo();
    expect(crossing().phase).toBe("cleared");
    await helperFromPause();
    await wait(700);
    expect(dareCompletion("crab-crossing", "w2-2")).toEqual({ marked: true, completion: 5 });
    // Round 2, from the map: another dare level, Helper switched off on its card before Start.
    await press(/^Map$/);
    await pickDare("crab-crossing", "w5-3");
    await flip(/^Helper$/, false);
    expect(helperOn()).toBe(false);
    await press(/Let.s play/);
    await act(async () => { stage("crossing-gl")!.onFrame({} as never, 390, 844, 0); });
    expect(crossing().level).toBe("w5-3");
    expect(crossing().helper).toBe(false);
    // Helper on in the middle of round 2: round 2 is helped.
    await crossTo(s => s.furthest >= 6);
    expect(crossing().phase).toBe("play");
    await helperFromPause();
    await crossTo();
    expect(crossing().phase).toBe("cleared");
    await wait(700);
    expect(resultCard()).toHaveLength(1);
    expect(dareCompletion("crab-crossing", "w5-3").completion).toBe(2);
    expect(dareCompletion("crab-crossing", "w2-2").completion).toBe(5);
  });

  it("Crab Crossing: Helper switched on in the middle of play still marks the round helped", async () => {
    await startDare("crab-crossing", "w2-2");
    await crossTo(s => s.furthest >= 6);
    expect(crossing().phase).toBe("play");
    await helperFromPause();
    await crossTo();
    expect(crossing().phase).toBe("cleared");
    await wait(700);
    expect(resultCard()).toHaveLength(1);
    expect(dareCompletion("crab-crossing", "w2-2")).toEqual({ marked: true, completion: 2 });
  });

  it("Lagoon Run: Helper switched on after the finish leaves the won round unhelped, with its dare, and counts from the next round", async () => {
    await startDare("lagoon-run", "w1-3");
    await lagoonReady();
    await runFor(120);
    // Play has ended: the run is cleared, and the result card waits for the clear beat.
    expect(lagoon().status).toBe("cleared");
    expect(lagoon().helped).toBe(false);
    expect(lagoon().shells).toBeGreaterThanOrEqual(40);
    expect(resultCard()).toHaveLength(0);
    // The family's phone rings: the app goes to the background and back, and the round waits under Pause.
    await helperFromPause("background");
    expect(resultCard()).toHaveLength(0);
    await wait(800);
    expect(resultCard()).toHaveLength(1);
    expect(dareCompletion("lagoon-run", "w1-3")).toEqual({ marked: true, completion: 5 });
    expect(latest.save!.arcade!.people.tester.rounds).toHaveLength(1);
    // The next round starts with Helper: five hearts.
    await press(/^Play again$/);
    await lagoonReady();
    expect(lagoon().helper).toBe(true);
    expect(root!.root.findAll(n => n.props.testID === "run-hearts")[0].props.accessibilityLabel).toBe("5 of 5 hearts");
  });

  it("Lagoon Run: Helper switched on in the middle of play still marks the round helped", async () => {
    await startDare("lagoon-run", "w1-3");
    await lagoonReady();
    await runFor(5);
    expect(lagoon().status).toBe("playing");
    await helperFromPause();
    await runFor(120);
    expect(lagoon().status).toBe("cleared");
    expect(lagoon().shells).toBeGreaterThanOrEqual(40);
    await wait(800);
    expect(resultCard()).toHaveLength(1);
    expect(dareCompletion("lagoon-run", "w1-3")).toEqual({ marked: true, completion: 2 });
  });
});
