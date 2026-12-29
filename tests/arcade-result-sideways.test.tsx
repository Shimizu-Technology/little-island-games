// The arcade result on a phone held sideways (844 x 390 and 667 x 375): the round's own buttons (Next level, Play again
// or Fly again, Map) are on screen without scrolling, at default and at the largest text size, with and without a new
// badge card, for any arcade game. Upright the result stays one column (tests/arcade-result-fixes.test.tsx).
//
// There is no layout engine here, so the test reads the layout's own rules: the summary and the buttons sit side by
// side, top-aligned; nothing is drawn above the buttons in their column; and the header, the scroll view's top padding
// and the buttons' own heights, drawn at the text size each allows and each on a line of its own, fit the screen.
import React, { createContext } from "react";
import { StyleSheet, View } from "react-native";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { arenaHost, arenaOf } from './helpers/arena';
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadeGames } from "../src/arcade/registry";
import { StoreProvider } from "../src/state/Store";
import { emptySave } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";

const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const fonts = vi.hoisted(() => ({ loaded: false }));
const platform = vi.hoisted(() => ({ OS: "ios" as "ios" | "web" }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

// The arcade screen reads Reduce Motion and the screen reader for its result card's entrance.
vi.mock("../src/components/screenReader", () => ({ useScreenReader: () => false, announce() {} }));
vi.mock("../src/state/storage", () => ({
  storage: {
    get: async () => db.raw,
    set: async (raw: string) => { db.raw = raw; },
    preserve: async () => {},
  },
}));
vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => fonts.loaded }));
vi.mock("react-native", () => {
  class Value { constructor(public value: number) {} setValue(v: number) { this.value = v; } }
  return {
    View: "View",
    Image: "Image",
    Text: "Text",
    TextInput: "TextInput",
    ScrollView: "ScrollView",
    Switch: "Switch",
    Pressable: "Pressable",
    Modal: "Modal",
    BackHandler: { addEventListener: () => ({ remove: () => {} }) }, Keyboard: { dismiss: () => {} },
    KeyboardAvoidingView: "KeyboardAvoidingView",
    StyleSheet: {
      create: (s: object) => s,
      absoluteFill: {},
      flatten: (s: unknown) => Array.isArray(s) ? Object.assign({}, ...s.flat(9).filter(Boolean)) : s,
    },
    PanResponder: { create: () => ({ panHandlers: {} }) },
    Platform: { get OS() { return platform.OS; }, select: (o: Record<string, unknown>) => o[platform.OS] ?? o.default },
    Animated: {
      createAnimatedComponent: (c: unknown) => c,
      View: "AnimatedView",
      Value,
      timing: () => ({ start: (cb?: (r: { finished: boolean }) => void) => cb?.({ finished: true }) }),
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
vi.mock("../src/components/Audio", () => ({ AudioPreferences: createContext({}) }));
vi.mock("../src/components/motion", () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => true }));
vi.mock("../src/components/Settings", () => ({ Settings: () => null }));
vi.mock("../src/components/SaveStatus", () => ({ SaveStatus: () => null }));
vi.mock("../src/islander/Companion", () => ({ Companion: "Companion" }));
vi.mock("../src/personalization/LearnerChip", () => ({ LearnerChip: () => null }));
vi.mock("../src/arcade/PlayScene", () => ({ PlayScene: "PlayScene" }));
vi.mock("../src/arcade/PlayTeaching", () => ({
  PlayTeaching: ({ onPlay }: { onPlay: () => void }) => <View testID="teach-play" onTouchEnd={onPlay} />,
}));
vi.mock("../src/arcade/Teaching", () => ({
  Teaching: ({ onPlay }: { onPlay: () => void }) => <View testID="teach-play" onTouchEnd={onPlay} />,
}));
vi.mock("../src/arcade/TreasureArt", () => ({ ChestArt: () => null }));
vi.mock("../src/arcade/audio", () => ({ useArcadeAudio: () => ({ say() {}, tone() {} }) }));
vi.mock("../src/arcade/breakClock", () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
vi.mock("../src/arcade/loop", () => ({ useArcadeForeground: () => true }));
vi.mock("../src/arcade/games/fruit-bat-flight/Art", () => ({ ShellMedal: () => null }));
vi.mock("../src/arcade/plays", async () => {
  const { cargoLevel, cargoLevels: levels } = await import("../src/arcade/games/canoe-cargo/play/choose");
  return {
    arcadePlays: {
      "canoe-cargo": {
        level: cargoLevel,
        levels,
        speech: () => "",
        goal: () => "Pack full rows. Send the cargo sailing.",
        clearedTitle: "Cargo away, captain!",
        learningSkill: () => null,
        Board: (props: Record<string, unknown>) => React.createElement("mock-board", props),
        Scene: () => null,
      },
      // A second game on the same levels, for the shell's Fruit Bat buttons (Fly again beside Next level).
      "fruit-bat-flight": {
        level: cargoLevel,
        levels,
        speech: () => "",
        goal: () => "Fly through the forest.",
        clearedTitle: "What a flight!",
        learningSkill: () => null,
        Board: (props: Record<string, unknown>) => React.createElement("mock-board", props),
        Scene: () => null,
      },
    },
  };
});

const flat = (style: unknown) => (StyleSheet.flatten(style as never) ?? {}) as Record<string, unknown>;
const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
let root: ReturnType<typeof TestRenderer.create> | undefined;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("__DEV__", false);
  fonts.loaded = false;
  platform.OS = "ios";
  db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, "Tester", "tester"), "tester") });
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.unstubAllGlobals();
});

