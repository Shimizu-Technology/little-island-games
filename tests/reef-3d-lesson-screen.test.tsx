/**
 * RB1.17 (issue #591): on the real arcade screen, Reef Builder's "Show me" sheet draws its own real-engine lesson for a
 * level that plays 3D, never the shared `Teaching.tsx` branch, and hears the 3D intro; a 2D level in the same build
 * keeps the screen's own lesson and today's intro; and with `REEF_3D` empty, as shipped, every level is exactly as
 * today. plays.tsx's real entry is rebuilt with a test switch, `withReef3D(BASE, { on, ...reef3DParts })`, so the
 * lesson is the real lazily loaded ShowMe.tsx; only the GL surface and the lagoon picture stand in.
 *
 * The arcade's real speech layer (audio.ts `useArcadeAudio`) decides what plays; only the voice player under it stands
 * in. The test switch lets the sheet play its recorded 3D line alongside the goal, the world intro's own words
 * (read from scripts/arcade-speech.json) and "Hear how to play".
 */
import { readFileSync } from "node:fs";
import React, { createContext, useContext } from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { PlayTeaching } from "../src/arcade/PlayTeaching";
import { Teaching } from "../src/arcade/Teaching";
import { arcadeGames } from "../src/arcade/registry";
import { arcadePlays, type ArcadePlay } from "../src/arcade/plays";
import { arcadeTransition } from "../src/arcade/progress";
import { StoreProvider } from "../src/state/Store";
import { emptySave } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";
import { withReef3D } from "../src/arcade/games/reef-builder/play/entry";
import { reef3DParts } from "../src/arcade/games/reef-builder/play/Round3D";
import { REEF_LESSON_FADE_MS, REEF_LESSON_LINES, REEF_LESSON_READER_LEAD_MS, REEF_LESSON_READER_STILL_MS } from "../src/arcade/games/reef-builder/play/lesson";
import { REEF_3D } from "../src/arcade/games/reef-builder/play/choose";
import type { GLFrame } from "../src/arcade/kit3d/GLStage";

