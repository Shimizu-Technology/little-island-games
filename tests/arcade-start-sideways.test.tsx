// The arcade start card held sideways, for every arcade game (the card and its dock are the shared screen's):
// - iPad held sideways (1133 x 744, 1194 x 834): Free Play's last control, "How to play · show me", is fully clear of the
//   dock at rest, at default and at the largest text size, and so is a level card's. At default text the whole card is in
//   view above the dock; wherever some of it still has to scroll, "More below" shows over the scroll view's bottom edge.
// - Phone held sideways (844 x 390, 932 x 430): the star goals (or Free Play's line) and Helper sit above the dock, and
//   above "More below" when it shows, without scrolling.
// - Upright, phone (390 x 844) and iPad (744 x 1133), the start card and dock render exactly as before (snapshot).
//
// There is no layout engine here, so, as in tests/arcade-result-sideways.test.tsx, the test lays the screen out from its
// own rendered styles: text wraps between words at its drawn size (wordFit's widest-weight advances, so never narrower
// than the app's font), columns add their children and gaps, rows share their width by flex, and each box adds its own
// padding and border and keeps its minimum height. The header and dock are measured the same way; the scroll view gets
// the height between them.
import { createHash } from "node:crypto";
import React, { createContext } from "react";
import { StyleSheet } from "react-native";
import TestRenderer, { act, type ReactTestInstance, type ReactTestRendererJSON } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadeGames } from "../src/arcade/registry";
import { emptyArcade, emptyArcadeLearner, emptyGameProgress } from "../src/arcade/progress";
import { wordWidth } from "../src/components/wordFit";
import { StoreProvider } from "../src/state/Store";
import { emptySave } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";

const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const safe = vi.hoisted(() => ({ top: 0, bottom: 0, left: 0, right: 0 }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

vi.mock("../src/state/storage", () => ({
  storage: {
    get: async () => db.raw,
    set: async (raw: string) => { db.raw = raw; },
    preserve: async () => {},
  },
}));
vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => false }));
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
    Platform: { OS: "ios", select: (o: Record<string, unknown>) => o.ios ?? o.default },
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
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => safe }));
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
vi.mock("../src/arcade/PlayTeaching", () => ({ PlayTeaching: () => null }));
vi.mock("../src/arcade/Teaching", () => ({ Teaching: () => null }));
vi.mock("../src/arcade/TreasureArt", () => ({ ChestArt: () => null }));
vi.mock("../src/arcade/audio", () => ({ useArcadeAudio: () => ({ say() {}, tone() {} }) }));
vi.mock("../src/arcade/breakClock", () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
vi.mock("../src/arcade/loop", () => ({ useArcadeForeground: () => true }));
vi.mock("../src/arcade/games/fruit-bat-flight/Art", () => ({ ShellMedal: () => null }));
// Crab Crossing's real levels, goal lines and Helper line. Its Free Play line here is Fruit Splash's, the longest Free
// Play line the look check found (splash-568-look), so Free Play's card is as tall as any game's.
vi.mock("../src/arcade/plays", async () => {
  const { crossingLevel: level, allCrossingLevels: levels } = await import("../src/arcade/games/crab-crossing/crossing/levels");
  return {
    arcadePlays: {
      "crab-crossing": {
        level,
        levels,
        speech: () => "",
        goal: (at: unknown) => at === "endless" ? "Slice as many fruit as you like, and leave the puffer fish alone. Tap Finish to stop." : "Look, hop, ride. How far can you go?",
        helperDetail: "Slower play. Five hearts. Same stars.",
        clearedTitle: "Across!",
        learningSkill: () => null,
        Board: (props: Record<string, unknown>) => React.createElement("mock-board", props),
        Scene: () => null,
      },
    },
  };
});

const LARGEST = 3.12;
const flat = (style: unknown) => (StyleSheet.flatten(style as never) ?? {}) as Record<string, unknown>;
const num = (v: unknown) => (typeof v === "number" ? v : 0);
const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const host = (n: ReactTestInstance) => typeof n.type === "string";
const hostKids = (n: ReactTestInstance): ReactTestInstance[] => n.children.flatMap(c => typeof c === "string" ? [] : host(c) ? [c] : hostKids(c));
let root: ReturnType<typeof TestRenderer.create> | undefined;
const byTestID = (id: string) => root!.root.find(n => host(n) && n.props.testID === id);
const allByTestID = (id: string) => root!.root.findAll(n => host(n) && n.props.testID === id);
const within = (n: ReactTestInstance, parent: ReactTestInstance) => { for (let p: ReactTestInstance | null = n; p; p = p.parent) if (p === parent) return true; return false; };

// ---------- A small layout from the rendered styles ----------

const isText = (n: ReactTestInstance) => String(n.type) === "Text";
const absolute = (n: ReactTestInstance) => flat(n.props.style).position === "absolute";
/** A text's drawn size and line: its own line height, or a generous 1.4 of its size, at the text scale it allows. */
function textMetrics(n: ReactTestInstance) {
  const style = flat(n.props.style);
  const scale = n.props.allowFontScaling === false ? 1 : Math.min(viewport.fontScale, n.props.maxFontSizeMultiplier ?? Infinity);
  const size = Number(style.fontSize ?? 14) * scale;
  return { size, line: Math.max(size * 1.4, Number(style.lineHeight ?? 0) * scale) };
}
const SPACE = 0.3;
/** Lines a text takes in `width`, breaking only between words. */
function lines(text: string, size: number, width: number) {
  let count = 1, used = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const w = wordWidth(word) * size, add = used ? SPACE * size + w : w;
    if (used && used + add > width + 0.01) { count++; used = w; } else used += add;
  }
  return count;
}
const pad = (s: Record<string, unknown>, side: "Top" | "Bottom" | "Left" | "Right") =>
  num(s[`padding${side}`] ?? (side === "Top" || side === "Bottom" ? s.paddingVertical : s.paddingHorizontal) ?? s.padding);
