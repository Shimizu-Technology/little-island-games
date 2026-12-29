/**
 * PP1.01 review fix (issue #223): a round that was left and resumed counts Helper again.
 *
 * Since BB1.12 (issue #280), Reef Builder hands its fixed result to `onEnd`, so a child who wins and
 * leaves for the map during the clear beat has that win saved then, with its dare, and no half-done
 * reef stays behind. A reef left in the middle of play is still saved, and continuing it is the same
 * round id. On the real arcade screen and the real reef board, with real taps: play a 2D reef
 * to one move from the end, leave, continue the saved round, switch Helper on mid-play and win. Helper
 * reaches the board, the saved reef is marked helped, and the dare's attempt is saved as helped. Then
 * win again with Helper off and leave during the clear beat: that win is saved at once, unhelped.
 */
import React, { createContext, useEffect, useRef } from "react";
import { readFileSync } from "node:fs";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadePlays } from "../src/arcade/plays";
import { arcadeGames } from "../src/arcade/registry";
import { arcadeDareBank, daresFor } from "../src/arcade/dares";
import { dareMarked } from "../src/arcade/saveAction";
import { StoreProvider, useStore } from "../src/state/Store";
import { emptySave, parseSave, type Save } from "../src/state/validation";
import { progressFor } from "../src/state/challengeDrafts";
import { unpack } from "../src/state/saveBits";
import { addLearner, selectLearner } from "../src/learn/learners";
import type { GLFrame } from "../src/arcade/kit3d/GLStage";
import type { ArcadeAction } from "../src/arcade/progress";
import { reefRecordKey } from "../src/state/reefRecords";
import { withReef3D } from "../src/arcade/games/reef-builder/play/entry";
import { reef3DParts } from "../src/arcade/games/reef-builder/play/Round3D";
import { double } from "./helpers/reef-record-double";
import { boardFrameOf, dragCoral } from "./helpers/reef-3d-finger";
import { reefBeforeWin } from "./reef-3d-finish-scenario";

