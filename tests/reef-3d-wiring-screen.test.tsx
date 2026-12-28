/**
 * RB1.13 (issue #587): the 3D Reef board wired into the shared arcade screen, with a test-supplied
 * `REEF_3D = new Set(["w1", "endless"])` (the shipped switch stays empty).
 *
 * The real arcade route, Store and game screen run with plays.tsx's real entry, rebuilt with the switch on:
 * `withReef3D(BASE, { on, ...reef3DParts })`, so the round is the real `ReefRound3D` and the real 3D board, driven by a
 * finger on its touch surface. Only the GL stage (no GL here) and the lagoon picture are stood in. The saves are
 * `tests/fixtures/reef-saves/` (every name in them is made up), with the same disk and record doubles as
 * tests/reef-retired-2d-saves.test.ts.
 *
 * - World 1 serves only its proved seeds, Free Play the screen's raw entropy;
 * - each drop writes the `reef-3d-v1` device record and never dispatches `save-round`;
 * - Pause: the world and level name, the frame meter and the live Helper switch (a record write at once), frozen;
 * - `onEnd` saves once when leaving, backgrounding or quitting and resuming during the 1.2 s win, the 1.6 s
 *   out-of-hearts ending and a Free Play Finish; the result never shows under a sheet; Try again plays at once;
 * - the first-time hint never comes back after a learner's first round;
 * - the four real-play save scenarios of the spec (about lines 710, 716, 718 and 727), on the real board;
 * - fix round 1: the frame meter is fed only in Little Island Dev; a saved round the board can't play is noted in the
 *   launch log; and a refused Make Ten record's bytes survive the real Store's load and a later save of another record.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import type { ReactTestInstance, ReactTestRenderer } from "react-test-renderer";
import type { GLFrame } from "../src/arcade/kit3d/GLStage";
import type { ArcadeAction, ReefSession } from "../src/arcade/progress";
import type { Save } from "../src/state/validation";
import type { Reef3DState } from "../src/arcade/games/reef-builder/play/state";
import type { ReefRecord } from "../src/state/reefRecords";
import type { ArcadeBoardProps } from "../src/arcade/plays";
import type { ReefState } from "../src/arcade/games/reef-builder/engine";

const app = vi.hoisted(() => ({
  foreground: null as null | ((value: boolean) => void),
  refuse: false,
  actions: [] as unknown[],
  gl: null as null | { onFrame: GLFrame; active: boolean },
  meter: true,
  /** RB1.16: a screen reader running, and what reached it ("say: <words>", "focus: <label>"). */
  reader: false,
  heard: [] as string[],
}));