const border = (s: Record<string, unknown>, side: "Top" | "Bottom" | "Left" | "Right") => num(s[`border${side}Width`] ?? s.borderWidth);
const frameV = (s: Record<string, unknown>) => pad(s, "Top") + pad(s, "Bottom") + border(s, "Top") + border(s, "Bottom");
const frameH = (s: Record<string, unknown>) => pad(s, "Left") + pad(s, "Right") + border(s, "Left") + border(s, "Right");
const flowKids = (n: ReactTestInstance) => hostKids(n).filter(k => !absolute(k));

/** A box's width on one line, before any wrapping: what a row gives a child that does not flex. */
function natural(n: ReactTestInstance): number {
  if (isText(n)) { const { size } = textMetrics(n); return wordWidth(textOf(n).replace(/\s+/g, "")) * size + SPACE * size * (textOf(n).split(/\s+/).length - 1); }
  if (String(n.type) === "Switch") return 51;
  if (String(n.type) === "Svg") return num(n.props.width);
  const s = flat(n.props.style);
  if (typeof s.width === "number") return s.width;
  const kids = flowKids(n).map(natural);
  const content = !kids.length ? 0 : s.flexDirection === "row" || s.flexDirection === "row-reverse" ? kids.reduce((a, b) => a + b, 0) + num(s.gap) * (kids.length - 1) : Math.max(...kids);
  return content + frameH(s);
}
/** The width a box takes inside `avail`. */
function widthIn(n: ReactTestInstance, avail: number) {
  const s = flat(n.props.style);
  const w = typeof s.width === "number" ? s.width : avail;
  return typeof s.maxWidth === "number" ? Math.min(w, s.maxWidth) : w;
}
/** Each row child's width: fixed children keep their natural width, flex children share what is left. */
function rowWidths(kids: ReactTestInstance[], inner: number, gap: number) {
  const flexOf = (k: ReactTestInstance) => String(k.type) === "Switch" || String(k.type) === "Svg" ? 0 : num(flat(k.props.style).flex);
  const fixed = kids.map(k => flexOf(k) ? 0 : Math.min(natural(k), inner));
  const left = Math.max(0, inner - fixed.reduce((a, b) => a + b, 0) - gap * (kids.length - 1));
  const total = kids.reduce((a, k) => a + flexOf(k), 0);
  return kids.map((k, i) => flexOf(k) ? left * flexOf(k) / total : fixed[i]);
}
/** How tall a box draws in `avail` width, from its rendered styles. */
function measure(n: ReactTestInstance, avail: number): number {
  if (isText(n)) { const { size, line } = textMetrics(n); return line * lines(textOf(n), size, avail); }
  if (String(n.type) === "Switch") return 31;
  if (String(n.type) === "Svg") return num(n.props.height);
  const s = flat(n.props.style);
  if (String(n.type) === "TextInput") {
    const size = Number(s.fontSize ?? 14) * (n.props.maxFontSizeMultiplier ? Math.min(viewport.fontScale, n.props.maxFontSizeMultiplier) : viewport.fontScale);
    return Math.max(num(s.minHeight), size * 1.4 + frameV(s));
  }
  const width = widthIn(n, avail), inner = width - frameH(s), kids = flowKids(n), gap = num(s.gap);
  let content = 0;
  if (kids.length) {
    if (s.flexDirection === "row" || s.flexDirection === "row-reverse") {
      if (s.flexWrap === "wrap") {
        let used = 0, rowH = 0;
        for (const k of kids) {
          const w = Math.min(natural(k), inner), h = measure(k, w);
          if (used && used + gap + w > inner) { content += rowH + gap; used = 0; rowH = 0; }
          used += (used ? gap : 0) + w; rowH = Math.max(rowH, h);
        }
        content += rowH;
      } else {
        const widths = rowWidths(kids, inner, gap);
        content = Math.max(...kids.map((k, i) => measure(k, widths[i])));
      }
    } else content = kids.map(k => measure(k, inner)).reduce((a, b) => a + b, 0) + gap * (kids.length - 1);
  }
  return Math.max(num(s.height), num(s.minHeight), content + frameV(s));
}
type Frame = { top: number; bottom: number };
const frames = new Map<ReactTestInstance, Frame>();
/** Lay out a box with its top at `top`, recording every host box's frame. Returns its height. */
function place(n: ReactTestInstance, avail: number, top: number): number {
  const h = measure(n, avail);
  frames.set(n, { top, bottom: top + h });
  if (isText(n) || !host(n) || ["Switch", "Svg", "TextInput"].includes(String(n.type))) return h;
  const s = flat(n.props.style), width = widthIn(n, avail), inner = width - frameH(s), kids = flowKids(n), gap = num(s.gap);
  const start = top + pad(s, "Top") + border(s, "Top");
  if (s.flexDirection === "row" || s.flexDirection === "row-reverse") {
    if (s.flexWrap === "wrap") { for (const k of kids) place(k, Math.min(natural(k), inner), start); return h; }
    const widths = rowWidths(kids, inner, gap), heights = kids.map((k, i) => measure(k, widths[i])), rowH = Math.max(0, ...heights);
    kids.forEach((k, i) => place(k, widths[i], start + (s.alignItems === "center" ? (rowH - heights[i]) / 2 : 0)));
    return h;
  }
  const heights = kids.map(k => measure(k, inner)), content = heights.reduce((a, b) => a + b, 0) + gap * Math.max(0, kids.length - 1);
  let y = start + (s.justifyContent === "center" ? Math.max(0, h - frameV(s) - content) / 2 : 0);
  kids.forEach((k, i) => { place(k, inner, y); y += heights[i] + gap; });
  return h;
}

