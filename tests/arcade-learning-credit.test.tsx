/**
 * Arcade learning levels record their learning (slice shared.arcade-learning-credit).
 *
 * A child clears a Number Lagoon level (Crab Crossing's learning world) on the real arcade screen and the real store.
 * The cleared round adds one learning record for the level's skill to the child's notes, under the same practice game
 * and stage the old warmup path used, marked helped when the round was helped. It is credited once per round, only for a
 * cleared learning level, never for Endless or a lost round, and never from a stale restore generation. No completion
 * reward is added: a cleared learning level already earns its arcade badge credit from its stars.
 *
 * The crossing board is a stand-in that reports the result the test gives it; everything from `onResult` on is real.
 */
import React, { createContext, useEffect, useRef } from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadeGames } from "../src/arcade/registry";
import type { ArcadeResult } from "../src/arcade/types";
import { StoreProvider, useStore } from "../src/state/Store";
import { applyArcadeLearning } from "../src/state/arcadeLearningAction";
import { emptySave, parseSave, type Save } from "../src/state/validation";
import { encodeSave } from "../src/state/profiles";
import { addLearner, selectLearner } from "../src/learn/learners";
import { personFor } from "../src/personalization/model";

const db = vi.hoisted(() => ({ raw: null as string | null }));
const app = vi.hoisted(() => ({ foreground: null as null | ((value: boolean) => void) }));
// Every finish that reaches the store, in order, so a test knows the round id the screen made.
const saves = vi.hoisted(() => ({ finishes: [] as { type: "finish"; round: string; level: string; stars: number }[] }));
// The stand-in crossing board: the test ends the round with a result, and the board reports it once through `onResult`.
const board = vi.hoisted(() => ({ end: null as null | ((result: ArcadeResult, helped?: boolean) => void), report: null as null | ((result: ArcadeResult, helped?: boolean) => void) }));