vi.mock("../src/state/storage", async () => ({ storage: (await import("./helpers/reef-family-disk")).familyStorage }));
vi.mock("../src/state/reefRecordStorage", async () => {
  const { double } = await import("./helpers/reef-record-double");
  return { reefRecordStorage: { get: (key: string) => double.storage.get(key), set: (key: string, value: string) => double.storage.set(key, value), remove: (key: string) => double.storage.remove(key), keys: () => double.storage.keys() } };
});
vi.mock("../src/arcade/saveAction", async importOriginal => {
  const real = await importOriginal<typeof import("../src/arcade/saveAction")>();
  return { ...real, applyArcadeAction: (...args: Parameters<typeof real.applyArcadeAction>) => { app.actions.push(args[1]); return app.refuse ? args[0] : real.applyArcadeAction(...args); } };
});
vi.mock("../src/arcade/kit3d/GLStage", () => ({ GLStage: (p: { onFrame: GLFrame; active: boolean }) => { app.gl = p; return null; } }));
vi.mock("../src/arcade/games/reef-builder/three/LagoonWorld", () => ({ LagoonWorld: class { update() {} render() {} dispose() {} } }));
vi.mock("../src/islander/active", async () => { const { defaultLook } = await import("../src/islander/look"); return { useActiveIslanderLook: () => defaultLook }; });
vi.mock("../src/arcade/games/canoe-cargo/play/Backdrop", () => ({ CargoScene: () => null }));
vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => false }));
vi.mock("react-native", () => {
  class Value { constructor(public value: number) {} setValue(v: number) { this.value = v; } stopAnimation() {} interpolate() { return this; } }
  return {
    View: "View", Image: "Image", Text: "Text", TextInput: "TextInput", ScrollView: "ScrollView", Switch: "Switch",
    Pressable: "Pressable", Modal: "Modal", KeyboardAvoidingView: "KeyboardAvoidingView",
    Keyboard: { dismiss: () => {} },
    BackHandler: { addEventListener: () => ({ remove: () => {} }) },
    AccessibilityInfo: {
      isScreenReaderEnabled: () => Promise.resolve(app.reader), addEventListener: () => ({ remove() {} }),
      sendAccessibilityEvent: (node: { label?: string } | null, kind: string) => { app.heard.push(`${kind}: ${node?.label ?? "?"}`); },
      announceForAccessibility: (words: string) => { app.heard.push(`say: ${words}`); },
    },
    StyleSheet: { create: (s: object) => s, absoluteFill: {}, flatten: (s: unknown) => (Array.isArray(s) ? Object.assign({}, ...s.flat(9).filter(Boolean)) : s) },
    PanResponder: { create: () => ({ panHandlers: {} }) },
    Platform: { OS: "ios", select: (o: Record<string, unknown>) => o.ios },
    Animated: { createAnimatedComponent: (c: unknown) => c, View: "AnimatedView", Value, timing: () => ({ start: (cb?: (r: { finished: boolean }) => void) => cb?.({ finished: true }) }), spring: () => ({ start: () => {} }) },
    useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
    AppState: { addEventListener: () => ({ remove() {} }) },
  };
});
vi.mock("react-native-safe-area-context", async () => {
  const R = await import("react");
  return { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: "SafeAreaView", SafeAreaInsetsContext: R.createContext(null) };
});
vi.mock("react-native-svg", () => ({ default: "Svg", Circle: "Circle", Defs: "Defs", Ellipse: "Ellipse", G: "G", LinearGradient: "LinearGradient", Path: "Path", Rect: "Rect", Stop: "Stop", Text: "SvgText" }));
vi.mock("react-native-reanimated", async () => {
  const { useRef } = await import("react");
  return {
    default: { View: "AnimatedView", createAnimatedComponent: (c: unknown) => c },
    createAnimatedComponent: (c: unknown) => c,
    useSharedValue: (value: unknown) => useRef({ value, set(next: unknown) { this.value = next; } }).current,
    useAnimatedRef: () => useRef(null), useAnimatedReaction: () => {}, useAnimatedStyle: () => ({}), useDerivedValue: (f: () => unknown) => ({ value: f() }),
    measure: () => null, runOnJS: (f: (...args: unknown[]) => unknown) => f, cancelAnimation: () => {},
    Easing: { linear: "linear", quad: "quad", cubic: "cubic", sin: "sin", out: (f: unknown) => f, in: (f: unknown) => f, inOut: (f: unknown) => f },
    withDelay: (_: number, a: unknown) => a, withRepeat: (a: unknown) => a, withSequence: (...a: unknown[]) => a[0], withSpring: (v: number) => v, withTiming: (v: number) => v,
  };
});
vi.mock("react-native-gesture-handler", () => {
  const chain: Record<string, unknown> = new Proxy({}, { get: () => () => chain });
  return { GestureDetector: ({ children }: { children: unknown }) => children, Gesture: new Proxy({}, { get: () => () => chain }) };
});
vi.mock("expo-router", () => { const navigation = { setOptions() {} }; return { router: { replace: () => {}, push: () => {} }, useNavigation: () => navigation, useLocalSearchParams: () => ({ game: "reef-builder" }) }; });
vi.mock("expo-constants", () => ({ default: { get expoConfig() { return { extra: { lagoonMeasurement: app.meter } }; } } }));
vi.mock("expo-haptics", () => ({ selectionAsync: async () => {}, impactAsync: async () => {}, notificationAsync: async () => {}, ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
vi.mock("../src/components/Audio", async () => ({ AudioPreferences: (await import("react")).createContext({}) }));
vi.mock("../src/components/motion", () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => false }));
vi.mock("../src/components/Settings", () => ({ Settings: () => null }));
vi.mock("../src/components/SaveStatus", () => ({ SaveStatus: () => null }));
vi.mock("../src/components/Recovery", () => ({ Recovery: () => null }));
vi.mock("../src/arcade/RenderSpike", () => ({ RenderSpike: () => null }));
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

const React = await import("react");
const h = React.createElement;
const { act, create } = await import("react-test-renderer");
const { family } = await import("./helpers/reef-family-disk");
const { double } = await import("./helpers/reef-record-double");
const { COVE, COVE_ROW, sleep, until } = await import("./helpers/reef-store");
const { boardFrameOf, dragCoral } = await import("./helpers/reef-3d-finger");
const waitFor = async (done: () => boolean, limit = 6_000) => { await until(done, limit); expect(done(), "waited for").toBe(true); };
const Arcade = (await import("../src/app/arcade")).default;
const { arcadePlays } = await import("../src/arcade/plays");
const { withReef3D } = await import("../src/arcade/games/reef-builder/play/entry");
const { reef3DParts } = await import("../src/arcade/games/reef-builder/play/Round3D");
const { ReefBoard3D } = await import("../src/arcade/games/reef-builder/play/Board3D");
const { forgetReef3DFirstDrops } = await import("../src/arcade/games/reef-builder/play/firstDrop");
const { resetReef3DTally } = await import("../src/arcade/games/reef-builder/play/meter");
const { provedReef } = await import("../src/arcade/games/reef-builder/play/proved");
const { REEF3D_FIRST_DROP, REEF3D_HELPER_FREE_PLAY, REEF3D_HELPER_WORLDS } = await import("../src/arcade/games/reef-builder/play/words");
const { createReef3D, legalReef3DMoves, reduceReef3D } = await import("../src/arcade/games/reef-builder/play/engine3d");
const { showReef3DFit } = await import("../src/arcade/games/reef-builder/play/hint");
const { validReef3DState } = await import("../src/arcade/games/reef-builder/play/state");
const { reef3DLevel } = await import("../src/arcade/games/reef-builder/play/levels3d");
const { BOARD_CELLS, CORALS } = await import("../src/arcade/games/reef-builder/play/corals");
const { launchNotes } = await import("../src/state/launchLog");
const { StoreProvider, useStore } = await import("../src/state/Store");
const { reefRecordKey, reefSeal } = await import("../src/state/reefRecords");
const { createReef, legalReefMoves, reefGoalValue, reefLevel, reefLevels, reefTransition } = await import("../src/arcade/games/reef-builder/engine");
const progress = await import("../src/arcade/progress");
const validation = await import("../src/state/validation");
const profiles = await import("../src/state/profiles");

const fixture = (name: string) => readFileSync(new URL(`./fixtures/reef-saves/${name}`, import.meta.url), "utf8");
const SAVE = fixture("program-4.0-964880e4.json");
const STAR = "learner-my43rtyq", WAVE = "learner-my43rukl";
const ON = ["w1", "endless"] as const;
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const lessRevision = (raw: string) => { const id = JSON.parse(raw).saveRevision; return id ? raw.split(id).join("") : raw; };
const PRODUCTION = arcadePlays["reef-builder"];
const { savedRound: _shipped, ...BASE } = PRODUCTION;
/** plays.tsx's entry with the test's switch on: the real 3D round and Pause part. */
const checkpoint = () => withReef3D(BASE, { on: new Set(ON), ...reef3DParts });

// ---------------------------------------------------------------------------------------------------------------------
// The screen, as a child uses it.

let root: ReactTestRenderer | undefined;
const seen: { store?: ReturnType<typeof useStore> } = {};
function Probe() { const s = useStore(); React.useLayoutEffect(() => { seen.store = s; }, [s]); return null; }
const store = () => seen.store!;
/** RB1.16: host views as nodes that carry their label, so the reader's focus moves can be read back. */
const labelled = {
  createNodeMock: (el: ReactElement) => new Proxy({ label: (el.props as { accessibilityLabel?: string }).accessibilityLabel }, { get: (t, k) => (k === "label" ? t.label : k === "then" ? undefined : () => {}) }),
};
async function launch(options?: typeof labelled, learn = false) {
  arcadePlays["reef-builder"] = learn ? withReef3D(BASE, { on: new Set(["learn"]), ...reef3DParts }) : checkpoint();
  seen.store = undefined;
  await act(async () => { root = create(h(StoreProvider, null, h(Arcade), h(Probe)), options); });
  await waitFor(() => !!seen.store?.ready);
  await settle();
}
async function close() { if (root) { const r = root; root = undefined; await act(async () => { r.unmount(); }); } app.gl = null; }
const settle = (ms = 30) => act(async () => { await sleep(ms); });
const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const screenText = () => textOf(root!.root);
const pressables = (label: RegExp) => root!.root.findAll(n => typeof n.props.onPress === "function" && !n.props.disabled && (label.test(textOf(n)) || label.test(String(n.props.accessibilityLabel ?? ""))));
async function press(label: RegExp) {
  const found = pressables(label);
  expect(found.length, String(label)).toBeGreaterThan(0);
  await act(async () => { found[0].props.onPress(); });
  await settle();
}
async function flip(label: RegExp, value: boolean) {
  const found = root!.root.findAll(n => (String(n.type) === "Switch" || (typeof n.type === "string" && n.props.accessibilityRole === "switch")) && label.test(String(n.props.accessibilityLabel)));
  expect(found, String(label)).toHaveLength(1);
  await act(async () => { const props = found[0].props; if (props.onValueChange) props.onValueChange(value); else if (props.accessibilityState?.checked !== value) props.onPress(); });
  await settle();
}
async function pickLevel(id: string) {
  const level = root!.root.findAll(n => n.props.testID === `level-${id}` && typeof n.props.onPress === "function");
  expect(level.length, id).toBeGreaterThan(0);
  await act(async () => { level[0].props.onPress(); });
  await settle();
}
async function pickFreePlay() {
  const card = root!.root.findByProps({ testID: "arcade-free-play-card" });
  await act(async () => { card.findAll(n => typeof n.props.onPress === "function" && !n.props.disabled)[0].props.onPress(); });
  await settle();
}
async function startRound() {
  await press(/Let.s play|Show me & play/);
  if (pressables(/I.m ready/).length) await press(/I.m ready/);
  await boardUp();
}
async function selectLearner(id: string) { await act(async () => { store().selectLearner(id); }); await settle(); }
const person = (id: string) => progress.arcadeLearner(store().save.arcade, id);
const onDisk = () => JSON.parse(family.raw!) as Save;
const recordOnDisk = (id: string) => double.data.get(reefRecordKey(id));
const actionsOf = (type: ArcadeAction["type"]) => app.actions.filter(a => (a as { type: string }).type === type) as ArcadeAction[];
const finishes = (round?: string) => actionsOf("finish").filter(a => !round || (a as { round: string }).round === round);
const sessionOf = (save: Save, id: string) => save.arcade?.people[id]?.session;
const shown = (id: string) => root!.root.findAll(n => typeof n.type === "string" && n.props.testID === id);
/** A finger's tap on the board's "Finish" band button: it presses when the finger lifts inside it. */
async function tapFinish() {
  const button = shown("reef3d-finish")[0], at = { nativeEvent: { locationX: 20, locationY: 20, pageX: 200, pageY: 100 } };
  await act(async () => { button.props.onResponderGrant(at); button.props.onResponderRelease(at); });
}
const resultCard = () => pressables(/^(Try again|Play again)$/).length > 0;

// The real 3D board on the screen.
const board = () => root!.root.findAllByType(ReefBoard3D);
async function boardUp() { await waitFor(() => board().length === 1 && !!app.gl, 4_000); await frames(2); }
async function frames(n: number, dt = 1 / 60) { await act(async () => { for (let i = 0; i < n; i++) app.gl!.onFrame({} as never, 0, 0, app.gl!.active ? dt : 0); }); }
/** `s` seconds of frames at 60 fps, in 10-frame steps so React renders between them. */
async function seconds(s: number) { for (let i = 0; i < Math.round(s * 6); i++) await frames(10); }
/** The round as the board last handed it to the screen: the learner's device record in memory. */
const roundOf = (learner: string) => store().reefRecords[learner]?.state as Reef3DState;
async function touch(kind: "down" | "move" | "up" | "cancel", id: number, x: number, y: number) {
  const surface = board()[0].findAll(n => typeof n.props.onTouch === "function")[0];
  await act(async () => { surface.props.onTouch(kind, id, x, y); });
}
/** A drop as a child makes it: the planning bot's choice (or `move`) dragged from the tray, on the board's own framing. */
async function drop(learner: string, move?: { slot: number; row: number; col: number }, at?: Reef3DState) {
  const p = board()[0].props, round = at ?? roundOf(learner);
  const m = move ?? showReef3DFit(round) ?? legalReef3DMoves(round)[0];
  await dragCoral(touch, boardFrameOf(p.width, p.height, round, p.textScale ?? 1), round, m);
  await frames(2);
  await settle(5);
}

// Rounds made ready for the endings, as records the screen wrote.
function record(learner: string, state: Reef3DState, patch: Partial<ReefRecord> = {}, save = validation.parseSave(SAVE)): ReefRecord {
  return { version: 1, learner, round: sessionOf(save, learner)?.round ?? `reef-3d-${learner}`, level: state.level, helped: state.helped, seal: reefSeal(save, learner), state, ...patch };
}
const put = (r: ReefRecord) => { const text = JSON.stringify(r); double.data.set(reefRecordKey(r.learner), text); return text; };
/** A W1 round one drop from its win, and that drop, played by the planning bot from a proved seed. */
function nearWin(id: string, seed: number) {
  let s = createReef3D(id as never, seed, false);
  for (let i = 0; i < 200; i++) {
    const m = showReef3DFit(s)!, next = reduceReef3D(s, { type: "place", ...m });
    if (next.status === "cleared") return { before: s, move: m };
    expect(next.status).toBe("playing");
    s = next;
  }
  throw new Error("no win");
}
/** A W1 round with Helper on and three tides spent: switching Helper off ends it at once (the RB1.05 lead note). */
const lastHearts = (seed: number): Reef3DState => ({ ...createReef3D("w1-1" as never, seed, true), tides: 3, hearts: 2, helped: true });
type V2Session = ReefSession;
function v2(level: Parameters<typeof reefLevel>[0], seed: number, moves: number) {
  let s = createReef(reefLevel(level), seed);
  for (let i = 0; i < moves; i++) { const m = legalReefMoves(s); const next = m.map(o => reefTransition(s, { type: "place", ...o })).find(n => n.status === "playing"); if (!next) break; s = next; }
  return s;
}
/** A Make Ten round with a line already at exactly 10, which the validator refuses (the RB1.08 lead note). */
function makeTenAtTen(): Reef3DState {
  const fresh = createReef3D("learn-1" as never, 9, false);
  const board = Array<number>(BOARD_CELLS).fill(0), appearance = Array<number>(BOARD_CELLS).fill(-1);
  board[0] = 4; board[1] = 6; appearance[0] = 1; appearance[1] = 2;
  return { ...fresh, board, appearance, fish: [], moves: 2, score: 20 };
}
/** A test bot's 2D move: one that wins now, else the most goal, then the most spaces cleared, keeping a move left. */
function next2D(s: ReefState) {
  const filled = (x: ReefState) => x.board.filter(v => v !== 0).length;
  let best: { slot: number; row: number; col: number } | null = null, top = -Infinity;
  for (const m of legalReefMoves(s)) {
    const n = reefTransition(s, { type: "place", ...m });
    const value = (n.status === "cleared" ? 1e12 : 0) + (reefGoalValue(n) - reefGoalValue(s)) * 1e6 + (filled(s) - filled(n)) * 1e3 + (n.status === "playing" && legalReefMoves(n).length ? 0 : -1e9);
    if (value > top) { top = value; best = m; }
  }
  return best;
}
/** A 2D move as a child makes it on the real 2D board: tap the coral, then the space. */
async function move2D({ slot, row, col }: { slot: number; row: number; col: number }) {
  await act(async () => { root!.root.findAll(n => n.props.testID === `coral-piece-${slot}` && typeof n.props.onPress === "function")[0].props.onPress(); });
  const cell = root!.root.findAll(n => typeof n.props.onPressIn === "function" && String(n.props.accessibilityLabel ?? "").startsWith(`Reef row ${row + 1}, column ${col + 1},`))[0];
  expect(cell, `cell ${row},${col}`).toBeDefined();
  await act(async () => { cell.props.onPressIn({}); cell.props.onPressOut?.({}); });
  await settle(20);
}
function withSession(raw: string, learner: string, session: V2Session) { const v = JSON.parse(raw); v.arcade.people[learner].session = session; return JSON.stringify(v); }
function activeIs(raw: string, learner: string) { const v = JSON.parse(raw); v.learning.active = learner; return JSON.stringify(v); }

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("__DEV__", false);
  Object.assign(app, { refuse: false, actions: [], gl: null, meter: true, reader: false, heard: [] });
  double.reset(); family.reset(SAVE);
  double.data.set(COVE, COVE_ROW);
  forgetReef3DFirstDrops(); resetReef3DTally();
});
afterEach(async () => {
  try { await close(); } finally {
    arcadePlays["reef-builder"] = PRODUCTION;
    double.settleAll(); await sleep(5);
    vi.unstubAllGlobals();
  }
});

