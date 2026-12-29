/**
 * RB1.13 (issue #587), hub slot condition: with `REEF_3D` empty, a 2D Reef round writes exactly the bytes it wrote on
 * `program/4.0` at dd8065e8, before the 3D board was wired.
 *
 * The real arcade screen, Store and 2D reef board play two rounds with real taps, on a fixed clock and fixed entropy:
 * W1-4 left one move from the end, continued and won, then a Free Play reef left half built. Every family-save write
 * the Store makes is kept in order, and so is every device-record call. `PINNED` is the hash of that list as dd8065e8
 * wrote it, recorded once on that base by running this file with REEF_PIN=1 and never regenerated.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import React, { createContext, useRef } from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { arenaHost, arenaOf } from './helpers/arena';

const disk = vi.hoisted(() => ({ raw: null as string | null, writes: [] as string[], records: [] as string[] }));

vi.mock("../src/state/storage", () => ({
  storage: { get: async () => disk.raw, set: async (raw: string) => { disk.raw = raw; disk.writes.push(raw); }, preserve: async () => {} },
}));
vi.mock("../src/state/reefRecordStorage", () => ({
  reefRecordStorage: {
    get: async (key: string) => { disk.records.push(`get ${key}`); return null; },
    set: async (key: string, value: string) => { disk.records.push(`set ${key} ${value}`); },
    remove: async (key: string) => { disk.records.push(`remove ${key}`); },
    keys: async () => { disk.records.push("keys"); return []; },
  },
}));
vi.mock("../src/arcade/games/canoe-cargo/play/Backdrop", () => ({ CargoScene: () => null }));
vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => false }));
vi.mock("react-native", () => {
  class Value { constructor(public value: number) {} setValue(v: number) { this.value = v; } stopAnimation() {} interpolate() { return this; } }
  return {
    View: "View", Image: "Image", Text: "Text", TextInput: "TextInput", ScrollView: "ScrollView", Switch: "Switch",
    Pressable: "Pressable", Modal: "Modal", KeyboardAvoidingView: "KeyboardAvoidingView",
    Keyboard: { dismiss: () => {} },
    BackHandler: { addEventListener: () => ({ remove: () => {} }) },
    AccessibilityInfo: { sendAccessibilityEvent: () => {}, announceForAccessibility: () => {} },
    StyleSheet: { create: (s: object) => s, absoluteFill: {}, flatten: (s: unknown) => Array.isArray(s) ? Object.assign({}, ...s.flat(9).filter(Boolean)) : s },
    PanResponder: { create: () => ({ panHandlers: {} }) },
    Platform: { OS: "ios", select: (o: Record<string, unknown>) => o.ios },
    Animated: {
      createAnimatedComponent: (c: unknown) => c, View: "AnimatedView", Value,
      timing: () => ({ start: (cb?: (r: { finished: boolean }) => void) => cb?.({ finished: true }) }),
      spring: () => ({ start: () => {} }),
    },
    useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
    AppState: { addEventListener: () => ({ remove() {} }) },
  };
});
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock("react-native-svg", () => ({ default: "Svg", Circle: "Circle", Defs: "Defs", Ellipse: "Ellipse", G: "G", LinearGradient: "LinearGradient", Path: "Path", Rect: "Rect", Stop: "Stop", Text: "SvgText" }));
vi.mock("react-native-reanimated", () => ({
  default: { View: "AnimatedView", createAnimatedComponent: (c: unknown) => c },
  createAnimatedComponent: (c: unknown) => c,
  useSharedValue: (value: unknown) => useRef({ value, set(next: unknown) { this.value = next; } }).current,
  useAnimatedRef: () => useRef(null), useAnimatedReaction: () => {}, useAnimatedStyle: () => ({}),
  useDerivedValue: (f: () => unknown) => ({ value: f() }), measure: () => null,
  runOnJS: (f: (...args: unknown[]) => unknown) => f, cancelAnimation: () => {},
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
vi.mock("../src/arcade/Teaching", async () => {
  const { createElement } = await import("react");
  return { Teaching: ({ onPlay }: { onPlay: () => void }) => createElement("Pressable", { onPress: onPlay, accessibilityLabel: "I’m ready" }) };
});
vi.mock("../src/arcade/TreasureArt", () => ({ ChestArt: () => null }));
vi.mock("../src/arcade/audio", () => ({ useArcadeAudio: () => ({ say() {}, tone() {} }) }));
vi.mock("../src/arcade/breakClock", () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
vi.mock("../src/arcade/loop", async importOriginal => ({ ...await importOriginal<typeof import("../src/arcade/loop")>(), useArcadeForeground: () => true }));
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

const { ArcadeGameScreen } = await import("../src/arcade/ArcadeScreen");
const { arcadeGames } = await import("../src/arcade/registry");
const { StoreProvider } = await import("../src/state/Store");
const { emptySave } = await import("../src/state/validation");
const { addLearner, selectLearner } = await import("../src/learn/learners");
const { legalReefMoves } = await import("../src/arcade/games/reef-builder/engine");

/** dd8065e8's writes for this play, hashed (see the header). */
const PINNED = "3ef8ad480c7faf22cbd9f36f69eb1d8642378ba0258a8eaddba6affe3d9b88ef";
/** The recorded W1-4 solution (tests/fixtures/puzzle-feel.json): seed 42, ten moves. */
const fixture = (JSON.parse(readFileSync("tests/fixtures/puzzle-feel.json", "utf8")) as { reef: { id: string; seed: number; moves: { slot: number; row: number; col: number }[] }[] }).reef.find(f => f.id === "w1-4")!;
const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
let root: ReturnType<typeof TestRenderer.create> | undefined;
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"], now: new Date("2026-12-01T10:00:00Z") });
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(Math, "random").mockReturnValue((fixture.seed + 0.5) / 0x100000000);
  disk.writes = []; disk.records = [];
  disk.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, "Tester", "tester"), "tester") });
});
afterEach(async () => {
  try { if (root) await act(async () => { root!.unmount(); }); } finally {
    root = undefined;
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
  await wait(20);
}
const board2D = () => root!.root.findAll(n => typeof n.props.onSave === "function" && "initial" in n.props)[0];
async function move({ slot, row, col }: { slot: number; row: number; col: number }) {
  await act(async () => { root!.root.findAll(n => n.props.testID === `coral-piece-${slot}` && typeof n.props.onPress === "function")[0].props.onPress(); });
  const cell = root!.root.findAll(n => typeof n.props.onPressIn === "function" && String(n.props.accessibilityLabel ?? "").startsWith(`Reef row ${row + 1}, column ${col + 1},`))[0];
  expect(cell, `cell ${row},${col}`).toBeDefined();
  await act(async () => { cell.props.onPressIn({}); cell.props.onPressOut?.({}); });
  await wait(20);
}
/** The saves as stored. The revision id is made from the clock and entropy, both fixed here, so it stays in. */
const digest = () => createHash("sha256").update(JSON.stringify({ writes: disk.writes, records: disk.records })).digest("hex");

it("with REEF_3D empty, a 2D W1-4 round and a 2D Free Play reef write the very bytes dd8065e8 wrote", async () => {
  const game = arcadeGames.find(g => g.id === "reef-builder")!;
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>, { createNodeMock: arenaHost(() => arenaOf({ width: 390, height: 844 }, { top: 0, bottom: 0, left: 0, right: 0 })) }); });
  await wait(50);
  await act(async () => { root!.root.findAll(n => n.props.testID === "level-w1-4" && typeof n.props.onPress === "function")[0].props.onPress(); });
  await press(/Show me & play/);
  await press(/I.m ready/);
  expect(board2D(), "the 2D board").toBeDefined();
  for (const m of fixture.moves.slice(0, -1)) await move(m);
  await press(/^Pause$/);
  await press(/^Back to level map$/);
  await wait(400);
  await press(/Continue saved Reef Builder round/);
  await move(fixture.moves[fixture.moves.length - 1]);
  await wait(1500);
  expect(pressables(/^Back to map$|^Map$|level map/i).length).toBeGreaterThan(0);

  // Free Play: three drops by the 2D engine's own first legal move, then back to the map with the reef half built.
  await act(async () => { root!.unmount(); });
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>, { createNodeMock: arenaHost(() => arenaOf({ width: 390, height: 844 }, { top: 0, bottom: 0, left: 0, right: 0 })) }); });
  await wait(50);
  const free = root!.root.findByProps({ testID: "arcade-free-play-card" }).findAll(n => typeof n.props.onPress === "function" && !n.props.disabled)[0];
  await act(async () => { free.props.onPress(); });
  await wait(20);
  await press(/Let.s play/);
  for (let i = 0; i < 3; i++) {
    // The 2D board saves every state as the session, so the reef as it stands is the one on disk.
    const now = JSON.parse(disk.raw!).arcade.people.tester.session.state;
    const [m] = legalReefMoves(now);
    expect(m, `drop ${i}`).toBeDefined();
    await move(m);
  }
  await press(/^Pause$/);
  await press(/^Back to level map$/);
  await wait(400);

  // What was played: W1-4 won and saved once, and the Free Play reef kept as the learner's session.
  const tester = JSON.parse(disk.raw!).arcade.people.tester;
  expect(tester.games["reef-builder"].stars["w1-4"]).toBeGreaterThan(0);
  expect(tester.rounds).toHaveLength(1);
  expect(tester.session.state.level).toBe("endless");
  expect(tester.session.state.moves).toBe(3);
  expect(disk.writes).toHaveLength(20);
  // No device-record write or removal: a 2D round only ever reads the record keys as the Store loads.
  expect(disk.records.filter(r => !/^(get|keys)/.test(r))).toEqual([]);
  if (process.env.REEF_PIN) console.log("PINNED", digest(), disk.writes.length);
  expect(digest()).toBe(PINNED);
});