let mapLayout: ((event: unknown) => void) | undefined;
/** The screen's own scroll view: the one the start card is in (each closed sheet has its own). */
const cardScroll = () => root!.root.findAll(n => String(n.type) === "ScrollView" && within(byTestID("arcade-start-card"), n)).at(-1)!;
type Screen = { viewTop: number; viewBottom: number; dockTop: number; floor: number; cue: boolean; card: Frame; howTo: ReactTestInstance | undefined; scrollEnd: number };
/** Lay the screen out: header, the scroll view between it and the dock, and the dock; then tell the screen what it measured. */
async function layout(): Promise<Screen> {
  frames.clear();
  const screenW = viewport.width - safe.left - safe.right, floor = viewport.height - safe.bottom;
  const header = byTestID("arcade-header"), dock = byTestID("arcade-start-dock");
  const viewTop = safe.top + measure(header, screenW), dockTop = floor - measure(dock, screenW);
  place(dock, screenW, dockTop);
  const scroll = cardScroll();
  const content = flat(scroll.props.contentContainerStyle), container = byTestID("arcade-start-card").parent!;
  const hostContainer = host(container) ? container : root!.root.find(n => host(n) && hostKids(n).includes(byTestID("arcade-start-card")));
  const containerTop = viewTop + num(content.paddingTop);
  const containerH = place(hostContainer, screenW, containerTop);
  const card = frames.get(byTestID("arcade-start-card"))!;
  // What a device would report to the screen: the scroll view's height, the card's container in the content, the card in it.
  await act(async () => {
    mapLayout!({ nativeEvent: { layout: { x: 0, y: 0, width: screenW, height: dockTop - viewTop } } });
    hostContainer.props.onLayout?.({ nativeEvent: { layout: { x: 0, y: containerTop - viewTop, width: screenW, height: containerH } } });
    byTestID("arcade-start-card").props.onLayout?.({ nativeEvent: { layout: { x: 0, y: card.top - containerTop, width: screenW, height: card.bottom - card.top } } });
    // …and again after the card: the scroll view also reports when the dock appears and it shrinks.
    mapLayout!({ nativeEvent: { layout: { x: 0, y: 0, width: screenW, height: dockTop - viewTop } } });
  });
  const howTo = root!.root.findAll(n => String(n.type) === "Pressable" && n.props.accessibilityRole === "button" && textOf(n) === "How to play · show me")[0];
  const scrollEnd = containerTop + containerH + num(content.paddingBottom);
  return { viewTop, viewBottom: dockTop, dockTop, floor, cue: allByTestID("arcade-start-more").length > 0, card, howTo, scrollEnd };
}
const frameOf = (n: ReactTestInstance) => frames.get(n)!;
/** Every control in the card a child can touch: buttons, switches and the name field. */
const cardControls = () => byTestID("arcade-start-card").findAll(n => host(n) && (["button", "switch"].includes(n.props.accessibilityRole) || String(n.type) === "TextInput" || String(n.type) === "Switch"))
  .filter(n => !(String(n.type) === "Switch" && n.parent && n.parent.props.testID === "toggle-picture"));