// ---------------------------------------------------------------------------------------------------------------------

describe("RB1.13 a World 1 and a Free Play round on the real board", () => {
  it("World 1 plays a proved seed and Free Play the raw entropy; every drop writes the device record and none dispatches save-round", async () => {
    await launch();
    await selectLearner(STAR);
    await pickLevel("w1-1");
    // The start card's new goals and the 3D Helper line.
    for (const goal of reef3DLevel("w1-1")!.goals) expect(screenText()).toContain(goal);
    expect(screenText()).toContain(REEF3D_HELPER_WORLDS);
    await press(/Start a new round|Let.s play|Show me & play/);
    if (pressables(/Start a new round/).length) await press(/Start a new round/);
    if (pressables(/I.m ready/).length) await press(/I.m ready/);
    await boardUp();
    expect(provedReef.levels["w1-1"]).toContain(board()[0].props.seed);
    // The round the board opened, followed here by the same engine: the drops are the child's, whatever reaches the save.
    let mine = createReef3D("w1-1" as never, board()[0].props.seed, false);
    const writes = () => double.calls.filter(c => c.method === "set" && c.key === reefRecordKey(STAR)).length;
    for (let i = 1; i <= 3; i++) {
      const move = showReef3DFit(mine)!;
      await drop(STAR, move, mine);
      mine = reduceReef3D(mine, { type: "place", ...move });
      expect(actionsOf("save-round"), `drop ${i}`).toEqual([]);
      expect(roundOf(STAR)?.moves, `drop ${i}`).toBe(i);
      await waitFor(() => writes() === i + 1, 2_000);
      expect(JSON.parse(recordOnDisk(STAR)!).state).toEqual(JSON.parse(JSON.stringify(mine)));
    }
    await seconds(1);
    expect(writes()).toBe(4);
    expect(actionsOf("save-round")).toEqual([]);
    // Free Play: the raw entropy, its own Helper line, and the name's saved best handed to the board.
    await press(/^Map$/); await press(/Leave round/);
    await pickFreePlay();
    expect(screenText()).toContain(REEF3D_HELPER_FREE_PLAY);
    const name = root!.root.findAll(n => n.props.accessibilityLabel === "Free-play player name")[0];
    await act(async () => { name.props.onChangeText("Star"); });
    await startRound();
    const free = root!.root.findAll(n => typeof n.props.seed === "number" && typeof n.props.onEnd === "function")[0];
    expect(board()[0].props.seed).toBe(free.props.seed);
    expect(board()[0].props.best).toBe(990);
    await drop(STAR);
    await waitFor(() => JSON.parse(recordOnDisk(STAR) ?? "{}").level === "endless", 2_000);
    expect(actionsOf("save-round")).toEqual([]);
  });

  it("Pause shows the world and level name, the frame meter and the Helper switch; the switch writes the record at once; play resumes at once", async () => {
    await launch();
    await selectLearner(STAR);
    await pickLevel("w1-2");
    await startRound();
    await drop(STAR);
    await press(/^Pause$/);
    // The Pause part loads lazily on the first Pause: wait for it, as for the meter below.
    await waitFor(() => shown("reef3d-pause-place").length === 1, 2_000);
    const place = shown("reef3d-pause-place");
    expect(place).toHaveLength(1);
    const world = (await import("../src/arcade/registry")).reefWorlds.find(w => w.id === "w1")!.name;
    expect(place[0].props.accessibilityLabel).toBe(`${world}, ${reefLevel("w1-2").name}`);
    expect(textOf(place[0])).toBe(`${world}${reefLevel("w1-2").name}`);
    await waitFor(() => shown("reef3d-frame-meter").length === 1, 2_000);
    expect(textOf(shown("reef3d-frame-meter")[0])).toMatch(/Frame meter \(test build\).*% of frames slower than 33 ms/);
    expect(app.gl!.active).toBe(false);
    // Frozen: frames under the sheet move nothing.
    const before = JSON.stringify(roundOf(STAR));
    await seconds(2);
    expect(JSON.stringify(roundOf(STAR))).toBe(before);
    await flip(/^Helper$/, true);
    expect(roundOf(STAR)).toMatchObject({ helper: true, helped: true, hearts: 5, moves: 1 });
    await waitFor(() => JSON.parse(recordOnDisk(STAR)!).state.helper === true, 2_000);
    expect(actionsOf("save-round")).toEqual([]);
    await press(/^Resume play$/);
    // No countdown: the next frame plays and the next drop lands.
    expect(app.gl!.active).toBe(true);
    await frames(1);
    await drop(STAR);
    expect(roundOf(STAR).moves).toBe(2);
  });
});

