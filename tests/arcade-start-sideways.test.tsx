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
import React, { createContext } from "react";
import { StyleSheet } from "react-native";
import TestRenderer, { act, type ReactTestInstance, type ReactTestRendererJSON } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArcadeGameScreen, START_FADE, START_MORE_SIZE, startFirstView } from "../src/arcade/ArcadeScreen";
import { arcadeGames } from "../src/arcade/registry";
import { emptyArcade, emptyArcadeLearner, emptyGameProgress } from "../src/arcade/progress";
import { CHROME_MAX, wordWidth } from "../src/components/wordFit";
import { StoreProvider } from "../src/state/Store";
import { emptySave } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";

const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const safe = vi.hoisted(() => ({ top: 0, bottom: 0, left: 0, right: 0 }));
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
  const containerTop = viewTop + num(content.paddingTop);
  // The content container grows to the scroll view's height (`flexGrow: 1`), and the card's container with it.
  const containerH = place(hostContainer, screenW, containerTop, viewBottom - viewTop - num(content.paddingTop) - num(content.paddingBottom));
  const card = frames.get(byTestID("arcade-start-card"))!;
  await act(async () => {
    mapLayout?.({ nativeEvent: { layout: { x: 0, y: 0, width: screenW, height: viewBottom - viewTop } } });
    hostContainer.props.onLayout?.({ nativeEvent: { layout: { x: 0, y: containerTop - viewTop, width: screenW, height: containerH } } });
    byTestID("arcade-start-card").props.onLayout?.({ nativeEvent: { layout: { x: 0, y: card.top - containerTop, width: screenW, height: card.bottom - card.top } } });
    // Each column's own height (the card's columns start at its top and keep their content's height).
    for (const id of ["arcade-start-about", "arcade-start-choices"]) {
      const column = allByTestID(id)[0];
      if (column) column.props.onLayout?.({ nativeEvent: { layout: { x: 0, y: 0, width: frameOf(column).width, height: frameOf(column).bottom - frameOf(column).top } } });
    }
    // On a short sideways window in one column, the card's first pieces report their heights (hub/card-entrance).
    for (const piece of firstPieces()) piece.props.onLayout?.({ nativeEvent: { layout: { x: 0, y: frameOf(piece).top - card.top, width: frameOf(piece).width, height: frameOf(piece).bottom - frameOf(piece).top } } });
    // …and again after the card: the scroll view also reports when the dock appears and it shrinks.
    mapLayout?.({ nativeEvent: { layout: { x: 0, y: 0, width: screenW, height: viewBottom - viewTop } } });
  });
  const howTo = root!.root.findAll(n => String(n.type) === "Pressable" && n.props.accessibilityRole === "button" && textOf(n) === "How to play · show me")[0];
  const scrollEnd = containerTop + containerH + num(content.paddingBottom);
  return { viewTop, viewBottom, dockTop, floor, cue: allByTestID("arcade-start-more").length > 0, card, howTo, scrollEnd };
}
/** The card's first pieces that report their heights: its level pill, name and goal, and the star goals' box. */
function firstPieces() {
  const card = byTestID("arcade-start-card");
  const words = card.findAll(n => isText(n) && (textOf(n).includes("Level\u00a0") || textOf(n) === "Free play"))[0];
  let pill = words?.parent ?? undefined;
  while (pill && !(host(pill) && flat(pill.props.style).borderRadius === 999)) pill = pill.parent ?? undefined;
  const goals = card.findAll(n => host(n) && String(n.type) === "Svg").length || card.findAll(n => isText(n) && textOf(n).startsWith("Your own pace")).length ? goalsBox() : undefined;
  return [pill, ...allByTestID("arcade-start-name"), ...allByTestID("arcade-start-words"), goals].filter((n): n is ReactTestInstance => !!n && frames.has(n));
}
/** The choices column's share of the card held sideways (1.5 or 2), or 0 in one column. */
const split = () => { const c = allByTestID("arcade-start-choices")[0]; return c ? num(flat(c.props.style).flex) : 0; };
/** Lay the screen out until it settles: "More below" may show after the first report, and showing it shortens the scroll
 * view; and the columns' measured heights may widen the choices column once. The strip must never come and go on its
 * own, and the split never changes back. */
