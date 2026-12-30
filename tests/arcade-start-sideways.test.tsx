// The arcade start card held sideways, for every arcade game (the card and its dock are the shared screen's):
// - iPad held sideways (1133 x 744, 1194 x 834): Free Play's last control, "How to play · show me", is fully clear of the
//   dock at rest, at default and at the largest text size, and so is a level card's. At default text the whole card is in
//   view above the dock.
// - Phone held sideways (844 x 390, 932 x 430, with the phone's own safe areas): the star goals (or Free Play's line)
//   and Helper sit above the dock, and above "More below" and its fade when they show, without scrolling. Beach Ball's
//   card (a long Helper line and the family setup) and Free Play's name field are checked there too.
// - Small and in-between windows held sideways (560 x 400, 667 x 375, 700 x 400, 700 x 520, 1024 x 600), at text scale 1,
//   1.35 and the largest: no word of the level's name breaks, the level pill keeps to one line in a column, and How to
//   play takes at most two lines in the dock.
// - Wherever some of the card is below the scroll view's edge, "More below" shows in a strip between that edge and the
//   dock, never over the card; it settles (showing it shortens the scroll view, hiding it lengthens it), it goes at the
//   card's end, and it comes back after the map was scrolled or a round was played.
// - Upright, phone (390 x 844) and iPad (744 x 1133), the start card and dock render exactly as before (snapshot).
//
// There is no layout engine here, so, as in tests/arcade-result-sideways.test.tsx, the test lays the screen out from its
// own rendered styles: text wraps between words at its drawn size (wordFit's widest-weight advances, so never narrower
// than the app's font), columns add their children and gaps, rows share their width by flex, wrapped rows stack, each
// box adds its own padding and border and keeps its minimum height, and the card's container grows to the scroll view's
// height (its `flexGrow`) and centres the card in it. The header, the strip and the dock are measured the same way; the
// scroll view gets the height between them.
import { createHash } from "node:crypto";
import React, { createContext, Profiler } from "react";
import { StyleSheet } from "react-native";
import TestRenderer, { act, type ReactTestInstance, type ReactTestRendererJSON } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArcadeGameScreen, START_CUT_SLACK, START_FADE, START_GIVE_MARGIN, START_MORE_SIZE, startFirstView, startPieceGive, startPieceInset, type StartPiece } from "../src/arcade/ArcadeScreen";
import { DARE_ROW_BORDER, DARE_ROW_PADDING } from "../src/arcade/DareCard";
import { arcadeGames } from "../src/arcade/registry";
import { StartPieces } from "../src/arcade/startPieces";
import { emptyArcade, emptyArcadeLearner, emptyGameProgress } from "../src/arcade/progress";
import { BUTTON_COMPACT_PADDING_V, BUTTON_PADDING_V, INPUT_BORDER, INPUT_PADDING, QUIET_BORDER_BOTTOM, styles } from "../src/components/ui";
import { CHROME_MAX, wordWidth } from "../src/components/wordFit";
import { StoreProvider } from "../src/state/Store";
import { emptySave } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";

const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const safe = vi.hoisted(() => ({ top: 0, bottom: 0, left: 0, right: 0 }));
const db = vi.hoisted(() => ({ raw: null as string | null }));
/** The save banner above the card (`SaveStatus`): shown, it pushes the card's area down the content. */
const banner = vi.hoisted(() => ({ shown: false }));

