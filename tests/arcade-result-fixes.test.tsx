// Three shared arcade-shell fixes, pinned for every arcade game: the round's next step stays on screen above a new
// badge and a chest, the two "best" numbers say whose they are and which rounds they count, and a setting row's
// switch is one 44 pt target with one screen-reader element.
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
import { ToggleRow } from "../src/components/ui";
import { counted } from "../src/arcade/presentation";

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
    },
  };
});

const flat = (style: unknown) => StyleSheet.flatten(style as never) as Record<string, unknown> | undefined;
const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
let root: ReturnType<typeof TestRenderer.create> | undefined;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("__DEV__", false);
  fonts.loaded = false;
  platform.OS = "ios";
  Object.assign(viewport, { width: 390, height: 844, fontScale: 1 });
  db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, "Tester", "tester"), "tester") });
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.unstubAllGlobals();
});


/** Host nodes in the order they are drawn and read: the order a screen reader walks them. */
const inOrder = (n: ReactTestInstance, out: ReactTestInstance[] = []): ReactTestInstance[] => {
  if (typeof n.type === "string") out.push(n);
  for (const c of n.children) if (typeof c !== "string") inOrder(c, out);
  return out;
};
const pressable = (label: string) => root!.root.find(n => String(n.type) === "Pressable" && n.props.accessibilityRole === "button" && textOf(n) === label);

async function clearFirstLevel(stars = 3) {
  const canoe = arcadeGames.find(g => g.id === "canoe-cargo")!;
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={canoe} /></StoreProvider>, { createNodeMock: arenaHost(() => arenaOf(viewport, { top: 0, bottom: 0, left: 0, right: 0 })) }); });
  await act(async () => { root!.root.findByProps({ testID: "level-w1-1" }).props.onPress(); });
  const dock = root!.root.findByProps({ testID: "arcade-start-dock" });
  await act(async () => { dock.findAll(n => typeof n.props.onPress === "function")[0].props.onPress(); });
  await act(async () => { root!.root.findByProps({ testID: "teach-play" }).props.onTouchEnd(); });
  const board = root!.root.findAll(n => String(n.type) === "mock-board")[0];
  await act(async () => { board.props.onResult({ cleared: true, stars, score: 420, detail: "4 canoes sailed" }); });
}

describe("arcade result: the next step comes before the rewards", () => {
  it("a first clear shows Next level before the new badge card and the chest, and keeps every badge action", async () => {
    await clearFirstLevel();
    const screen = root!.root.findByProps({ testID: "arcade-result-screen" });
    const badge = screen.find(n => String(n.type) === "View" && n.props.testID === "new-badge-card");
    const next = pressable("Next level");
    const chest = screen.find(n => n.props.accessibilityLabel === "A sticker chest · see what’s inside" && typeof n.type === "string");
    const order = inOrder(screen);
    const at = (n: ReactTestInstance) => order.indexOf(n);
    expect(at(next)).toBeGreaterThan(at(screen.findByProps({ testID: "arcade-result-card" })));
    expect(at(next)).toBeLessThan(at(badge));
    // Play again and Map belong to the round, so they come before the rewards too.
    expect(at(pressable("Play again"))).toBeLessThan(at(badge));
    expect(at(pressable("Map"))).toBeLessThan(at(badge));
    // The badge, earned once, comes before the chest, which also waits on the map.
    expect(at(badge)).toBeLessThan(at(chest));
    // Every badge action is still there (a first arcade badge gives something to wear).
    const badgeButtons = badge.findAll(n => String(n.type) === "Pressable" && n.props.accessibilityRole === "button").map(textOf);
    expect(badgeButtons).toEqual(expect.arrayContaining(["Try it on", "Keep playing", "Home"]));
  });

  it("the round's action block sits directly above the badge card, so the rewards never split the round's own buttons", async () => {
    await clearFirstLevel();
    const screen = root!.root.findByProps({ testID: "arcade-result-screen" });
    const kids = screen.children.filter((c): c is ReactTestInstance => typeof c !== "string");
    const actionsAt = kids.findIndex(k => k.findAll(n => textOf(n) === "Next level" && String(n.type) === "Pressable").length > 0);
    const badgeAt = kids.findIndex(k => k.findAll(n => n.props.testID === "new-badge-card").length > 0);
    expect(actionsAt).toBeGreaterThan(-1);
    expect(badgeAt).toBe(actionsAt + 1);
  });
});

describe("arcade best numbers say whose they are", () => {
  it("the result says Your best, and the map's free-play card tells the family record from the learner's own best", async () => {
    await clearFirstLevel();
    const card = root!.root.findByProps({ testID: "arcade-result-card" });
    expect(textOf(card)).toContain("Your best 420");
    expect(textOf(card)).not.toContain("Best across all modes");
    await act(async () => { pressable("Map").props.onPress(); });
    const freePlay = textOf(root!.root.findByProps({ testID: "arcade-free-play-card" }));
    // Only a level played: no free-play score yet, so no "record: 0" beside a best of 420.
    expect(freePlay).toContain("Family free-play record: none yet");
    expect(freePlay).toContain("Your best in levels and free play: 420");
    expect(freePlay).not.toMatch(/record: 0\b/);
  });
});