async function layout(): Promise<Screen> {
  let s = await layoutPass(), was = split();
  for (let passes = 2; passes <= 5; passes++) {
    const next = await layoutPass(), now = split();
    if (next.cue === s.cue && now === was) return { ...next, passes };
    s = next; was = now;
  }
  throw new Error(`the screen never settled over 5 layouts (More below ${s.cue}, split ${was})`);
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
const tree = () => <StoreProvider><ArcadeGameScreen game={entryNow!} /></StoreProvider>;
/** Open the screen on the level map (for `entry`, a game's entry as the registry has it, or one given here). */
async function openScreen(game: GameId = "crab-crossing", entry = arcadeGames.find(g => g.id === game)!) {
  entryNow = entry; offset.y = 0;
  const createNodeMock = (element: { type: unknown }) => String(element.type) === "ScrollView"
    ? { scrollTo: ({ y }: { y: number }) => { offset.y = y; }, scrollToEnd: () => {} } : null;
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
  root = undefined; mapLayout = undefined;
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

describe("the start card's first view on a short sideways window at large text ends on a whole line (hub/card-entrance)", () => {
  /** Lay the screen out until the strip's height settles too (its room below the words is measured from the pieces). */
  async function settled() {
    let s = await layout(), was = -1;
    for (let i = 0; i < 6; i++) {
      const strip = allByTestID("arcade-start-more")[0], now = strip ? num(flat(strip.props.style).paddingBottom) : 0;
      if (now === was) return s;
      was = now; s = await layout();
    }
    throw new Error("the strip never settled");
  }
  // The start card is the shared screen's: the same for every game (Fruit Splash's own stills are in the PR's evidence).
  for (const [width, height] of [[844, 390], [667, 375], [932, 430], [568, 320]] as const) for (const game of ["crab-crossing", "beach-ball"] as const) for (const card of ["w1-1", "free"] as const) {
    it(`${game} ${card} at ${width} x ${height}, largest text: the pill and the whole name, no line cut, More below under a whole line`, async () => {
      at(width, height, LARGEST, width < 800 ? noInsets : undefined);
      db.raw = saveWith({ game, coached: true });
      await openCard(card, game);
      const s = await settled();
      const cardNode = byTestID("arcade-start-card"), label = `${game} ${card} ${width}x${height}`;
      // One column; no picture above the card, so the card starts at the top of the view.
      expect(flat(cardNode.props.style).flexDirection).toBeUndefined();
      const area = root!.root.find(n => host(n) && hostKids(n).includes(cardNode));
      expect(hostKids(area)[0], `${label}: nothing above the card`).toBe(cardNode);
      // The pill and the whole name are in the first view, above the scroll view's edge.
      const name = byTestID("arcade-start-name"), pill = firstPieces()[0];
      expect(firstPieces()).toHaveLength(4);
      expect(frameOf(pill).top, `${label}: the pill starts in view`).toBeGreaterThanOrEqual(s.viewTop);
      expect(frameOf(pill).bottom, `${label}: the pill is whole`).toBeLessThanOrEqual(s.viewBottom + 0.5);
      // The name is whole wherever the view reaches its end without the snap (in the browser at 844 x 390 and 667 x 375 it
      // does; this layout's lines and dock are drawn taller than a device's, so here it may not, and then only the pill shows).
      const room = num(flat(byTestID("arcade-start-more").props.style).paddingBottom) - 3, natural = s.viewBottom + room;
      if (frameOf(name).bottom <= natural + 0.5) expect(frameOf(name).bottom, `${label}: the name ends at ${frameOf(name).bottom.toFixed(0)}, the view at ${s.viewBottom.toFixed(0)}`).toBeLessThanOrEqual(s.viewBottom + 0.5);
      // No line of the card, nor a box in it, is cut by the scroll view's edge: "More below" sits under a whole line.
      expect(s.cue, `${label}: More below shows`).toBe(true);
      for (const n of cardNode.findAll(k => host(k) && frames.has(k) && (isText(k) || k === goalsBox()))) {
        const f = frameOf(n);
        expect(f.top < s.viewBottom - 0.5 && f.bottom > s.viewBottom + 0.5, `${label}: "${labelOf(n)}" (${f.top.toFixed(0)}–${f.bottom.toFixed(0)}) is cut by the edge at ${s.viewBottom.toFixed(0)}`).toBe(false);
      }
      const strip = byTestID("arcade-start-more");
      expect(frameOf(strip).top).toBeCloseTo(s.viewBottom, 5);
      expectNothingCut(s, label);
    });
  }

  it("at default text on a phone held sideways (844 x 390, 667 x 375) the card keeps its two columns, its picture and the plain strip", async () => {
    for (const [width, height] of [[844, 390], [667, 375]] as const) {
      at(width, height, 1, width < 800 ? noInsets : undefined);
      db.raw = saveWith({ coached: true });
      await openCard("w1-1");
      await layout();
      expect(flat(byTestID("arcade-start-card").props.style).flexDirection).toBe("row");
      expect(allByTestID("arcade-start-name")).toHaveLength(0);
      expect(allByTestID("arcade-start-words")).toHaveLength(0);
      for (const strip of allByTestID("arcade-start-more")) expect(num(flat(strip.props.style).paddingBottom)).toBe(3);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });

  it("where the edge falls: at a cut piece's top, never on a whole piece, never past the first", () => {
    const pieces = [[24, 69], [83, 149], [163, 213], [227, 400]] as const;
    expect(startFirstView(206, pieces)).toBe(206 - 163);
    expect(startFirstView(240, pieces)).toBe(240 - 227);
    expect(startFirstView(160, pieces)).toBe(0);
    expect(startFirstView(150, pieces)).toBe(0);
    expect(startFirstView(140, pieces)).toBe(140 - 83);
    expect(startFirstView(50, pieces)).toBe(0);
    expect(startFirstView(500, pieces)).toBe(0);
    expect(startFirstView(206, [[24, 69], [83, 83]])).toBe(0);
    expect(startFirstView(0, pieces)).toBe(0);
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
  // React's useId counts across every screen this file renders, so its ids are masked: the tree, not the test order.
  const whole = JSON.stringify({ container, dock }).replace(/_r_[0-9a-z]+_|:r[0-9a-z]+:|«r[0-9a-z]+»/g, "_r_");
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
