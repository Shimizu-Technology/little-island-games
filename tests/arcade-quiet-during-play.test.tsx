/**
 * `ArcadePlay.quietDuringPlay` on the real arcade screen (#600, Shell Song's shared audio). The screen passes
 * `quiet = playing && !!level && !!play.quietDuringPlay?.(level)` to the real `useArcadeAudio`, which pauses the music
 * loop while it is true. A stub entry plays a round four ways: to its end, leaving from the header, Pause then "Back to
 * level map", and the app going to the background and back. Every loop `play()` and `pause()` call is recorded.
 *
 * With the field left out, or returning false, the calls are exactly today's (recorded on program/4.0 at 87da8bdd,
 * before the field existed). With it true, the loop is paused for the whole round and plays again once the round is
 * over, however it ended. It never plays when Sound or the game's music is off.
 */
import React, { createContext, useEffect, useRef } from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadeGames } from "../src/arcade/registry";
import { arcadePlays, type ArcadeBoardProps, type ArcadePlay } from "../src/arcade/plays";
import type { ArcadeLevel, ArcadeResult } from "../src/arcade/types";
import { emptyArcade } from "../src/arcade/progress";
import { StoreProvider } from "../src/state/Store";
import { emptySave } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";

// The real arcade audio hook loads its clips; here a clip is its path.
await vi.hoisted(async () => {
  const { default: Module } = await import("node:module");
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions[".wav"] = (m, path) => { m.exports = path; };
});
/** Every call on the music loop, in order, and the board's props once a round is drawn. */
const audio = vi.hoisted(() => ({ calls: [] as string[], loop: null as null | { play(): void; pause(): void; loop: boolean; volume: number } }));
const board = vi.hoisted(() => ({ props: null as null | ArcadeBoardProps }));
const db = vi.hoisted(() => ({ raw: null as string | null }));
const app = vi.hoisted(() => ({ foreground: null as null | ((value: boolean) => void) }));

vi.mock("expo-audio", () => ({
  createAudioPlayer: () => ({ isLoaded: true, play() {}, pause() {}, remove() {}, seekTo: async () => {}, addListener: () => ({ remove() {} }) }),
  useAudioPlayer: () => {
    audio.loop ??= { play() { audio.calls.push("play"); }, pause() { audio.calls.push("pause"); }, loop: false, volume: 0 };
    return audio.loop;
  },
}));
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
// The app in front, until the test sends it to the background and back.
vi.mock("../src/arcade/loop", async importOriginal => {
  const { useState } = await import("react");
  return { ...await importOriginal<typeof import("../src/arcade/loop")>(), useArcadeForeground: () => { const [front, set] = useState(true); app.foreground = set; return front; } };
});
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

const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const game = arcadeGames.find(g => g.id === "shell-song")!;
const original: ArcadePlay = arcadePlays[game.id];
/** The stub board draws nothing and hands the test its props, so the test can end the round. */
function StubBoard(p: ArcadeBoardProps) { useEffect(() => { board.props = p; }); return <></>; }
let root: ReturnType<typeof TestRenderer.create> | undefined;
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

type Quiet = "omitted" | "false" | "true";
type Ending = "end" | "leave" | "pause-back" | "background";
/** The stub entry: the game's own levels and words, the built-in lesson, the stub board, and `quietDuringPlay` as asked. */
function entry(quiet: Quiet): ArcadePlay {
  const { Teach: _teach, ownLesson: _own, quietDuringPlay: _quiet, ...rest } = original;
  return { ...rest, Board: StubBoard, ...(quiet === "omitted" ? {} : { quietDuringPlay: (_level: ArcadeLevel | "endless") => quiet === "true" }) };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"] });
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  audio.calls = []; audio.loop = null; board.props = null;
});
afterEach(async () => {
  try { if (root) await act(async () => { root!.unmount(); }); } finally {
    root = undefined;
    arcadePlays[game.id] = original;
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
  await wait(50);
}

/**
 * Plays one round of W1-1 and ends it as asked. The calls come back in three parts: on the map and the level card
 * before the round, while the round plays, and after it is over (once the child is back on the map or the result).
 */
async function journey(quiet: Quiet, ending: Ending, settings: { sound: boolean; music: boolean } = { sound: true, music: true }) {
  arcadePlays[game.id] = entry(quiet);
  audio.calls = []; board.props = null;
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  const save = emptySave();
  db.raw = JSON.stringify({ ...save, settings: { ...save.settings, sound: settings.sound }, learning, arcade: { ...emptyArcade(), music: settings.music } });
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>); });
  await wait(50);
  const tabs = root!.root.findAll(n => n.props.testID === "arcade-world-tabs")[0];
  await act(async () => { tabs.findAll(n => typeof n.props.onPress === "function" && textOf(n) === "World 1")[0].props.onPress(); });
  await act(async () => { root!.root.findAll(n => n.props.testID === "level-w1-1" && typeof n.props.onPress === "function")[0].props.onPress(); });
  await wait(50);
  await press(/Show me & play/);
  const before = audio.calls.length;
  await press(/I.m ready/);
  expect(board.props, "the round is drawn").not.toBeNull();
  await wait(500);
  const during = audio.calls.length;
  if (ending === "end") {
    const result: ArcadeResult = { cleared: true, outcome: "cleared", stars: 3, score: 100, detail: "Well done", facts: {} };
    await act(async () => { board.props!.onEnd?.({ result, helped: false }); board.props!.onResult(result); });
    await wait(500);
    expect(root!.root.findAll(n => n.props.testID === "arcade-result-card").length, "the result card").toBeGreaterThan(0);
  } else if (ending === "leave") {
    await press(/^Map$/);
    await press(/Leave round · back to map/);
  } else if (ending === "pause-back") {
    await press(/^Pause$/);
    await press(/^Back to level map$/);
  } else {
    await act(async () => { app.foreground!(false); }); await wait(50);
    await act(async () => { app.foreground!(true); }); await wait(50);
    await press(/^Back to level map$/);
  }
  await wait(500);
  const calls = [...audio.calls];
  await act(async () => { root!.unmount(); });
  root = undefined;
  return { before: calls.slice(0, before), during: calls.slice(before, during), after: calls.slice(during), all: calls };
}