const host = (n: ReactTestInstance) => typeof n.type === "string";
const inOrder = (n: ReactTestInstance, out: ReactTestInstance[] = []): ReactTestInstance[] => {
  if (host(n)) out.push(n);
  for (const c of n.children) if (typeof c !== "string") inOrder(c, out);
  return out;
};
const byTestID = (id: string) => root!.root.find(n => host(n) && n.props.testID === id);
const buttonsIn = (n: ReactTestInstance) => n.findAll(b => String(b.type) === "Pressable" && b.props.accessibilityRole === "button");
const hostKids = (n: ReactTestInstance): ReactTestInstance[] => n.children.flatMap(c => typeof c === "string" ? [] : host(c) ? [c] : hostKids(c));

/** A line of text as drawn: its own line height, or a generous 1.4 of its size, at the text scale it allows. */
function line(text: ReactTestInstance) {
  const style = flat(text.props.style), scale = Math.min(viewport.fontScale, text.props.maxFontSizeMultiplier ?? Infinity);
  const size = Number(style.fontSize ?? 15) * scale;
  return Math.max(size * 1.4, Number(style.lineHeight ?? 0) * scale);
}
const num = (v: unknown) => (typeof v === "number" ? v : 0);
/** A box's own vertical padding and border, from its style: top and bottom each, as React Native resolves them. */
function frame(style: Record<string, unknown>) {
  const pad = (side: "Top" | "Bottom") => num(style[`padding${side}`] ?? style.paddingVertical ?? style.padding);
  const border = (side: "Top" | "Bottom") => num(style[`border${side}Width`] ?? style.borderWidth);
  return pad("Top") + pad("Bottom") + border("Top") + border("Bottom");
}
/**
 * How tall a part of the screen draws, from its rendered styles alone: a text is its line; a row is its tallest child;
 * a column is its children and the gaps between them; each adds its own padding and border, and keeps its height or
 * minimum height. There is no real layout in a test, so this stands in for one, read from the same styles.
 */
function tall(n: ReactTestInstance): number {
  if (String(n.type) === "Text") return line(n);
  const style = flat(n.props.style), kids = hostKids(n), own = kids.map(tall);
  const content = !own.length ? 0 : style.flexDirection === "row" ? Math.max(...own) : own.reduce((a, b) => a + b, 0) + num(style.gap) * (own.length - 1);
  return Math.max(num(style.height), num(style.minHeight), content + frame(style));
}
/** A button's height on a line of its own: its minimum, or its label's line with its padding and border. */
const buttonHeight = (button: ReactTestInstance) => tall(button);

async function clearFirstLevel(gameId: string) {
  const game = arcadeGames.find(g => g.id === gameId)!;
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game} /></StoreProvider>, { createNodeMock: arenaHost(() => arenaOf(viewport, { top: 0, bottom: 0, left: 0, right: 0 })) }); });
  await act(async () => { root!.root.findByProps({ testID: "level-w1-1" }).props.onPress(); });
  const dock = root!.root.findByProps({ testID: "arcade-start-dock" });
  await act(async () => { dock.findAll(n => typeof n.props.onPress === "function")[0].props.onPress(); });
  await act(async () => { root!.root.findByProps({ testID: "teach-play" }).props.onTouchEnd(); });
  const board = root!.root.findAll(n => String(n.type) === "mock-board")[0];
  await act(async () => { board.props.onResult({ cleared: true, stars: 3, score: 420, detail: "4 canoes sailed" }); });
}

