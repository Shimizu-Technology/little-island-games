/**
 * Level-scoped sound loading through the real arcade screen and audio hook. Only the teaching UI, round board
 * and platform players stand in, so the test can select levels, finish rounds and count exact player lifetimes.
 */
import React, { createContext, useEffect, useRef } from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { arenaHost, arenaOf } from './helpers/arena';
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadeGames } from "../src/arcade/registry";
import { arcadePlays, type ArcadeBoardProps, type ArcadePlay } from "../src/arcade/plays";
import type { ArcadeResult, LevelId } from "../src/arcade/types";
import { gameSounds } from "../src/arcade/gameSounds";
import { emptyArcade } from "../src/arcade/progress";
import { StoreProvider } from "../src/state/Store";
import { emptySave } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";

// The real arcade audio hook loads its clips; here a clip is its path.
await vi.hoisted(async () => {
  const { default: Module } = await import("node:module");
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions[".wav"] = (m, path) => { m.exports = path; };
});
vi.mock("../src/arcade/games/shell-song/play/choose", () => ({ SONG_3D: new Set(["w1", "endless"]) }));

type Player = {
  source: string;
  bed: boolean;
  remove: ReturnType<typeof vi.fn>;
  play: ReturnType<typeof vi.fn>;
  seekTo: ReturnType<typeof vi.fn>;
};
const mock = vi.hoisted(() => ({ players: [] as Player[] }));
const board = vi.hoisted(() => ({ props: null as ArcadeBoardProps | null }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

vi.mock("expo-audio", async () => {
  const { useEffect, useMemo } = await import("react");
  function make(source: unknown, bed: boolean) {
    const player = {
      source: String(source), bed, isLoaded: true, loop: false, volume: 1,
      play: vi.fn(), pause: vi.fn(), seekTo: vi.fn(async () => {}), remove: vi.fn(),
      addListener: () => ({ remove() {} }),
    };
    mock.players.push(player);
    return player;
  }
  return {
    createAudioPlayer: (source: unknown) => make(source, false),
    useAudioPlayer: (source: unknown) => {
      const player = useMemo(() => make(source, true), [source]);
      useEffect(() => () => { player.remove(); }, [player]);
      return player;
    },
  };
});
vi.mock("../src/components/Audio", () => ({ AudioPreferences: createContext({}), useSoundControls: () => ({ play: () => false, stop() {} }) }));
vi.mock("../src/arcade/games/canoe-cargo/play/Backdrop", () => ({ CargoScene: () => null }));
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
vi.mock("react-native-svg", () => ({
  default: "Svg", Circle: "Circle", Defs: "Defs", Ellipse: "Ellipse", G: "G", LinearGradient: "LinearGradient", Path: "Path", Rect: "Rect", Stop: "Stop", Text: "SvgText",
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: "AnimatedView", createAnimatedComponent: (c: unknown) => c },
  createAnimatedComponent: (c: unknown) => c,
  useReducedMotion: () => false,
  useSharedValue: (value: unknown) => useRef({ value, set(next: unknown) { this.value = next; } }).current,
  useAnimatedStyle: () => ({}),
  useDerivedValue: (f: () => unknown) => ({ value: f() }),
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
vi.mock("../src/components/motion", () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => false }));
vi.mock("../src/components/Settings", () => ({ Settings: () => null }));
vi.mock("../src/components/SaveStatus", () => ({ SaveStatus: () => null }));
vi.mock("../src/islander/Companion", () => ({ Companion: "Companion" }));
vi.mock("../src/islander/active", () => ({ useActiveIslanderLook: () => ({ skinTone: "honey", hairStyle: "ponytail", hairColor: "espresso", outfit: "island", hat: "none", accessory: "none" }) }));
vi.mock("../src/islander/rig/Islander", () => ({ Islander: "Islander", IslanderDesk: "IslanderDesk" }));
vi.mock("../src/personalization/LearnerChip", () => ({ LearnerChip: () => null }));
vi.mock("../src/badges/ResultCard", () => ({ BadgeResultCard: () => null }));
vi.mock("../src/arcade/PlayScene", () => ({ PlayScene: "PlayScene" }));
// The built-in "Show me" lesson: here, only its play button.
vi.mock("../src/arcade/Teaching", async () => {
  const { createElement } = await import("react");
  return { Teaching: ({ onPlay }: { onPlay: () => void }) => createElement("Pressable", { onPress: onPlay, accessibilityLabel: "I’m ready" }) };
});
vi.mock("../src/arcade/TreasureArt", () => ({ ChestArt: () => null }));
vi.mock("../src/arcade/breakClock", () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
vi.mock("../src/arcade/loop", async importOriginal => ({
  ...await importOriginal<typeof import("../src/arcade/loop")>(),
  useArcadeForeground: () => true,
}));
vi.mock("../src/arcade/games/fruit-bat-flight/Art", () => ({ ShellMedal: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/ShowMe", () => ({ CrossingLesson: () => null }));
vi.mock("../src/arcade/games/reef-builder/View", () => ({ ReefBoard: () => null }));
vi.mock("../src/arcade/games/shell-song/View", () => ({ SongBoard: () => null }));
vi.mock("../src/arcade/games/scrolling/Art", () => ({ Scenery: () => null }));
vi.mock("../src/arcade/games/scrolling/Teaching", () => ({ Rehearsal: () => null }));
vi.mock("../src/arcade/games/grid/Art", () => ({ GridBackdrop: () => null }));
vi.mock("../src/arcade/action/Art", () => ({ Scene: () => null }));
vi.mock("../src/arcade/kit3d/GLStage", () => ({ GLStage: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/scene", () => ({ CrossingStage: class { update() {} render() {} dispose() {} } }));
vi.mock("../src/arcade/games/crab-crossing/play/Surface", () => ({ CrossingSurface: () => null }));
vi.mock("../src/arcade/games/lagoon-run/three/LagoonWorld", () => ({ LagoonWorld: class { update() {} render() {} dispose() {} } }));


const game = arcadeGames.find(g => g.id === "shell-song")!;
const original = arcadePlays[game.id];
const ownSounds = gameSounds[game.id]!;
let root: ReturnType<typeof TestRenderer.create> | undefined;

function ProbeBoard(props: ArcadeBoardProps) {
  useEffect(() => {
    board.props = props;
    return () => { board.props = null; };
  }, [props]);
  return <></>;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"] });
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const { Teach: _teach, ownLesson: _lesson, ...entry } = original;
  arcadePlays[game.id] = { ...entry, Board: ProbeBoard } satisfies ArcadePlay;
  mock.players.length = 0;
  const save = emptySave();
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  db.raw = JSON.stringify({ ...save, settings: { ...save.settings, sound: true }, learning, arcade: { ...emptyArcade(), music: true } });
});

afterEach(async () => {
  await close();
  arcadePlays[game.id] = original;
  gameSounds[game.id] = ownSounds;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const textOf = (node: ReactTestInstance): string => node.children.map(child => typeof child === "string" ? child : textOf(child)).join("");
const live = () => mock.players.filter(player => !player.remove.mock.calls.length);
const isOwn = (player: Player) => player.source.includes("/song-sfx/");
const liveOwn = () => live().filter(isOwn);
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(50); });
async function open() {
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>, { createNodeMock: arenaHost(() => arenaOf({ width: 390, height: 844 }, { top: 0, bottom: 0, left: 0, right: 0 })) }); });
  await settle();
}
async function close() {
  if (!root) return;
  const tree = root;
  root = undefined;
  await act(async () => { tree.unmount(); });
}
function pressable(label: RegExp) {
  const node = root!.root.findAll(n => typeof n.props.onPress === "function" && !n.props.disabled && (label.test(textOf(n)) || label.test(String(n.props.accessibilityLabel ?? ""))))[0];
  expect(node, String(label)).toBeDefined();
  return node.props.onPress as () => void;
}
async function press(label: RegExp) {
  const onPress = pressable(label);
  await act(async () => { onPress(); });
  await settle();
}
function choose(id: LevelId) {
  const node = root!.root.findAll(n => n.props.testID === `level-${id}` && typeof n.props.onPress === "function")[0];
  expect(node, id).toBeDefined();
  return node.props.onPress as () => void;
}
async function choices() {
  await press(/^World 1$/);
  const w1 = choose("w1-1");
  await press(/^World 2$/);
  const freeCard = root!.root.findByProps({ testID: "arcade-free-play-card" });
  const free = freeCard.findAll(n => typeof n.props.onPress === "function" && !n.props.disabled)[0].props.onPress as () => void;
  return { w1, w2: choose("w2-1"), free };
}
async function pick(onPress: () => void) {
  await act(async () => { onPress(); });
  await settle();
  expect(root!.root.findAllByProps({ testID: "arcade-start-card" }).length).toBeGreaterThan(0);
}
async function lesson() {
  await press(/Show me & play|Let.s play/);
  expect(pressable(/I.m ready/)).toBeDefined();
  expect(board.props).toBeNull();
}
async function finish() {
  const result: ArcadeResult = { cleared: true, outcome: "cleared", stars: 3, score: 50, detail: "Well done", facts: {} };
  await act(async () => { board.props!.onEnd?.({ result, helped: false }); board.props!.onResult(result); });
  await settle();
  expect(root!.root.findAllByProps({ testID: "arcade-result-card" }).length).toBeGreaterThan(0);
}

it("preloads the 28 Shell players only for 3D cards and keeps pools through same-kind cards and rounds", async () => {
  await open();
  const map = live();
  expect(map).toHaveLength(30);
  expect(liveOwn()).toHaveLength(0);
  const { w1, w2, free } = await choices();

  await pick(w1);
  const first = liveOwn();
  const firstBank = live();
  expect(first).toHaveLength(28);
  expect(firstBank).toHaveLength(58);
  await lesson();
  expect(live()).toEqual(firstBank);
  await press(/I.m ready/);
  expect(board.props?.level).toMatchObject({ id: "w1-1" });
  const attack = first.find(player => player.source.endsWith("/voice-0.wav"))!;
  expect(attack.play).not.toHaveBeenCalled();
  board.props!.onTone("song3d-voice-0", false);
  expect(attack.play).toHaveBeenCalledOnce();
  expect(attack.seekTo).not.toHaveBeenCalled();
  expect(live()).toEqual(firstBank);

  await finish();
  const created = mock.players.length;
  await press(/^Play again$/);
  expect(board.props?.level).toMatchObject({ id: "w1-1" });
  await finish();
  await press(/^Next level$/);
  expect(live()).toEqual(firstBank);
  expect(mock.players).toHaveLength(created);

  await pick(w2);
  const flatBank = live();
  expect(flatBank).toHaveLength(30);
  expect(liveOwn()).toHaveLength(0);
  expect(mock.players.filter(isOwn)).toHaveLength(28);
  for (const player of first) expect(player.remove).toHaveBeenCalledOnce();
  // Only the 28 own players go: the shared 30 are the map's very players, so a chime still sounding on them is never
  // cut by Next level or Map on a 3D result card (review 1 on #681).
  expect(flatBank.every(player => map.includes(player))).toBe(true);
  for (const player of map) expect(player.remove).not.toHaveBeenCalled();

  const flatCreated = mock.players.length;
  await press(/Let.s play/);
  expect(board.props?.level).toMatchObject({ id: "w2-1" });
  expect(live()).toEqual(flatBank);
  await finish();
  await press(/^Next level$/);
  expect(live()).toEqual(flatBank);
  expect(mock.players).toHaveLength(flatCreated);

  const beforeBack = mock.players.length;
  await pick(w1);
  expect(live()).toHaveLength(58);
  expect(liveOwn()).toHaveLength(28);
  expect(mock.players.filter(isOwn)).toHaveLength(56);
  expect(mock.players).toHaveLength(beforeBack + 28);
  expect(map.every(player => live().includes(player))).toBe(true);
  expect(liveOwn().every(player => !first.includes(player))).toBe(true);
  const rebuilt = live();
  const secondCreated = mock.players.length;
  await pick(free);
  expect(live()).toEqual(rebuilt);
  expect(mock.players).toHaveLength(secondCreated);
  await close();
  for (const player of mock.players) expect(player.remove).toHaveBeenCalledOnce();
});

it("keeps only the latest card's pool through a burst of level changes", async () => {
  await open();
  const { w1, w2 } = await choices();
  for (let flip = 0; flip < 6; flip++) {
    await pick(flip % 2 === 0 ? w1 : w2);
    expect(live()).toHaveLength(flip % 2 === 0 ? 58 : 30);
  }
  const total = mock.players.length;
  // These choices arrive before the screen commits again, so only the final card can allocate a bank.
  await act(async () => { w1(); w2(); w1(); w2(); w1(); });
  // Only the final card's 28 own players are made; the shared 30 (29 clips and the loop) stay the map's own.
  expect(mock.players).toHaveLength(total + 28);
  expect(live()).toHaveLength(58);
  expect(liveOwn()).toHaveLength(28);
  expect(mock.players.filter(player => player.remove.mock.calls.length)).toHaveLength(total - 30);
  expect(mock.players.every(player => player.remove.mock.calls.length <= 1)).toBe(true);
  await close();
  for (const player of mock.players) expect(player.remove).toHaveBeenCalledOnce();
});

it("uses the stand-in bed exactly when its level predicate allows it", async () => {
  const music = vi.fn(() => "test-game/bed.wav");
  gameSounds[game.id] = { tones: {}, music, forLevel: at => at === "endless" || at.world === "w1" };
  await open();
  const { w1, w2 } = await choices();
  const bed = () => live().find(player => player.bed)!;
  const mapBed = bed();
  expect(mapBed.source).toMatch(/song-loop\.wav$/);
  expect(music).not.toHaveBeenCalled();
  await pick(w2);
  expect(bed()).toBe(mapBed);
  await pick(w1);
  const ownBed = bed();
  expect(ownBed.source).toBe("test-game/bed.wav");
  expect(music).toHaveBeenCalledOnce();
  expect(mapBed.remove).toHaveBeenCalledOnce();
  await lesson();
  await press(/I.m ready/);
  await finish();
  await press(/^Next level$/);
  expect(bed()).toBe(ownBed);
  expect(music).toHaveBeenCalledOnce();
  await pick(w2);
  expect(ownBed.remove).toHaveBeenCalledOnce();
  expect(bed().source).toBe(mapBed.source);
  expect(music).toHaveBeenCalledOnce();
});

it("loads a game without a predicate on the map and keeps the same bank and bed at card open", async () => {
  const music = vi.fn(() => "test-game/bed.wav");
  const tone = vi.fn(() => "test-game/tone.wav");
  gameSounds[game.id] = { tones: { "test-tone": tone }, music };
  await open();
  const mapPlayers = [...mock.players];
  expect(mapPlayers).toHaveLength(31);
  expect(mapPlayers.filter(player => player.bed).map(player => player.source)).toEqual(["test-game/bed.wav"]);
  expect(tone).toHaveBeenCalledOnce();
  expect(music).toHaveBeenCalledOnce();
  const { w1, w2 } = await choices();
  await pick(w1);
  await pick(w2);
  expect(mock.players).toEqual(mapPlayers);
  expect(live()).toEqual(mapPlayers);
  expect(tone).toHaveBeenCalledOnce();
  expect(music).toHaveBeenCalledOnce();
});