vi.mock("../src/state/storage", () => ({
  storage: { get: async () => db.raw, set: async (raw: string) => { db.raw = raw; }, preserve: async () => {} },
}));
vi.mock("../src/arcade/saveAction", async importOriginal => {
  const real = await importOriginal<typeof import("../src/arcade/saveAction")>();
  return {
    ...real,
    applyArcadeAction: (...args: Parameters<typeof real.applyArcadeAction>) => {
      const next = real.applyArcadeAction(...args);
      if (args[1].type === "finish" && next !== args[0]) saves.finishes.push(args[1] as never);
      return next;
    },
  };
});
vi.mock("../src/arcade/games/crab-crossing/play/Board", async () => {
  const { useEffect: effect } = await import("react");
  function CrossingBoard({ onResult }: { onResult: (r: ArcadeResult, helped?: boolean) => void }) {
    effect(() => { board.end = (result, helped) => onResult(result, helped); board.report = board.end; return () => { board.end = null; }; }, [onResult]);
    return null;
  }
  return { CrossingBoard };
});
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
  default: "Svg", Circle: "Circle", Defs: "Defs", Ellipse: "Ellipse", G: "G", LinearGradient: "LinearGradient", Path: "Path", Rect: "Rect", Stop: "Stop", Text: "SvgText",
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: "AnimatedView", createAnimatedComponent: (c: unknown) => c },
  createAnimatedComponent: (c: unknown) => c,
  useSharedValue: (value: unknown) => useRef({ value, set(next: unknown) { this.value = next; } }).current,
  useAnimatedRef: () => useRef(null),
  useAnimatedReaction: () => {},
  useAnimatedStyle: () => ({}),
  useDerivedValue: (f: () => unknown) => ({ value: f() }),
  measure: () => null,
  runOnJS: (f: (...args: unknown[]) => unknown) => f,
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
// Reef Builder's "Show me" is the shared teaching page: here, only its play button.
vi.mock("../src/arcade/Teaching", async () => {
  const { createElement } = await import("react");
  return { Teaching: ({ onPlay }: { onPlay: () => void }) => createElement("Pressable", { onPress: onPlay, accessibilityLabel: "I’m ready" }) };
});
vi.mock("../src/arcade/TreasureArt", () => ({ ChestArt: () => null }));
vi.mock("../src/arcade/audio", () => ({ useArcadeAudio: () => ({ say() {}, tone() {} }) }));
vi.mock("../src/arcade/breakClock", () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
// The app in front, until the test sends it to the background and back.
vi.mock("../src/arcade/loop", async importOriginal => {
  const { useState } = await import("react");
  return { ...await importOriginal<typeof import("../src/arcade/loop")>(), useArcadeForeground: () => { const [front, set] = useState(true); app.foreground = set; return front; } };
});
vi.mock("../src/arcade/games/fruit-bat-flight/Art", () => ({ ShellMedal: () => null }));
vi.mock("../src/arcade/games/fruit-bat-flight/FlightCanvasBoard", () => ({ FlightCanvasBoard: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/ShowMe", () => ({ CrossingLesson: () => null }));
vi.mock("../src/arcade/games/crab-crossing/audioRuntime", () => ({ useCrabCues: () => () => {} }));
vi.mock("../src/arcade/games/shell-song/View", () => ({ SongBoard: () => null }));
vi.mock("../src/arcade/games/canoe-cargo/Art", () => ({ CargoScene: () => null }));
vi.mock("../src/arcade/games/canoe-cargo/View", () => ({ CargoBoard: () => null }));
vi.mock("../src/arcade/games/scrolling/Art", () => ({ Scenery: () => null }));
vi.mock("../src/arcade/games/scrolling/Teaching", () => ({ Rehearsal: () => null }));
vi.mock("../src/arcade/games/rail-parade/View", () => ({ RailBoard: () => null }));
vi.mock("../src/arcade/games/grid/Art", () => ({ GridBackdrop: () => null }));
vi.mock("../src/arcade/games/grid/Teaching", () => ({ GridTeaching: () => null }));
vi.mock("../src/arcade/action/Art", () => ({ Scene: () => null }));
vi.mock("../src/arcade/action/Teaching", () => ({ Demo: () => null, actionInstruction: () => "" }));
vi.mock("../src/arcade/action/Playfield", () => ({ BeachBoard: () => null, PalmBoard: () => null }));
vi.mock("../src/arcade/kit3d/GLStage", () => ({ GLStage: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/scene", () => ({ CrossingStage: class { update() {} render() {} dispose() {} } }));
vi.mock("../src/arcade/games/crab-crossing/play/Surface", () => ({ CrossingSurface: () => null }));
vi.mock("../src/arcade/games/lagoon-run/three/LagoonWorld", () => ({ LagoonWorld: class { update() {} render() {} dispose() {} } }));

const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const latest = { save: null as Save | null, store: null as null | ReturnType<typeof useStore> };
function SaveProbe() { const store = useStore(), { save } = store; useEffect(() => { latest.save = save; latest.store = store; }, [save, store]); return null; }
let root: ReturnType<typeof TestRenderer.create> | undefined;

beforeEach(() => {
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // Fixed but never repeating, so two rounds started in the same millisecond still get different ids.
  let draw = 0;
  vi.spyOn(Math, "random").mockImplementation(() => (draw = (draw + 0.618034) % 1));
  latest.save = null; latest.store = null; saves.finishes = []; board.end = null; board.report = null;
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

const pressables = (label: RegExp) => root!.root.findAll(n => typeof n.props.onPress === "function" && !n.props.disabled && (label.test(textOf(n)) || label.test(String(n.props.accessibilityLabel ?? ""))));
async function press(label: RegExp) {
  const found = pressables(label);
  expect(found.length, String(label)).toBeGreaterThan(0);
  await act(async () => { found[0].props.onPress(); });
}
const resultCard = () => root!.root.findAll(n => n.props.testID === "arcade-result-card");
const tester = (save: Save) => save.learning!.people.find(p => p.id === "tester")!;
const NOTE = "quick-practice:easy:num.number-line";
const cleared: ArcadeResult = { cleared: true, outcome: "cleared", stars: 3, score: 120, detail: "Home by the sea!" };
const lost: ArcadeResult = { cleared: false, outcome: "game-over", stars: 0, score: 40, detail: "Try again" };

async function openCrossing() {
  const game = arcadeGames.find(g => g.id === "crab-crossing")!;
  await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={game}/><SaveProbe/></StoreProvider>); });
}
/** Number Lagoon is the map's learning world, its tab "Discover". */
async function pick(level: string) {
  const tabs = root!.root.findAll(n => n.props.testID === "arcade-world-tabs")[0];
  const tab = level === "endless" ? null : level.startsWith("learn-") ? "Discover" : `World ${Number(level[1])}`;
  if (tab) await act(async () => { tabs.findAll(n => typeof n.props.onPress === "function" && textOf(n) === tab)[0].props.onPress(); });
  if (level === "endless") return press(/^Play freely$/);
  await act(async () => { root!.root.findAll(n => n.props.testID === `level-${level}` && typeof n.props.onPress === "function")[0].props.onPress(); });
}
async function startRound() {
  if (pressables(/Show me & play/).length) { await press(/Show me & play/); await press(/I.m ready/); }
  else await press(/^Play$|^Start$/);
  expect(board.end, "the crossing board is playing").not.toBeNull();
}
async function finish(result: ArcadeResult, helped = false) {
  await act(async () => { board.end!(result, helped); });
  expect(resultCard()).toHaveLength(1);
}
/** Everything in the learner list except the tester's notes and skills, which the credit may change. */
const learningApartFromCredit = (save: Save) => ({ ...save.learning!, people: save.learning!.people.map(p => p.id === "tester" ? { ...p, notes: {}, skills: {} } : p) });

describe("a cleared Number Lagoon level records its learning", () => {
  it("clearing learn-1 adds one independent learning record for its skill, as well as the practice note", async () => {
    await openCrossing();
    const before = latest.save!;
    expect(tester(before).notes).toEqual({});
    await pick("learn-1"); await startRound(); await finish(cleared);
    const after = latest.save!, round = saves.finishes[0].round;
    expect(saves.finishes).toMatchObject([{ level: "learn-1", stars: 3 }]);
    // The practice note always landed.
    expect(after.practiceNotes?.["num.number-line"]).toEqual({ independent: 1, helped: 0 });
    // The learning record is what was missing.
    expect(tester(after).notes[NOTE]).toMatchObject({ independent: 1, helped: 0, rounds: [round], items: [`${round}:arcade-level`] });
    expect(tester(after).notes[NOTE].days).toHaveLength(1);
    expect(Object.keys(tester(after).notes)).toEqual([NOTE]);
    expect(tester(after).skills["num.number-line"]).toMatchObject({ tries: 1, right: 1 });
    // Nothing else in the learner list changed.
    expect(learningApartFromCredit(after)).toEqual(learningApartFromCredit(before));
  });

  it("a helped round is recorded as helped: no independent credit, no ready-for-next day or round", async () => {
    await openCrossing(); await pick("learn-2"); await startRound(); await finish(cleared, true);
    const round = saves.finishes[0].round, note = tester(latest.save!).notes[NOTE];
    expect(note).toEqual({ independent: 0, helped: 1, days: [], rounds: [], items: [`${round}:arcade-level`] });
    expect(latest.save!.practiceNotes?.["num.number-line"]).toEqual({ independent: 0, helped: 1 });
  });

  it("Helper switched on for the round counts it helped too", async () => {
    await openCrossing(); await pick("learn-1");
    await act(async () => { latest.store!.arcade({ type: "helper", value: true }, { epoch: latest.store!.epoch, learner: "tester" }); });
    await startRound(); await finish(cleared);
    expect(tester(latest.save!).notes[NOTE]).toMatchObject({ independent: 0, helped: 1 });
  });

  it("the written save is the existing note shape and parses as it is", async () => {
    await openCrossing(); await pick("learn-1"); await startRound(); await finish(cleared);
    const after = latest.save!;
    expect(Object.keys(tester(after).notes[NOTE]).sort()).toEqual(["days", "helped", "independent", "items", "rounds"]);
    expect(parseSave(encodeSave(after)).learning).toEqual(after.learning);
    expect(parseSave(db.raw!).learning).toEqual(after.learning);
  });

  it("adds no completion reward of its own: the cleared level's arcade badge credit is the only new milestone", async () => {
    await openCrossing();
    const before = personFor(latest.save!, "tester").milestones;
    await pick("learn-1"); await startRound(); await finish(cleared);
    const added = personFor(latest.save!, "tester").milestones.filter(m => !before.includes(m));
    expect(added).toEqual(["arcade:crab-crossing:learn-1"]);
  });
});

describe("one credit per round", () => {
  it("a repeated onResult, and a replayed store call, add nothing more", async () => {
    await openCrossing(); await pick("learn-1"); await startRound(); await finish(cleared);
    const round = saves.finishes[0].round, once = latest.save!;
    await act(async () => { board.report!(cleared, false); });
    let replay = true;
    await act(async () => { replay = latest.store!.recordArcadeLearning({ game: "crab-crossing", level: "learn-1", round, skill: "num.number-line", helped: false, config: { enabled: true, subject: "math", limit: 10, operation: "mixed" } }, latest.store!.epoch); });
    expect(replay).toBe(false);
    // The same round under another stage would land in a second note: it is refused too.
    await act(async () => { replay = latest.store!.recordArcadeLearning({ game: "crab-crossing", level: "learn-1", round, skill: "num.number-line", helped: false, config: { enabled: true, subject: "math", limit: 20, operation: "mixed" } }, latest.store!.epoch); });
    expect(replay).toBe(false);
    expect(tester(latest.save!).notes).toEqual(tester(once).notes);
    expect(tester(latest.save!).notes[NOTE]).toMatchObject({ independent: 1, items: [`${round}:arcade-level`] });
  });

  it("each new round credits once more; a late call for an earlier round adds nothing", async () => {
    await openCrossing(); await pick("learn-1"); await startRound(); await finish(cleared);
    await press(/^Play again$/); expect(board.end).not.toBeNull(); await finish(cleared);
    const [first, second] = saves.finishes.map(f => f.round);
    expect(first).not.toBe(second);
    const note = tester(latest.save!).notes[NOTE];
    expect(note).toMatchObject({ independent: 2, items: [`${first}:arcade-level`, `${second}:arcade-level`] });
    let late = true;
    await act(async () => { late = latest.store!.recordArcadeLearning({ game: "crab-crossing", level: "learn-1", round: first, skill: "num.number-line", helped: false, config: { enabled: true, subject: "math", limit: 10, operation: "mixed" } }, latest.store!.epoch); });
    expect(late).toBe(false);
    expect(tester(latest.save!).notes[NOTE]).toEqual(note);
  });
});

describe("applyArcadeLearning on its own", () => {
  it("credits a round once across notes, even when handed the same accepted finish again", async () => {
    await openCrossing(); await pick("learn-1"); await startRound(); await finish(cleared);
    const save = latest.save!, round = saves.finishes[0].round, epoch = latest.store!.epoch;
    const finished = { epoch, owner: "tester", game: "crab-crossing", level: "learn-1", round, cleared: true } as const;
    const again = { game: "crab-crossing", level: "learn-1", round, skill: "num.number-line", helped: false, config: { enabled: true, subject: "math", limit: 20, operation: "mixed" } } as const;
    // The store already credited this round under the easy stage; a medium-stage credit for it adds nothing.
    expect(applyArcadeLearning(save, again, finished, epoch, epoch)).toBe(save);
  });

  it("reads a save with no learners yet as the family learner", () => {
    const save = { ...emptySave(), learning: undefined, arcade: { version: 1, people: { family: { rounds: ["r1"], games: { "crab-crossing": { stars: { "learn-1": 2 } } } } } } } as unknown as Save;
    const finished = { epoch: 0, owner: "family", game: "crab-crossing", level: "learn-1", round: "r1", cleared: true } as const;
    const next = applyArcadeLearning(save, { game: "crab-crossing", level: "learn-1", round: "r1", skill: "num.number-line", helped: true, config: { enabled: true, subject: "math", limit: 10, operation: "mixed" } }, finished, 0, 0);
    expect(next.learning?.people[0].notes[NOTE]).toMatchObject({ helped: 1, items: ["r1:arcade-level"] });
  });
});

describe("no credit for Endless, a lost round or a stale generation", () => {
  const config = { enabled: true, subject: "math", limit: 10, operation: "mixed" } as const;
  it("a lost Number Lagoon round records nothing", async () => {
    await openCrossing(); await pick("learn-1"); await startRound(); await finish(lost);
    expect(saves.finishes).toMatchObject([{ level: "learn-1", stars: 0 }]);
    expect(tester(latest.save!).notes).toEqual({});
  });

  it("a lost round after an earlier clear of the same level is refused by the store itself", async () => {
    await openCrossing(); await pick("learn-1"); await startRound(); await finish(cleared);
    await press(/^Play again$/); expect(board.end).not.toBeNull(); await finish(lost);
    const lostRound = saves.finishes[1].round, before = tester(latest.save!).notes;
    let credited = true;
    await act(async () => { credited = latest.store!.recordArcadeLearning({ game: "crab-crossing", level: "learn-1", round: lostRound, skill: "num.number-line", helped: false, config }, latest.store!.epoch); });
    expect(credited).toBe(false);
    expect(tester(latest.save!).notes).toEqual(before);
    expect(tester(latest.save!).notes[NOTE].independent).toBe(1);
  });

  it("Endless records nothing, even when asked directly", async () => {
    await openCrossing(); await pick("endless"); await startRound(); await finish({ cleared: false, outcome: "stopped", stars: 0, score: 300, detail: "Nice run" });
    const round = saves.finishes[0].round;
    expect(saves.finishes).toMatchObject([{ level: "endless" }]);
    let credited = true;
    await act(async () => { credited = latest.store!.recordArcadeLearning({ game: "crab-crossing", level: "endless" as never, round, skill: "num.number-line", helped: false, config }, latest.store!.epoch); });
    expect(credited).toBe(false);
    expect(tester(latest.save!).notes).toEqual({});
  });

  it("a cleared ordinary-world level is not a learning credit", async () => {
    await openCrossing(); await pick("w1-1"); await startRound(); await finish(cleared);
    const round = saves.finishes[0].round;
    let credited = true;
    await act(async () => { credited = latest.store!.recordArcadeLearning({ game: "crab-crossing", level: "w1-1", round, skill: "num.number-line", helped: false, config }, latest.store!.epoch); });
    expect(credited).toBe(false);
    expect(tester(latest.save!).notes).toEqual({});
  });

  it("a credit from an earlier restore generation, or naming another round, does nothing", async () => {
    // A store-level check: the screen's own call is bound to its round; here the finish is made directly.
    await openCrossing();
    const store = () => latest.store!, epoch = store().epoch;
    await act(async () => { store().arcade({ type: "finish", game: "crab-crossing", level: "learn-3", stars: 2, score: 90, round: "arcade-direct-1", name: "Tester" }, { epoch, learner: "tester" }); });
    const results: boolean[] = [];
    await act(async () => {
      results.push(store().recordArcadeLearning({ game: "crab-crossing", level: "learn-3", round: "arcade-direct-1", skill: "num.number-line", helped: false, config }, epoch - 1));
      results.push(store().recordArcadeLearning({ game: "crab-crossing", level: "learn-3", round: "arcade-direct-2", skill: "num.number-line", helped: false, config }, epoch));
      results.push(store().recordArcadeLearning({ game: "crab-crossing", level: "learn-4", round: "arcade-direct-1", skill: "num.number-line", helped: false, config }, epoch));
    });
    expect(results).toEqual([false, false, false]);
    expect(tester(latest.save!).notes).toEqual({});
    await act(async () => { results.push(store().recordArcadeLearning({ game: "crab-crossing", level: "learn-3", round: "arcade-direct-1", skill: "num.number-line", helped: false, config }, epoch)); });
    expect(results[3]).toBe(true);
    expect(tester(latest.save!).notes[NOTE]).toMatchObject({ independent: 1, items: ["arcade-direct-1:arcade-level"] });
  });
});

describe("the warmup panel's three-result path is unchanged", () => {
  const config = { enabled: true, subject: "math", limit: 10, operation: "mixed" } as const;
  const three = [{ skill: "num.add-within-10", helped: false }, { skill: "num.add-within-10", helped: true }, { skill: "num.subtract-within-10", helped: false }];
  it("three results record learning and the warmup completion; one result still records nothing", async () => {
    await openCrossing();
    const store = () => latest.store!, epoch = store().epoch;
    await act(async () => { store().recordWarmup([three[0]], config, "warmup-one", epoch); });
    expect(tester(latest.save!).notes).toEqual({});
    await act(async () => { store().recordWarmup(three, config, "warmup-three", epoch); });
    const notes = tester(latest.save!).notes;
    expect(Object.keys(notes).sort()).toEqual(["quick-practice:easy:num.add-within-10", "quick-practice:easy:num.subtract-within-10", "quick-practice:easy:think.warmup-round"]);
    expect(notes["quick-practice:easy:num.add-within-10"]).toMatchObject({ independent: 1, helped: 1, items: ["warmup-three:warmup-0", "warmup-three:warmup-1"] });
    expect(notes["quick-practice:easy:think.warmup-round"]).toMatchObject({ helped: 1, items: ["warmup-three:warmup-complete"] });
  });
});