/** Everything the brief asks: buttons side by side with the summary, first in their column, and inside the screen. */
function expectButtonsOnScreen(primary: string[]) {
  const screen = byTestID("arcade-result-screen"), style = flat(screen.props.style);
  expect(style.flexDirection).toBe("row");
  expect(style.alignItems).toBe("flex-start");
  expect(style.justifyContent ?? "flex-start").toBe("flex-start");
  const columns = hostKids(screen).map(k => k.props.testID);
  expect(columns).toEqual(["arcade-result-summary", "arcade-result-next"]);
  const next = byTestID("arcade-result-next"), actions = byTestID("arcade-result-actions");
  expect(hostKids(next)[0]).toBe(actions);
  const labels = buttonsIn(actions).map(textOf);
  expect(labels).toEqual(expect.arrayContaining([...primary, "Map"]));
  // Above the buttons: the whole header (its padding, border and tallest control, Settings included) and the scroll
  // view's top padding. Each button on a line of its own, as far apart as the actions' gap, is the tallest they can be.
  const header = byTestID("arcade-header"), headerHeight = tall(header);
  const scroller = root!.root.findAll(n => n.props.contentContainerStyle !== undefined && n.findAll(k => k === screen).length > 0).at(-1)!;
  const scrollTop = num(flat(scroller.props.contentContainerStyle).paddingTop ?? flat(scroller.props.contentContainerStyle).paddingVertical ?? flat(scroller.props.contentContainerStyle).padding);
  const heights = buttonsIn(actions).map(buttonHeight), gap = num(flat(actions.props.style).gap);
  const bottom = headerHeight + scrollTop + heights.reduce((a, b) => a + b, 0) + gap * (heights.length - 1);
  // A phone held sideways keeps up to 21 pt at the bottom for its home bar.
  expect(bottom, `buttons end at ${bottom.toFixed(0)} of ${viewport.height - 21}`).toBeLessThanOrEqual(viewport.height - 21);
  // The screen reader still reads the summary first, then the round's buttons, then any reward.
  const order = inOrder(screen), at = (n: ReactTestInstance) => order.indexOf(n);
  expect(at(byTestID("arcade-result-card"))).toBeLessThan(at(actions));
  const badge = screen.findAll(n => host(n) && n.props.testID === "new-badge-card")[0];
  if (badge) expect(at(badge)).toBeGreaterThan(at(actions));
}

const sizes = [[844, 390], [667, 375]] as const;
const scales = [1, 3.12] as const;
const games = [["canoe-cargo", ["Next level", "Play again"]], ["fruit-bat-flight", ["Next level", "Fly again"]]] as const;

describe("arcade result on a phone held sideways", () => {
  for (const [width, height] of sizes) for (const fontScale of scales) for (const [gameId, primary] of games) {
    it(`${gameId} at ${width} x ${height}, text scale ${fontScale}: the round's buttons are on screen with a new badge and without one`, async () => {
      Object.assign(viewport, { width, height, fontScale });
      await clearFirstLevel(gameId);
      // A first clear earns the first arcade badge.
      const badge = root!.root.findAll(n => host(n) && n.props.testID === "new-badge-card");
      expect(badge).toHaveLength(1);
      expectButtonsOnScreen([...primary]);
      const keep = buttonsIn(badge[0]).find(b => textOf(b) === "Keep playing")!;
      await act(async () => { keep.props.onPress(); });
      expect(root!.root.findAll(n => host(n) && n.props.testID === "new-badge-card")).toHaveLength(0);
      expectButtonsOnScreen([...primary]);
    });
  }

  it("the buttons' text stops at 2x when sideways, and grows with the system upright", async () => {
    Object.assign(viewport, { width: 844, height: 390, fontScale: 3.12 });
    await clearFirstLevel("canoe-cargo");
    const sideways = buttonsIn(byTestID("arcade-result-actions")).map(b => b.find(t => String(t.type) === "Text").props.maxFontSizeMultiplier);
    expect(sideways.every(m => m === 2)).toBe(true);
    await act(async () => { root!.unmount(); });
    db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, "Tester", "tester"), "tester") });
    Object.assign(viewport, { width: 390, height: 844, fontScale: 3.12 });
    await clearFirstLevel("canoe-cargo");
    const upright = buttonsIn(byTestID("arcade-result-actions")).map(b => b.find(t => String(t.type) === "Text").props.maxFontSizeMultiplier);
    expect(upright.every(m => m === undefined)).toBe(true);
    // Upright the result stays one centered column, as before.
    expect(root!.root.findAll(n => host(n) && n.props.testID === "arcade-result-summary")).toHaveLength(0);
    expect(flat(byTestID("arcade-result-screen").props.style).flexDirection).toBeUndefined();
  });

  it("a short window too narrow for two columns keeps one", async () => {
    Object.assign(viewport, { width: 480, height: 450, fontScale: 1 });
    await clearFirstLevel("canoe-cargo");
    expect(root!.root.findAll(n => host(n) && n.props.testID === "arcade-result-summary")).toHaveLength(0);
  });

  it("an iPad held sideways is not a short screen: the result stays one column", async () => {
    Object.assign(viewport, { width: 1180, height: 820, fontScale: 1 });
    await clearFirstLevel("canoe-cargo");
    expect(root!.root.findAll(n => host(n) && n.props.testID === "arcade-result-summary")).toHaveLength(0);
  });
});