const helperRow = () => byTestID("arcade-start-card").find(n => host(n) && n.props.testID === "toggle-row");
/** The star goals' box on a level card, or Free Play's line in its place. */
const goalsBox = () => {
  const card = byTestID("arcade-start-card");
  const inside = card.findAll(n => host(n) && (String(n.type) === "Svg" && typeof n.props.accessibilityLabel === "string" && n.props.accessibilityLabel.endsWith("of 3 stars") || isText(n) && textOf(n) === "Your own pace. Finish whenever you like."))[0];
  let box = inside;
  while (box.parent && !(host(box) && flat(box.props.style).backgroundColor === "#FFF8EC")) box = box.parent;
  return box;
};

// ---------- The screen ----------

function saveWith({ coached, players }: { coached: boolean; players?: string[] }) {
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  const arcade = { ...emptyArcade(), people: { tester: { ...emptyArcadeLearner(), games: { "crab-crossing": { ...emptyGameProgress(), coached } } } } };
  return JSON.stringify({ ...emptySave(), learning, arcade, ...players && { players } });
}
async function openCard(card: "free" | "w1-1" | "w2-2") {
  const game = arcadeGames.find(g => g.id === "crab-crossing")!;
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game} /></StoreProvider>); });
  // A device reports the scroll view's size when it is laid out, on the level map, before any card opens.
  const mapScroll = root!.root.findAll(n => String(n.type) === "ScrollView" && n.findAll(k => k.props.testID === "level-w1-1").length > 0).at(-1)!;
  expect(typeof mapScroll.props.onLayout).toBe("function");
  // React Native Web may keep the first layout callback it was given, so the size is reported through the map's own one.
  mapLayout = mapScroll.props.onLayout;
  if (card === "free") {
    const play = root!.root.findAll(n => String(n.type) === "Pressable" && n.props.accessibilityRole === "button" && textOf(n) === "Play freely")[0];
    await act(async () => { play.props.onPress(); });
  } else {
    if (card === "w2-2") {
      const world = root!.root.findAll(n => String(n.type) === "Pressable" && n.props.accessibilityRole === "button" && textOf(n) === "World 2")[0];
      await act(async () => { world.props.onPress(); });
    }
    await act(async () => { root!.root.findByProps({ testID: `level-${card}` }).props.onPress(); });
  }
}
function at(width: number, height: number, fontScale: number) {
  Object.assign(viewport, { width, height, fontScale });
  // Safe areas as the devices give them: an iPad's status bar and home bar; a phone held sideways keeps its sides and home bar.
  const ipad = Math.min(width, height) > 700, upright = height > width;
  Object.assign(safe, ipad ? { top: 24, bottom: 20, left: 0, right: 0 }
    : upright ? { top: 47, bottom: 34, left: 0, right: 0 }
      : { top: 0, bottom: 21, left: width > 900 ? 59 : 47, right: width > 900 ? 59 : 47 });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("__DEV__", false);
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.unstubAllGlobals();
});

