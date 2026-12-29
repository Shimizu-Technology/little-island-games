/**
 * Canoe Cargo CC1.16 groundwork (part of #264): a game may keep the screen's built-in lesson on some levels.
 *
 * The arcade screen now asks an optional `ownLesson(level)` on the play entry before it frames the "Show me" lesson
 * with `PlayTeaching`. No entry sets it yet, so on the real screen every game, every level and Free Play, alone and
 * (where the game has a two-player match) together, must draw the same lesson with the same inputs as before. With
 * every 3D switch empty, the "before" is the rule the screen had until now: a game with `Teach` draws it inside
 * `PlayTeaching`, and any other game draws the built-in `Teaching`. Palm Patrol has no switch left (PP1.17): it
 * always has `Teach`, so it draws its lesson inside `PlayTeaching` too. Canoe Cargo has no switch since its 2D game
 * was retired (CC1.18), nor Beach Ball since BB1.25, nor Fruit Bat Flight since p1.13: each is drawn as it ships.
 */
import React, { createContext } from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { PlayTeaching } from "../src/arcade/PlayTeaching";
import { LessonFirstFrame } from "../src/arcade/LessonFirstFrame";
import { Teaching } from "../src/arcade/Teaching";
import { arcadeGames } from "../src/arcade/registry";
import { arcadePlays } from "../src/arcade/plays";
import { arcadeIds, playableArcadeIds, type ArcadeGame, type ArcadeId, type ArcadeLevel, type PlayableArcadeId } from "../src/arcade/types";
import { CROSSING_3D } from "../src/arcade/games/crab-crossing/play/choose";
import { StoreProvider } from "../src/state/Store";
import { emptySave } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";
import { gameMarks, shippedLevelIds, worldOneFirstMarks, type GameMarks } from "./helpers/game-marks";
import { dressWorldOneFirst, WORLD_ONE_FIRST_ID } from "./helpers/world-one-first";

const db = vi.hoisted(() => ({ raw: null as string | null }));
/** The switch modules this file has emptied, by path, in the order they first loaded. */
const emptied = vi.hoisted(() => [] as string[]);

