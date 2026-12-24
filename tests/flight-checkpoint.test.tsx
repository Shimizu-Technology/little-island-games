/**
 * p1.17: Fruit Bat Flight at the checkpoint, step 1 of the off switch (spec: "The off switch", "Two steps on",
 * "Checkpoint build"). The app now ships step 2, every mode (tests/flight-ride-switch.test.ts pins it), so this file
 * sets both switches to step 1 as they load, Sunset Forest and Endless only (tests/helpers/flight-step-one.ts), and
 * checks every level and Endless there.
 *
 * - Sunset Forest (W1) and Endless play the 3D flight: board, header, level card, goal, Helper text, dare text,
 *   "Show me" lesson and its words, the new spoken intro (recorded, so a child hears it), the 3D sounds, and in a test
 *   build the frame meter on the Pause sheet. Since the look checkpoint (#464) they ride Tavi: the ride's lesson, in
 *   the child's saddle, its words and its intro (tests/flight-ride-words.test.ts holds every switch state).
 * - Worlds 2 to 6 and Number Canopy keep today's level, board, lesson, intro and words.
 * - Endless stays in Sunset Forest's scenery.
 * - The whole game's own surfaces are today's: the closet's name, words and outfits, the shelf and Home icon, the
 *   tagline and the hero line. `flightWholeGame()` is false.
 *
 * Saves written in this state are checked by tests/flight-saves.test.ts ("checkpoint"): no field is added, and the
 * previous version's own rules read them.
 */
import React, { createContext } from "react";
import { Image, View } from "react-native";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import speech from "../scripts/arcade-speech.json";
import recorded from "../scripts/learn/arcade.json";
import { existsSync, readFileSync } from "node:fs";
import { OutfitCloset } from "../src/arcade/Collection";
import { arcadePlays } from "../src/arcade/plays";
import { arcadeGames } from "../src/arcade/registry";
import { arcadeDares } from "../src/arcade/dares";
import { closetCopy, closetTitle } from "../src/arcade/presentation";
import { emptyArcadeLearner, openedOutfits, openedWorlds, outfitIds, outfitNames, type GameProgress } from "../src/arcade/progress";
import { useArcadeAudio } from "../src/arcade/audio";
import { UNRECORDED } from "../src/arcade/unrecorded";
import { flightLevel as oldLevel, flightLevels as oldLevels } from "../src/arcade/games/scrolling/content";
import { ScrollBoard } from "../src/arcade/games/scrolling/Board";
import { Rehearsal } from "../src/arcade/games/scrolling/Teaching";
import { FLIGHT_3D, canopy3DLevel, endlessScenery, flight3DLevel, flightWholeGame, playsFlight3D } from "../src/arcade/games/fruit-bat-flight/play/choose";
import { FLIGHT_3D as SWITCH, RIDE_LOOK } from "../src/arcade/games/fruit-bat-flight/play/switch";
import { flightLevel } from "../src/arcade/games/fruit-bat-flight/flight/levels";
import { FlightBoard3D, FlightPauseMeter } from "../src/arcade/games/fruit-bat-flight/play/entry";
import { FlightPauseMeter as LiveMeter } from "../src/arcade/games/fruit-bat-flight/play/PauseMeter";
import { LazyFlightLesson } from "../src/arcade/games/fruit-bat-flight/play/lessonEntry";
import { flightRoundHeaderMode } from "../src/arcade/games/fruit-bat-flight/play/header";
import { FLIGHT_DARE_WORDS, FLIGHT_ENDLESS_HELPER, FLIGHT_HELPER } from "../src/arcade/games/fruit-bat-flight/play/words";
import { RIDE_INTRO, RIDE_TEACHING } from "../src/arcade/games/fruit-bat-flight/play/lessonWords";
import { flightTones } from "../src/arcade/games/fruit-bat-flight/play/sounds";
import { GameIcon } from "../src/components/GameIcon";
import { IslanderLookContext } from "../src/islander/lookContext";
import { defaultLook } from "../src/islander/look";
import type { ArcadeLevel, LevelId } from "../src/arcade/types";
import { restoreStepOne, stepOneShipped } from "./helpers/flight-step-one";