/** A control is never half cut at the dock's edge: it is in view, or "More below" is showing over that edge. */
function expectNothingCutAtTheDock(s: Screen, label: string) {
  for (const control of cardControls()) {
    const f = frameOf(control);
    if (f.bottom > s.viewBottom && f.top < s.viewBottom) expect(s.cue, `${label}: "${textOf(control) || control.props.accessibilityLabel || String(control.type)}" (${f.top.toFixed(0)}–${f.bottom.toFixed(0)}) crosses the dock at ${s.viewBottom.toFixed(0)} with no sign the card scrolls`).toBe(true);
  }
}

const ipads = [[1133, 744], [1194, 834]] as const;
const phones = [[844, 390], [932, 430]] as const;

describe("arcade start card on an iPad held sideways", () => {
  for (const [width, height] of ipads) for (const card of ["free", "w1-1"] as const) {
    it(`${card} at ${width} x ${height}, default text: the whole card, its last control included, is in view above the dock`, async () => {
      at(width, height, 1);
      db.raw = saveWith({ coached: true, players: ["Player 1", "Player 2"] });
      await openCard(card);
      const s = await layout();
      const last = flowKids(byTestID("arcade-start-card")).flatMap(k => cardControls().filter(c => within(c, k))).at(-1)!;
      expect(frameOf(last).bottom, `the card's last control ends at ${frameOf(last).bottom.toFixed(0)}, the dock starts at ${s.dockTop.toFixed(0)}`).toBeLessThanOrEqual(s.dockTop - 8);
      expect(s.card.bottom).toBeLessThanOrEqual(s.dockTop - 8);
      expect(s.cue).toBe(false);
      // "How to play · show me" is in the dock beside Let's play, wholly on screen.
      expect(within(s.howTo!, byTestID("arcade-start-dock"))).toBe(true);
      expect(frameOf(s.howTo!).top).toBeGreaterThanOrEqual(s.dockTop);
      expect(frameOf(s.howTo!).bottom).toBeLessThanOrEqual(s.floor);
    });

    it(`${card} at ${width} x ${height}, largest text: "How to play" is wholly on screen in the dock, and the card plainly scrolls`, async () => {
      at(width, height, LARGEST);
      db.raw = saveWith({ coached: true, players: ["Player 1", "Player 2"] });
      await openCard(card);
      const s = await layout();
      expect(within(s.howTo!, byTestID("arcade-start-dock"))).toBe(true);
      expect(frameOf(s.howTo!).top).toBeGreaterThanOrEqual(s.dockTop);
      expect(frameOf(s.howTo!).bottom, `How to play ends at ${frameOf(s.howTo!).bottom.toFixed(0)} of ${s.floor}`).toBeLessThanOrEqual(s.floor);
      // At this size the card is taller than the window: "More below" says so over the scroll view's bottom edge.
      expect(s.card.bottom).toBeGreaterThan(s.viewBottom);
      expect(s.cue).toBe(true);
      expectNothingCutAtTheDock(s, `${card} ${width}x${height}`);
      // Scrolled to its end, the card's last control clears the dock with room.
      expect(s.scrollEnd - s.card.bottom).toBeGreaterThanOrEqual(24);
    });
  }

  it("before the child has been shown the game, Start says \"Show me & play\" alone: no second How to play anywhere", async () => {
    at(1133, 744, 1);
    db.raw = saveWith({ coached: false });
    await openCard("free");
    const s = await layout();
    expect(s.howTo).toBeUndefined();
    const dockButtons = byTestID("arcade-start-dock").findAll(n => String(n.type) === "Pressable" && n.props.accessibilityRole === "button");
    expect(dockButtons.map(textOf)).toEqual(["Show me & play"]);
    expect(s.card.bottom).toBeLessThanOrEqual(s.dockTop - 8);
  });
});