describe("RB1.13 onEnd saves once", () => {
  const seed = provedReef.levels["w1-1"][0];
  async function winning() {
    const { before, move } = nearWin("w1-1", seed);
    put(record(WAVE, before));
    family.reset(activeIs(SAVE, WAVE));
    await launch();
    await press(/Continue saved Reef Builder round/);
    await boardUp();
    expect(roundOf(WAVE).moves).toBe(before.moves);
    await drop(WAVE, move);
    expect(roundOf(WAVE).status).toBe("cleared");
    return `reef-3d-${WAVE}`;
  }

  it("leaving during the 1.2 s win saves the result once, and nothing is left to continue", async () => {
    const round = await winning();
    await seconds(0.3);
    expect(resultCard()).toBe(false);
    await press(/^Pause$/);
    expect(screenText()).not.toContain("Try again");
    await press(/^Back to level map$/);
    expect(finishes(round)).toHaveLength(1);
    expect(finishes(round)[0]).toMatchObject({ level: "w1-1", stars: expect.any(Number) });
    await waitFor(() => !store().saving && recordOnDisk(WAVE) === undefined, 2_000);
    expect(pressables(/Continue saved Reef Builder round/)).toHaveLength(0);
    // Quit and relaunch: the round is not offered again, and nothing saves twice.
    await close(); await launch();
    expect(pressables(/Continue saved Reef Builder round/)).toHaveLength(0);
    expect(finishes(round)).toHaveLength(1);
    expect(progress.gameProgress(person(WAVE), "reef-builder").stars["w1-1"]).toBeGreaterThan(0);
  });

  it("backgrounding during the win saves once, and the result card that follows saves nothing more", async () => {
    const round = await winning();
    await seconds(0.4);
    await act(async () => { app.foreground!(false); });
    await settle();
    expect(finishes(round)).toHaveLength(1);
    await act(async () => { app.foreground!(true); });
    await settle();
    // Back from the background the game waits under its Pause sheet, and the result never shows under it.
    await seconds(1.2);
    expect(resultCard()).toBe(false);
    if (pressables(/^Resume play$/).length) await press(/^Resume play$/);
    await seconds(1.2);
    await waitFor(() => resultCard(), 2_000);
    expect(finishes(round)).toHaveLength(1);
  });

  it("quitting during the win and resuming saves once: the result fixed at the ending is the one saved", async () => {
    const round = await winning();
    await seconds(0.5);
    await close();
    await launch();
    if (pressables(/Continue saved Reef Builder round/).length) {
      await press(/Continue saved Reef Builder round/);
      await boardUp();
      await seconds(1.4);
    }
    await settle(60);
    expect(finishes(round)).toHaveLength(1);
    expect(progress.gameProgress(person(WAVE), "reef-builder").stars["w1-1"]).toBeGreaterThan(0);
  });

  it("the out-of-hearts ending waits for the sheet, survives leaving from it, replays its 1.6 s on Continue, saves once; Try again plays at once", async () => {
    const start = lastHearts(seed);
    expect(validReef3DState(start)).toBe(true);
    put(record(WAVE, start, { helped: true }));
    family.reset(activeIs(SAVE, WAVE));
    await launch();
    await press(/Continue saved Reef Builder round/);
    await boardUp();
    const round = `reef-3d-${WAVE}`;
    await press(/^Pause$/);
    await flip(/^Helper$/, false);
    // Three tides spent with Helper off: the round is over, but its ending waits for the sheet to close.
    expect(roundOf(WAVE).status).toBe("over");
    await waitFor(() => JSON.parse(recordOnDisk(WAVE)!).state.status === "over", 2_000);
    await seconds(2);
    expect(resultCard()).toBe(false);
    expect(finishes(round)).toHaveLength(0);
    // Leaving from the sheet in that state keeps the round: the record is over, and Continue offers it.
    await press(/^Back to level map$/);
    expect(finishes(round)).toHaveLength(0);
    expect(JSON.parse(recordOnDisk(WAVE)!).state.status).toBe("over");
    await press(/Continue saved Reef Builder round/);
    await boardUp();
    // Continue replays the 1.6 s ending from its start, fixing the result there: the leave sheet's line is true.
    await seconds(0.5);
    expect(resultCard()).toBe(false);
    await press(/^Map$/);
    expect(screenText()).toContain("Your finished round will be saved.");
    await press(/^Keep playing$/);
    await seconds(0.5);
    expect(resultCard()).toBe(false);
    await seconds(1.3);
    await waitFor(() => resultCard(), 2_000);
    expect(finishes(round)).toHaveLength(1);
    expect(finishes(round)[0]).toMatchObject({ stars: 0 });
    await waitFor(() => !store().saving && recordOnDisk(WAVE) === undefined, 2_000);
    // Try again: a new reef, playable on its first frame, no countdown.
    await press(/^Try again$/);
    await boardUp();
    expect(screenText()).not.toMatch(/Get ready|Ready\?/);
    await waitFor(() => roundOf(WAVE)?.moves === 0 && roundOf(WAVE).status === "playing", 2_000);
    await frames(1);
    await drop(WAVE);
    expect(roundOf(WAVE).moves).toBe(1);
    await close(); await launch();
    expect(finishes(round)).toHaveLength(1);
  });

  it("a Free Play Finish, then leaving or backgrounding at once, saves once, and a relaunch offers nothing more", async () => {
    await launch();
    await selectLearner(STAR);
    for (const away of ["leave", "background"] as const) {
      await pickFreePlay();
      await startRound();
      await drop(STAR); await drop(STAR);
      const before = finishes().length;
      expect(shown("reef3d-finish")).toHaveLength(1);
      await tapFinish();
      await frames(1);
      if (away === "leave") {
        await press(/^Map$/);
        if (pressables(/Leave round/).length) await press(/Leave round/);
      } else {
        await act(async () => { app.foreground!(false); }); await settle();
        await act(async () => { app.foreground!(true); }); await settle();
        if (pressables(/^Resume play$/).length) await press(/^Resume play$/);
        await seconds(1);
      }
      await settle(60);
      // A round left before its Finish ending began is the device's still: Continue hands its result over at once.
      if (pressables(/Continue saved Reef Builder round/).length) { await press(/Continue saved Reef Builder round/); await boardUp(); await seconds(1); }
      expect(finishes().length - before, away).toBe(1);
      expect(finishes().at(-1)).toMatchObject({ level: "endless", stars: 0 });
      await waitFor(() => !store().saving && recordOnDisk(STAR) === undefined, 2_000);
      await close(); await launch(); await selectLearner(STAR);
      expect(pressables(/Continue saved Reef Builder round/), away).toHaveLength(0);
      expect(finishes().length - before, away).toBe(1);
    }
  });

});