await vi.hoisted(async () => {
  const { default: Module } = await import("node:module");
  const extensions = (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions;
  // The arcade's clips resolve to their paths, as Metro resolves them to asset ids.
  for (const ext of [".wav", ".m4a", ".mp3"]) extensions[ext] = (m, path) => { m.exports = path; };
});
const seen = vi.hoisted(() => ({ builtIn: [] as Record<string, unknown>[], said: [] as string[], played: [] as string[], reader: false, announced: [] as string[], timeline: [] as { type: "audio" | "announcement"; value: string }[], frame: null as GLFrame | null }));
const fade = vi.hoisted(() => ({ hold: false, pending: [] as (() => void)[] }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

vi.mock("../src/arcade/games/reef-builder/play/choose", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/arcade/games/reef-builder/play/choose")>(),
  REEF_3D: new Set(),
}));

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
    AccessibilityInfo: { sendAccessibilityEvent: () => {}, isScreenReaderEnabled: async () => seen.reader, announceForAccessibility: (line: string) => { seen.announced.push(line); seen.timeline.push({ type: "announcement", value: line }); } },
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
      timing: (_value: unknown, to?: { toValue?: number }) => ({ start: (cb?: (r: { finished: boolean }) => void) => {
        if (fade.hold && to?.toValue === 0) fade.pending.push(() => cb?.({ finished: true })); else cb?.({ finished: true });
      } }),
      spring: () => ({ start: () => {} }),
    },
    useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
    AppState: { addEventListener: () => ({ remove() {} }) },
  };
});
vi.mock("react-native-safe-area-context", async () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaInsetsContext: (await import("react")).createContext(null) }));
vi.mock("react-native-svg", () => ({
  default: "Svg", Circle: "Circle", Defs: "Defs", Ellipse: "Ellipse", G: "G", LinearGradient: "LinearGradient", Path: "Path", Rect: "Rect", Stop: "Stop",
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: "AnimatedView" },
  useSharedValue: (v: unknown) => ({ value: v }),
  useAnimatedStyle: () => ({}),
  useReducedMotion: () => false,
  cancelAnimation: () => {},
  Easing: { inOut: () => {}, out: () => {}, sin: {}, quad: {} },
  withDelay: () => 0, withRepeat: () => 0, withSequence: () => 0, withSpring: () => 0, withTiming: () => 0,
}));
vi.mock("react-native-gesture-handler", () => {
  const chain: Record<string, unknown> = new Proxy({}, { get: () => () => chain });
  return { GestureDetector: ({ children }: { children: React.ReactNode }) => children, Gesture: { Pan: () => chain } };
});
vi.mock("expo-router", () => { const navigation = { setOptions() {} }; return { router: { replace: vi.fn(), push: vi.fn() }, useNavigation: () => navigation }; });
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
// The voice player: it plays any line the speech layer hands it, while sound is on.
vi.mock("../src/components/Audio", () => {
  const AudioPreferences = createContext<{ narration?: boolean; narrationVolume?: number }>({});
  return {
    AudioPreferences,
    useSoundControls: (enabled: boolean) => {
      const { narration, narrationVolume } = useContext(AudioPreferences);
      return { play: (key: string) => {
        if (!enabled || narration === false || narrationVolume === 0) return false;
        seen.played.push(key);
        seen.timeline.push({ type: "audio", value: key });
        return true;
      }, stop() {} };
    },
  };
});
vi.mock("expo-audio", () => ({
  createAudioPlayer: () => ({ play() {}, pause() {}, remove() {}, seekTo: async () => {}, addListener: () => ({ remove() {} }) }),
  useAudioPlayer: () => ({ play() {}, pause() {} }),
}));
vi.mock("expo-haptics", () => ({ impactAsync: async () => {}, notificationAsync: async () => {}, selectionAsync: async () => {}, ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
vi.mock("../src/components/motion", () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => false }));
vi.mock("../src/components/Settings", () => ({ Settings: () => null }));
vi.mock("../src/components/SaveStatus", () => ({ SaveStatus: () => null }));
vi.mock("../src/islander/Companion", () => ({ Companion: "Companion" }));
vi.mock("../src/islander/active", () => ({ useActiveIslanderLook: () => ({ skinTone: "honey", hairStyle: "ponytail", hairColor: "espresso", outfit: "island", hat: "none", accessory: "none" }) }));
vi.mock("../src/islander/rig/Islander", () => ({ Islander: "Islander", IslanderDesk: "IslanderDesk" }));
vi.mock("../src/personalization/LearnerChip", () => ({ LearnerChip: () => null }));
vi.mock("../src/badges/ResultCard", () => ({ BadgeResultCard: () => null }));
vi.mock("../src/arcade/PlayScene", () => ({ PlayScene: "PlayScene" }));
vi.mock("../src/arcade/Teaching", () => ({ Teaching: (p: Record<string, unknown>) => { seen.builtIn.push(p); return null; } }));
vi.mock("../src/arcade/games/reef-builder/three/LagoonWorld", () => ({ LagoonWorld: class { update() {} render() {} dispose() {} } }));
vi.mock("../src/arcade/TreasureArt", () => ({ ChestArt: () => null }));
// The real speech layer, with every line it is asked for noted.
vi.mock("../src/arcade/audio", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/arcade/audio")>();
  return {
    ...real,
    useArcadeAudio: (...args: Parameters<typeof real.useArcadeAudio>) => {
      const sound = real.useArcadeAudio(...args);
      const say = Object.assign((key: string, automatic?: boolean) => { seen.said.push(key); return sound.say(key, automatic); }, { stop: sound.say.stop });
      return { ...sound, say };
    },
  };
});
vi.mock("../src/arcade/breakClock", () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
// The app stays in front for the whole test.
vi.mock("../src/arcade/loop", () => ({ useArcadeForeground: () => true }));
vi.mock("../src/arcade/games/fruit-bat-flight/Art", () => ({ ShellMedal: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/ShowMe", () => ({ CrossingLesson: () => null }));
vi.mock("../src/arcade/games/reef-builder/View", () => ({ ReefBoard: () => null }));
vi.mock("../src/arcade/games/reef-builder/play/Board3D", () => ({ ReefBoard3D: () => null }));
vi.mock("../src/arcade/games/shell-song/View", () => ({ SongBoard: () => null }));
vi.mock("../src/arcade/games/scrolling/Art", () => ({ Scenery: () => null }));
vi.mock("../src/arcade/games/scrolling/Teaching", () => ({ Rehearsal: () => null }));
vi.mock("../src/arcade/games/grid/Art", () => ({ GridBackdrop: () => null }));
vi.mock("../src/arcade/action/Art", () => ({ Scene: () => null }));
vi.mock("../src/arcade/kit3d/GLStage", () => ({ GLStage: ({ onFrame }: { onFrame: GLFrame }) => { seen.frame = onFrame; return null; } }));
vi.mock("../src/arcade/games/crab-crossing/play/scene", () => ({ CrossingStage: class { update() {} render() {} dispose() {} } }));
vi.mock("../src/arcade/games/crab-crossing/play/Surface", () => ({ CrossingSurface: () => null }));
vi.mock("../src/arcade/games/lagoon-run/three/LagoonWorld", () => ({ LagoonWorld: class { update() {} render() {} dispose() {} } }));

const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const game = arcadeGames.find(g => g.id === "reef-builder")!;
/** The words the 3D world intro speaks, as the speech manifest has them. */
const INTRO_WORDS = (JSON.parse(readFileSync("scripts/arcade-speech.json", "utf8")) as Record<string, string>)["arcade-reef-intro-3d"]!;
const PRODUCTION: ArcadePlay = arcadePlays["reef-builder"];
const { savedRound: _shipped, ...BASE } = PRODUCTION;
let root: ReturnType<typeof TestRenderer.create> | undefined;
const wait = (ms: number) => act(async () => { await new Promise(done => setTimeout(done, ms)); });

beforeEach(() => {
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  seen.builtIn = []; seen.said = []; seen.played = []; seen.reader = false; seen.announced = []; seen.timeline = []; seen.frame = null; fade.hold = false; fade.pending = [];
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  db.raw = JSON.stringify({ ...emptySave(), learning });
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  arcadePlays["reef-builder"] = PRODUCTION;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const pressables = (match: (n: ReactTestInstance) => boolean) => root!.root.findAll(n => typeof n.props.onPress === "function" && !n.props.disabled && match(n));
async function press(found: ReactTestInstance[], what: string) {
  expect(found.length, what).toBeGreaterThan(0);
  await act(async () => { found[0].props.onPress(); });
  await wait(400);
}
async function openLevel(id: string, tab: string) {
  const tabs = root!.root.findAll(n => n.props.testID === "arcade-world-tabs")[0];
  await press(tabs.findAll(n => typeof n.props.onPress === "function" && textOf(n).trim() === tab), `${tab} tab`);
  await press(pressables(n => n.props.testID === `level-${id}`), id);
}
const framed = () => root!.root.findAll(n => n.type === PlayTeaching);
const reefLesson = () => root!.root.findAll(n => n.props.testID === "reef-lesson" && typeof n.type === "string");
const showMeButton = () => pressables(n => /How to play · show me/.test(textOf(n)));
const closeButton = () => pressables(n => n.props.accessibilityLabel === "Close Show me");
const mapButton = () => pressables(n => n.props.accessibilityLabel === "Map");
const hear = () => pressables(n => /^Hear how to play$/.test(textOf(n).trim()));
async function mount(play: ArcadePlay) {
  arcadePlays["reef-builder"] = play;
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>); });
  await wait(50);
}
/**
 * The Reef picture loads lazily (Round3D.tsx's React.lazy), so on a cold module cache it can mount after the sheet:
 * waits for it, up to a bound, and fails if it never comes, so a slow import never reads as a missing lesson.
 */
const REEF_PICTURE_WAIT_MS = 20_000;
async function untilReefPicture() {
  const from = Date.now();
  while (reefLesson().length === 0 && Date.now() - from < REEF_PICTURE_WAIT_MS) await wait(50);
  expect(reefLesson(), `the Reef picture mounts within ${REEF_PICTURE_WAIT_MS} ms`).toHaveLength(1);
}
/**
 * Opens "Show me" on a level (or Free Play), and says which lesson the sheet drew and which key it spoke. `reef`: the
 * level plays 3D, so the sheet waits for Reef's own picture before its words are read and "Hear" is pressed.
 */
async function showMeOn(id: string | "endless", tab = "World 1", reef = false) {
  seen.said = []; seen.played = []; seen.builtIn = [];
  if (id === "endless") await press(pressables(n => /^Play freely$/.test(textOf(n).trim())), "Play freely");
  else await openLevel(id, tab);
  await press(showMeButton(), `Show me on ${id}`);
  await wait(50);
  if (reef) await untilReefPicture();
  const sheet = root!.root.findAll(n => n.props.title === "Show me" && n.props.overGame === true && typeof n.type !== "string")[0]!;
  const drawn = { own: framed().length === 1 && reefLesson().length === 1, builtIn: sheet.props.children.type === Teaching && seen.builtIn.length > 0, said: [...seen.said], played: [...seen.played], words: [] as string[] };
  if (drawn.own) {
    // "Hear how to play" asks for the same 3D key; whether it plays, the sheet's words stay on screen.
    await press(hear(), "Hear how to play");
    drawn.said = [...seen.said];
    drawn.played = [...seen.played];
    drawn.words = framed().flatMap(n => n.findAll(c => (c.type as unknown) === "Text").map(textOf)).filter(Boolean);
  }
  await press(closeButton(), "Close Show me");
  await press(mapButton(), "Back to the map");
  return drawn;
}

it("a 3D World 1 level and 3D Free Play: Reef Builder's own lesson inside PlayTeaching, never Teaching.tsx, and the 3D intro", async () => {
  await mount(withReef3D(BASE, { on: new Set(["w1", "endless"]), ...reef3DParts }));
  for (const id of ["w1-1", "w1-6", "endless"] as const) {
    const drawn = await showMeOn(id, "World 1", true);
    // The same line plays when the sheet opens and when "Hear how to play" is pressed.
    expect(drawn, id).toEqual({ own: true, builtIn: false, said: ["arcade-reef-intro-3d", "arcade-reef-intro-3d"], played: ["arcade-reef-intro-3d", "arcade-reef-intro-3d"], words: expect.arrayContaining(["Fill a line. Let the fish swim free.", INTRO_WORDS, "Hear how to play"]) });
  }
});

it("in the same build, a 2D World 2 level and Make Ten keep the screen's own lesson with today's props and today's intros", async () => {
  await mount(withReef3D(BASE, { on: new Set(["w1", "endless"]), ...reef3DParts }));
  const w2 = await showMeOn("w2-3", "World 2");
  expect(w2).toEqual({ own: false, builtIn: true, said: ["arcade-reef-intro"], played: ["arcade-reef-intro"], words: [] });
  await openLevel("w2-3", "World 2");
  await press(showMeButton(), "Show me on w2-3");
  expect(Object.keys(seen.builtIn.at(-1)!).sort()).toEqual(["game", "learning", "onHear", "onPlay"]);
});

it("Make Ten switched on keeps the screen's own lesson until RB1.21 brings its own, and hears its 3D totals line", async () => {
  await mount(withReef3D(BASE, { on: new Set(["learn"]), ...reef3DParts }));
  const drawn = await showMeOn("learn-1", "Discover");
  expect(drawn).toEqual({ own: false, builtIn: true, said: ["arcade-reef-ten-3d"], played: ["arcade-reef-ten-3d"], words: [] });
});

const intro = { type: "audio", value: "arcade-reef-intro-3d" };
const still = (i: number) => root!.root.findAll(n => typeof n.type === "string" && n.props.testID === `reef-lesson-still-${i}`);
const drawLesson = () => act(async () => { seen.frame!({} as never, 390, 844, 0); });

async function openReaderLesson(narration: boolean, narrationVolume = 0.75, fromPause = false) {
  seen.reader = true;
  const save = JSON.parse(db.raw!);
  const arcade = fromPause ? arcadeTransition(save.arcade, "tester", { type: "coached", game: "reef-builder" }) : save.arcade;
  db.raw = JSON.stringify({ ...save, arcade, settings: { ...save.settings, sound: true, narration, narrationVolume } });
  await mount(withReef3D(BASE, { on: new Set(["w1", "endless"]), ...reef3DParts }));
  await openLevel("w1-1", "World 1");
  if (fromPause) {
    await press(pressables(n => /^Let.s play$/.test(textOf(n).trim())), "Start");
    await press(pressables(n => n.props.accessibilityLabel === "Pause"), "Pause");
    expect(reefLesson()).toHaveLength(0);
    seen.timeline = [];
    seen.said = [];
    await press(pressables(n => textOf(n).trim() === "How to play"), "How to play from Pause");
  } else {
    await press(showMeButton(), "Show me");
  }
  await untilReefPicture();
  expect(still(0)).toHaveLength(1);
  expect(seen.frame).toBeTypeOf("function");
}

it("VoiceOver hears only the recorded intro on open and Hear while the stills advance", async () => {
  await openReaderLesson(true);
  expect(seen.timeline).toEqual([intro]);
  await drawLesson();
  await wait(REEF_LESSON_READER_LEAD_MS + 100);
  expect(seen.timeline).toEqual([intro]);

  await press(hear(), "Hear how to play");
  expect(seen.timeline).toEqual([intro, intro]);
  await wait(REEF_LESSON_READER_STILL_MS + REEF_LESSON_FADE_MS + 100);
  expect(still(1)).toHaveLength(1);
  await drawLesson();
  expect(seen.timeline).toEqual([intro, intro]);
  await press(closeButton(), "Close Show me");
  await wait(REEF_LESSON_READER_LEAD_MS + 100);
  expect(seen.timeline).toEqual([intro, intro]);
});

it.each([[false, 0.75], [true, 0]])("VoiceOver says the drawn steps in order with narration %s and volume %s", async (narration, volume) => {
  await openReaderLesson(narration, volume);
  await press(hear(), "Hear how to play");
  expect(seen.timeline).toEqual([]);
  await drawLesson();
  await wait(REEF_LESSON_READER_LEAD_MS + 100);
  const lift = { type: "announcement", value: REEF_LESSON_LINES.lift };
  expect(seen.timeline).toEqual([lift]);
  await wait(REEF_LESSON_READER_STILL_MS + REEF_LESSON_FADE_MS + 100);
  expect(still(1)).toHaveLength(1);
  expect(seen.timeline).toEqual([lift]);
  await drawLesson();
  await wait(40);
  expect(seen.timeline).toEqual([lift, { type: "announcement", value: REEF_LESSON_LINES.light }]);
  await press(closeButton(), "Close Show me");
  expect(seen.played).toEqual([]);
});

it.each([true, false])("Pause → How to play has one Reef narration path with narration %s", async (narration) => {
  await openReaderLesson(narration, 0.75, true);
  expect(seen.said).toEqual(["arcade-reef-intro-3d"]);
  expect(seen.timeline).toEqual(narration ? [intro] : []);

  await drawLesson();
  await wait(REEF_LESSON_READER_LEAD_MS + 100);
  const lift = { type: "announcement", value: REEF_LESSON_LINES.lift };
  expect(seen.timeline).toEqual(narration ? [intro] : [lift]);
  await wait(REEF_LESSON_READER_STILL_MS + REEF_LESSON_FADE_MS + 100);
  expect(still(1)).toHaveLength(1);
  await drawLesson();
  await wait(40);
  expect(seen.timeline).toEqual(narration ? [intro] : [lift, { type: "announcement", value: REEF_LESSON_LINES.light }]);

  await press(closeButton(), "Close Show me");
  expect(pressables(n => textOf(n).trim() === "Resume play").length).toBeGreaterThan(0);
});

it("with REEF_3D empty, as shipped: every world's level and Free Play show Teaching.tsx and hear today's intro", async () => {
  expect(REEF_3D.size).toBe(0);
  await mount(PRODUCTION);
  for (const [id, tab] of [["w1-1", "World 1"], ["w2-3", "World 2"], ["endless", ""]] as const) {
    const drawn = await showMeOn(id, tab);
    // Nothing new reaches a player: today's recorded intro plays.
    expect(drawn, id).toEqual({ own: false, builtIn: true, said: ["arcade-reef-intro"], played: ["arcade-reef-intro"], words: [] });
  }
});