// The arcade screen reads Reduce Motion and the screen reader for its result card's entrance.
vi.mock("../src/components/screenReader", () => ({ useScreenReader: () => false, announce() {} }));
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
vi.mock("../src/components/SaveStatus", async () => { const { createElement } = await import("react"); return { SaveStatus: () => banner.shown ? createElement("View", { testID: "save-status", style: { height: 56 } }) : null }; });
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
  const { beachLevel, beachLevels } = await import("../src/arcade/games/beach-ball/play/levels");
  const { beachGoal, beachHelper } = await import("../src/arcade/games/beach-ball/play/cardWords");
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
      // Beach Ball's real levels and card words: a long Helper line, and the family setup under it.
      "beach-ball": {
        level: beachLevel,
        levels: beachLevels,
        speech: () => "",
        goal: (at: Parameters<typeof beachGoal>[0], together: boolean) => beachGoal(at, together),
        helperDetail: beachHelper("A bigger paddle and a slower ball. Same stars."),
        helperDetailInFreePlay: true,
        clearedTitle: "What a splash!",
        familyMatch: true,
        familyLearners: () => true,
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
/** A text's drawn size and line, at the text scale it allows: its own line height where it names one, as a device and a
 * browser draw it (scaled with the text), or else a generous 1.4 of its size. */
function textMetrics(n: ReactTestInstance) {
  const style = flat(n.props.style);
  const scale = n.props.allowFontScaling === false ? 1 : Math.min(viewport.fontScale, n.props.maxFontSizeMultiplier ?? Infinity);
  const size = Number(style.fontSize ?? 14) * scale;
  return { size, line: style.lineHeight != null ? Number(style.lineHeight) * scale : size * 1.4 };
}
/** Each line of a laid-out text, [top, bottom] on the screen. */
function textLines(n: ReactTestInstance) {
  const f = frameOf(n), { size, line } = textMetrics(n), count = lines(textOf(n), size, f.width);
  return Array.from({ length: count }, (_, i) => ({ top: f.top + i * line, bottom: f.top + (i + 1) * line }));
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
type Frame = { top: number; bottom: number; width: number };
const frames = new Map<ReactTestInstance, Frame>();
/** Lay out a box with its top at `top`, at least `minHeight` tall, recording every host box's frame. Returns its height. */
function place(n: ReactTestInstance, avail: number, top: number, minHeight = 0): number {
  const h = Math.max(minHeight, measure(n, avail));
  frames.set(n, { top, bottom: top + h, width: isText(n) ? avail : widthIn(n, avail) });
  if (isText(n) || !host(n) || ["Switch", "Svg", "TextInput"].includes(String(n.type))) return h;
  const s = flat(n.props.style), width = widthIn(n, avail), inner = width - frameH(s), kids = flowKids(n), gap = num(s.gap);
  const start = top + pad(s, "Top") + border(s, "Top");
  if (s.flexDirection === "row" || s.flexDirection === "row-reverse") {
    if (s.flexWrap === "wrap") {
      // Each wrapped row starts below the one before it.
      let used = 0, rowTop = start, rowH = 0;
      for (const k of kids) {
        const w = Math.min(natural(k), inner), kh = measure(k, w);
        if (used && used + gap + w > inner) { rowTop += rowH + gap; used = 0; rowH = 0; }
        place(k, w, rowTop);
        used += (used ? gap : 0) + w; rowH = Math.max(rowH, kh);
      }
      return h;
    }
    const widths = rowWidths(kids, inner, gap), heights = kids.map((k, i) => measure(k, widths[i])), rowH = Math.max(0, ...heights);
    kids.forEach((k, i) => place(k, widths[i], start + (s.alignItems === "center" ? (rowH - heights[i]) / 2 : 0)));
    return h;
  }
  const heights = kids.map(k => measure(k, inner)), content = heights.reduce((a, b) => a + b, 0) + gap * Math.max(0, kids.length - 1);
  let y = start + (s.justifyContent === "center" ? Math.max(0, h - frameV(s) - content) / 2 : 0);
  kids.forEach((k, i) => { place(k, inner, y); y += heights[i] + gap; });
  return h;
}

/** The scroll view's own size report, through the callback the level map gave it first (see `openCard`). */
let mapLayout: ((event: unknown) => void) | undefined;
/** The screen's own scroll view: the one the start card is in (each closed sheet has its own). */
const cardScroll = () => root!.root.findAll(n => String(n.type) === "ScrollView" && within(byTestID("arcade-start-card"), n)).at(-1)!;
const mapScroll = () => root!.root.findAll(n => String(n.type) === "ScrollView" && n.findAll(k => k.props.testID === "level-w1-1").length > 0).at(-1)!;
type Screen = { viewTop: number; viewBottom: number; dockTop: number; floor: number; cue: boolean; card: Frame; howTo: ReactTestInstance | undefined; scrollEnd: number; passes: number };
/** One layout of the screen: header, the scroll view between it and the strip (if shown) or dock, the strip and the dock;
 * then the screen is told what a device would report: the scroll view's height, the card's container in the content,
 * and the card in it. */
async function layoutPass(): Promise<Omit<Screen, "passes">> {
  frames.clear();
  const screenW = viewport.width - safe.left - safe.right, floor = viewport.height - safe.bottom;
  const header = byTestID("arcade-header"), dock = byTestID("arcade-start-dock"), strip = allByTestID("arcade-start-more")[0];
  const viewTop = safe.top + measure(header, screenW), dockTop = floor - measure(dock, screenW);
  place(dock, screenW, dockTop);
  const stripH = strip ? measure(strip, screenW) : 0;
  if (strip) place(strip, screenW, dockTop - stripH);
  const viewBottom = dockTop - stripH;
  const scroll = cardScroll();
  const content = flat(scroll.props.contentContainerStyle), container = byTestID("arcade-start-card").parent!;
  const hostContainer = host(container) ? container : root!.root.find(n => host(n) && hostKids(n).includes(byTestID("arcade-start-card")));
  // The save banner, when it shows, comes first in the content, a gap above the card's container.
  const saved = allByTestID("save-status")[0];
  if (saved) place(saved, screenW, viewTop + num(content.paddingTop));
  const containerTop = viewTop + num(content.paddingTop) + (saved ? measure(saved, screenW) + num(content.gap) : 0);
  // The content container grows to the scroll view's height (`flexGrow: 1`), and the card's container with it.
  const containerH = place(hostContainer, screenW, containerTop, viewBottom - viewTop - num(content.paddingTop) - num(content.paddingBottom));
  const card = frames.get(byTestID("arcade-start-card"))!;
  // What a device reports, in groups: the scroll view's size, the card's container and the card, each column, the
  // card's pieces, and the start area and the strip's row. On native a view's children lay out before it
  // (`childrenFirst`): the pieces report before the container gives its place in the content.
  const scrollSize = () => reportScroll({ nativeEvent: { layout: { x: 0, y: 0, width: screenW, height: viewBottom - viewTop } } });
  const containerAndCard = () => {
    report(hostContainer, "onLayout", { nativeEvent: { layout: { x: 0, y: containerTop - viewTop, width: screenW, height: containerH } } });
    report(byTestID("arcade-start-card"), "onLayout", { nativeEvent: { layout: { x: 0, y: card.top - containerTop, width: screenW, height: card.bottom - card.top } } });
  };
  const columns = () => {
    // Each column's own height (the card's columns start at its top and keep their content's height).
    for (const id of ["arcade-start-about", "arcade-start-choices"]) {
      const column = allByTestID(id)[0];
      if (column) report(column, "onLayout", { nativeEvent: { layout: { x: 0, y: 0, width: frameOf(column).width, height: frameOf(column).bottom - frameOf(column).top } } });
    }
  };
  const pieces = () => {
    // The card's pieces report their lines and their layouts (hub/card-entrance): each measures itself against the card's
    // area (`measureLayout`, below), from the frames laid out here.
    const own = ["arcade-start-card", "arcade-start-about", "arcade-start-choices"];
    for (const n of byTestID("arcade-start-card").findAll(k => host(k) && frames.has(k) && !own.includes(k.props.testID) && (k.props.onTextLayout || k.props.onLayout))) {
      if (isText(n) && n.props.onTextLayout) {
        const top = frameOf(n).top;
        report(n, "onTextLayout", { nativeEvent: { lines: textLines(n).map(l => ({ x: 0, y: l.top - top, width: frameOf(n).width, height: l.bottom - l.top, text: "" })) } });
      }
      report(n, "onLayout", { nativeEvent: { layout: { x: 0, y: 0, width: frameOf(n).width, height: frameOf(n).bottom - frameOf(n).top } } });
    }
  };
  const startArea = byTestID("arcade-start-area"), row = strip && hostKids(strip)[0];
  frames.set(startArea, { top: viewTop, bottom: dockTop, width: screenW });
  if (row) place(row, screenW, frameOf(strip).top + pad(flat(strip.props.style), "Top"));
  const areaAndRow = () => {
    // The start area (the scroll view and the strip together) and the strip's own row.
    report(startArea, "onLayout", { nativeEvent: { layout: { x: 0, y: viewTop, width: screenW, height: dockTop - viewTop } } });
    if (row) report(row, "onLayout", { nativeEvent: { layout: { x: 0, y: 0, width: screenW, height: measure(row, screenW) } } });
  };
  await act(async () => {
    const order = childrenFirst ? [pieces, columns, containerAndCard, areaAndRow, scrollSize] : [scrollSize, containerAndCard, columns, pieces, areaAndRow];
    for (const group of order) group();
    // …and again after the card: the scroll view also reports when the dock appears and it shrinks.
    scrollSize();
    // What was measured answers now, later than it was asked, as a device's measures do.
    await deliverMeasures();
  });
  const howTo = root!.root.findAll(n => String(n.type) === "Pressable" && n.props.accessibilityRole === "button" && textOf(n) === "How to play · show me")[0];
  const scrollEnd = containerTop + containerH + num(content.paddingBottom);
  return { viewTop, viewBottom, dockTop, floor, cue: allByTestID("arcade-start-more").length > 0, card, howTo, scrollEnd };
}
/** How a layout callback reaches the screen. A device calls the one a view has now; react-native-web watches a view's
 * box from its mount, with the callback it was mounted with (`mountOnly`), as the level map's scroll view shows. */
let mountOnly = false;
/** On native a view's children lay out before it: the card's pieces report before the card and its container. */
let childrenFirst = false;
/** A device reports a view's layout only when it changes (`changedOnly`): the same layout again reports nothing. */
let changedOnly = false;
const mounted = new WeakMap<object, Record<string, ((event: unknown) => void) | undefined>>();
const reported = new WeakMap<object, Record<string, string>>();
/** How many reports a device would not make (`changedOnly`). */
let unreported = 0;
/** A layout report as a device compares it: the same to a millionth of a point (the frames here are sums, whose last
 * digits move with the card's place). */
const layoutKey = (event: unknown) => JSON.stringify(event, (_k, v: unknown) => typeof v === "number" ? Math.round(v * 1e6) / 1e6 : v);
/** The scroll view's size, through the callback the level map gave it (`mapLayout`): with `changedOnly`, only when it changes. */
let lastScroll = "";
function reportScroll(event: unknown) {
  const now = layoutKey(event);
  if (changedOnly && now === lastScroll) { unreported++; return; }
  lastScroll = now;
  mapLayout?.(event);
}
function report(n: ReactTestInstance, prop: "onLayout" | "onTextLayout", event: unknown) {
  // A view is known by its ref (the test renderer makes a new node each time it is asked for one).
  const key = typeof n.props.ref === "object" || typeof n.props.ref === "function" ? n.props.ref as object | null : null;
  // A mounted view keeps its test instance across draws; a view mounted again is a new one, and reports at its mount.
  if (changedOnly) {
    const last = reported.get(n) ?? {}, now = layoutKey(event);
    if (last[prop] === now) { unreported++; return; }
    last[prop] = now; reported.set(n, last);
  }
  if (mountOnly && key) {
    const kept = mounted.get(key) ?? {};
    if (!(prop in kept)) { kept[prop] = n.props[prop]; mounted.set(key, kept); }
    kept[prop]?.(event);
  } else n.props[prop]?.(event);
}
/** The view a host node's ref is: it measures itself against another from the frames of the last layout, as a device
 * does (`measureLayout`), or gives its own size (`measure`). The test renderer makes a new one each time it is asked, so
 * each knows its view by the ref it was given (the start card's pieces and its area keep theirs). As on Fabric, a
 * measure answers later (`deliverMeasures`), and `measureLayout` fails for a view that is not inside the one it is
 * measured against. */
type NodeMock = {
  ref: unknown;
  measureLayout: (relativeTo: unknown, onSuccess: (x: number, y: number, width: number, height: number) => void, onFail?: () => void) => void;
  measure: (callback: (x: number, y: number, width: number, height: number) => void) => void;
};
/** The measures asked for and not yet answered, and how many were asked for (`measureLayout` and `measure`). */
const asked: { size: boolean; answer: () => void }[] = [];
let measures = 0;
/** A device answers a view's own size (`measure`) and its place (`measureLayout`) apart, in no promised order; with this
 * set every size asked for in a draw answers before any place, so the pieces' places are the last thing a sweep learns. */
let sizesFirst = false;
/** Answer every measure asked for, and those the answers lead to (the screen batches its sweeps a frame, here a microtask). */
async function deliverMeasures() {
  for (let round = 0; round < 12; round++) {
    await Promise.resolve(); await Promise.resolve();
    if (!asked.length) return;
    const now = asked.splice(0);
    for (const { answer } of sizesFirst ? [...now.filter(a => a.size), ...now.filter(a => !a.size)] : now) answer();
  }
}
/** Whether `outer` is `inner` or one of its ancestors. */
const inside = (inner: ReactTestInstance, outer: ReactTestInstance) => { for (let n: ReactTestInstance | null = inner; n; n = n.parent) if (n === outer) return true; return false; };
function nodeMock(ref: unknown): NodeMock {
  const of = (mock: unknown) => {
    const want = (mock as NodeMock | null)?.ref;
    return want ? root?.root.findAll(n => host(n) && n.props.ref === want && frames.has(n))[0] : undefined;
  };
  const self: NodeMock = {
    ref,
    measureLayout(relativeTo, onSuccess, onFail) {
      measures++;
      asked.push({ size: false, answer: () => {
        const n = of(self), to = of(relativeTo);
        if (!n || !to || !inside(n, to)) { onFail?.(); return; }
        onSuccess(0, frameOf(n).top - frameOf(to).top, frameOf(n).width, frameOf(n).bottom - frameOf(n).top);
      } });
    },
    measure(callback) {
      measures++;
      asked.push({ size: true, answer: () => { const n = of(self); if (n) callback(0, 0, frameOf(n).width, frameOf(n).bottom - frameOf(n).top); } });
    },
  };
  return self;
}
/** The card's level pill: the round box its words are in. */
function startPill() {
  const words = byTestID("arcade-start-card").findAll(n => isText(n) && (textOf(n).includes("Level\u00a0") || textOf(n) === "Free play"))[0];
  let pill = words?.parent ?? undefined;
  while (pill && !(host(pill) && flat(pill.props.style).borderRadius === 999)) pill = pill.parent ?? undefined;
  return pill!;
}
/** The level's name on the card: its first heading that reports its lines (the goal is the next). */
const nameOf = () => byTestID("arcade-start-card").findAll(n => isText(n) && n.props.accessibilityRole === "header" && !!n.props.onTextLayout)[0];
/** The choices column's share of the card held sideways (1.5 or 2), or 0 in one column. */
const split = () => { const c = allByTestID("arcade-start-choices")[0]; return c ? num(flat(c.props.style).flex) : 0; };
/** Lay the screen out until it settles: "More below" may show after the first report, and showing it shortens the scroll
 * view; and the columns' measured heights may widen the choices column once. The strip must never come and go on its
 * own, and the split never changes back. */
const room = () => { const strip = allByTestID("arcade-start-more")[0]; return strip ? num(flat(strip.props.style).paddingBottom) : -1; };
async function layout(): Promise<Screen> {
  let s = await layoutPass(), was = split(), below = room();
  for (let passes = 2; passes <= 6; passes++) {
    const next = await layoutPass(), now = split(), under = room();
    if (next.cue === s.cue && now === was && Math.abs(under - below) < 0.01) return { ...next, passes };
    s = next; was = now; below = under;
  }
  throw new Error(`the screen never settled over 6 layouts (More below ${s.cue}, split ${was}, room ${below})`);
}
const frameOf = (n: ReactTestInstance) => frames.get(n)!;
/** Every control in the card a child can touch: buttons, switches and the name field. */
const cardControls = () => byTestID("arcade-start-card").findAll(n => host(n) && (["button", "switch"].includes(n.props.accessibilityRole) || String(n.type) === "TextInput" || String(n.type) === "Switch"))
  .filter(n => !(String(n.type) === "Switch" && n.parent && n.parent.props.testID === "toggle-picture"));
const helperRow = () => byTestID("arcade-start-card").find(n => host(n) && n.props.testID === "toggle-row");
/** The star goals' box on a level card, or Free Play's line in its place. */
const goalsBox = () => {
  const card = byTestID("arcade-start-card");
  const inside = card.findAll(n => host(n) && (String(n.type) === "Svg" && typeof n.props.accessibilityLabel === "string" && n.props.accessibilityLabel.endsWith("of 3 stars") || isText(n) && /^(Your own pace\. Finish whenever you like\.)$/.test(textOf(n))))[0];
  let box = inside;
  while (box.parent && !(host(box) && flat(box.props.style).backgroundColor === "#FFF8EC")) box = box.parent;
  return box;
};
const dockButtons = () => byTestID("arcade-start-dock").findAll(n => String(n.type) === "Pressable" && n.props.accessibilityRole === "button");
const labelOf = (n: ReactTestInstance) => textOf(n) || n.props.accessibilityLabel || String(n.type);

// ---------- The screen ----------

type GameId = "crab-crossing" | "beach-ball";
function saveWith({ coached, players, game = "crab-crossing" }: { coached: boolean; players?: string[]; game?: GameId }) {
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  const arcade = { ...emptyArcade(), people: { tester: { ...emptyArcadeLearner(), games: { [game]: { ...emptyGameProgress(), coached } } } } };
  return JSON.stringify({ ...emptySave(), learning, arcade, ...players && { players } });
}
const press = async (n: ReactTestInstance) => { await act(async () => { n.props.onPress(); }); };
const buttonNamed = (text: string) => root!.root.findAll(n => String(n.type) === "Pressable" && n.props.accessibilityRole === "button" && textOf(n) === text)[0];
/** Where the screen's scroll views really are: a scroll the test makes, or one the screen asks for with scrollTo. */
const offset = { y: 0 };
let entryNow: (typeof arcadeGames)[number] | undefined;
/** Every commit the screen makes (a draw that changed something). */
let commits = 0;
const tree = () => <Profiler id="arcade" onRender={() => { commits++; }}><StoreProvider><ArcadeGameScreen game={entryNow!} /></StoreProvider></Profiler>;
/** Open the screen on the level map (for `entry`, a game's entry as the registry has it, or one given here). */
async function openScreen(game: GameId = "crab-crossing", entry = arcadeGames.find(g => g.id === game)!) {
  entryNow = entry; offset.y = 0;
  const createNodeMock = (element: React.ReactElement) => {
    const props = element.props as Record<string, unknown>;
    return String(element.type) === "ScrollView" ? { scrollTo: ({ y }: { y: number }) => { offset.y = y; }, scrollToEnd: () => {} }
      : props.onLayout || props.onTextLayout ? nodeMock(props.ref) : null;
  };
  await act(async () => { root = TestRenderer.create(tree(), { createNodeMock }); });
  catchMapLayout();
}
/** The child scrolls the card's scroll view to `y`. */
async function scrollCardTo(y: number) { offset.y = y; await act(async () => { cardScroll().props.onScroll({ nativeEvent: { contentOffset: { x: 0, y } } }); }); }
/** The device turns to `width` x `height`, with the card open. */
async function turn(width: number, height: number, fontScale: number, insets?: Insets) { at(width, height, fontScale, insets); await act(async () => { root!.update(tree()); }); }
/** A device reports the scroll view's size when it is laid out, on the level map, before any card opens, and React Native
 * Web may keep the first layout callback it was given; so the size is reported through the map's own one. */
function catchMapLayout() { mapLayout = mapScroll().props.onLayout; }
type Card = "free" | `${"w1" | "w2" | "w3" | "w4" | "w5" | "w6" | "learn"}-${number}`;
async function openLevel(card: Card) {
  if (card === "free") await press(buttonNamed("Play freely"));
  else {
    const world = card.split("-")[0];
    if (world === "learn") await press(buttonNamed("Discover"));
    else if (world !== "w1") await press(buttonNamed(`World ${world.slice(1)}`));
    await act(async () => { root!.root.findByProps({ testID: `level-${card}` }).props.onPress(); });
  }
}
async function openCard(card: Card, game: GameId = "crab-crossing") { await openScreen(game); await openLevel(card); }
type Insets = { top: number; bottom: number; left: number; right: number };
function at(width: number, height: number, fontScale: number, insets?: Insets) {
  Object.assign(viewport, { width, height, fontScale });
  // Safe areas as the devices give them: an iPad's status bar and home bar; a phone held sideways keeps its sides and home bar.
  const ipad = Math.min(width, height) > 700, upright = height > width;
  Object.assign(safe, insets ?? (ipad ? { top: 24, bottom: 20, left: 0, right: 0 }
    : upright ? { top: 47, bottom: 34, left: 0, right: 0 }
      : { top: 0, bottom: 21, left: width > 900 ? 59 : 47, right: width > 900 ? 59 : 47 }));
}
const noInsets = { top: 0, bottom: 0, left: 0, right: 0 };

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("__DEV__", false);
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined; mapLayout = undefined; banner.shown = false; childrenFirst = false; sizesFirst = false; asked.length = 0; lastScroll = "";
  vi.unstubAllGlobals();
});