describe("RB1.13 the first-time hint", () => {
  it("shows on a learner's first round, fades after its first drop, and never comes back: not on Try again, nor after the first round is saved", async () => {
    family.reset(activeIs(SAVE, WAVE));
    await launch();
    expect(progress.gameProgress(person(WAVE), "reef-builder").best).toBe(0);
    await pickLevel("w1-1");
    await startRound();
    expect(shown("reef3d-first-drop")).toHaveLength(1);
    expect(screenText()).toContain(REEF3D_FIRST_DROP);
    await drop(WAVE);
    await seconds(0.6);
    expect(shown("reef3d-first-drop")).toHaveLength(0);
    // The next round in this session, before any result is saved.
    await press(/^Map$/); await press(/Leave round/);
    await pickLevel("w1-1");
    await press(/Start a new round|Let.s play/);
    if (pressables(/Start a new round/).length) await press(/Start a new round/);
    await boardUp();
    expect(shown("reef3d-first-drop")).toHaveLength(0);
    // A new launch after the learner's first saved round: still never.
    await close(); forgetReef3DFirstDrops();
    const { before, move } = nearWin("w1-1", provedReef.levels["w1-1"][1]);
    put(record(WAVE, before));
    await launch();
    await press(/Continue saved Reef Builder round/);
    await boardUp();
    await drop(WAVE, move);
    await seconds(1.4);
    await waitFor(() => resultCard(), 2_000);
    await press(/^Play again$|^Try again$/);
    await boardUp();
    expect(shown("reef3d-first-drop")).toHaveLength(0);
  });
});