describe("arcade map counts read as words", () => {
  it("a level with one star says \"1 star\", never \"1 stars\", and counts read singular for one", async () => {
    expect([counted(0, "star"), counted(1, "star"), counted(3, "star"), counted(1, "sticker")]).toEqual(["0 stars", "1 star", "3 stars", "1 sticker"]);
    await clearFirstLevel(1);
    await act(async () => { pressable("Map").props.onPress(); });
    expect(root!.root.findByProps({ testID: "level-w1-1" }).props.accessibilityLabel).toMatch(/, 1 star$/);
    expect(root!.root.findByProps({ testID: "level-w1-2" }).props.accessibilityLabel).toMatch(/, 0 stars$/);
    expect(JSON.stringify(root!.toJSON())).not.toMatch(/\b1 (stars|stickers)\b/);
  });
});

describe("setting row switch", () => {
  const press = (r: ReturnType<typeof TestRenderer.create>) => r.root.find(n => n.props.testID === "toggle-row" && typeof n.type === "string");

  it("is one switch the size of the row: pressable anywhere, at least 44 tall, labelled, with its state", async () => {
    const onChange = vi.fn();
    await act(async () => { root = TestRenderer.create(<ToggleRow label="Helper" detail="Gentler tides. Same stars." value={false} onChange={onChange} />); });
    const row = press(root!);
    expect(String(row.type)).toBe("Pressable");
    expect(row.props.accessibilityRole).toBe("switch");
    expect(row.props.accessibilityLabel).toBe("Helper");
    expect(row.props.accessibilityHint).toBe("Gentler tides. Same stars.");
    expect(row.props.accessibilityState).toEqual({ checked: false, disabled: false });
    expect(Number(flat(row.props.style)?.minHeight)).toBeGreaterThanOrEqual(44);
    await act(async () => { row.props.onPress(); });
    expect(onChange).toHaveBeenCalledWith(true);
    // The platform switch inside is only the picture: no touch of its own and nothing for a screen reader to stop on.
    const picture = root!.root.find(n => n.props.testID === "toggle-picture" && typeof n.type === "string");
    expect(picture.props.pointerEvents).toBe("none");
    expect(picture.props.accessibilityElementsHidden).toBe(true);
    expect(picture.props.importantForAccessibility).toBe("no-hide-descendants");
    const sw = picture.findAll(n => String(n.type) === "Switch");
    expect(sw).toHaveLength(1);
    expect(sw[0].props.accessibilityLabel).toBeUndefined();
    expect(sw[0].props.onValueChange).toBeUndefined();
    expect(root!.root.findAll(n => typeof n.type === "string" && (n.props.accessibilityRole === "switch" || n.props.accessibilityLabel === "Helper"))).toHaveLength(1);
  });

  it("does nothing while disabled", async () => {
    const onChange = vi.fn();
    await act(async () => { root = TestRenderer.create(<ToggleRow label="Helper" value onChange={onChange} disabled />); });
    const row = press(root!);
    expect(row.props.accessibilityState).toEqual({ checked: true, disabled: true });
    await act(async () => { row.props.onPress(); });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("on the web draws its picture instead of a second checkbox, and turns over on Space", async () => {
    platform.OS = "web";
    const onChange = vi.fn();
    await act(async () => { root = TestRenderer.create(<ToggleRow label="Helper" value={false} onChange={onChange} />); });
    expect(root!.root.findAll(n => String(n.type) === "Switch")).toHaveLength(0);
    const row = press(root!);
    const preventDefault = vi.fn();
    await act(async () => { row.props.onKeyDown({ key: " ", preventDefault }); });
    expect(preventDefault).toHaveBeenCalled();
    expect(onChange).toHaveBeenCalledWith(true);
    await act(async () => { row.props.onKeyDown({ key: "a", preventDefault }); });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("on the web ties its detail to the row, since the web drops the hint", async () => {
    platform.OS = "web";
    await act(async () => { root = TestRenderer.create(<ToggleRow label="Helper" detail="Shows a gentle hint" value onChange={() => {}} />); });
    const row = press(root!);
    const id = row.props["aria-describedby"];
    expect(id).toMatch(/^toggle-detail-/);
    const described = root!.root.findAll(n => typeof n.type === "string" && n.props.nativeID === id);
    expect(described.length).toBeGreaterThan(0);
    expect(JSON.stringify(described[0].props.children)).toContain("Shows a gentle hint");
  });

  it("on the web without a detail points at nothing", async () => {
    platform.OS = "web";
    await act(async () => { root = TestRenderer.create(<ToggleRow label="Helper" value onChange={() => {}} />); });
    expect(press(root!).props["aria-describedby"]).toBeUndefined();
  });
});