// Step 1, the checkpoint: World 1 and Endless only, in both switches, set as the switch first loads.
vi.mock("../src/arcade/games/fruit-bat-flight/play/switch", async importOriginal =>
  (await import("./helpers/flight-step-one")).stepOneSwitch(await importOriginal()));
afterAll(restoreStepOne);

// audio.ts requires its .wav tones; here a tone is its path.
await vi.hoisted(async () => {
  const { default: Module } = await import("node:module");
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions[".wav"] = (m, path) => { m.exports = path; };
});
const mock = vi.hoisted(() => ({ players: [] as { source: string }[], spoken: [] as string[] }));
vi.mock("expo-audio", () => ({
  createAudioPlayer: (source: unknown) => {
    const player = { source: String(source), isLoaded: true, playing: false, paused: true, currentStatus: {}, play() {}, pause() {}, seekTo: async () => {}, remove() {}, addListener: () => ({ remove() {} }) };
    mock.players.push(player);
    return player;
  },
  useAudioPlayer: () => ({ play() {}, pause() {}, loop: false, volume: 0 }),
}));
vi.mock("expo-haptics", () => ({ impactAsync: async () => {}, notificationAsync: async () => {}, selectionAsync: async () => {}, ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
vi.mock("../src/components/Audio", () => ({
  AudioPreferences: createContext({}),
  useSoundControls: () => ({ play: (key: string) => { mock.spoken.push(key); return true; }, stop() {} }),
}));
vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => true }));
// A test build (Little Island Dev), so the frame meter may show on the Pause sheet.
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: { lagoonMeasurement: true } } } }));
vi.mock("react-native", () => {
  class Value { constructor(public value: number) {} setValue(v: number) { this.value = v; } }
  return {
    View: "View", Image: "Image", Text: "Text", TextInput: "TextInput", ScrollView: "ScrollView", Switch: "Switch", Pressable: "Pressable", Modal: "Modal",
    KeyboardAvoidingView: "KeyboardAvoidingView", Keyboard: { dismiss: () => {} }, BackHandler: { addEventListener: () => ({ remove: () => {} }) },
    AccessibilityInfo: { sendAccessibilityEvent: () => {} },
    StyleSheet: { create: (s: object) => s, absoluteFill: {}, flatten: (s: unknown) => Array.isArray(s) ? Object.assign({}, ...s.flat(9).filter(Boolean)) : s },
    PanResponder: { create: () => ({ panHandlers: {} }) },
    Platform: { OS: "ios", select: (o: Record<string, unknown>) => o.ios },
    Animated: { createAnimatedComponent: (c: unknown) => c, View: "AnimatedView", Value, timing: () => ({ start: (cb?: (r: { finished: boolean }) => void) => cb?.({ finished: true }) }), spring: () => ({ start: () => {} }) },
    useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
    AppState: { addEventListener: () => ({ remove() {} }) },
  };
});
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock("expo-router", () => ({ router: { replace: vi.fn(), push: vi.fn() }, useNavigation: () => ({ setOptions() {} }) }));
vi.mock("../src/components/motion", () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => true }));
vi.mock("react-native-svg", () => ({
  default: "Svg", Circle: "Circle", ClipPath: "ClipPath", Defs: "Defs", Ellipse: "Ellipse", G: "G", Line: "Line", LinearGradient: "LinearGradient",
  Path: "Path", Polygon: "Polygon", RadialGradient: "RadialGradient", Rect: "Rect", Stop: "Stop", Text: "SvgText",
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: "AnimatedView" },
  useReducedMotion: () => true,
  useSharedValue: (v: unknown) => ({ value: v }),
  useAnimatedStyle: () => ({}),
  cancelAnimation: () => {},
  Easing: { inOut: () => {}, out: () => {}, sin: {}, quad: {} },
  withDelay: () => 0, withRepeat: () => 0, withSequence: () => 0, withSpring: () => 0, withTiming: () => 0,
}));
vi.mock("../src/islander/rig/Islander", () => ({ Islander: "Islander", IslanderDesk: "IslanderDesk" }));
// Every other game's boards and scenery, and today's flight board and lesson, are stand-ins; Fruit Bat's entry is real.
vi.mock("../src/arcade/games/scrolling/Board", () => ({ ScrollBoard: function ScrollBoard() { return null; } }));
vi.mock("../src/arcade/games/scrolling/Art", () => ({ Scenery: () => null }));
vi.mock("../src/arcade/games/scrolling/Teaching", () => ({ Rehearsal: function Rehearsal() { return null; } }));
vi.mock("../src/arcade/games/rail-parade/play/Board", () => ({ ParadeBoard: () => null }));
vi.mock("../src/arcade/games/rail-parade/play/PauseMeter", () => ({ RailPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/Board", () => ({ CrossingBoard: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseExtra", () => ({ CrossingPauseExtra: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/ShowMe", () => ({ CrossingLesson: () => null }));
vi.mock("../src/arcade/games/reef-builder/View", () => ({ ReefBoard: () => null }));
vi.mock("../src/arcade/games/shell-song/View", () => ({ SongBoard: () => null }));
vi.mock("../src/arcade/games/canoe-cargo/play/Backdrop", () => ({ CargoScene: () => null }));
vi.mock("../src/arcade/games/grid/Art", () => ({ GridBackdrop: () => null }));
vi.mock("../src/arcade/action/Art", () => ({ Scene: () => null }));

type El = { type: unknown; props: Record<string, unknown> };
type Level = ArcadeLevel | "endless";
const play = arcadePlays["fruit-bat-flight"];
const flight = arcadeGames.find(g => g.id === "fruit-bat-flight")!;
const idOf = (level: Level) => (level === "endless" ? level : level.id);
/** World 1 and Endless: the two modes the checkpoint turns on. */
const isOn = (level: Level) => level === "endless" || level.world === "w1";

// Today's words and keys, written out: the checkpoint must leave every other mode exactly so.
const TODAY_GOAL = "Tap to flap. Follow the glowing fruit.";
const TODAY_SUM_GOAL = "Fly through the answer.";
const TODAY_HELPER = "Slower play. Five hearts. Same stars.";
const TODAY_TITLE = "Golden wings!";
const TODAY_INTRO = "arcade-flight-intro";
const TODAY_MATH = "arcade-flight-math";
const TODAY_TEACH = "Tap anywhere for a flap, then glide.";
const TODAY_MATH_TEACH = "The flight slows down for numbers. A wrong gate just comes around again.";
const TODAY_PICTURE = "assets/art/arcade/fruit-bat-flight.webp";
const TODAY_TAGLINE = "Little wings. A glowing forest adventure.";
const TODAY_HERO = "Tavi the fruit bat";
const TODAY_DARES: Record<string, readonly [string, string]> = {
  "w1-6": ["Collect 15 fruit", "Fly through the fruit. Bumps are fine."],
  "w4-4": ["Collect 28 fruit", "Fly through the fruit in the gusts. Bumps are fine."],
};
// The new flight's words, written out too.
const NEW_GOAL = "Tap to lift. Fly through the openings.";
const NEW_ENDLESS_GOAL = "Tap to lift. How far can you fly?";
const NEW_TITLE = "What a glide!";

/** The props the shared screen hands a board, with a family on the card. */
const props = (level: Level, over: Record<string, unknown> = {}) => ({
  level, seed: 12345, helper: false, active: true, outfit: "sunhat", onResult: vi.fn(), onEnd: vi.fn(), onTone: () => {}, onSay: () => false, debug: false,
  width: 390, height: 700, overlayTop: 0, family: { mode: "solo", strength: "gentle", names: ["Wren", "Juniper"] }, scores: [], ...over,
});
/** The board a level gets, and the props the screen handed it. */
function board(level: Level) {
  const p = props(level);
  return { el: play.Board(p as never) as unknown as El, p };
}
const teach = (level: Level | undefined) => (play.Teach as unknown as (p: object) => El)({ learning: level !== undefined && level !== "endless" && level.world === "learn", together: false, goal: "Goal", onTone: () => {}, outfit: "island", active: true, level });
const title = (level: Level) => (typeof play.clearedTitle === "string" ? play.clearedTitle : play.clearedTitle(level));
const helper = (learning: boolean, level: Level) => (typeof play.helperDetail === "function" ? play.helperDetail(learning, level) : play.helperDetail);
const PORTRAIT = { width: 390, height: 844, fontScale: 1, topInset: 59, players: 1 as const };
const LANDSCAPE = { width: 844, height: 390, fontScale: 1, topInset: 0, players: 1 as const };

const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
let root: ReturnType<typeof TestRenderer.create> | undefined;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("__DEV__", false);
  mock.players.length = 0;
  mock.spoken.length = 0;
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.unstubAllGlobals();
});

describe("the switch at step 1", () => {
  it("holds World 1 and Endless, and nothing else; the whole game waits for step 2", () => {
    // Set from the app's own shipped sets, which hold every mode.
    expect(stepOneShipped.flight).toEqual(["w1", "w2", "w3", "w4", "w5", "w6", "learn", "endless"]);
    expect(stepOneShipped.ride).toEqual(stepOneShipped.flight);
    expect([...SWITCH]).toEqual(["w1", "endless"]);
    expect([...RIDE_LOOK]).toEqual(["w1", "endless"]);
    expect(FLIGHT_3D).toBe(SWITCH);
    expect(flightWholeGame()).toBe(false);
  });
});

describe("every level and Endless, at step 1", () => {
  it("plays World 1 and Endless in 3D with their own cards, goals, header, words and lesson, and every other level exactly as today", () => {
    const seen = { on: [] as string[], today: 0 };
    expect(play.levels.map(l => l.id)).toEqual(oldLevels.map(l => l.id));
    for (const level of [...play.levels, "endless" as const]) {
      const id = idOf(level), sum = level !== "endless" && level.world === "learn";
      const { el, p } = board(level), lesson = teach(level);
      if (isOn(level)) {
        seen.on.push(id);
        expect(playsFlight3D(level), id).toBe(true);
        // Board: the 3D flight, on the new game's own level.
        expect(el.type, id).toBe(FlightBoard3D);
        expect(el.props.level, id).toBe(level === "endless" ? "endless" : flightLevel(level.id));
        // Header: drawn edge to edge, see-through upright (here) and only Back and Pause on its side.
        expect(play.edgeToEdge!(level), id).toBe(true);
        expect(play.headerMode!(level, PORTRAIT), id).toBe(flightRoundHeaderMode(PORTRAIT));
        expect(play.headerMode!(level, PORTRAIT), id).toBe("overlay");
        expect(play.headerMode!(level, LANDSCAPE), id).toBe("controls");
        // Level card and goal.
        if (level === "endless") expect(play.goal!(level, false)).toBe(NEW_ENDLESS_GOAL);
        else {
          const own = flightLevel(level.id)!;
          expect(level, id).toBe(own);
          expect(flight3DLevel(level), id).toBe(own);
          expect(level.name, id).toBe(oldLevel(level.id).name);
          expect(level.goals, id).toEqual([`Pass ${own.target} palms`, "Clear with at most one hit", `No hits · collect ${own.fruitGoal} golden fruit`]);
          expect(play.goal!(level, false), id).toBe(NEW_GOAL);
        }
        // Helper text and finish title.
        for (const learning of [false, true]) expect(helper(learning, level), id).toBe(level === "endless" ? FLIGHT_ENDLESS_HELPER : FLIGHT_HELPER);
        expect(title(level), id).toBe(NEW_TITLE);
        // "Show me": the ride's flying lesson in the child's saddle, its words, and the ride's spoken intro, at the
        // sheet, Hear and the start.
        expect(lesson.type, id).toBe(LazyFlightLesson);
        expect(lesson.props, id).toEqual({ learning: false, active: true, ride: true, outfit: "island" });
        expect(play.teachingDetail!(false, false, level), id).toBe(RIDE_TEACHING);
        for (const learning of [false, true]) for (const together of [false, true]) {
          expect(play.speech(learning, together, level), id).toBe(RIDE_INTRO);
          expect((play.startSpeech ?? play.speech)(learning, together, level), id).toBe(RIDE_INTRO);
        }
      } else {
        // Only levels are left: Endless is always on at the checkpoint.
        expect(level, id).not.toBe("endless");
        const old = level as ArcadeLevel;
        seen.today++;
        expect(playsFlight3D(level), id).toBe(false);
        expect(canopy3DLevel(old), id).toBeNull();
        // Level card and goal: today's own level.
        expect(old, id).toBe(oldLevel(old.id));
        expect(play.level(old.id), id).toBe(oldLevel(old.id));
        expect(play.goal!(level, false), id).toBe(sum ? TODAY_SUM_GOAL : TODAY_GOAL);
        // Board: today's 2D flight with today's props, and today's header above it.
        expect(el.type, id).toBe(ScrollBoard);
        expect(el.props, id).toEqual({ game: "fruit-bat-flight", ...p, level: oldLevel(old.id) });
        expect(play.edgeToEdge!(level), id).toBe(false);
        expect(play.headerMode!(level, PORTRAIT), id).toBeUndefined();
        expect(play.headerMode!(level, LANDSCAPE), id).toBeUndefined();
        // Nothing on the Pause sheet, as today.
        expect(FlightPauseMeter({ level }), id).toBeNull();
        // Words, lesson and intro.
        for (const learning of [false, true]) expect(helper(learning, level), id).toBe(TODAY_HELPER);
        expect(title(level), id).toBe(TODAY_TITLE);
        expect(lesson.type, id).toBe(Rehearsal);
        expect(lesson.props, id).toEqual({ game: "fruit-bat-flight", learning: sum, onTone: expect.any(Function) });
        expect(play.teachingDetail!(sum, false, level), id).toBe(sum ? TODAY_MATH_TEACH : TODAY_TEACH);
        for (const together of [false, true]) expect(play.speech(sum, together, level), id).toBe(sum ? TODAY_MATH : TODAY_INTRO);
      }
    }
    expect(seen).toEqual({ on: ["w1-1", "w1-2", "w1-3", "w1-4", "w1-5", "w1-6", "w1-7", "w1-8", "endless"], today: 48 });
    expect(play.PauseExtra).toBe(FlightPauseMeter);
  });

  it("shows the frame meter on the Pause sheet in a test build for World 1 and Endless, and nothing for any other level", async () => {
    // The Pause sheet draws the entry's stand-in (play/entry.tsx), which loads play/PauseMeter.tsx with require() on a
    // switched-on level; vitest can't follow that require, so the meter it loads is drawn here directly, for every level.
    const Extra = play.PauseExtra as unknown as (p: { level: Level }) => React.ReactElement | null;
    const meters = () => root!.root.findAll(n => n.props.testID === "flight-frame-meter" && typeof n.type === "string");
    for (const level of [...play.levels, "endless" as const]) {
      await act(async () => { root = TestRenderer.create(<View><LiveMeter level={level}/></View>); });
      expect(meters(), idOf(level)).toHaveLength(isOn(level) ? 1 : 0);
      if (isOn(level)) expect(textOf(meters()[0]), idOf(level)).toContain("Frame meter (test build)");
      await act(async () => { root!.unmount(); });
      // The stand-in itself draws nothing, without loading the meter, wherever today's flight plays.
      if (!isOn(level)) {
        await act(async () => { root = TestRenderer.create(<View><Extra level={level}/></View>); });
        expect(meters(), idOf(level)).toHaveLength(0);
        await act(async () => { root!.unmount(); });
      }
      root = undefined;
    }
  });

  it("keeps today's lesson and intro where the screen has no level (the map)", () => {
    for (const learning of [false, true]) {
      expect(play.speech(learning, false, undefined)).toBe(learning ? TODAY_MATH : TODAY_INTRO);
      expect(play.teachingDetail!(learning, false, undefined)).toBe(learning ? TODAY_MATH_TEACH : TODAY_TEACH);
    }
    expect(teach(undefined).type).toBe(Rehearsal);
  });

  it("gives World 1's dare the new words and keeps World 4's, with the same slot, level and target", () => {
    const dares = arcadeDares.filter(d => d.game === "fruit-bat-flight");
    expect(dares.map(d => [d.level, d.fact, d.at, d.value])).toEqual([["w1-6", "fruit", "least", 15], ["w4-4", "fruit", "least", 28]]);
    expect(dares.map(d => [d.level, d.title, d.detail])).toEqual([["w1-6", ...FLIGHT_DARE_WORDS["w1-6"]], ["w4-4", ...TODAY_DARES["w4-4"]]]);
    expect(FLIGHT_DARE_WORDS["w1-6"][0]).toBe("Collect 15 golden fruit");
  });

  it("shows the Islander with Tavi (riding him, since #464) for World 1 and Endless only, and keeps Firefly Grove's note", () => {
    for (const world of ["w1", "w2", "w3", "w4", "w5", "w6", "learn", "endless"] as const) {
      expect(play.heroWithIslander!(world), world).toBe(world === "w1" || world === "endless");
      if (world !== "endless") expect(play.worldNote!(world), world).toBe(world === "w3" ? "Storm trails from level 5" : undefined);
    }
  });

  it("keeps Endless in Sunset Forest's scenery", () => {
    expect(endlessScenery()).toEqual(["w1"]);
  });
});

describe("the new intro and sounds, at step 1", () => {
  function Host({ onAudio }: { onAudio: (a: ReturnType<typeof useArcadeAudio>) => void }) {
    onAudio(useArcadeAudio("fruit-bat-flight", { sound: true, effects: true } as never, false, true, false));
    return null;
  }

  it("speaks the ride's flying intro World 1 and Endless use: recorded in both voices, word for word, and not held back", async () => {
    const lines = speech as Record<string, string>, clips = recorded as Record<string, string>;
    expect(lines[RIDE_INTRO]).toBe("Ride Tavi! Tap to lift him. The sky and the leaves are soft. Fly through the openings!");
    expect(clips[RIDE_INTRO]).toBe(lines[RIDE_INTRO]);
    expect(UNRECORDED.has(RIDE_INTRO)).toBe(false);
    const audio = readFileSync("src/content/neuralAudio.ts", "utf8");
    for (const voice of ["assets/audio", "assets/audio/calm"]) {
      expect(existsSync(`${voice}/${RIDE_INTRO}.m4a`), voice).toBe(true);
      expect(audio, voice).toContain(`"${RIDE_INTRO}": require("../../${voice}/${RIDE_INTRO}.m4a")`);
    }
    let say: ((key: string) => boolean) | undefined;
    await act(async () => { root = TestRenderer.create(<Host onAudio={a => { say = a.say; }}/>); });
    expect(say!(RIDE_INTRO)).toBe(true);
    expect(mock.spoken).toEqual([RIDE_INTRO]);
  });

  it("loads the 3D forest's sounds beside today's Fruit Bat sounds", async () => {
    await act(async () => { root = TestRenderer.create(<Host onAudio={() => {}}/>); });
    const files = mock.players.map(p => p.source.replace(/^.*\/assets\//, ""));
    const fresh = flightTones().map(t => t.tone).filter(t => t.startsWith("flight3d-"));
    expect(fresh.length).toBeGreaterThan(0);
    for (const tone of fresh) expect(files, tone).toContain(`arcade/kit/${tone}.wav`);
    for (const today of ["arcade/kit/flap.wav", "arcade/fruit-bat/fruit.wav", "arcade/fruit-bat/clear.wav", "arcade/kit/bonk.wav"]) expect(files, today).toContain(today);
  });
});

describe("the whole game's own surfaces, at step 1", () => {
  /** A saved Fruit Bat record with 30 stars, wearing the sun hat. */
  function thirtyStars(): GameProgress {
    const stars: Partial<Record<LevelId, 1 | 2 | 3>> = {};
    for (const l of oldLevels.filter(l => l.world !== "learn").slice(0, 10)) stars[l.id] = 3;
    return { stars, openWorlds: openedWorlds(stars), best: 12, outfit: "sunhat", unlockedOutfits: openedOutfits(stars), coached: true };
  }
  const images = (n: ReactTestInstance) => n.findAllByType(Image).map(i => i.props.source);
  const byPrefix = (n: ReactTestInstance, prefix: string) => n.findAll(x => typeof x.props.testID === "string" && x.props.testID.startsWith(prefix) && typeof x.type === "string");

  it("keeps today's tagline, hero line, closet name and words", () => {
    expect(flight.tagline).toBe(TODAY_TAGLINE);
    expect(flight.hero).toBe(TODAY_HERO);
    expect(closetTitle(flight)).toBe("Dress Tavi");
    expect(closetCopy(flight).picture).toBeUndefined();
    expect({ ...flight }).toEqual({ id: "fruit-bat-flight", name: "Fruit Bat Flight", tagline: TODAY_TAGLINE, color: "#51456F", surface: "#E7DCEF", subject: "math", twoPlayer: false, worlds: flight.worlds, hero: TODAY_HERO });
  });

  it("shows today's closet: outfits, names, stars and Tavi's hats", async () => {
    const person = emptyArcadeLearner();
    person.games["fruit-bat-flight"] = thirtyStars();
    await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={defaultLook}><View><OutfitCloset game={flight} person={person} onSelect={() => {}} /></View></IslanderLookContext.Provider>); });
    const text = textOf(root!.root);
    expect(text).toContain("Dress Tavi");
    expect(text).toContain("Outfits open with your stars.");
    for (const id of outfitIds) expect(text).toContain(outfitNames[id]);
    expect(text).not.toContain("Glider");
    expect(images(root!.root)).toEqual(outfitIds.map(() => TODAY_PICTURE));
    expect(byPrefix(root!.root, "outfit-badge-").map(b => b.props.testID)).toEqual(["outfit-badge-sunhat", "outfit-badge-explorer", "outfit-badge-starlight"]);
    expect(byPrefix(root!.root, "flight-hero-")).toHaveLength(0);
  });

  it("keeps today's picture on the shelf and the Home icon", async () => {
    for (const bare of [false, true]) {
      await act(async () => { root = TestRenderer.create(<GameIcon id="fruit-bat-flight" size={74} bare={bare} />); });
      expect(images(root!.root), String(bare)).toEqual([TODAY_PICTURE]);
      expect(byPrefix(root!.root, "flight-"), String(bare)).toHaveLength(0);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });

  it("lets today's board wear today's outfit: no glider forced on the 2D flight", () => {
    for (const id of ["w2-1", "w6-8", "learn-1"] as const) expect(board(play.level(id)).el.props.outfit, id).toBe("sunhat");
  });
});