const app = vi.hoisted(() => ({ foreground: null as null | ((value: boolean) => void), frame: null as GLFrame | null, finishes: [] as Extract<ArcadeAction, { type: "finish" }>[] }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

vi.mock("../src/arcade/games/canoe-cargo/play/Backdrop", () => ({ CargoScene: () => null }));
vi.mock("../src/arcade/games/reef-builder/play/choose", async importOriginal => ({
  ...await importOriginal<typeof import("../src/arcade/games/reef-builder/play/choose")>(), REEF_3D: new Set(),
}));
vi.mock("../src/state/storage", () => ({
  storage: { get: async () => db.raw, set: async (raw: string) => { db.raw = raw; }, preserve: async () => {} },
}));
vi.mock("../src/state/reefRecordStorage", async () => ({ reefRecordStorage: (await import("./helpers/reef-record-double")).double.storage }));
vi.mock("../src/arcade/kit3d/GLStage", () => ({ GLStage: (p: { onFrame: GLFrame }) => { app.frame = p.onFrame; return null; } }));
vi.mock("../src/arcade/games/reef-builder/three/LagoonWorld", () => ({ LagoonWorld: class { update() {} render() {} dispose() {} } }));
vi.mock("../src/islander/active", async () => {
  const { defaultLook } = await import("../src/islander/look");
  return { useActiveIslanderLook: () => defaultLook };
});
vi.mock("../src/arcade/saveAction", async importOriginal => {
  const real = await importOriginal<typeof import("../src/arcade/saveAction")>();
  return { ...real, applyArcadeAction: (...args: Parameters<typeof real.applyArcadeAction>) => {
    if (args[1].type === "finish") app.finishes.push(args[1]);
    return real.applyArcadeAction(...args);
  } };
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
vi.mock("../src/arcade/loop", async importOriginal => {
  const { useState } = await import("react");
  return { ...await importOriginal<typeof import("../src/arcade/loop")>(), useArcadeForeground: () => { const [front, set] = useState(true); app.foreground = set; return front; } };
});
vi.mock("../src/arcade/games/fruit-bat-flight/Art", () => ({ ShellMedal: () => null }));
vi.mock("../src/arcade/games/lagoon-run/three/Board3D", () => ({ Board3D: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/Board", () => ({ CrossingBoard: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/ShowMe", () => ({ CrossingLesson: () => null }));
vi.mock("../src/arcade/games/shell-song/View", () => ({ SongBoard: () => null }));
vi.mock("../src/arcade/games/scrolling/Art", () => ({ Scenery: () => null }));
vi.mock("../src/arcade/games/scrolling/Teaching", () => ({ Rehearsal: () => null }));
vi.mock("../src/arcade/games/grid/Art", () => ({ GridBackdrop: () => null }));
vi.mock("../src/arcade/action/Art", () => ({ Scene: () => null }));

const fixtures = (JSON.parse(readFileSync("tests/fixtures/puzzle-feel.json", "utf8")) as { reef: { id: string; seed: number; moves: { slot: number; row: number; col: number }[] }[] }).reef;
const emptyReef = arcadePlays["reef-builder"];
const reefCheckpoint = () => withReef3D(emptyReef, { ...reef3DParts, on: new Set(["w1", "endless"]) });
const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const latest = { save: null as Save | null };
function SaveProbe() { const { save } = useStore(); useEffect(() => { latest.save = save; }, [save]); return null; }
let root: ReturnType<typeof TestRenderer.create> | undefined;
/** The test moves the clock itself, so a busy machine can't end the clear beat before the child leaves. */
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // The round's entropy: the screen's seed is then the fixture's.
  vi.spyOn(Math, "random").mockReturnValue((42 + 0.5) / 0x100000000);
  app.frame = null; app.finishes = []; double.data.clear();
  latest.save = null;
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  db.raw = JSON.stringify({ ...emptySave(), learning });
});
afterEach(async () => {
  try {
    if (root) await act(async () => { root!.unmount(); });
  } finally {
    root = undefined;
    arcadePlays["reef-builder"] = emptyReef;
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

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
const resultCard = () => root!.root.findAll(n => n.props.testID === "arcade-dare-result");
const person = () => latest.save!.arcade!.people.tester;
const board = () => root!.root.findAll(n => typeof n.props.onSaveReef === "function" || (typeof n.props.onSave === "function" && "helper" in n.props))[0];
/** One move as a child makes it: tap the piece in the tray, then tap the reef cell. */
async function move({ slot, row, col }: { slot: number; row: number; col: number }) {
  await act(async () => { root!.root.findAll(n => n.props.testID === `coral-piece-${slot}` && typeof n.props.onPress === "function")[0].props.onPress(); });
  const cell = root!.root.findAll(n => typeof n.props.onPressIn === "function" && String(n.props.accessibilityLabel ?? "").startsWith(`Reef row ${row + 1}, column ${col + 1},`))[0];
  expect(cell, `cell ${row},${col}`).toBeDefined();
  await act(async () => { cell.props.onPressIn({}); cell.props.onPressOut?.({}); });
}
function dareCompletion() {
  const save = latest.save!, owner = save.learning!.active, dare = daresFor("reef-builder", "w1-4")[0];
  const bank = progressFor(save, owner)!.banks.find(b => b[0] === arcadeDareBank["reef-builder"])!;
  return { marked: dareMarked(save, owner, dare.slot), completion: unpack(bank[1], 2, 3)![0] };
}

it.each([["empty switch", "w1-4", true], ["checkpoint 2D", "w2-4", false]] as const)("Reef %s: Continue, Helper and leaving during the clear beat", async (_mode, level, dare) => {
  if (!dare) arcadePlays["reef-builder"] = reefCheckpoint();
  const fixture = fixtures.find(f => f.id === level)!;
  const game = arcadeGames.find(g => g.id === "reef-builder")!;
  expect(arcadePlays["reef-builder"].savedRound?.plays3D(arcadePlays["reef-builder"].level(level))).toBe(false);
  const choose = async () => {
    await press(level.startsWith("w2") ? /^World 2$/ : /^World 1$/);
    await act(async () => { root!.root.findAll(n => n.props.testID === `level-${level}` && typeof n.props.onPress === "function")[0].props.onPress(); });
    if (dare) await flip(/^Dare: /, true);
  };
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/><SaveProbe/></StoreProvider>); });
  await choose();
  await press(/Show me & play/);
  await press(/I.m ready/);
  expect(person().helper).toBe(false);

  // Round 1: the reef one move from the end, Helper off. The child pauses and goes back to the map; the reef in play stays saved.
  const last = fixture.moves[fixture.moves.length - 1];
  for (const m of fixture.moves.slice(0, -1)) await move(m);
  const round = person().session!.round;
  await press(/^Pause$/);
  await press(/^Back to level map$/);
  await wait(400);
  expect(resultCard()).toHaveLength(0);
  expect(person().session?.round).toBe(round);
  expect(person().session?.state.helped).toBeFalsy();

  // Continue the saved round: the same round id. Helper goes on mid-play.
  await press(/Continue saved Reef Builder round/);
  expect(board().props.helper).toBe(false);
  await press(/^Pause$/);
  await flip(/^Helper$/, true);
  await press(/Resume play/);
  expect(board().props.helper).toBe(true);
  expect(person().session?.round).toBe(round);
  expect(person().session?.state.helped).toBe(true);

  await move(last);
  await wait(400);
  expect(app.finishes).toHaveLength(1);
  if (dare) {
    expect(resultCard()).toHaveLength(1);
    expect(dareCompletion()).toEqual({ marked: true, completion: 2 });
  }

  // Round 2: the child opens the game again, Helper off, and wins the whole reef. The screen never plays the same seed
  // twice in a row, so a fresh screen plays the fixture's reef again.
  await act(async () => { root!.unmount(); });
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/><SaveProbe/></StoreProvider>); });
  await choose();
  await flip(/^Helper$/, false);
  await press(/Let.s play/);
  expect(board().props.helper).toBe(false);
  for (const m of fixture.moves.slice(0, -1)) await move(m);
  const won = person().session!.round;
  await move(last);
  expect(resultCard()).toHaveLength(0);
  // During the clear beat the child pauses and goes back to the map. Since BB1.12 the won round is saved then,
  // unhelped, with its dare, and no half-done reef stays behind to continue.
  await press(/^Pause$/);
  await press(/^Back to level map$/);
  await wait(400);
  expect(resultCard()).toHaveLength(0);
  expect(person().rounds).toContain(won);
  expect(person().session).toBeUndefined();
  expect(pressables(/Continue saved Reef Builder round/)).toHaveLength(0);
  expect(app.finishes).toHaveLength(2);
  if (dare) expect(dareCompletion()).toEqual({ marked: true, completion: 5 });
});

it("Reef checkpoint 3D: Continue reaches W1-4 and its 1.2 s win saves once", async () => {
  arcadePlays["reef-builder"] = reefCheckpoint();
  const { record, move, result } = reefBeforeWin(parseSave(db.raw!), "tester");
  double.data.set(reefRecordKey(record.learner), JSON.stringify(record));
  const game = arcadeGames.find(g => g.id === "reef-builder")!;
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/><SaveProbe/></StoreProvider>); });
  await wait(50);
  await press(/Continue saved Reef Builder round/);
  const { ReefBoard3D } = await import("../src/arcade/games/reef-builder/play/Board3D");
  await act(async () => { await import("../src/arcade/games/reef-builder/play/RoundStore"); });
  for (let i = 0; i < 4 && !app.frame; i++) await wait(100);
  expect(app.frame).toBeTypeOf("function");
  const draw = (n: number) => act(async () => { for (let i = 0; i < n; i++) app.frame!({} as never, 390, 844, 1 / 60); });
  await draw(2);
  const drawn = root!.root.findByType(ReefBoard3D);
  expect(drawn.props.level.id).toBe("w1-4");
  expect(drawn.props.savedReef).toEqual(record.state);
  const target = drawn.findAll(n => typeof n.props.onTouch === "function")[0];
  await dragCoral((...args) => act(async () => { target.props.onTouch(...args); }), boardFrameOf(drawn.props.width, drawn.props.height, record.state, drawn.props.textScale), record.state, move);
  // The 3D board holds the win for 72 frames at 60 Hz.
  await draw(71);
  expect(app.finishes).toHaveLength(0);
  await draw(2);
  expect(app.finishes).toHaveLength(1);
  expect(person().games["reef-builder"]).toMatchObject({ stars: { "w1-4": result.stars }, best: result.score });
  await press(/^Back to map$|^Map$/);
  expect(pressables(/Continue saved Reef Builder round/)).toHaveLength(0);
  expect(app.finishes).toHaveLength(1);
});