describe("RB1.13 the four real-play save scenarios on the real board", () => {
  it("(4, spec ~710) Continue in 3D: today's half-built W1-3 opens as it was, plays on, and its finish saves once and clears the session", async () => {
    const before = validation.parseSave(SAVE), v2Star = sessionOf(before, STAR)!;
    await launch();
    await selectLearner(STAR);
    await press(/Continue saved Reef Builder round/);
    await boardUp();
    const opened = roundOf(STAR);
    expect(opened.level).toBe("w1-3");
    expect({ board: opened.board, fish: opened.fish, moves: opened.moves, lines: opened.lines, score: opened.score }).toEqual({ board: v2Star.state.board, fish: v2Star.state.fish, moves: v2Star.state.moves, lines: v2Star.state.lines, score: v2Star.state.score });
    expect(opened.pieces.map(p => p && CORALS[p.shape].cells)).toEqual(v2Star.state.pieces.map(p => p && p.cells));
    let n = 0;
    while (roundOf(STAR).status === "playing" && n++ < 120) await drop(STAR);
    expect(roundOf(STAR).status).toBe("cleared");
    expect(actionsOf("save-round")).toEqual([]);
    expect(JSON.stringify(sessionOf(onDisk(), STAR))).toBe(JSON.stringify(v2Star));
    await seconds(1.4);
    await waitFor(() => resultCard(), 2_000);
    await waitFor(() => !store().saving && recordOnDisk(STAR) === undefined, 2_000);
    expect(finishes(v2Star.round)).toHaveLength(1);
    expect(sessionOf(onDisk(), STAR)).toBeUndefined();
    expect(progress.gameProgress(person(STAR), "reef-builder").stars["w1-3"]).toBeGreaterThan(0);
    await close(); await launch(); await selectLearner(STAR);
    expect(pressables(/Continue saved Reef Builder round/)).toHaveLength(0);
    expect(finishes(v2Star.round)).toHaveLength(1);
  });

  it("(2, spec ~716) rollback with the W1-4 dare: played in 3D with Helper on then off, rolled back to 2D and finished, the finish is helped", async () => {
    const dare: V2Session = { version: 1, game: "reef-builder", round: "reef-dare-w14", state: v2("w1-4", 19, 2), dare: 4000 };
    family.reset(withSession(SAVE, STAR, dare));
    await launch();
    await selectLearner(STAR);
    await press(/Continue saved Reef Builder round/);
    await boardUp();
    expect(roundOf(STAR).level).toBe("w1-4");
    await drop(STAR);
    await press(/^Pause$/); await flip(/^Helper$/, true); await flip(/^Helper$/, false);
    await waitFor(() => JSON.parse(recordOnDisk(STAR) ?? "{}").helped === true, 2_000);
    await press(/^Back to level map$/);
    expect(store().reefRecords[STAR]).toMatchObject({ round: "reef-dare-w14", helped: true, dare: 4000 });
    expect(actionsOf("save-round")).toEqual([]);
    // W1 switched back off: the same round in today's 2D game.
    await close();
    arcadePlays["reef-builder"] = withReef3D(BASE, { on: new Set(["endless"]), ...reef3DParts });
    seen.store = undefined;
    await act(async () => { root = create(h(StoreProvider, null, h(Arcade), h(Probe))); });
    await waitFor(() => !!seen.store?.ready); await settle();
    await selectLearner(STAR);
    await press(/Continue saved Reef Builder round/);
    expect(board()).toHaveLength(0);
    const board2D = root!.root.findAll(n => typeof n.props.onSave === "function" && "helper" in n.props && "initial" in n.props);
    expect(board2D).toHaveLength(1);
    await waitFor(() => !!person(STAR).session?.state.helped, 1_000);
    expect(actionsOf("save-round")[0]).toMatchObject({ session: { round: "reef-dare-w14", state: { helped: true } } });
    // Finished in 2D the way a child finishes it: real taps on the 2D board, each coral then its space, to the target.
    let s2 = person(STAR).session!.state as ReefState, taps = 0;
    while (s2.status === "playing" && taps++ < 150) {
      const m = next2D(s2);
      expect(m, "a 2D move").not.toBeNull();
      const moves = s2.moves;
      await move2D(m!);
      await waitFor(() => (person(STAR).session?.state.moves ?? moves + 1) > moves || finishes("reef-dare-w14").length > 0, 2_000);
      const now = person(STAR).session?.state as ReefState | undefined;
      if (!now) break;
      s2 = now;
    }
    await waitFor(() => finishes("reef-dare-w14").length === 1, 4_000);
    expect(finishes("reef-dare-w14")).toHaveLength(1);
    expect(finishes("reef-dare-w14")[0]).toMatchObject({ dare: 4000, helped: true });
  });

  it("(1, spec ~718) loaded before ready, and a 2.5 s Helper write: Continue at the first frame resumes helped; Continue in the same session keeps the 3D moves; the finish is helped", async () => {
    // Z3: a helped same-id record and an unhelped v2 session, device reads held until the test lets them go.
    const session: V2Session = { version: 1, game: "reef-builder", round: "reef-star-w14", state: v2("w1-4", 19, 3), dare: 4000 };
    let s = createReef3D("w1-4" as never, provedReef.levels["w1-4"][2], true);
    for (let i = 0; i < 2; i++) s = reduceReef3D(s, { type: "place", ...showReef3DFit(s)! });
    family.reset(activeIs(withSession(SAVE, STAR, session), STAR));
    put(record(STAR, s, { round: "reef-star-w14", dare: 4000, helped: true }, validation.parseSave(withSession(SAVE, STAR, session))));
    double.next("get", "hold", "hold", "hold");
    arcadePlays["reef-builder"] = checkpoint();
    seen.store = undefined;
    await act(async () => { root = create(h(StoreProvider, null, h(Arcade), h(Probe))); });
    await sleep(60);
    expect(store().ready).toBe(false);
    expect(screenText()).toContain("Getting the arcade ready…");
    for (const w of [...double.waiting]) w.release();
    await waitFor(() => pressables(/Continue saved Reef Builder round/).length > 0, 2_000);
    await press(/Continue saved Reef Builder round/);
    await boardUp();
    expect(board()[0].props.helper).toBe(true);
    expect(roundOf(STAR)).toMatchObject({ helped: true, moves: 2, level: "w1-4" });
    await close();

    // Z7: a converted W1-4 dare round, not yet helped. A drop lands, then the Helper write takes 2.5 s: past the 2 s
    // bound the learner is unsure for the session, and Continue in the same session resumes the round helped, with its
    // 3D moves; the finish is helped.
    const z7: V2Session = { version: 1, game: "reef-builder", round: "reef-star-z7", state: v2("w1-4", 19, 3), dare: 4000 };
    double.reset(); double.data.set(COVE, COVE_ROW);
    family.reset(activeIs(withSession(SAVE, STAR, z7), STAR));
    await launch();
    await press(/Continue saved Reef Builder round/);
    await boardUp();
    expect(board()[0].props.helper).toBe(false);
    expect(roundOf(STAR)).toMatchObject({ helped: false, level: "w1-4" });
    expect(store().reefUnsure).not.toContain(STAR);
    await drop(STAR);
    const moves = roundOf(STAR).moves;
    await waitFor(() => JSON.parse(recordOnDisk(STAR) ?? "{}").state?.moves === moves, 2_000);
    // The Helper write is held past the 2 s bound and let go once the bound has tripped: a write slower than 2 s, as
    // with SLOW_MS, without a 0.5 s window between the flag and the write landing that a loaded host can miss.
    double.next("set", "hold");
    await press(/^Pause$/);
    const flipped = Date.now();
    await flip(/^Helper$/, true);
    expect(roundOf(STAR)).toMatchObject({ helped: true, moves });
    await waitFor(() => store().reefUnsure.includes(STAR), 8_000);
    // Wall clock against the 2 s timer: setTimeout can fire up to a millisecond before Date.now() ticks over, so allow
    // 10 ms of quantization. A mark set early (at once, or by the 0.5 s SLOW_MS path) still fails by far.
    expect(Date.now() - flipped, "the learner is marked unsure only past the 2 s bound").toBeGreaterThanOrEqual(1_990);
    expect(double.waiting.filter(w => w.method === "set"), "the Helper write is still in flight").toHaveLength(1);
    expect(JSON.parse(recordOnDisk(STAR)!).helped, "the slow write has not landed yet").toBe(false);
    await act(async () => { double.settleAll(false); });
    await press(/^Back to level map$/);
    expect(store().reefRecords[STAR]).toMatchObject({ round: "reef-star-z7", helped: true, dare: 4000 });
    await press(/Continue saved Reef Builder round/);
    await boardUp();
    expect(board()[0].props.helper).toBe(true);
    expect(roundOf(STAR)).toMatchObject({ moves, helped: true });
    await waitFor(() => JSON.parse(recordOnDisk(STAR) ?? "{}").helped === true, 3_000);
    let n = 0;
    while (roundOf(STAR).status === "playing" && n++ < 150) await drop(STAR);
    expect(roundOf(STAR).status).toBe("cleared");
    await seconds(1.4);
    await waitFor(() => resultCard(), 3_000);
    expect(finishes("reef-star-z7")).toHaveLength(1);
    expect(finishes("reef-star-z7")[0]).toMatchObject({ dare: 4000, helped: true, level: "w1-4" });
    expect(actionsOf("save-round")).toEqual([]);
  });

  it("(3, spec ~727) the family board after a new 3D Free Play round keeps five Reef rows by score, each name at its max, and lowers no one's progress", async () => {
    const before = validation.parseSave(SAVE);
    await launch();
    await pickFreePlay();
    const name = root!.root.findAll(n => n.props.accessibilityLabel === "Free-play player name")[0];
    await act(async () => { name.props.onChangeText("Tide"); });
    await startRound();
    expect(board()[0].props.best).toBeNull();
    const learner = store().save.learning?.active ?? "family";
    let n = 0;
    while (roundOf(learner).score <= 900 && roundOf(learner).status === "playing" && n++ < 150) await drop(learner);
    const score = roundOf(learner).score;
    expect(score).toBeGreaterThan(880);
    await tapFinish();
    // A clear still in flight plays out before the Finish ends the round.
    await seconds(1);
    await waitFor(() => resultCard(), 2_000);
    await waitFor(() => !store().saving, 2_000);
    expect(finishes().filter(f => (f as { level: string }).level === "endless")).toHaveLength(1);
    const after = onDisk(), rows = after.arcade!.scores.filter(s => s.game === "reef-builder");
    expect(rows).toHaveLength(5);
    expect(rows.map(r => r.score)).toEqual([...rows.map(r => r.score)].sort((a, b) => b - a));
    expect(rows.find(r => r.name === "Tide")?.score).toBe(score);
    for (const row of before.arcade!.scores.filter(s => s.game === "reef-builder")) {
      const now = rows.find(r => r.name === row.name);
      if (now) expect(now.score).toBe(row.score);
      else expect(row.score).toBeLessThanOrEqual(Math.min(...rows.map(r => r.score)));
    }
    for (const id of Object.keys(before.arcade!.people)) {
      const was = progress.gameProgress(progress.arcadeLearner(before.arcade, id), "reef-builder"), now = progress.gameProgress(progress.arcadeLearner(after.arcade, id), "reef-builder");
      expect(now.best, id).toBeGreaterThanOrEqual(was.best);
      expect(now.stars, id).toEqual(was.stars);
      expect(now.unlockedOutfits, id).toEqual(was.unlockedOutfits);
      expect(now.outfit, id).toBe(was.outfit);
    }
  });
});