// Each module that holds a 3D switch is emptied as it first loads. A module runs only after the modules it imports,
// so the play entries in plays.tsx, which read some switches while they are built, are built from empty switches.
// Every test file loads its own copy of these modules, so no other file sees the emptied switches.
vi.mock("../src/arcade/games/canoe-cargo/play/Backdrop", () => ({ CargoScene: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/choose", async importOriginal => {
  const real = await importOriginal<typeof import("../src/arcade/games/crab-crossing/play/choose")>();
  (real.CROSSING_3D as Set<string>).clear(); emptied.push("crab-crossing"); return real;
});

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
      timing: () => ({ start: (cb?: (r: { finished: boolean }) => void) => cb?.({ finished: true }) }),
      spring: () => ({ start: () => {} }),
    },
    useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
    AppState: { addEventListener: () => ({ remove() {} }) },
  };
});
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock("react-native-svg", () => ({
  default: "Svg", Circle: "Circle", Defs: "Defs", Ellipse: "Ellipse", G: "G", LinearGradient: "LinearGradient", Path: "Path", Rect: "Rect", Stop: "Stop",
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: "AnimatedView" },
  useSharedValue: (v: unknown) => ({ value: v }),
  useAnimatedStyle: () => ({}),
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
vi.mock("../src/components/Audio", () => ({ AudioPreferences: createContext({}) }));
vi.mock("../src/components/motion", () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => false }));
vi.mock("../src/components/Settings", () => ({ Settings: () => null }));
vi.mock("../src/components/SaveStatus", () => ({ SaveStatus: () => null }));
vi.mock("../src/islander/Companion", () => ({ Companion: "Companion" }));
vi.mock("../src/islander/active", () => ({ useActiveIslanderLook: () => ({ skinTone: "honey", hairStyle: "ponytail", hairColor: "espresso", outfit: "island", hat: "none", accessory: "none" }) }));
vi.mock("../src/islander/rig/Islander", () => ({ Islander: "Islander", IslanderDesk: "IslanderDesk" }));
vi.mock("../src/personalization/LearnerChip", () => ({ LearnerChip: () => null }));
vi.mock("../src/badges/ResultCard", () => ({ BadgeResultCard: () => null }));
vi.mock("../src/arcade/PlayScene", () => ({ PlayScene: "PlayScene" }));
vi.mock("../src/arcade/Teaching", () => ({ Teaching: () => null }));
vi.mock("../src/arcade/TreasureArt", () => ({ ChestArt: () => null }));
vi.mock("../src/arcade/audio", () => ({ useArcadeAudio: () => ({ say() {}, tone() {} }) }));
vi.mock("../src/arcade/breakClock", () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
// The app stays in front for the whole test.
vi.mock("../src/arcade/loop", () => ({ useArcadeForeground: () => true }));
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
/** The props a test can compare: every value that is not a callback or the lesson inside the frame. */
const plain = (props: Record<string, unknown>) => Object.fromEntries(Object.entries(props).filter(([key, value]) => key !== "children" && typeof value !== "function"));
const callbacks = (props: Record<string, unknown>) => Object.keys(props).filter(key => typeof props[key] === "function").sort();
let root: ReturnType<typeof TestRenderer.create> | undefined;

beforeEach(() => {
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // A child on their own profile, with Helper off.
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  db.raw = JSON.stringify({ ...emptySave(), learning });
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function press(found: ReactTestInstance[], what: string) {
  expect(found.length, what).toBeGreaterThan(0);
  await act(async () => { found[0].props.onPress(); });
}
const pressable = (match: (n: ReactTestInstance) => boolean) => root!.root.findAll(n => typeof n.props.onPress === "function" && !n.props.disabled && match(n));
/** The lesson element the screen hands its "Show me" sheet now, whether or not the sheet is open. */
const showMe = () => {
  const sheets = root!.root.findAll(n => n.props.title === "Show me" && n.props.overGame === true && typeof n.type !== "string");
  expect(sheets.length).toBe(1);
  return sheets[0].props.children as React.ReactElement<Record<string, unknown>>;
};

const gameOf = (id: ArcadeId) => arcadeGames.find(game => game.id === id)!;
/** Each game's own levels (56, or World 1's 8 for a game marked World-1-first) and Free Play, alone, and together too for a game with a two-player match. */
const lessonCount = (ids: readonly PlayableArcadeId[], marks: GameMarks) => ids.reduce((n, id) => n + (shippedLevelIds(id, marks).length + 1) * (arcadePlays[id].familyMatch ? 2 : 1), 0);

/** Opens one game's screen and checks its lesson on each of its levels and Free Play, and counts the places checked. */
async function lessonsOnScreen(game: ArcadeGame) {
  let checked = 0;
  const play = arcadePlays[game.id];
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/></StoreProvider>); });
  await act(async () => { await new Promise(done => setTimeout(done, 20)); });
  // On the level map there is no level, and the sheet is handed the lesson the screen has always chosen there.
  expect(showMe().type, `${game.id} map`).toBe(play.Teach ? PlayTeaching : Teaching);
  // Only a game with a two-player match can be played together on this screen.
  const modes = play.familyMatch ? [false, true] : [false];
  for (const level of [...play.levels, "endless"] as (ArcadeLevel | "endless")[]) {
    const where = `${game.id} ${level === "endless" ? level : level.id}`;
    if (level === "endless") await press(pressable(n => /^Play freely$/.test(textOf(n).trim())), `${where} Play freely`);
    else {
      // The map shows one world at a time, so the child picks the level's world first.
      const index = game.worlds.findIndex(world => world.id === level.world), tab = game.worlds[index].learning ? "Discover" : `World ${index + 1}`;
      const tabs = root!.root.findAll(n => n.props.testID === "arcade-world-tabs")[0];
      await press(tabs.findAll(n => typeof n.props.onPress === "function" && textOf(n).trim() === tab), `${where} world`);
      await press(pressable(n => n.props.testID === `level-${level.id}`), `${where} level`);
    }
    for (const together of modes) {
      if (play.familyMatch) {
        const setup = root!.root.findAll(n => typeof n.props.onMode === "function");
        expect(setup.length, where).toBeGreaterThan(0);
        await act(async () => { setup[0].props.onMode(together ? "together" : "solo"); });
      }
      const at = `${where} ${together ? "together" : "alone"}`;
      const learning = level !== "endless" && level.world === "learn";
      const goal = play.goal?.(level, together) ?? (level === "endless" ? "Make it your own." : level.goals[0]);
      const lesson = showMe();
      if (play.Teach) {
        expect(lesson.type, at).toBe(PlayTeaching);
        expect(plain(lesson.props), at).toEqual({ goal, detail: play.teachingDetail?.(learning, together, level) ?? "" });
        expect(callbacks(lesson.props), at).toEqual(["onHear", "onPlay"]);
        // The lesson sits in its first-frame cover (LessonFirstFrame), which is handed the same `active`.
        const frame = lesson.props.children as React.ReactElement<Record<string, unknown>>;
        expect(frame.type, at).toBe(LessonFirstFrame);
        expect([frame.props.active, frame.props.held], at).toEqual([false, false]);
        const inner = frame.props.children as React.ReactElement<Record<string, unknown>>;
        expect(inner.type, at).toBe(play.Teach);
        // The sheet is closed, so the lesson is not active.
        expect(plain(inner.props), at).toEqual({ learning, together, goal, outfit: "island", active: false, level });
        expect(callbacks(inner.props), at).toEqual(["onTone"]);
      } else {
        expect(lesson.type, at).toBe(Teaching);
        expect(plain(lesson.props), at).toEqual({ game, learning });
        expect(callbacks(lesson.props), at).toEqual(["onHear", "onPlay"]);
      }
      checked++;
    }
    await press(pressable(n => n.props.accessibilityLabel === "Map"), `${where} back to the map`);
  }
  await act(async () => { root!.unmount(); });
  root = undefined;
  return checked;
}