describe("arcade start card on a phone held sideways", () => {
  for (const [width, height] of phones) for (const card of ["free", "w1-1", "w2-2"] as const) for (const coached of [true, false]) {
    it(`${card} at ${width} x ${height}${coached ? "" : ", not yet shown"}: the star goals and Helper are above the dock without scrolling`, async () => {
      at(width, height, 1);
      db.raw = saveWith({ coached, players: ["Player 1", "Player 2"] });
      await openCard(card);
      const s = await layout();
      // The words beside the choices: two columns, the goals and Helper first in the right one.
      expect(flat(byTestID("arcade-start-card").props.style).flexDirection).toBe("row");
      const choices = byTestID("arcade-start-choices");
      expect(within(goalsBox(), choices)).toBe(true);
      expect(within(helperRow(), choices)).toBe(true);
      const visible = s.viewBottom - (s.cue ? 26 : 0);
      expect(frameOf(goalsBox()).bottom, `goals end at ${frameOf(goalsBox()).bottom.toFixed(0)} of ${visible.toFixed(0)}`).toBeLessThanOrEqual(visible);
      expect(frameOf(helperRow()).bottom, `Helper ends at ${frameOf(helperRow()).bottom.toFixed(0)} of ${visible.toFixed(0)}`).toBeLessThanOrEqual(visible);
      expect(frameOf(goalsBox()).top).toBeGreaterThanOrEqual(s.viewTop);
      expectNothingCutAtTheDock(s, `${card} ${width}x${height}`);
      // Start, and How to play once the child has been shown, are in the dock on screen.
      const dockButtons = byTestID("arcade-start-dock").findAll(n => String(n.type) === "Pressable" && n.props.accessibilityRole === "button");
      expect(dockButtons.map(textOf)).toEqual(coached ? ["Let’s play", "How to play · show me"] : ["Show me & play"]);
      for (const b of dockButtons) expect(frameOf(b).bottom).toBeLessThanOrEqual(s.floor);
    });
  }

  it("at the largest text the card is one wide column, How to play stays in the dock, and More below shows", async () => {
    at(844, 390, LARGEST);
    db.raw = saveWith({ coached: true });
    await openCard("w1-1");
    const s = await layout();
    expect(flat(byTestID("arcade-start-card").props.style).flexDirection).toBeUndefined();
    expect(flat(byTestID("arcade-start-card").props.style).maxWidth).toBe(640);
    expect(within(s.howTo!, byTestID("arcade-start-dock"))).toBe(true);
    expect(frameOf(s.howTo!).bottom).toBeLessThanOrEqual(s.floor);
    expect(s.cue).toBe(true);
    expectNothingCutAtTheDock(s, "w1-1 844x390 largest");
  });

  it("More below goes once the card's end is scrolled into view", async () => {
    at(844, 390, LARGEST);
    db.raw = saveWith({ coached: true });
    await openCard("w1-1");
    const s = await layout();
    expect(s.cue).toBe(true);
    const scroll = cardScroll();
    await act(async () => { scroll.props.onScroll({ nativeEvent: { contentOffset: { x: 0, y: s.card.bottom - s.viewBottom + 2 } } }); });
    expect(allByTestID("arcade-start-more")).toHaveLength(0);
    await act(async () => { scroll.props.onScroll({ nativeEvent: { contentOffset: { x: 0, y: 0 } } }); });
    expect(allByTestID("arcade-start-more")).toHaveLength(1);
    // It is only a picture of the scroll: touches pass through it and a screen reader skips it.
    const more = byTestID("arcade-start-more");
    expect(more.props.pointerEvents).toBe("none");
    expect(more.props.accessibilityElementsHidden).toBe(true);
  });
});