describe("RB1.13 saves from before the 3D reef, with World 1 and Free Play on", () => {
  it("a 3.0.0 save and the retired-2D saves load and are stored exactly as the shipped 2D build stores them, and as before any 3D reef", async () => {
    // `read-before-rb.json`: what the Store at program/4.0 964880e4 read and stored from each, before any RB work.
    const pinned = JSON.parse(fixture("read-before-rb.json")) as Record<string, { stored: string; encoded: string; storedUnchanged: boolean; writes: number }>;
    for (const name of ["family-3.0.0-28.json", "program-4.0-87da8bdd.json", "program-4.0-964880e4.json"]) {
      const raw = fixture(name), got: unknown[] = [];
      for (const entry of ["store only", "shipped", "checkpoint"] as const) {
        family.reset(raw); double.reset(); double.data.set(COVE, COVE_ROW);
        arcadePlays["reef-builder"] = entry === "checkpoint" ? checkpoint() : PRODUCTION;
        seen.store = undefined;
        await act(async () => { root = create(entry === "store only" ? h(StoreProvider, null, h(Probe)) : h(StoreProvider, null, h(Arcade), h(Probe))); });
        await waitFor(() => !!seen.store?.ready);
        await settle(60);
        const read = { stored: sha(lessRevision(family.raw!)), encoded: sha(lessRevision(profiles.encodeSave(store().save))), storedUnchanged: family.raw === raw, writes: family.writes.length };
        if (entry === "store only") expect(read, name).toEqual({ stored: pinned[name].stored, encoded: pinned[name].encoded, storedUnchanged: pinned[name].storedUnchanged, writes: pinned[name].writes });
        else got.push({ ...read, bytes: lessRevision(family.raw!) });
        expect(double.calls.filter(c => c.method !== "get" && c.method !== "keys"), `${name} ${entry}`).toEqual([]);
        await close();
      }
      expect(got[1], name).toEqual(got[0]);
    }
  });

});