/**
 * Nothing is cut by the dock, the strip or the fade:
 * - "More below" shows exactly when some of the card is below the scroll view's edge at rest;
 * - its strip lies between that edge and the dock, in the layout (never over the card), its words grow with the text
 *   size up to 1.5x, and it is as tall as its line, so they are never clipped;
 * - over the card there is at most a light fade, which touches pass through;
 * - a control runs past the scroll view's edge only while "More below" shows, and every dock button is whole on screen.
 */
function expectNothingCut(s: Screen, label: string) {
  const overflow = s.card.bottom > s.viewBottom + 1;
  expect(s.cue, `${label}: the card ends at ${s.card.bottom.toFixed(0)}, the scroll view at ${s.viewBottom.toFixed(0)}`).toBe(overflow);
  const strip = allByTestID("arcade-start-more")[0], fade = allByTestID("arcade-start-fade")[0];
  if (strip) {
    const f = frameOf(strip), style = flat(strip.props.style);
    expect(style.position, `${label}: More below is in the layout`).toBeUndefined();
    expect(style.height, `${label}: More below has no fixed height`).toBeUndefined();
    expect(f.top).toBeGreaterThanOrEqual(s.viewBottom - 0.01);
    expect(f.bottom).toBeLessThanOrEqual(s.dockTop + 0.01);
    const words = strip.find(n => isText(n) && textOf(n) === "More below"), { size, line } = textMetrics(words);
    expect(size, `${label}: More below's words grow with the text size up to ${CHROME_MAX}x`).toBeCloseTo(START_MORE_SIZE * Math.min(viewport.fontScale, CHROME_MAX), 5);
    expect(f.bottom - f.top).toBeGreaterThanOrEqual(line);
    expect(strip.findAll(n => n.props.onPress !== undefined)).toHaveLength(0);
    // The fade over the scroll view's edge: short and light, and touches pass through it.
    expect(fade, `${label}: the fade shows with More below`).toBeDefined();
    expect(fade.props.pointerEvents).toBe("none");
    expect(num(flat(fade.props.style).height)).toBeLessThanOrEqual(START_FADE);
    for (const band of hostKids(fade)) expect(num(flat(band.props.style).opacity)).toBeLessThanOrEqual(0.6);
    // Both are pictures of the scroll, which a screen reader skips (it scrolls by itself).
    for (const hidden of [strip, fade]) {
      expect(hidden.props["aria-hidden"]).toBe(true);
      expect(hidden.props.accessibilityElementsHidden).toBe(true);
      expect(hidden.props.importantForAccessibility).toBe("no-hide-descendants");
    }
  } else expect(fade).toBeUndefined();
  for (const control of cardControls()) {
    const f = frameOf(control);
    if (f.top < s.viewBottom && f.bottom > s.viewBottom) expect(s.cue, `${label}: "${labelOf(control)}" (${f.top.toFixed(0)}–${f.bottom.toFixed(0)}) runs past the scroll view's edge at ${s.viewBottom.toFixed(0)} with no More below`).toBe(true);
  }
  for (const b of dockButtons()) {
    expect(frameOf(b).top, `${label}: "${labelOf(b)}" starts in the dock`).toBeGreaterThanOrEqual(s.dockTop);
    expect(frameOf(b).bottom, `${label}: "${labelOf(b)}" ends at ${frameOf(b).bottom.toFixed(0)} of ${s.floor}`).toBeLessThanOrEqual(s.floor + 0.01);
  }
  // Scrolled to its end, the card's last control clears the dock with room.
  expect(s.scrollEnd - s.card.bottom).toBeGreaterThanOrEqual(24);
}
/** No word of the level's name breaks; in a column, the level pill keeps to one line; How to play takes at most two. */
function expectWordsWhole(label: string) {
  const card = byTestID("arcade-start-card"), columns = flat(card.props.style).flexDirection === "row";
  const title = card.findAll(n => isText(n) && flat(n.props.style).fontSize === 28)[0];
  const { size } = textMetrics(title), widest = Math.max(...textOf(title).split(/\s+/).map(w => wordWidth(w) * size));
  expect(widest, `${label}: the name's widest word is ${widest.toFixed(0)} pt in a ${frameOf(title).width.toFixed(0)} pt line`).toBeLessThanOrEqual(frameOf(title).width);
  if (columns) {
    const pill = card.findAll(n => isText(n) && flat(n.props.style).fontSize === 13)[0], m = textMetrics(pill);
    expect(lines(textOf(pill).replace(/\u00a0/g, " "), m.size, frameOf(pill).width), `${label}: "${textOf(pill)}" keeps to one line`).toBe(1);
  }
  const howTo = dockButtons().find(b => textOf(b) === "How to play · show me");
  if (howTo) {
    const words = howTo.find(n => isText(n)), m = textMetrics(words);
    expect(lines(textOf(words), m.size, frameOf(howTo).width - 29), `${label}: How to play's lines`).toBeLessThanOrEqual(2);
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
      // "How to play · show me" is in the dock, on the left of Let's play, wholly on screen.
      expect(within(s.howTo!, byTestID("arcade-start-dock"))).toBe(true);
      expect(dockButtons().map(textOf)).toEqual(["How to play · show me", "Let’s play"]);
      expectNothingCut(s, `${card} ${width}x${height}`);
      expectWordsWhole(`${card} ${width}x${height}`);
    });

    it(`${card} at ${width} x ${height}, largest text: "How to play" is wholly on screen in the dock, and the card plainly scrolls`, async () => {
      at(width, height, LARGEST);
      db.raw = saveWith({ coached: true, players: ["Player 1", "Player 2"] });
      await openCard(card);
      const s = await layout();
      expect(within(s.howTo!, byTestID("arcade-start-dock"))).toBe(true);
      // At this size the card is taller than the window: "More below" says so between the scroll view and the dock.
      expect(s.card.bottom).toBeGreaterThan(s.viewBottom);
      expect(s.cue).toBe(true);
      expectNothingCut(s, `${card} ${width}x${height} largest`);
      expectWordsWhole(`${card} ${width}x${height} largest`);
    });
  }

  it("before the child has been shown the game, Start says \"Show me & play\" alone: no second How to play anywhere", async () => {
    at(1133, 744, 1);
    db.raw = saveWith({ coached: false });
    await openCard("free");
    const s = await layout();
    expect(s.howTo).toBeUndefined();
    expect(dockButtons().map(textOf)).toEqual(["Show me & play"]);
    expect(s.card.bottom).toBeLessThanOrEqual(s.dockTop - 8);
  });
});