/**
 * The start card's container (the hero and the card) and the dock, as rendered: a SHA-256 of their whole JSON (every
 * prop, style and text, so any change shows), and a short outline to read. The snapshots were written from the
 * ArcadeScreen.tsx before the sideways layout, so an upright card that renders any differently fails here.
 */
function uprightTree() {
  const json = root!.toJSON() as ReactTestRendererJSON | ReactTestRendererJSON[];
  const find = (n: ReactTestRendererJSON | ReactTestRendererJSON[] | string, test: (n: ReactTestRendererJSON) => boolean): ReactTestRendererJSON | undefined => {
    if (typeof n === "string") return undefined;
    if (Array.isArray(n)) { for (const c of n) { const hit = find(c, test); if (hit) return hit; } return undefined; }
    if (test(n)) return n;
    for (const c of n.children ?? []) { const hit = find(c, test); if (hit) return hit; }
    return undefined;
  };
  const container = find(json, n => (n.children ?? []).some(c => typeof c !== "string" && c.props?.testID === "arcade-start-card"));
  const dock = find(json, n => n.props?.testID === "arcade-start-dock");
  const outline = (n: ReactTestRendererJSON | string | undefined, depth = 0): string[] => {
    if (!n || depth > 3) return [];
    if (typeof n === "string") return [`${"  ".repeat(depth)}"${n}"`];
    const id = n.props?.testID ? `#${n.props.testID}` : "";
    return [`${"  ".repeat(depth)}${n.type}${id}`, ...(n.children ?? []).flatMap(c => outline(c, depth + 1))];
  };
  const whole = JSON.stringify({ container, dock });
  return { sha256: createHash("sha256").update(whole).digest("hex"), outline: [...outline(container), ...outline(dock)].join("\n") };
}

describe("arcade start card upright renders exactly as before", () => {
  for (const [width, height] of [[390, 844], [744, 1133]] as const) for (const fontScale of [1, LARGEST]) for (const card of ["free", "w1-1"] as const) for (const coached of [true, false]) {
    it(`${card} at ${width} x ${height}, text scale ${fontScale}${coached ? "" : ", not yet shown"}`, async () => {
      at(width, height, fontScale);
      db.raw = saveWith({ coached, players: ["Player 1", "Player 2"] });
      await openCard(card);
      expect(uprightTree()).toMatchSnapshot();
      expect(allByTestID("arcade-start-more")).toHaveLength(0);
      expect(allByTestID("arcade-start-choices")).toHaveLength(0);
    });
  }
});