describe("RB1.13 fix round 1: the frame meter, a refused round's note, and a refused Make Ten record's bytes", () => {
  it("the board is fed the frame meter only in Little Island Dev: a family build's board never reads the frames shown on screen", async () => {
    for (const meter of [false, true]) {
      app.meter = meter;
      await launch();
      await selectLearner(STAR);
      await pickLevel("w1-2");
      await startRound();
      expect(board()[0].props.measureFrames, `meter ${meter}`).toBe(meter);
      const reads = { n: 0 };
      await act(async () => { for (let i = 0; i < 10; i++) app.gl!.onFrame({} as never, 0, 0, 1 / 60, () => { reads.n++; return undefined; }); });
      expect(reads.n, `meter ${meter}`).toBe(meter ? 10 : 0);
      await close();
    }
  });

  it("a saved round the board can't play opens a new round, and the real round notes it once in the launch log", async () => {
    await launch();
    await selectLearner(STAR);
    await pickLevel("w1-2");
    await startRound();
    const round = root!.root.findAll(n => typeof n.props.board === "function" && !!n.props.round)[0].props.round as ArcadeBoardProps;
    await close();
    const learn = reefLevels.find(l => l.id === "learn-1")!;
    const refused = () => launchNotes().filter(n => n.where === "reef-round-refused");
    const before = refused().length;
    await act(async () => { root = create(h(StoreProvider, null, reef3DParts.Board3D({ ...round, level: learn, savedReef: makeTenAtTen() as never }))); });
    await boardUp();
    expect(board()[0].props.level).toBe(learn);
    await frames(30);
    expect(refused().length - before).toBe(1);
    expect(refused()[refused().length - 1].message).toContain("learn-1");
  });

  it("a Make Ten record with a line already at exactly 10 is never offered; its bytes survive the load, the refusal and a later save of another record", async () => {
    const tens = makeTenAtTen();
    expect(validReef3DState(tens)).toBe(false);
    const raw = put(record(STAR, tens, { round: "reef-make-ten-tens" }));
    const preserved = () => [...double.data.entries()].filter(([k]) => k.startsWith(`reef-3d-preserved-${STAR}-`));
    await launch();
    await selectLearner(STAR);
    // Refused: not in memory, so never offered; the original key is left as it was and a copy is kept aside.
    expect(store().reefRecords[STAR]).toBeUndefined();
    await waitFor(() => preserved().length === 1, 2_000);
    expect(preserved()[0][1]).toBe(raw);
    expect(recordOnDisk(STAR)).toBe(raw);
    // Continue falls back to the learner's v2 session (W1-3), never the Make Ten round.
    await press(/Continue saved Reef Builder round/);
    await boardUp();
    expect(roundOf(STAR).level).toBe("w1-3");
    // A later save of another record: the converted round's own record replaces the refused one under its key, and
    // the kept copy still holds the refused record's very bytes.
    await drop(STAR);
    await waitFor(() => JSON.parse(recordOnDisk(STAR) ?? "{}").level === "w1-3", 2_000);
    expect(preserved()).toHaveLength(1);
    expect(preserved()[0][1]).toBe(raw);
    await close();
    await launch();
    await selectLearner(STAR);
    expect(preserved()).toHaveLength(1);
    expect(preserved()[0][1]).toBe(raw);
  });
});

describe("RB1.16 VoiceOver on the shared screen: Pause is read first when the sheet closes, then the board's line", () => {
  it("sends the reader to Pause as the sheet closes, and says the Helper switch only after it, once", async () => {
    app.reader = true;
    await launch(labelled);
    await selectLearner(STAR);
    await pickLevel("w1-1");
    await startRound();
    await frames(30);
    // The board's buttons are there for the reader.
    expect(shown("reef3d-reader")).toHaveLength(1);
    app.heard.length = 0;
    await press(/^Pause$/);
    await flip(/^Helper$/, true);
    await frames(60);
    expect(app.heard.filter(l => l.startsWith("say: "))).toEqual([]);
    await press(/^Resume play$/);
    expect(app.heard).toEqual(["focus: Pause"]);
    await seconds(0.5);
    const hearts = roundOf(STAR).hearts;
    expect(app.heard).toEqual(["focus: Pause", `say: Helper on, ${hearts} hearts left`]);
    await seconds(1);
    expect(app.heard).toHaveLength(2);
  });
});

describe("RB1.21 Make Ten credit through the device record and family save", () => {
  it.each([
    { kind: "clean resume", refuse: false, reopen: false, tide: false, helper: false, assisted: false },
    { kind: "first refusal after resume", refuse: true, reopen: false, tide: false, helper: false, assisted: true },
    { kind: "quit immediately after a refusal", refuse: true, reopen: true, tide: false, helper: false, assisted: true },
    { kind: "two-row tide", refuse: false, reopen: false, tide: true, helper: false, assisted: false },
    { kind: "Helper", refuse: false, reopen: false, tide: false, helper: true, assisted: true },
  ])("keeps three stars and records the correct credit after $kind", async ({ refuse, reopen, tide, helper, assisted }) => {
    const who = "family", save = validation.emptySave(), id = "learn-1", round = "make-ten-resume";
    const fresh = createReef3D(id, provedReef.levels[id][0], helper);
    const polyp = (value: number, color: number) => ({ shape: 0, value, color, source: "dealt" as const });
    const start: Reef3DState = tide ? {
      ...fresh, board: Array.from({ length: 64 }, (_, s) => s === 63 ? 0 : 1),
      appearance: Array.from({ length: 64 }, (_, s) => s === 63 ? -1 : s % 4),
      pieces: [polyp(1, 0), polyp(7, 1), polyp(6, 2)], fish: [], moves: 63, lines: 1, score: 630,
    } : { ...fresh, pieces: [polyp(6, 0), polyp(7, 1), polyp(1, 2)] };
    expect(validReef3DState(start)).toBe(true);
    family.reset(JSON.stringify(save));
    put(record(who, start, { round }, save));
    const resume = async () => {
      await launch(undefined, true);
      await press(/Continue saved Reef Builder round/);
      await boardUp();
    };
    await resume();
    expect(roundOf(who).pastTen).toBe(0);
    expect(shown("reef3d-hearts")).toHaveLength(0);
    expect(shown("reef3d-badge")).toHaveLength(0);
    if (refuse) {
      await drop(who, { slot: 1, row: 7, col: 1 });
      expect(roundOf(who)).toMatchObject({ pastTen: 1, moves: 0, helped: false });
      await waitFor(() => JSON.parse(recordOnDisk(who)!).state.pastTen === 1);
      if (reopen) {
        await close();
        await resume();
        expect(roundOf(who).pastTen).toBe(1);
      }
    }
    if (tide) {
      await drop(who, { slot: 0, row: 7, col: 7 });
      expect(roundOf(who)).toMatchObject({ tides: 1, helped: false, pastTen: 0 });
      await seconds(2);
    }
    for (let i = 0; i < 12 && roundOf(who).status === "playing"; i++) await drop(who);
    expect(roundOf(who).status).toBe("cleared");
    await seconds(1.4);
    await waitFor(() => resultCard() && !store().saving && recordOnDisk(who) === undefined);
    expect(finishes(round)).toEqual([expect.objectContaining({ level: id, stars: 3 })]);
    expect(onDisk().arcade?.people[who]?.games["reef-builder"]?.stars[id]).toBe(3);
    const learner = onDisk().learning?.people.find((p) => p.id === who);
    const credit = Object.entries(learner?.notes ?? {}).find(([key]) => key.endsWith(":num.make-ten"))?.[1];
    expect(credit).toMatchObject({ independent: assisted ? 0 : 1, helped: assisted ? 1 : 0 });
  });
});