describe("arcade start card on a phone held sideways", () => {
  const cases = [["crab-crossing", "free"], ["crab-crossing", "w1-1"], ["crab-crossing", "w2-2"], ["beach-ball", "free"], ["beach-ball", "w1-1"], ["beach-ball", "w2-2"]] as const;
  for (const [width, height] of phones) for (const fontScale of [1, 1.35]) for (const [game, card] of cases) for (const coached of [true, false]) {
    it(`${game} ${card} at ${width} x ${height}, text scale ${fontScale}${coached ? "" : ", not yet shown"}: ${fontScale === 1 ? "the star goals and Helper are above the dock without scrolling" : "two columns, nothing cut, no word broken"}`, async () => {
      at(width, height, fontScale);
      db.raw = saveWith({ game, coached, players: ["Player 1", "Player 2"] });
      await openCard(card, game);
      const s = await layout();
      // The words beside the choices: two columns, the goals and Helper first in the right one.
      expect(flat(byTestID("arcade-start-card").props.style).flexDirection).toBe("row");
      const choices = byTestID("arcade-start-choices");
      expect(within(goalsBox(), choices)).toBe(true);
      expect(within(helperRow(), choices)).toBe(true);
      if (fontScale === 1) {
        // In view, and every word and the switch clear of the fade when More below shows (the fade may lie over a box's
        // own padding and border).
        const clear = s.viewBottom - (s.cue ? START_FADE : 0);
        for (const [name, box] of [["the star goals", goalsBox()], ["Helper", helperRow()]] as const) {
          expect(frameOf(box).bottom, `${name} end at ${frameOf(box).bottom.toFixed(0)} of ${s.viewBottom.toFixed(0)}`).toBeLessThanOrEqual(s.viewBottom);
          for (const inner of box.findAll(n => host(n) && (isText(n) || String(n.type) === "Svg" || n.props.testID === "toggle-picture")).filter(n => frames.has(n)))
            expect(frameOf(inner).bottom, `${name}: "${labelOf(inner)}" ends at ${frameOf(inner).bottom.toFixed(0)}, the fade starts at ${clear.toFixed(0)}`).toBeLessThanOrEqual(clear);
        }
        expect(frameOf(goalsBox()).top).toBeGreaterThanOrEqual(s.viewTop);
      }
      expectNothingCut(s, `${game} ${card} ${width}x${height} ${fontScale}`);
      expectWordsWhole(`${game} ${card} ${width}x${height} ${fontScale}`);
      // How to play once the child has been shown, then Start, are in the dock on screen.
      expect(dockButtons().map(textOf)).toEqual(coached ? ["How to play · show me", "Let’s play"] : ["Show me & play"]);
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
    expect(s.cue).toBe(true);
    expectNothingCut(s, "w1-1 844x390 largest");
  });

  it("Free Play's name field at 844 x 390 with the phone's 21 pt home bar: in view, or below More below and reachable", async () => {
    at(844, 390, 1);
    db.raw = saveWith({ coached: true, players: ["Player 1", "Player 2"] });
    await openCard("free");
    const s = await layout();
    expect(safe.bottom).toBe(21);
    const field = byTestID("arcade-start-card").find(n => String(n.type) === "TextInput"), f = frameOf(field);
    if (f.bottom > s.viewBottom) expect(s.cue).toBe(true);
    else expect(f.bottom).toBeLessThanOrEqual(s.viewBottom - (s.cue ? START_FADE : 0));
    expectNothingCut(s, "free 844x390");
  });
});

describe("the start card's first view ends on whole lines, at every size (hub/card-entrance)", () => {
  afterEach(() => { mountOnly = false; changedOnly = false; });
  const area = () => root!.root.find(n => host(n) && hostKids(n).includes(byTestID("arcade-start-card")));
  const own = ["arcade-start-card", "arcade-start-about", "arcade-start-choices"];
  /** The card's pieces as laid out: each line of a text that reports its lines, and every other view that reports its
   * layout. In two columns on a phone held sideways the star goals (or Free Play's line) and the Helper row are kept. */
  function laidOutPieces(): StartPiece[] {
    const columns = !!allByTestID("arcade-start-choices")[0] && viewport.height <= 500, goals = goalsBox(), helper = helperRow();
    const box = (n: ReactTestInstance) => n === helper || n === goals;
    return byTestID("arcade-start-card").findAll(k => host(k) && frames.has(k) && !own.includes(k.props.testID) && (k.props.onTextLayout || k.props.onLayout)).flatMap(n =>
      box(n) ? columns ? [{ top: frameOf(n).top, bottom: frameOf(n).bottom, keep: true }] : []
        : isText(n) ? n.props.onTextLayout ? textLines(n) : [] : [{ top: frameOf(n).top, bottom: frameOf(n).bottom, ...padded(n) && { give: startPieceGive(frameOf(n).bottom - frameOf(n).top, insetOf(n)) } }]);
  }
  /** The padded boxes that may give a little at the edge: a field, a row of chips, How to play, a dare's row. */
  const padded = (n: ReactTestInstance) => {
    const style = flat(n.props.style);
    return String(n.type) === "TextInput" || /^dare-\d+$/.test(String(n.props.testID ?? ""))
      || style.flexDirection === "row" && (style.flexWrap === "wrap" || style.justifyContent === "center")
      || n.findAll(k => String(k.type) === "Pressable" && textOf(k) === "How to play · show me").length > 0;
  };
  /** How far above a padded box's bottom its words end, from its drawn styles: its own bottom padding and border, or,
   * for a box with none (a row of chips, How to play's wrapper), the least of its children's. */
  const insetOf = (n: ReactTestInstance): number => {
    const style = flat(n.props.style), own = pad(style, "Bottom") + border(style, "Bottom");
    if (own > 0) return own;
    const kids = hostKids(n);
    return kids.length ? Math.min(...kids.map(insetOf)) : 0;
  };
  /** Where the scroll view's edge falls with "More below" at its own size. */
  const naturalEdge = (s: Screen) => { const strip = allByTestID("arcade-start-more")[0]; return strip ? s.dockTop - measure(hostKids(strip)[0], 500) - 4 : s.viewBottom; };
  /** The first view: drawn as much shorter as `startFirstView` gives for the pieces as laid out; and then no line of the
   * card, nor a piece of it (its pill, a star goal, Helper's switch, a dare's row, a row of the family setup, Free Play's
   * name field and chips, How to play), is cut by the scroll view's edge, so "More below" sits under a whole line. Only in two columns on a
   * phone held sideways may the natural edge stay, cutting a piece, where the star goals or Helper would not be whole
   * above any shorter edge. */
  function expectFirstView(s: Screen, label: string) {
    const pieces = laidOutPieces(), natural = naturalEdge(s), expected = s.cue ? startFirstView(natural, pieces) : 0;
    if (process.env.DEBUG_EDGE) (globalThis as unknown as { process: { getBuiltinModule: (m: string) => { appendFileSync: (f: string, t: string) => void } } }).process.getBuiltinModule("node:fs").appendFileSync(process.env.DEBUG_EDGE, `${label}: view ${s.viewTop.toFixed(1)}-${s.viewBottom.toFixed(1)} natural ${natural.toFixed(1)} snap ${snap()}\n   ${pieces.map(p => `${p.top.toFixed(1)}-${p.bottom.toFixed(1)}${p.keep ? " keep" : ""}`).join(" ")}\n`);
    expect(snap(), `${label}: drawn shorter by startFirstView's answer`).toBeCloseTo(expected, 5);
    // A line is cut past the slack; a tall box only past its give (`startPieceGive`).
    const edge = s.viewBottom, cut = (top: number, bottom: number, give = START_CUT_SLACK) => top < edge - START_CUT_SLACK && bottom > edge + give;
    const cuts = pieces.filter(p => cut(p.top, p.bottom, p.give));
    if (s.cue && expected === 0 && cuts.length) {
      // The fallback: two columns on a phone held sideways, where the columns share no boundary above the natural edge, or
      // the one they share would leave a kept piece cut.
      // Without the kept boxes (each piece keeping its give), is there a shorter edge that cuts nothing? Then a kept box
      // must be what stops it: whole at the natural edge, it would be cut there; cut at the natural edge, its top would
      // go below it.
      const free = startFirstView(natural, pieces.filter(p => !p.keep));
      expect(allByTestID("arcade-start-choices").length && viewport.height <= 500, `${label}: a cut at ${edge.toFixed(0)} in one column`).toBeTruthy();
      const shorter = natural - free, pushed = (p: StartPiece) => {
        const whole = p.bottom <= natural + START_CUT_SLACK, seen = p.top < natural - START_CUT_SLACK;
        return whole ? p.bottom > shorter + START_CUT_SLACK : seen && p.top >= shorter - START_CUT_SLACK;
      };
      expect(free === 0 || pieces.some(p => p.keep && pushed(p)), `${label}: the natural edge stays only where the columns share no boundary, or for a kept box`).toBe(true);
    } else {
      for (const n of byTestID("arcade-start-card").findAll(k => host(k) && frames.has(k))) {
        if (isText(n)) {
          for (const l of textLines(n)) expect(cut(l.top, l.bottom), `${label}: a line of "${textOf(n).slice(0, 40)}" (${l.top.toFixed(0)}–${l.bottom.toFixed(0)}) is cut by the edge at ${edge.toFixed(0)}`).toBe(false);
        } else if (["Switch", "TextInput"].includes(String(n.type)) || n.props.onLayout && !own.includes(n.props.testID) && n !== goalsBox() && n !== helperRow()) {
          const f = frameOf(n);
          expect(cut(f.top, f.bottom, padded(n) ? startPieceGive(f.bottom - f.top, insetOf(n)) : START_CUT_SLACK), `${label}: "${labelOf(n).slice(0, 40)}" (${f.top.toFixed(0)}–${f.bottom.toFixed(0)}) is cut by the edge at ${edge.toFixed(0)}`).toBe(false);
        }
      }
    }
    const strip = allByTestID("arcade-start-more")[0];
    if (strip) expect(frameOf(strip).top).toBeCloseTo(s.viewBottom, 5);
    expectNothingCut(s, label);
  }
  const expectWholeEdge = (s: Screen, label: string) => { expectFirstView(s, label); expect(laidOutPieces().filter(p => !p.keep && p.top < s.viewBottom - START_CUT_SLACK && p.bottom > s.viewBottom + (p.give ?? START_CUT_SLACK)), `${label}: pieces cut`).toEqual([]); };
  /** The level pill and the whole name are in the first view. */
  function expectPillAndName(s: Screen, label: string) {
    const pill = frameOf(startPill()), name = frameOf(nameOf());
    expect(pill.top, `${label}: the pill starts in view`).toBeGreaterThanOrEqual(s.viewTop);
    expect(pill.bottom, `${label}: the pill is whole`).toBeLessThanOrEqual(s.viewBottom + START_CUT_SLACK);
    expect(name.bottom, `${label}: the name ends at ${name.bottom.toFixed(0)}, the view at ${s.viewBottom.toFixed(0)}`).toBeLessThanOrEqual(s.viewBottom + START_CUT_SLACK);
  }
  /** How much shorter the scroll view is drawn at the card's top (0: its natural height). */
  const snap = () => Math.max(0, room() - 3);

  // The start card is the shared screen's: the same for every game (Fruit Splash's own stills are in the PR's evidence).
  // At 568 x 320 the view is too short for the name at the largest text: there the pill shows whole, and the edge is above
  // the name's first line.
  for (const [width, height, name] of [[844, 390, true], [667, 375, true], [932, 430, true], [568, 320, false]] as const) for (const game of ["crab-crossing", "beach-ball"] as const) for (const card of ["w1-1", "free"] as const) {
    it(`${game} ${card} at ${width} x ${height}, largest text: one column with no picture above it, the pill${name ? " and the whole name" : ""}, no line cut`, async () => {
      at(width, height, LARGEST, width < 800 ? noInsets : undefined);
      db.raw = saveWith({ game, coached: true });
      await openCard(card, game);
      const s = await layout(), label = `${game} ${card} ${width}x${height}`;
      expect(flat(byTestID("arcade-start-card").props.style).flexDirection).toBeUndefined();
      expect(hostKids(area())[0], `${label}: nothing above the card`).toBe(byTestID("arcade-start-card"));
      expect(s.cue, `${label}: More below shows`).toBe(true);
      if (name) expectPillAndName(s, label);
      else expect(frameOf(startPill()).bottom).toBeLessThanOrEqual(s.viewBottom + START_CUT_SLACK);
      expectWholeEdge(s, label);
    });
  }

  for (const [width, height] of [[844, 390], [667, 375]] as const) for (const game of ["crab-crossing", "beach-ball"] as const) for (const card of ["w1-1", "free"] as const) {
    it(`${game} ${card} at ${width} x ${height}, default text: two columns and the picture, whole lines in both columns, and the star goals and Helper still in view`, async () => {
      at(width, height, 1, width < 800 ? noInsets : undefined);
      db.raw = saveWith({ game, coached: true });
      await openCard(card, game);
      const s = await layout(), label = `${game} ${card} ${width}x${height}`;
      expect(flat(byTestID("arcade-start-card").props.style).flexDirection).toBe("row");
      expectFirstView(s, label);
      // The star goals' box and the Helper row are never pushed below the fold: they start in view, and end there where
      // they did.
      const kept = laidOutPieces().filter(k => k.keep);
      expect(kept).toHaveLength(2);
      for (const p of kept) {
        expect(p.top, `${label}: a kept box starts in view`).toBeLessThan(s.viewBottom);
        if (p.bottom <= naturalEdge(s) + START_CUT_SLACK) expect(p.bottom, `${label}: a kept box stays whole`).toBeLessThanOrEqual(s.viewBottom + START_CUT_SLACK);
      }
    });
  }

  for (const [width, height] of [[1133, 744], [1194, 834]] as const) for (const card of ["w1-1", "free"] as const) {
    it(`an iPad held sideways, ${card} at ${width} x ${height}: at the largest text the first view ends on a whole line; at default text it fits and nothing changes`, async () => {
      at(width, height, LARGEST);
      db.raw = saveWith({ coached: true });
      await openCard(card);
      let s = await layout();
      expect(s.cue).toBe(true);
      expectWholeEdge(s, `${card} ${width}x${height} largest`);
      await turn(width, height, 1);
      s = await layout();
      expect(s.cue, `${card} ${width}x${height} default: the card fits`).toBe(false);
      expect(snap()).toBe(0);
    });
  }

  it("upright (390 x 844) at the largest text: the picture stays above the card, and the first view ends on a whole line", async () => {
    at(390, 844, LARGEST);
    db.raw = saveWith({ coached: true });
    await openCard("w1-1");
    const s = await layout();
    expect(hostKids(area())[0]).not.toBe(byTestID("arcade-start-card"));
    expect(s.cue).toBe(true);
    expectWholeEdge(s, "w1-1 390x844 largest");
  });

  it("upright where the card fits (an iPad, 744 x 1133, default text): no More below, nothing drawn shorter", async () => {
    at(744, 1133, 1);
    db.raw = saveWith({ coached: true });
    await openCard("w1-1");
    const s = await layout();
    expect(s.cue).toBe(false);
    expect(snap()).toBe(0);
  });

  it("a narrow short window (540 x 360) is short too: one column, no picture above the card, and whole lines", async () => {
    at(540, 360, 1, noInsets);
    db.raw = saveWith({ coached: true });
    await openCard("w1-1");
    const s = await layout();
    expect(flat(byTestID("arcade-start-card").props.style).flexDirection).toBeUndefined();
    expect(hostKids(area())[0]).toBe(byTestID("arcade-start-card"));
    expectPillAndName(s, "w1-1 540x360");
    expectWholeEdge(s, "w1-1 540x360");
  });

  it("turned from upright to sideways with the card open, where views report only from their mount (the web): the first view is measured again and ends on a whole line", async () => {
    mountOnly = true;
    at(430, 932, LARGEST);
    db.raw = saveWith({ coached: true });
    await openCard("w1-1");
    await layout();
    await turn(932, 430, LARGEST);
    const s = await layout();
    expect(s.cue).toBe(true);
    expect(snap(), "the first view is drawn shorter, to a whole line").toBeGreaterThan(0);
    expectPillAndName(s, "turned to 932x430");
    expectWholeEdge(s, "turned to 932x430");
  });

  it("the card closed and another opened in a start area of the same size, which reports nothing new (a device): the first view is measured again", async () => {
    changedOnly = true; unreported = 0;
    at(932, 430, LARGEST);
    db.raw = saveWith({ coached: true });
    await openCard("w1-1");
    await layout();
    expect(snap()).toBeGreaterThan(0);
    await press(root!.root.findAll(n => n.props.accessibilityLabel === "Map" && typeof n.props.onPress === "function")[0]);
    expect(allByTestID("arcade-start-card")).toHaveLength(0);
    await openLevel("free");
    const held = unreported, s = await layout();
    expect(unreported, "unchanged layouts went unreported (the start area's among them)").toBeGreaterThan(held);
    expect(snap(), "the free card is drawn shorter too").toBeGreaterThan(0);
    expectPillAndName(s, "free after w1-1");
    expectWholeEdge(s, "free after w1-1");
  });

  it("once the card settles, the same reports again draw nothing new: measures that differ only by rounding (a row reported by its layout and by a measure) give the same first view", async () => {
    at(844, 390, 1.35);
    db.raw = saveWith({ coached: true });
    await openCard("w1-1");
    await layout();
    expect(snap()).toBeGreaterThan(0);
    const before = commits;
    await layoutPass();
    await layoutPass();
    expect(commits - before, "commits after the card settled").toBe(0);
  });

  it("a name on two lines whose second line the natural edge cuts: the edge goes to that line's top, so the pill and the first line show whole", async () => {
    at(568, 400, LARGEST, noInsets);
    db.raw = saveWith({ coached: true });
    await openCard("free");
    const s = await layout(), name = nameOf(), [first, second] = textLines(name);
    expect(textLines(name).length).toBeGreaterThan(1);
    expect(second.top < naturalEdge(s) && second.bottom > naturalEdge(s), `the natural edge (${naturalEdge(s).toFixed(0)}) cuts the name's second line (${second.top.toFixed(0)}–${second.bottom.toFixed(0)})`).toBe(true);
    expect(s.viewBottom - second.top).toBeGreaterThanOrEqual(-0.01);
    expect(s.viewBottom - second.top).toBeLessThanOrEqual(0.25);
    expect(first.bottom).toBeLessThanOrEqual(s.viewBottom + START_CUT_SLACK);
    expectWholeEdge(s, "free 568x400");
  });

  for (const [game, card, what] of [["crab-crossing", "w2-2", "a dare"], ["beach-ball", "w1-1", "a long Helper line and the family setup"], ["crab-crossing", "free", "Free Play's name"]] as const) {
    it(`${game} ${card} at 844 x 390, text scale 1.5, with ${what}: the pill and the whole name, no line or piece cut`, async () => {
      at(844, 390, 1.5);
      db.raw = saveWith({ game, coached: true, players: ["Player 1", "Player 2"] });
      await openCard(card, game);
      const s = await layout(), label = `${game} ${card} 844x390 1.5`;
      if (card === "w2-2") expect(allByTestID("arcade-dares")).toHaveLength(1);
      expect(s.cue).toBe(true);
      expectPillAndName(s, label);
      expectWholeEdge(s, label);
    });
  }

  // 932 x 430 at the largest text: the natural edge cuts the goal's first line, so the first view is drawn shorter.
  it("scrolled while drawn shorter: the scroll view takes its natural height at once, and is drawn shorter again back at the top", async () => {
    at(932, 430, LARGEST);
    db.raw = saveWith({ coached: true });
    await openCard("w1-1");
    await layout();
    const held = snap();
    expect(held).toBeGreaterThan(0);
    await scrollCardTo(1);
    expect(snap(), "one point down, the snap is let go").toBe(0);
    let s = await layout();
    expect(s.cue).toBe(true);
    await scrollCardTo(0);
    expect(snap()).toBe(held);
    s = await layout();
    expectWholeEdge(s, "back at the top");
  });

  it("an onLayout out of phase (the scroll view's size from before the snap, reported late) never moves the first view", async () => {
    at(932, 430, LARGEST);
    db.raw = saveWith({ coached: true });
    await openCard("w1-1");
    const s = await layout(), held = snap(), screenW = viewport.width - safe.left - safe.right;
    expect(held).toBeGreaterThan(0);
    // The scroll view reports its natural height late, then its drawn height, then the natural one again; and the start
    // area reports its own (unchanged) height after them.
    for (const tall of [s.viewBottom - s.viewTop + held, s.viewBottom - s.viewTop, s.viewBottom - s.viewTop + held]) {
      await act(async () => { mapLayout?.({ nativeEvent: { layout: { x: 0, y: 0, width: screenW, height: tall } } }); });
      expect(snap(), `after a report of ${tall.toFixed(0)}`).toBe(held);
    }
    await act(async () => { byTestID("arcade-start-area").props.onLayout({ nativeEvent: { layout: { x: 0, y: s.viewTop, width: screenW, height: s.dockTop - s.viewTop } } }); });
    expect(snap()).toBe(held);
    expectWholeEdge(await layout(), "after the late reports");
    expect(snap()).toBe(held);
  });

  // Review 2: on native a view's children lay out before it, so the pieces are measured before the card's area reports its
  // place in the content; and the area moves when the save banner comes or goes, or when the top padding changes on a
  // turn, with no piece reporting anything new. The pieces are read where the area is now.
  it("on native the pieces report before the card's area gives its place, and the save banner comes and goes, reporting only what changed: the first view is read where the card is", async () => {
    childrenFirst = true; changedOnly = true;
    at(932, 430, LARGEST);
    db.raw = saveWith({ coached: true });
    await openCard("w1-1");
    let s = await layout();
    expect(snap()).toBeGreaterThan(0);
    expectWholeEdge(s, "children first");
    const top = frameOf(byTestID("arcade-start-card")).top;
    banner.shown = true;
    await act(async () => { root!.update(tree()); });
    s = await layout();
    expect(allByTestID("save-status")).toHaveLength(1);
    expect(frameOf(byTestID("arcade-start-card")).top, "the card moved down").toBeGreaterThan(top + 50);
    expectWholeEdge(s, "with the save banner");
    banner.shown = false;
    await act(async () => { root!.update(tree()); });
    s = await layout();
    expectWholeEdge(s, "the banner gone");
    // Upright and back: the content's top padding is 10 upright and 4 in two columns held sideways.
    await turn(430, 932, LARGEST);
    await layout();
    await turn(932, 430, LARGEST);
    s = await layout();
    expect(snap()).toBeGreaterThan(0);
    expectWholeEdge(s, "turned back sideways");
  });

  // Review 2: the pieces' places answer apart from the area's size, and may be the last measure of a sweep; the first view
  // is read again when they come, not only when the next sweep's area answers.
  it("when the pieces' places answer after the area's and the strip's sizes, the first view is read from them: opened, reopened from the Map and turned", async () => {
    sizesFirst = true; changedOnly = true;
    at(932, 430, LARGEST);
    db.raw = saveWith({ coached: true });
    await openCard("w1-1");
    let s = await layout();
    expect(snap(), "w1-1 is drawn shorter").toBeGreaterThan(0);
    expectWholeEdge(s, "w1-1, places last");
    await press(root!.root.findAll(n => n.props.accessibilityLabel === "Map" && typeof n.props.onPress === "function")[0]);
    await openLevel("free");
    s = await layout();
    expect(snap(), "the free card is drawn shorter").toBeGreaterThan(0);
    expectWholeEdge(s, "free after w1-1, places last");
    await turn(430, 932, LARGEST);
    await layout();
    await turn(932, 430, LARGEST);
    s = await layout();
    expect(snap(), "turned back").toBeGreaterThan(0);
    expectWholeEdge(s, "turned back, places last");
  });

  it("the pieces' reports of one draw make one sweep, and nothing is read while the card is scrolled or a sheet is over it", async () => {
    at(932, 430, LARGEST);
    db.raw = saveWith({ coached: true });
    await openCard("w1-1");
    await layout();
    const held = snap(), reporting = byTestID("arcade-start-card").findAll(k => host(k) && (k.props.onLayout || k.props.onTextLayout)).length;
    expect(held).toBeGreaterThan(0);
    // Every piece reports again: one sweep measures each piece once, and the area and the strip's row.
    measures = 0;
    await layoutPass();
    expect(measures, `measures for ${reporting} reporting views`).toBeGreaterThan(0);
    expect(measures, `measures for ${reporting} reporting views`).toBeLessThanOrEqual(2 * (reporting + 2));
    // Scrolled, nothing is read (the first view is only at the card's top); back at the top, it is measured again.
    await scrollCardTo(40);
    measures = 0;
    await layoutPass();
    expect(measures, "measures while scrolled").toBe(0);
    await scrollCardTo(0);
    let s = await layout();
    expect(measures, "measured again at the top").toBeGreaterThan(0);
    expect(snap()).toBe(held);
    expectWholeEdge(s, "back at the top");
    // Under a sheet (Show me), nothing is read.
    await press(buttonNamed("How to play · show me"));
    expect(root!.root.findAll(n => n.props.visible === true && typeof n.props.title === "string").length, "a sheet is open").toBeGreaterThan(0);
    measures = 0;
    await layoutPass();
    expect(measures, "measures under the sheet").toBe(0);
    s = await layout();
    expect(snap()).toBe(held);
  });

  it("where the edge falls: the largest edge at or above the natural one that cuts no piece, never past the first piece, never pushing a kept piece out", () => {
    const at4 = (...spans: [number, number][]) => spans.map(([top, bottom]) => ({ top, bottom }));
    const pieces = at4([24, 69], [83, 149], [163, 213], [227, 400]);
    expect(startFirstView(206, pieces)).toBe(206 - 163);
    expect(startFirstView(240, pieces)).toBe(240 - 227);
    // In quarter points, rounded down: the edge is at most a quarter point below the piece's top.
    expect(startFirstView(206.1, pieces)).toBe(43);
    expect(startFirstView(206.3, pieces)).toBe(43.25);
    expect(startFirstView(206 + 1e-12, pieces)).toBe(43);
    expect(startFirstView(206 - 1e-12, pieces)).toBe(43);
    expect(startFirstView(160, pieces)).toBe(0);
    expect(startFirstView(150, pieces)).toBe(0);
    expect(startFirstView(140, pieces)).toBe(140 - 83);
    expect(startFirstView(50, pieces)).toBe(0);
    expect(startFirstView(500, pieces)).toBe(0);
    expect(startFirstView(206, at4([24, 69], [83, 83]))).toBe(0);
    expect(startFirstView(0, pieces)).toBe(0);
    // Two columns side by side: the edge moves up until it cuts neither column.
    const columns = at4([10, 40], [50, 80], [90, 120], [12, 45], [48, 85], [95, 130]);
    expect(startFirstView(115, columns)).toBe(115 - 90);
    expect(startFirstView(100, columns)).toBe(100 - 90);
    expect(startFirstView(70, columns)).toBe(70 - 48);
    // The two columns' lines never quite line up (Fruit Splash W1-1 at 667 x 375 in the browser: the goal's lines start at
    // 235, 260 and 285, Helper's detail lines at 232, 250, 268 and end at 286): a point inside a line's box hides none of
    // its letters, so they share the boundary at 285 instead of cascading up to Helper's label.
    const fruit = at4([209, 232], [235, 260], [260, 285], [285, 310], [232, 250], [250, 268], [268, 286]);
    expect(startFirstView(294, fruit)).toBe(294 - 285);
    expect(START_CUT_SLACK).toBeLessThanOrEqual(2);
    // A padded box (Free Play's name field beside the goal's lines, 667 x 375) may lose its own bottom padding and border
    // under the edge, less a margin, never more than a quarter of itself: never its words. Its top never: a box whose top
    // is under the edge is cut.
    expect(startPieceGive(80, 16)).toBe(16 - START_GIVE_MARGIN);
    expect(startPieceGive(53, 16)).toBe(53 / 4);
    expect(startPieceGive(8, 16)).toBe(2);
    expect(startPieceGive(4, 16)).toBe(START_CUT_SLACK);
    const field = [...at4([188, 213], [213, 238], [238, 263], [263, 288], [216, 241])], box = (top: number, bottom: number) => ({ top, bottom, give: startPieceGive(bottom - top, 16) });
    expect(startFirstView(290, [...field, box(251, 302)])).toBe(0);
    expect(startFirstView(290, [...field, box(251, 304)])).toBe(290 - 213);
    expect(startFirstView(290, [...field, box(284, 330)])).toBe(290 - 263);
    // A kept box (the star goals', Helper's) is no piece: the edge may cut it below its last whole line. Whole in the
    // natural view, it stays whole; cut there, its top stays in view; where that can't be, no snap.
    expect(startFirstView(115, [...at4([10, 40], [90, 120]), { top: 60, bottom: 100, keep: true }])).toBe(0);
    expect(startFirstView(115, [...at4([10, 40], [90, 120]), { top: 60, bottom: 88, keep: true }])).toBe(115 - 90);
    expect(startFirstView(115, [...at4([10, 40], [90, 120]), { top: 80, bottom: 130, keep: true }])).toBe(115 - 90);
    expect(startFirstView(115, [...at4([10, 40], [90, 120]), { top: 100, bottom: 130, keep: true }])).toBe(0);
    expect(startFirstView(115, [...at4([10, 40], [90, 120]), { top: 118, bottom: 130, keep: true }])).toBe(115 - 90);
    expect(startFirstView(115, [{ top: 60, bottom: 100, keep: true }])).toBe(0);
  });

  it("each padded box gives its own bottom padding and border, less a margin, read from the styles it is drawn with (hub/card-entrance)", () => {
    // A field: 15 pt of padding and a 1 pt border; a chip (a quiet button): 12 pt and its 2 pt bottom border; How to
    // play (a compact quiet button): 9 pt and 2 pt; a dare's row: 14 pt and its 1 pt border (2 when on).
    expect([INPUT_PADDING, INPUT_BORDER, BUTTON_PADDING_V, BUTTON_COMPACT_PADDING_V, QUIET_BORDER_BOTTOM, DARE_ROW_PADDING, DARE_ROW_BORDER]).toEqual([15, 1, 12, 9, 2, 14, 1]);
    expect(flat(styles.input)).toMatchObject({ padding: INPUT_PADDING, borderWidth: INPUT_BORDER });
    expect(flat(styles.button)).toMatchObject({ paddingVertical: BUTTON_PADDING_V });
    expect(flat(styles.quiet)).toMatchObject({ borderBottomWidth: QUIET_BORDER_BOTTOM });
    const insets: Record<string, number> = { "name-field": 16, "family-name-0": 16, "family-name-1": 16, "name-chips": 14, "family-mode": 14, "family-strength": 14, "family-partners": 14, howto: 11, "dare-0": 15, "dare-2": 15 };
    for (const [id, inset] of Object.entries(insets)) expect(startPieceInset(id), id).toBe(inset);
    for (const id of ["pill", "title", "goals-0", "helper-switch", "helper-row", "name-label", "family-seats"]) expect(startPieceInset(id), id).toBeUndefined();
    // What each may lose: input 14, a chip row 12, How to play 9, a dare's row 13, each at most a quarter of the box.
    expect(startPieceGive(60, startPieceInset("name-field")!)).toBe(14);
    expect(startPieceGive(53, startPieceInset("name-field")!)).toBe(53 / 4);
    expect(startPieceGive(60, startPieceInset("name-chips")!)).toBe(12);
    expect(startPieceGive(47, startPieceInset("name-chips")!)).toBe(47 / 4);
    expect(startPieceGive(46, startPieceInset("howto")!)).toBe(9);
    expect(startPieceGive(70, startPieceInset("dare-1")!)).toBe(13);
    // Fruit Splash's Free Play at 667 x 375 in the browser (r1/start/r1-667x375-free.png): at the natural edge, 294, the
    // name field (251–304) loses 10 pt of its 16 pt of padding and border and its word is whole, so the first view stays
    // natural, with the goal's four lines, the name's label and the field in it.
    const fruitFree: StartPiece[] = [
      ...([[78, 106], [109, 142], [142, 175], [187, 212], [212, 237], [237, 262], [262, 287], [89, 114], [150, 173], [173, 191], [156.5, 184.5], [216, 241]] as const).map(([top, bottom]) => ({ top, bottom })),
      { top: 251, bottom: 304, give: startPieceGive(53, startPieceInset("name-field")!) },
      { top: 80, bottom: 122, keep: true }, { top: 135, bottom: 206, keep: true },
    ];
    expect(startFirstView(294, fruitFree)).toBe(0);
  });

  it("only a padded box gives at the edge, only a phone's two columns keep the goals and Helper, and pieces are read where the area is (hub/card-entrance)", () => {
    // Each piece measures against the card's area; a measure reports [top, height] in it, later.
    const pieces = new StartPieces(), at: Record<string, [number, number]> = {
      "name-field": [251, 53], "name-chips": [320, 47], howto: [380, 46], "dare-2": [440, 60], "family-mode": [510, 47], "family-name-1": [570, 53],
      pill: [10, 44], "goals-0": [70, 44], "helper-switch": [130, 28], goals: [70, 100], "helper-row": [180, 60],
    };
    const later: (() => void)[] = [];
    pieces.setArea({});
    for (const [id, [top, height]] of Object.entries(at)) pieces.props(id).ref({ measureLayout: (_area: unknown, done: (x: number, y: number, w: number, h: number) => void) => { later.push(() => done(0, top, 100, height)); } });
    let done = 0;
    pieces.measureNative(() => { done++; });
    expect(done).toBe(0);
    for (const answer of later.splice(0)) answer();
    expect(done).toBe(1);
    const sideways = pieces.intervals(true, 0), upright = pieces.intervals(false, 0);
    const giveOf = (list: StartPiece[], top: number) => list.find(p => p.top === top && !p.keep)?.give;
    for (const id of ["name-field", "name-chips", "howto", "dare-2", "family-mode", "family-name-1"]) expect(giveOf(upright, at[id][0]), id).toBe(startPieceGive(at[id][1], startPieceInset(id)!));
    for (const id of ["pill", "goals-0", "helper-switch"]) expect(giveOf(upright, at[id][0]), id).toBeUndefined();
    expect(upright.some(p => p.keep)).toBe(false);
    expect(upright).toHaveLength(9);
    expect(sideways.filter(p => p.keep).map(p => [p.top, p.bottom])).toEqual([[70, 170], [180, 240]]);
    // Read with the area 72 pt down the content (a save banner above it), every piece is 72 pt down.
    expect(pieces.intervals(false, 72).map(p => p.top)).toEqual(upright.map(p => p.top + 72));
    // A piece the area isn't an ancestor of fails, and is no piece.
    pieces.props("stray").ref({ measureLayout: (_area: unknown, _done: unknown, fail: () => void) => { later.push(fail); } });
    pieces.measureNative(() => { done++; });
    for (const answer of later.splice(0)) answer();
    expect(done).toBe(2);
    expect(pieces.intervals(false, 0)).toHaveLength(9);
  });

  it("a card that is measured again keeps a text's lines while the text is drawn: only its place is forgotten (hub/card-entrance)", () => {
    const pieces = new StartPieces(), title = pieces.textProps("title");
    const node = { measureLayout: (_area: unknown, done: (x: number, y: number, w: number, h: number) => void) => done(0, 40, 200, 66) };
    pieces.setArea({});
    title.ref(node);
    title.onTextLayout({ nativeEvent: { lines: [{ x: 0, y: 0, width: 200, height: 33, text: "", ascender: 0, descender: 0, capHeight: 0, xHeight: 0 }, { x: 0, y: 33, width: 200, height: 33, text: "", ascender: 0, descender: 0, capHeight: 0, xHeight: 0 }] } } as never);
    pieces.measureNative(() => {});
    expect(pieces.intervals(false, 0)).toEqual([{ top: 40, bottom: 73 }, { top: 73, bottom: 106 }]);
    // Two columns become one at the largest text: the title's lines don't change, so it reports none; it is measured again.
    pieces.reset();
    expect(pieces.intervals(false, 0)).toEqual([]);
    pieces.measureNative(() => {});
    expect(pieces.intervals(false, 0)).toEqual([{ top: 40, bottom: 73 }, { top: 73, bottom: 106 }]);
    // Gone, its lines go with it.
    title.ref(null);
    title.ref(node);
    pieces.measureNative(() => {});
    expect(pieces.intervals(false, 0)).toEqual([{ top: 40, bottom: 106 }]);
  });
});

describe("arcade start card in small and in-between windows held sideways", () => {
  const sizes = [[560, 400], [667, 375], [700, 400], [700, 520], [1024, 600]] as const;
  for (const [width, height] of sizes) for (const fontScale of [1, 1.35, LARGEST]) for (const card of ["free", "w1-1", "w2-2"] as const) {
    it(`${card} at ${width} x ${height}, text scale ${fontScale}`, async () => {
      at(width, height, fontScale, noInsets);
      db.raw = saveWith({ coached: true, players: ["Player 1", "Player 2"] });
      await openCard(card);
      const s = await layout();
      expectNothingCut(s, `${card} ${width}x${height} ${fontScale}`);
      expectWordsWhole(`${card} ${width}x${height} ${fontScale}`);
      expect(dockButtons().map(textOf)).toEqual(["How to play · show me", "Let’s play"]);
    });
  }

  it("two columns need a words column of 200 pt inside the safe area: 560 x 400 keeps one, 667 x 375 has two", async () => {
    at(560, 400, 1, noInsets);
    db.raw = saveWith({ coached: true });
    await openCard("w1-1");
    expect(flat(byTestID("arcade-start-card").props.style).flexDirection).toBeUndefined();
    await act(async () => { root!.unmount(); });
    at(667, 375, 1, noInsets);
    await openCard("w1-1");
    expect(flat(byTestID("arcade-start-card").props.style).flexDirection).toBe("row");
  });
});

describe("More below", () => {
  it("is measured from the level map on: the scroll view reports its size before any card opens", async () => {
    at(844, 390, LARGEST);
    db.raw = saveWith({ coached: true });
    await openScreen();
    expect(typeof mapScroll().props.onLayout).toBe("function");
  });

  it("goes once the card's end is scrolled into view, stays gone as the scroll view grows, and comes back at the top", async () => {
    at(844, 390, LARGEST);
    db.raw = saveWith({ coached: true });
    await openCard("w1-1");
    let s = await layout();
    expect(s.cue).toBe(true);
    // Scrolled to the end of the content (the scroll view with the strip shown).
    const end = s.scrollEnd - s.viewBottom;
    await act(async () => { cardScroll().props.onScroll({ nativeEvent: { contentOffset: { x: 0, y: end } } }); });
    expect(allByTestID("arcade-start-more")).toHaveLength(0);
    // The strip went, so the scroll view is taller, and the farthest it can scroll is shorter: it reports the clamped offset.
    for (let i = 0; i < 3; i++) {
      s = await layoutPass().then(p => ({ ...p, passes: 1 }));
      await act(async () => { cardScroll().props.onScroll({ nativeEvent: { contentOffset: { x: 0, y: Math.min(end, s.scrollEnd - s.viewBottom) } } }); });
      expect(allByTestID("arcade-start-more"), `layout ${i + 1} after the end`).toHaveLength(0);
    }
    await act(async () => { cardScroll().props.onScroll({ nativeEvent: { contentOffset: { x: 0, y: 0 } } }); });
    expect(allByTestID("arcade-start-more")).toHaveLength(1);
    for (let i = 0; i < 3; i++) { await layoutPass(); expect(allByTestID("arcade-start-more"), `layout ${i + 1} at the top`).toHaveLength(1); }
  });

  it("shows on an overflowing card opened after the level map was scrolled", async () => {
    at(844, 390, LARGEST);
    db.raw = saveWith({ coached: true });
    await openScreen();
    await act(async () => { mapScroll().props.onScroll({ nativeEvent: { contentOffset: { x: 0, y: 900 } } }); });
    await openLevel("w1-1");
    const s = await layout();
    expect(s.card.bottom).toBeGreaterThan(s.viewBottom);
    expect(s.cue).toBe(true);
  });

  it("shows on an overflowing card opened after a round was played", async () => {
    at(844, 390, LARGEST);
    db.raw = saveWith({ coached: true });
    await openCard("w1-1");
    let s = await layout();
    // Scrolled to the card's end, then played and left.
    await act(async () => { cardScroll().props.onScroll({ nativeEvent: { contentOffset: { x: 0, y: s.scrollEnd - s.viewBottom } } }); });
    await press(buttonNamed("Let’s play"));
    expect(root!.root.findAll(n => String(n.type) === "mock-board")).toHaveLength(1);
    await press(root!.root.findAll(n => String(n.type) === "Pressable" && n.props.accessibilityLabel === "Map")[0]);
    await press(buttonNamed("Leave round · back to map"));
    // The scroll view is a new one, on the map again.
    catchMapLayout();
    await openLevel("w1-1");
    s = await layout();
    expect(s.card.bottom).toBeGreaterThan(s.viewBottom);
    expect(s.cue).toBe(true);
  });
});

describe("More below upright (hub/small-screens)", () => {
  // An iPhone SE upright: its status bar and no home bar.
  const se = { top: 20, bottom: 0, left: 0, right: 0 };
  it("at 320 x 568 the level card runs under the dock: More below shows above the dock, and goes at the card's end", async () => {
    at(320, 568, 1, se);
    db.raw = saveWith({ coached: true });
    await openCard("w1-1");
    const s = await layout();
    expect(s.card.bottom, "the card runs past the scroll view").toBeGreaterThan(s.viewBottom + 1);
    expect(s.cue).toBe(true);
    // The strip sits between the scroll view and the dock, in the layout.
    const strip = byTestID("arcade-start-more");
    expect(frameOf(strip).bottom).toBeCloseTo(s.dockTop, 5);
    await scrollCardTo(s.scrollEnd - s.viewBottom);
    expect(allByTestID("arcade-start-more")).toHaveLength(0);
    await scrollCardTo(0);
    expect(allByTestID("arcade-start-more")).toHaveLength(1);
  });
  it("Free Play's card at 320 x 568 shows it too", async () => {
    at(320, 568, 1, se);
    db.raw = saveWith({ coached: true, players: ["Player 1", "Player 2"] });
    await openCard("free");
    const s = await layout();
    expect(s.cue).toBe(s.card.bottom > s.viewBottom + 1);
    expect(s.cue).toBe(true);
  });
  it("upright at 390 x 844 it shows exactly when the card runs past the scroll view; an iPad's card fits and shows none", async () => {
    for (const [width, height, card] of [[390, 844, "w1-1"], [390, 844, "free"], [744, 1133, "w1-1"], [744, 1133, "free"]] as const) {
      at(width, height, 1);
      db.raw = saveWith({ coached: true, players: ["Player 1", "Player 2"] });
      await openCard(card);
      const s = await layout();
      expect(s.cue, `${card} at ${width} x ${height}`).toBe(s.card.bottom > s.viewBottom + 1);
      if (width === 744) expect(s.cue, `${card} on an iPad`).toBe(false);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });
});

describe("More below after the device turns with a card open", () => {
  const phoneUpright = { top: 47, bottom: 34, left: 0, right: 0 };
  /** "More below" shows exactly when the card ends below the scroll view where the scroll view really is. */
  const expectCueMatchesScroll = (s: Screen, label: string) =>
    expect(s.cue, `${label}: the card ends at ${(s.card.bottom - offset.y).toFixed(0)} on screen (scrolled ${offset.y.toFixed(0)}), the scroll view at ${s.viewBottom.toFixed(0)}`).toBe(s.card.bottom - offset.y > s.viewBottom + 1);

  it("sideways, scrolled to the card's end, turned upright and back: the card starts at the top and More below shows", async () => {
    at(844, 390, LARGEST);
    db.raw = saveWith({ coached: true });
    await openCard("w1-1");
    const before = await layout();
    await scrollCardTo(before.scrollEnd - before.viewBottom);
    expect(allByTestID("arcade-start-more")).toHaveLength(0);
    await turn(390, 844, LARGEST, phoneUpright);
    await turn(844, 390, LARGEST);
    const s = await layout();
    expect(offset.y, "the scroll view was sent to the top").toBe(0);
    expectCueMatchesScroll(s, "turned back");
    expect(s.cue).toBe(true);
  });

  it("upright, scrolled down the card, turned sideways: the card starts at the top and More below matches it", async () => {
    at(390, 844, LARGEST, phoneUpright);
    db.raw = saveWith({ coached: true });
    await openCard("w1-1");
    await scrollCardTo(500);
    await turn(844, 390, LARGEST);
    const s = await layout();
    expect(offset.y, "the scroll view was sent to the top").toBe(0);
    expectCueMatchesScroll(s, "turned sideways");
  });

  it("an iPad card that fits, scrolled, turned upright and back: no More below, and the offset is the scroll view's", async () => {
    at(1133, 744, 1);
    db.raw = saveWith({ coached: true, players: ["Player 1", "Player 2"] });
    await openCard("free");
    await layout();
    await scrollCardTo(40);
    await turn(744, 1133, 1);
    await turn(1133, 744, 1);
    const s = await layout();
    expect(offset.y).toBe(0);
    expectCueMatchesScroll(s, "iPad turned back");
  });
});

const phoneInsets = { top: 0, bottom: 21, left: 47, right: 47 };
/** Where the start card's picture sits beside the level's name, as wide as the name may be there (its column, less the
 * picture and its gap); and where it sits above them, as wide as that would have been. */
function besideTheName() {
  const about = byTestID("arcade-start-about"), heroRow = hostKids(about)[0];
  return { beside: flat(heroRow.props.style).flexDirection === "row", width: frameOf(about).width - 72 - 12 };
}
const pillOf = () => byTestID("arcade-start-card").findAll(n => isText(n) && flat(n.props.style).fontSize === 13)[0];
const titleOf = () => byTestID("arcade-start-card").findAll(n => isText(n) && flat(n.props.style).fontSize === 28)[0];
/** The pill keeps to one line in two columns; and the picture sits above the name only where beside it the pill would
 * wrap or a word of the name break (with wordFit's 8% margin, as the screen measures). */
function expectPillWholeAndNameNotNeedlesslyStacked(label: string) {
  const card = byTestID("arcade-start-card");
  if (flat(card.props.style).flexDirection !== "row") return false;
  const pill = pillOf(), m = textMetrics(pill), text = textOf(pill).replace(/\u00a0/g, " ");
  expect(lines(text, m.size, frameOf(pill).width), `${label}: "${textOf(pill)}" keeps to one line`).toBe(1);
  if (viewport.height <= 500) {
    const { beside, width } = besideTheName(), title = titleOf();
    const pillFits = lines(text, m.size, (width - 30) * 0.92) === 1;
    const nameFits = textOf(title).split(/\s+/).every(w => wordWidth(w) * 28 <= width * 0.92);
    if (!beside) expect(pillFits && nameFits, `${label}: the picture sits above "${textOf(title)}" though beside it the pill and name fit in ${width.toFixed(0)} pt`).toBe(false);
  }
  return true;
}

describe("the level pill and the columns' split held sideways", () => {
  const sizes = [[844, 390, phoneInsets, "844 x 390 with the phone's safe areas"], [700, 400, noInsets, "700 x 400"], [675, 400, noInsets, "675 x 400"]] as const;
  for (const [width, height, insets, name] of sizes) {
    it(`a long world name (Crab Crossing ${"w4-1"}) at ${name}: the pill keeps to one line, or the card is one column`, async () => {
      at(width, height, 1, insets);
      db.raw = saveWith({ coached: true });
      await openCard("w4-1");
      const s = await layout();
      expect(textOf(pillOf())).toContain("Mangrove Channels");
      expectPillWholeAndNameNotNeedlesslyStacked(`w4-1 ${name}`);
      expectNothingCut(s, `w4-1 ${name}`);
      expectWordsWhole(`w4-1 ${name}`);
    });

    it(`a short Helper line (Crab Crossing w1-1) at ${name}: 1.5 to 1, and the name is not stacked under the picture needlessly`, async () => {
      at(width, height, 1, insets);
      db.raw = saveWith({ coached: true });
      await openCard("w1-1");
      const s = await layout();
      expect(flat(byTestID("arcade-start-card").props.style).flexDirection).toBe("row");
      expect(split(), "the choices column is not the taller one, so it keeps 1.5").toBe(1.5);
      expect(frameOf(byTestID("arcade-start-choices")).bottom).toBeLessThanOrEqual(frameOf(byTestID("arcade-start-about")).bottom + 1);
      expectPillWholeAndNameNotNeedlesslyStacked(`w1-1 ${name}`);
      expectNothingCut(s, `w1-1 ${name}`);
    });
  }

  it("Crab Crossing w1-1 at 844 x 390 with no safe areas: 2 to 1 would push the name under the picture and lengthen the card, so it keeps 1.5 to 1", async () => {
    at(844, 390, 1, noInsets);
    db.raw = saveWith({ coached: true });
    await openCard("w1-1");
    const s = await layout();
    expect(split()).toBe(1.5);
    expect(besideTheName().beside, "the picture sits beside the name").toBe(true);
    expectPillWholeAndNameNotNeedlesslyStacked("w1-1 844x390 no safe areas");
    expectNothingCut(s, "w1-1 844x390 no safe areas");
  });

  it("a long Helper line (Beach Ball w1-1) at 844 x 390 with the phone's safe areas: the taller choices column gets 2 to 1", async () => {
    at(844, 390, 1, phoneInsets);
    db.raw = saveWith({ game: "beach-ball", coached: true });
    await openCard("w1-1", "beach-ball");
    await layout();
    expect(split()).toBe(2);
    expectPillWholeAndNameNotNeedlesslyStacked("beach w1-1");
  });

  it("a long Helper line and a long world name (Beach Ball w5-1) at 700 x 400, text scale 1: 2 to 1 would wrap the pill, so the taller choices column keeps 1.5 to 1", async () => {
    at(700, 400, 1, noInsets);
    db.raw = saveWith({ game: "beach-ball", coached: true });
    await openCard("w5-1", "beach-ball");
    const s = await layout();
    expect(flat(byTestID("arcade-start-card").props.style).flexDirection).toBe("row");
    expect(split()).toBe(1.5);
    // The choices are the taller column, so 2 to 1 would be tried, but at 2 to 1 the words column (the card's 700 pt
    // less 16 pt margins, 12 pt padding, the 16 pt gap and the border, a third of it, with wordFit's 8% margin, as the
    // screen measures) would wrap the pill.
    expect(frameOf(byTestID("arcade-start-choices")).bottom).toBeGreaterThan(frameOf(byTestID("arcade-start-about")).bottom + 1);
    const pill = pillOf(), m = textMetrics(pill), room = 700 - 32 - 24 - 3 - 16;
    expect(lines(textOf(pill).replace(/\u00a0/g, " "), m.size, (room / 3 - 30) * 0.92), `"${textOf(pill)}" at 2 to 1`).toBeGreaterThan(1);
    expectPillWholeAndNameNotNeedlesslyStacked("beach w5-1 700x400");
    expectNothingCut(s, "beach w5-1 700x400");
  });

  // Every world of every game in the registry, through the shared card (its pill is "<world name> · Level 1").
  for (const [width, height, insets, name] of [sizes[0], sizes[1]]) for (const game of arcadeGames) {
    it(`every ${game.name} world's pill at ${name}, text scale 1: one line in two columns, or one column`, async () => {
      const crab = arcadeGames.find(g => g.id === "crab-crossing")!;
      at(width, height, 1, insets);
      for (const world of game.worlds) {
        db.raw = saveWith({ coached: true });
        await openScreen("crab-crossing", { ...crab, worlds: game.worlds });
        await openLevel(`${world.id}-1` as Card);
        const s = await layout();
        expect(textOf(pillOf()).replace(/\u00a0/g, " ")).toBe(`${world.name} · Level 1`);
        expectPillWholeAndNameNotNeedlesslyStacked(`${game.name} ${world.name} ${name}`);
        expectNothingCut(s, `${game.name} ${world.name} ${name}`);
        await act(async () => { root!.unmount(); });
        root = undefined;
      }
    });
  }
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
  // React's useId counts across every screen this file renders, so its ids are masked: the tree, not the test order. A
  // ref is how the screen measures a view, not what it draws, so refs are left out (hub/card-entrance gave the start
  // card's pieces refs; the trees are otherwise the same as before it, in all 16 cases).
  const whole = JSON.stringify({ container, dock }, (key, value) => key === "ref" ? undefined : value).replace(/_r_[0-9a-z]+_|:r[0-9a-z]+:|«r[0-9a-z]+»/g, "_r_");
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