describe("ownLesson opt-in on the real arcade screen", () => {
  it("runs with every 3D switch empty from before the play entries are built", () => {
    expect([...emptied]).toEqual(["crab-crossing"]);
    expect(CROSSING_3D.size).toBe(0);
  });

  it("leaves every play entry without ownLesson, so no game changes in this step", () => {
    const entries = Object.entries(arcadePlays);
    // Every playable game has an entry; a switched-off game may have one early, and no entry names an unknown game.
    for (const id of playableArcadeIds) expect(arcadePlays[id], id).toBeDefined();
    for (const [id] of entries) expect(arcadeIds as readonly string[]).toContain(id);
    for (const [id, play] of entries) expect(play.ownLesson, id).toBeUndefined();
  });

  // One case for each game, so a slow machine or a new game never takes the whole file past one timeout; each case has
  // vitest.config.mts's timeout (the slowest game took about 35 s on a loaded machine). Each game's count is kept only
  // once its case has passed (a retry starts without it), so the total below matches only if every game's case ran and
  // passed.
  const checkedBy = new Map<PlayableArcadeId, number>();
  it.each(playableArcadeIds)("draws the same lesson with the same inputs for %s, each level and Free Play, alone and together", async id => {
    checkedBy.delete(id);
    checkedBy.set(id, await lessonsOnScreen(gameOf(id)));
  });

  it("drew every game's lessons: each game's case passed, and the places checked add up", () => {
    expect([...checkedBy.keys()].sort()).toEqual([...playableArcadeIds].sort());
    const checked = [...checkedBy.values()].reduce((sum, n) => sum + n, 0);
    // Every playable game's own levels (56 today) and Free Play, alone, and together for each game with a two-player match.
    expect(checked).toBe(lessonCount(playableArcadeIds, gameMarks));
  });

  it("draws the test World-1-first entry's World 1 and Free Play lessons, and fails a game that isn't marked and lacks levels", async () => {
    const restore = dressWorldOneFirst(arcadePlays);
    try {
      expect(arcadePlays[WORLD_ONE_FIRST_ID].levels).toHaveLength(8);
      const checked = await lessonsOnScreen(gameOf(WORLD_ONE_FIRST_ID));
      expect(checked).toBe(lessonCount([WORLD_ONE_FIRST_ID], worldOneFirstMarks()));
      expect(checked).not.toBe(lessonCount([WORLD_ONE_FIRST_ID], gameMarks));
    } finally { restore(); }
  });
});