const endings: Ending[] = ["end", "leave", "pause-back", "background"];
/**
 * Today's loop calls for each ending, with Sound and music on: recorded by this journey on program/4.0 at 87da8bdd,
 * before `quiet` existed.
 */
const today: Record<Ending, string[]> = {
  // The map and the level card, then Show me opens over them.
  "end": ["pause", "pause", "play", "pause", "pause", "pause", "play"],
  "leave": ["pause", "pause", "play", "pause", "pause", "pause", "play", "pause", "pause", "pause", "play"],
  "pause-back": ["pause", "pause", "play", "pause", "pause", "pause", "play", "pause", "pause", "pause", "play"],
  "background": ["pause", "pause", "play", "pause", "pause", "pause", "play", "pause", "pause", "pause", "play"],
};

describe("quietDuringPlay pauses the music loop only while a round plays", () => {
  for (const ending of endings) {
    it(`left out or false, the loop's calls are exactly today's (${ending})`, async () => {
      const omitted = await journey("omitted", ending), off = await journey("false", ending);
      expect(omitted.all).toEqual(today[ending]);
      expect(off.all).toEqual(today[ending]);
    });

    it(`true, the loop is paused for the whole round and plays again once it is over (${ending})`, async () => {
      const quiet = await journey("true", ending), plain = await journey("omitted", ending);
      // Before the round, nothing changes.
      expect(quiet.before).toEqual(plain.before);
      // Today the loop plays during the round; quiet pauses it, and nothing plays it until the round is over.
      expect(plain.during).toContain("play");
      expect(quiet.during).not.toContain("play");
      expect(quiet.during.at(-1)).toBe("pause");
      // Once the round is over the loop plays again, and its last call is play, as today's is. (Today a round that
      // ends on its own leaves the loop playing into the result card, so nothing new is called then.)
      expect(quiet.after).toContain("play");
      expect(quiet.all.at(-1)).toBe("play");
      expect(plain.all.at(-1)).toBe("play");
    });
  }

  it("never plays the loop with Sound off or the game's music off, whatever the field says", async () => {
    for (const settings of [{ sound: false, music: true }, { sound: true, music: false }, { sound: false, music: false }]) {
      for (const quiet of ["omitted", "false", "true"] as const) for (const ending of endings) {
        const { all } = await journey(quiet, ending, settings);
        expect(all.length, `${quiet} ${ending} ${JSON.stringify(settings)}`).toBeGreaterThan(0);
        expect(all, `${quiet} ${ending} ${JSON.stringify(settings)}`).not.toContain("play");
      }
    }
  });

  it("is asked about the level being played, and only Shell Song sets it", async () => {
    const asked: (ArcadeLevel | "endless")[] = [];
    arcadePlays[game.id] = { ...entry("omitted"), quietDuringPlay: level => { asked.push(level); return true; } };
    for (const [id, play] of Object.entries(arcadePlays)) if (id !== game.id) expect(play.quietDuringPlay, id).toBeUndefined();
    expect(original.quietDuringPlay?.(original.level("w1-1"))).toBe(true);
    expect(original.quietDuringPlay?.("endless")).toBe(true);
    const flat = original.levels.find(level => original.quietDuringPlay?.(level) === false);
    expect(flat, "Shell Song needs a 2D level for the shared music probe").toBeDefined();
    expect(original.quietDuringPlay?.(flat!)).toBe(false);
    expect(original.quietDuringPlay?.(original.level("learn-1"))).toBe(false);
    const save = emptySave();
    db.raw = JSON.stringify({ ...save, learning: selectLearner(addLearner(undefined, "Tester", "tester"), "tester"), arcade: { ...emptyArcade(), music: true } });
    await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>); });
    await wait(50);
    // On the map and the level card no round plays, so the field is not asked.
    expect(asked).toEqual([]);
    await act(async () => { root!.root.findAll(n => n.props.testID === "level-w1-1" && typeof n.props.onPress === "function")[0].props.onPress(); });
    await wait(50);
    expect(asked).toEqual([]);
    await press(/Show me & play/);
    await press(/I.m ready/);
    expect(asked.length).toBeGreaterThan(0);
    expect(new Set(asked.map(level => level === "endless" ? level : level.id))).toEqual(new Set(["w1-1"]));
  });
});

