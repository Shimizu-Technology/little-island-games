/**
 * Fruit Bat Flight's whole-game surfaces with the ride (amendment 2, #466; spec: Saddles, "Everything around the game"),
 * in the three states the program ships through:
 *
 * - today: Sunset Forest and Endless play the new flight (FLIGHT_3D), and nothing rides (RIDE_LOOK empty);
 * - the look checkpoint: Sunset Forest and Endless play the new flight and ride (#464);
 * - step 2, the gate build: every mode plays the new flight and rides.
 *
 * Until step 2 every whole-game surface (the closet, its name and words, the shelf and Home icon, the tagline and the
 * hero line) is today's, word for word and picture for picture. At step 2 the closet is "Saddles": the four saddles on
 * Tavi at today's star counts, each unlocked and chosen exactly as its outfit, with the same ids and no new save
 * field; the shelf and Home icon are the child's Islander riding Tavi; the tagline and hero line say ride. Tavi wears
 * no hat on any step-2 surface, flat or 3D.
 *
 * Earned items are never lost: saves from 3.0.0 (28) and 4.0.0 (21) (tests/fixtures/flight-saves/README.md), between
 * them holding each outfit earned and each outfit chosen, open at step 2 with each as its matching saddle, and showing
 * the closet writes nothing.
 *
 * The play table and the dares are built from FLIGHT_3D as they load, so this file empties it as it loads
 * (tests/helpers/flight-switch.ts); RIDE_LOOK it empties and restores itself. Each test switches on the state it names.
 */
import React, { createContext } from "react";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { Image, View } from "react-native";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Mesh, Object3D } from "three";
import { ArcadeArt, StickerArt } from "../src/arcade/Art";
import { OutfitCloset } from "../src/arcade/Collection";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadePlays } from "../src/arcade/plays";
import { arcadeGames } from "../src/arcade/registry";
import { closetCopy, closetTitle } from "../src/arcade/presentation";
import { applyArcadeAction } from "../src/arcade/saveAction";
import { arcadeLearner, emptyArcade, emptyArcadeLearner, emptyGameProgress, gameProgress, openedOutfits, openedWorlds, outfitIds, outfitNames, outfitStars, type ArcadeLearner, type GameProgress, type OutfitId } from "../src/arcade/progress";
import { flightLevels } from "../src/arcade/games/scrolling/content";
import { FLIGHT_3D, FLIGHT_EVERY_MODE, flightWholeGame } from "../src/arcade/games/fruit-bat-flight/play/choose";
import { FLIGHT_HERO, FLIGHT_RIDE_HERO, FLIGHT_RIDE_TAGLINE, FLIGHT_TAGLINE } from "../src/arcade/games/fruit-bat-flight/play/whole";
import { gliderShapes, rideShapes, taviShapes } from "../src/arcade/games/fruit-bat-flight/play/drawing";
import { pictureRides, wholeGameRides } from "../src/arcade/games/fruit-bat-flight/play/rideLook";
import { FlightShelfArt } from "../src/arcade/games/fruit-bat-flight/play/pictures";
import { RIDE_LOOK } from "../src/arcade/games/fruit-bat-flight/play/switch";
import { FLIGHT_GLIDERS, flightGlider } from "../src/arcade/games/fruit-bat-flight/three/gliders";
import { buildRide } from "../src/arcade/games/fruit-bat-flight/three/ride";
import { createMaterials } from "../src/arcade/kit3d/paint";
import { GameIcon } from "../src/components/GameIcon";
import { IslanderLookContext } from "../src/islander/lookContext";
import { defaultLook, type IslanderLook } from "../src/islander/look";
import { StoreProvider, useStore } from "../src/state/Store";
import { encodeSave, projectProfile } from "../src/state/profiles";
import { emptySave, type Save } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";
import type { LevelId, WorldId } from "../src/arcade/types";
import { restoreFlightSwitch } from "./helpers/flight-switch";
import * as previous from "./fixtures/crossing-saves/previous-rules.mjs";

const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const db = vi.hoisted(() => ({ raw: null as string | null, preserved: [] as string[], writes: 0 }));

vi.mock("../src/arcade/games/canoe-cargo/play/Backdrop", () => ({ CargoScene: () => null }));
vi.mock("../src/state/storage", () => ({
  storage: {
    get: async () => db.raw,
    set: async (raw: string) => { db.raw = raw; db.writes++; },
    preserve: async (raw: string) => { db.preserved.push(raw); },
    readDrafts: async () => [],
    writeDraft: async () => { db.writes++; },
    discardSession: async () => { db.writes++; },
  },
}));
vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => true }));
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
    KeyboardAvoidingView: "KeyboardAvoidingView",
    Keyboard: { dismiss: () => {} },
    BackHandler: { addEventListener: () => ({ remove: () => {} }) },
    AccessibilityInfo: { sendAccessibilityEvent: () => {} },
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
    useWindowDimensions: () => viewport,
    AppState: { addEventListener: () => ({ remove() {} }) },
  };
});
vi.mock("../src/arcade/games/fruit-bat-flight/play/switch", async importOriginal => (await import("./helpers/flight-switch")).emptyFlightSwitch(await importOriginal()));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock("react-native-svg", () => ({
  default: "Svg", Circle: "Circle", ClipPath: "ClipPath", Defs: "Defs", Ellipse: "Ellipse", G: "G", Line: "Line", LinearGradient: "LinearGradient",
  Path: "Path", Polygon: "Polygon", RadialGradient: "RadialGradient", Rect: "Rect", Stop: "Stop", Text: "SvgText",
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: "AnimatedView" },
  useSharedValue: (v: unknown) => ({ value: v }),
  useAnimatedStyle: () => ({}),
  cancelAnimation: () => {},
  Easing: { inOut: () => {}, out: () => {}, sin: {}, quad: {} },
  withDelay: () => 0, withRepeat: () => 0, withSequence: () => 0, withSpring: () => 0, withTiming: () => 0,
}));
vi.mock("expo-router", () => { const navigation = { setOptions() {} }; return { router: { replace: vi.fn(), push: vi.fn() }, useNavigation: () => navigation }; });
vi.mock("../src/components/Audio", () => ({ AudioPreferences: createContext({}) }));
vi.mock("../src/components/motion", () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => true }));
vi.mock("../src/components/Settings", () => ({ Settings: () => null }));
vi.mock("../src/components/SaveStatus", () => ({ SaveStatus: () => null }));
vi.mock("../src/islander/Companion", () => ({ Companion: "Companion" }));
vi.mock("../src/personalization/LearnerChip", () => ({ LearnerChip: () => null }));
vi.mock("../src/badges/ResultCard", () => ({ BadgeResultCard: () => null }));
vi.mock("../src/arcade/PlayScene", () => ({ PlayScene: "PlayScene" }));
vi.mock("../src/arcade/PlayTeaching", () => ({ PlayTeaching: ({ onPlay }: { onPlay: () => void }) => <View testID="teach-play" onTouchEnd={onPlay} /> }));
vi.mock("../src/arcade/Teaching", () => ({ Teaching: ({ onPlay }: { onPlay: () => void }) => <View testID="teach-play" onTouchEnd={onPlay} /> }));
vi.mock("../src/arcade/TreasureArt", () => ({ ChestArt: () => null }));
vi.mock("../src/arcade/audio", () => ({ useArcadeAudio: () => ({ say() {}, tone() {} }) }));
vi.mock("../src/arcade/breakClock", () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
vi.mock("../src/arcade/loop", () => ({ useArcadeForeground: () => true }));
vi.mock("../src/islander/rig/Islander", () => ({ Islander: "Islander", IslanderDesk: "IslanderDesk" }));
// The app's own list of games and Fruit Bat Flight's own entry; only the boards and moving scenery are stand-ins.
vi.mock("../src/arcade/games/fruit-bat-flight/play/entry", () => ({
  FlightBoard3D: (props: Record<string, unknown>) => React.createElement("mock-flight", props),
  CanopyBoard3D: (props: Record<string, unknown>) => React.createElement("mock-canopy", props),
  FlightPauseMeter: () => null,
  resetFlightTally: () => {},
}));
vi.mock("../src/arcade/games/scrolling/Board", () => ({ ScrollBoard: (props: Record<string, unknown>) => React.createElement("mock-scroll", props) }));
vi.mock("../src/arcade/games/scrolling/Art", () => ({ Scenery: () => null }));
vi.mock("../src/arcade/games/scrolling/Teaching", () => ({ Rehearsal: () => null }));
vi.mock("../src/arcade/games/rail-parade/play/Board", () => ({ ParadeBoard: () => null }));
vi.mock("../src/arcade/games/rail-parade/play/PauseMeter", () => ({ RailPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/Board", () => ({ CrossingBoard: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/reef-builder/View", () => ({ ReefBoard: () => null }));
vi.mock("../src/arcade/games/shell-song/View", () => ({ SongBoard: () => null }));
vi.mock("../src/arcade/games/grid/Art", () => ({ GridBackdrop: () => null }));
vi.mock("../src/arcade/action/Art", () => ({ Scene: () => null }));
vi.mock("../src/arcade/action/Teaching", () => ({ Demo: () => null, actionInstruction: () => "" }));
vi.mock("../src/arcade/action/Playfield", () => ({ BeachBoard: () => null }));

type Mode = WorldId | "endless";
const CHECKPOINT: Mode[] = ["w1", "endless"];
/** The three states (FLIGHT_3D, RIDE_LOOK), and with nothing on at all, which today's surfaces must also match. */
const STATES = {
  off: { flight: [] as Mode[], ride: [] as Mode[] },
  today: { flight: CHECKPOINT, ride: [] as Mode[] },
  "look checkpoint": { flight: CHECKPOINT, ride: CHECKPOINT },
  "step 2": { flight: [...FLIGHT_EVERY_MODE], ride: [...FLIGHT_EVERY_MODE] },
} as const;
type State = keyof typeof STATES;
const BEFORE_STEP_2 = ["today", "look checkpoint"] as const;
/** RIDE_LOOK as the app ships it, put back when this file ends. */
const shippedRide = [...RIDE_LOOK];
function switchTo(state: State) {
  const flight = FLIGHT_3D as Set<Mode>, ride = RIDE_LOOK as Set<Mode>;
  flight.clear();
  ride.clear();
  for (const mode of STATES[state].flight) flight.add(mode);
  for (const mode of STATES[state].ride) ride.add(mode);
}
afterAll(() => {
  const ride = RIDE_LOOK as Set<string>;
  ride.clear();
  for (const mode of shippedRide) ride.add(mode);
  restoreFlightSwitch();
});

const TODAY = "assets/art/arcade/fruit-bat-flight.webp";
const TODAY_TAGLINE = "Little wings. A glowing forest adventure.";
const TODAY_HERO = "Tavi the fruit bat";
/** The saddles, in the outfits' order. */
const SADDLE_NAMES: Record<OutfitId, string> = { island: "Pandanus Weave", sunhat: "Sunrise Weave", explorer: "Reef Weave", starlight: "Night Sky Weave" };
const flight = () => arcadeGames.find(g => g.id === "fruit-bat-flight")!;
const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const count = (n: ReactTestInstance, type: string) => n.findAll(x => x.type === type).length;
const byPrefix = (n: ReactTestInstance, prefix: string) => n.findAll(x => typeof x.props.testID === "string" && x.props.testID.startsWith(prefix) && typeof x.type === "string");
const badges = (n: ReactTestInstance) => byPrefix(n, "outfit-badge-");
const rides = (n: ReactTestInstance) => byPrefix(n, "flight-ride-art-").map(g => g.props.testID.slice("flight-ride-art-".length));
const images = (n: ReactTestInstance) => n.findAllByType(Image).map(i => i.props.source);
const paths = (n: ReactTestInstance) => n.findAll(x => String(x.type) === "Path").map(x => `${x.props.d}|${x.props.fill}|${x.props.stroke ?? ""}`);
const asPaths = (shapes: readonly { d: string; fill?: string; stroke?: string }[]) => shapes.map(s => `${s.d}|${s.fill ?? "none"}|${s.stroke ?? ""}`);
/** A child's own Islander, not the default one, so a picture that ignores it shows. */
const childLook: IslanderLook = { ...defaultLook, skinTone: "cocoa", hairStyle: "afro-puffs", hairColor: "auburn", outfit: "overalls", hat: "flower-crown" };
const islanderIsTheChild = (n: ReactTestInstance) => {
  const found = n.findAll(x => String(x.type) === "Islander");
  expect(found.length).toBeGreaterThan(0);
  for (const islander of found) expect(islander.props.look).toBe(childLook);
};
/** Everything a picture draws, as text: each shape with its own props, in order. */
function drawing(n: ReactTestInstance | string): string {
  if (typeof n === "string") return n;
  const props = Object.entries(n.props).filter(([k, v]) => k !== "children" && typeof v !== "function").sort(([a], [b]) => a.localeCompare(b));
  return `<${String(n.type)} ${JSON.stringify(props)}>${n.children.map(drawing).join("")}</>`;
}
/**
 * Tavi in each ride picture draws exactly the ride's own shapes for that saddle, and nothing else: no hat, no badge.
 * A shape added to him (a hat) or taken from him shows here.
 */
function taviBare(n: ReactTestInstance) {
  const found = byPrefix(n, "flight-ride-");
  const drawn = found.filter(x => /^flight-ride-(art|tavi)-/.test(x.props.testID));
  expect(drawn.length).toBeGreaterThan(0);
  for (const ride of drawn) {
    const id = ride.props.testID.replace(/^flight-ride-(art|tavi)-/, "") as OutfitId;
    const { behind, front } = rideShapes(FLIGHT_GLIDERS[id]);
    expect(paths(ride), ride.props.testID).toEqual(asPaths([...behind, ...front]));
  }
  expect(badges(n)).toHaveLength(0);
  expect(images(n)).not.toContain(TODAY);
}
let root: ReturnType<typeof TestRenderer.create> | undefined;
const unmount = async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
};
const labelled = (label: string) => root!.root.findAll(n => n.props.accessibilityLabel === label);

/** A saved Fruit Bat record with `earned` stars, wearing `outfit`. */
function progressWith(earned: number, outfit: OutfitId): GameProgress {
  const levels = flightLevels.filter(l => l.world !== "learn");
  const stars: Partial<Record<LevelId, 1 | 2 | 3>> = {};
  let left = earned;
  for (const l of levels) {
    if (left <= 0) break;
    const s = Math.min(3, left) as 1 | 2 | 3;
    stars[l.id] = s;
    left -= s;
  }
  return { stars, openWorlds: openedWorlds(stars), best: 12, outfit, unlockedOutfits: openedOutfits(stars), coached: true };
}
function saveWith(progress: GameProgress) {
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  const person = { ...emptyArcadeLearner(), games: { "fruit-bat-flight": progress } };
  db.raw = JSON.stringify({ ...emptySave(), learning, arcade: { ...emptyArcade(), people: { tester: person } } });
}
const screen = () => <IslanderLookContext.Provider value={childLook}><StoreProvider><ArcadeGameScreen game={flight()} /></StoreProvider></IslanderLookContext.Provider>;
const personWith = (progress: GameProgress) => {
  const person = emptyArcadeLearner();
  person.games["fruit-bat-flight"] = progress;
  return person;
};
const closet = (person: ArcadeLearner, onSelect: (id: OutfitId) => void = () => {}) =>
  <IslanderLookContext.Provider value={childLook}><View><OutfitCloset game={flight()} person={person} onSelect={onSelect} /></View></IslanderLookContext.Provider>;
const settle = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise(r => setTimeout(r, 5)); }); };
const pressTab = async (label: string) => {
  const tabs = root!.root.findByProps({ testID: "arcade-world-tabs" });
  await act(async () => { tabs.findAll(n => textOf(n) === label && typeof n.props.onPress === "function")[0].props.onPress(); });
};
const skipLesson = async () => {
  const lesson = root!.root.findAll(n => n.props.testID === "teach-play" && typeof n.props.onTouchEnd === "function");
  if (lesson.length) await act(async () => { lesson[0].props.onTouchEnd(); });
};
const pauseSheet = () => root!.root.findAll(n => n.props.testID === "sheet-over-game" && n.props.pointerEvents === "auto" && textOf(n).includes("Your game is paused"));

beforeEach(() => {
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  Object.assign(viewport, { width: 390, height: 844, fontScale: 1 });
  Object.assign(db, { raw: null, preserved: [], writes: 0 });
  saveWith(emptyGameProgress());
  switchTo("today");
});
afterEach(async () => {
  await unmount();
  switchTo("today");
  vi.unstubAllGlobals();
});

describe("the three states", () => {
  it("rides the whole game only at step 2: every mode on the new flight, and every mode riding", () => {
    for (const state of ["off", ...BEFORE_STEP_2] as const) {
      switchTo(state);
      expect(wholeGameRides(), state).toBe(false);
      expect(flightWholeGame(), state).toBe(false);
    }
    switchTo("step 2");
    expect(wholeGameRides()).toBe(true);
    // One mode short of riding is not step 2's ride: the pictures and the closet keep the gliders' step 2 together.
    for (const mode of FLIGHT_EVERY_MODE) {
      (RIDE_LOOK as Set<Mode>).delete(mode);
      expect(wholeGameRides(), mode).toBe(false);
      expect(pictureRides(), mode).toBe(false);
      (RIDE_LOOK as Set<Mode>).add(mode);
    }
  });
});

describe("until step 2, every whole-game surface is today's", () => {
  /** Every whole-game surface, drawn and worded, at 0, 30 and 60 stars, so a later state can be compared shape for shape. */
  async function surfaces(state: State) {
    switchTo(state);
    const game = flight(), words = closetCopy(game);
    const out: string[] = [game.tagline, game.hero, JSON.stringify({ ...game }), closetTitle(game), JSON.stringify(Object.entries(words).map(([k, v]) => [k, typeof v === "function" ? outfitIds.map(v) : v]))];
    for (const [earned, outfit] of [[0, "island"], [30, "sunhat"], [60, "starlight"]] as const) {
      await act(async () => { root = TestRenderer.create(closet(personWith(progressWith(earned, outfit)))); });
      out.push(drawing(root!.root.children[0] as ReactTestInstance));
      await unmount();
    }
    for (const bare of [false, true]) {
      await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}><GameIcon id="fruit-bat-flight" size={74} bare={bare} /></IslanderLookContext.Provider>); });
      out.push(drawing(root!.root.children[0] as ReactTestInstance));
      await unmount();
    }
    return out;
  }

  for (const state of BEFORE_STEP_2) {
    it(`${state}: the tagline, hero line, closet name and words are today's`, () => {
      switchTo(state);
      const game = flight();
      expect(game.tagline).toBe(TODAY_TAGLINE);
      expect(game.hero).toBe(TODAY_HERO);
      expect(closetTitle(game)).toBe("Dress Tavi");
      const words = closetCopy(game);
      expect(words).toMatchObject({ verb: "wear", intro: "Outfits open with your stars.", choose: "Wear it", chosen: "Wearing", chooseLabel: "choose outfit", chosenLabel: "wearing" });
      expect(words.picture).toBeUndefined();
      expect(outfitIds.map(words.name)).toEqual(outfitIds.map(id => outfitNames[id]));
      for (const value of Object.values(words)) if (typeof value === "string") expect(value).not.toMatch(/saddle|\bride|riding|glider/i);
    });

    it(`${state}: the closet shows today's outfits, names, star counts and painted pictures`, async () => {
      switchTo(state);
      await act(async () => { root = TestRenderer.create(closet(personWith(progressWith(30, "sunhat")))); });
      const text = textOf(root!.root);
      expect(text).toContain("Dress Tavi");
      expect(text).not.toMatch(/Saddles|Weave|Gliders/);
      expect(labelled("Sun hat, wearing").length).toBeGreaterThan(0);
      expect(labelled("Ocean explorer, choose outfit").length).toBeGreaterThan(0);
      expect(labelled("Starlight, opens at 60 stars").length).toBeGreaterThan(0);
      expect(images(root!.root)).toEqual(outfitIds.map(() => TODAY));
      expect(byPrefix(root!.root, "flight-")).toHaveLength(0);
    });

    it(`${state}: the shelf and Home icon keep today's painted picture`, async () => {
      switchTo(state);
      for (const bare of [false, true]) {
        await act(async () => { root = TestRenderer.create(<GameIcon id="fruit-bat-flight" size={74} bare={bare} />); });
        expect(images(root!.root)).toEqual([TODAY]);
        expect(byPrefix(root!.root, "flight-")).toHaveLength(0);
        await unmount();
      }
    });
  }

  it("today and the look checkpoint draw and say every whole-game surface exactly as with everything off", async () => {
    const off = await surfaces("off");
    for (const state of BEFORE_STEP_2) expect(await surfaces(state), state).toEqual(off);
    // And step 2 does not: the comparison can fail.
    expect(await surfaces("step 2")).not.toEqual(off);
  });
});

describe("step 2: the Saddles closet", () => {
  it("is called Saddles, and its words say ride, in a young child's words", () => {
    switchTo("step 2");
    const game = flight(), words = closetCopy(game);
    expect(closetTitle(game)).toBe("Saddles");
    expect(words).toMatchObject({
      title: "Saddles", verb: "ride", intro: "Saddles open with your stars. Your Islander rides Tavi on the one you choose.",
      choose: "Ride on it", chosen: "Riding", chooseLabel: "choose saddle", chosenLabel: "riding", picture: "pair",
    });
    const all = [words.title, words.intro, words.choose, words.chosen, words.chooseLabel, words.chosenLabel].join(" ");
    expect(all).toMatch(/\brid(e|es|ing)\b/i);
    expect(all).not.toMatch(/wear|dress|outfit|hat|glider|\bfl(y|ies|ying)\b/i);
    // Short sentences of short words.
    for (const sentence of words.intro.split(/(?<=\.)\s+/)) expect(sentence.split(/\s+/).length, sentence).toBeLessThanOrEqual(10);
  });

  it("names the four saddles at today's star counts, 0, 12, 30 and 60, in the outfits' order and with the outfits' ids", () => {
    switchTo("step 2");
    expect(outfitIds).toEqual(["island", "sunhat", "explorer", "starlight"]);
    expect(outfitIds.map(id => outfitStars[id])).toEqual([0, 12, 30, 60]);
    const words = closetCopy(flight());
    expect(outfitIds.map(words.name)).toEqual(outfitIds.map(id => SADDLE_NAMES[id]));
    for (const id of outfitIds) expect(FLIGHT_GLIDERS[id]).toMatchObject({ id, saddle: SADDLE_NAMES[id] });
  });

  it("opens each saddle at exactly its outfit's stars, locked below them", async () => {
    switchTo("step 2");
    for (const earned of [0, 11, 12, 29, 30, 59, 60]) {
      const progress = progressWith(earned, "island"), open = openedOutfits(progress.stars);
      expect(progress.unlockedOutfits).toEqual(open);
      await act(async () => { root = TestRenderer.create(closet(personWith(progress))); });
      for (const id of outfitIds) {
        const name = SADDLE_NAMES[id];
        if (id === "island") expect(labelled(`${name}, riding`).length, `${earned} ${id}`).toBeGreaterThan(0);
        else if (open.includes(id)) expect(labelled(`${name}, choose saddle`).length, `${earned} ${id}`).toBeGreaterThan(0);
        else {
          const locked = labelled(`${name}, opens at ${outfitStars[id]} stars`);
          expect(locked.length, `${earned} ${id}`).toBeGreaterThan(0);
          expect(locked.some(n => n.props.disabled === true), `${earned} ${id}`).toBe(true);
        }
      }
      // Locked or not, every saddle is pictured on Tavi with the child's Islander riding.
      expect(rides(root!.root)).toEqual(outfitIds);
      await unmount();
    }
  });

  it("shows the child's Islander riding Tavi on each saddle, with no painting, no badge and no hat on Tavi", async () => {
    switchTo("step 2");
    await act(async () => { root = TestRenderer.create(closet(personWith(progressWith(60, "starlight")))); });
    const text = textOf(root!.root);
    expect(text).toContain("Saddles");
    expect(text).toContain(closetCopy(flight()).intro);
    expect(text).not.toMatch(/wear|outfit|dress|glider|Gliders/i);
    for (const id of outfitIds) expect(text).toContain(SADDLE_NAMES[id]);
    expect(byPrefix(root!.root, "flight-ride-pair")).toHaveLength(4);
    expect(byPrefix(root!.root, "flight-glider-art-")).toHaveLength(0);
    expect(byPrefix(root!.root, "flight-hero-")).toHaveLength(0);
    expect(byPrefix(root!.root, "flight-ride-islander")).toHaveLength(4);
    islanderIsTheChild(root!.root);
    expect(images(root!.root)).toEqual([]);
    taviBare(root!.root);
  });

  it("chooses each saddle as its outfit, and shows each chosen outfit as its saddle, riding", async () => {
    switchTo("step 2");
    for (const outfit of outfitIds) {
      const chosen: OutfitId[] = [];
      await act(async () => { root = TestRenderer.create(closet(personWith(progressWith(60, outfit)), id => chosen.push(id))); });
      expect(labelled(`${SADDLE_NAMES[outfit]}, riding`).length, outfit).toBeGreaterThan(0);
      const riding = root!.root.findAll(n => typeof n.props.accessibilityLabel === "string" && n.props.accessibilityLabel.endsWith(", riding")).map(n => n.props.accessibilityLabel);
      expect([...new Set(riding)], outfit).toEqual([`${SADDLE_NAMES[outfit]}, riding`]);
      for (const other of outfitIds.filter(id => id !== outfit)) {
        const button = labelled(`${SADDLE_NAMES[other]}, choose saddle`).find(n => typeof n.props.onPress === "function")!;
        await act(async () => { button.props.onPress(); });
      }
      expect(chosen, outfit).toEqual(outfitIds.filter(id => id !== outfit));
      await unmount();
    }
  });
});

describe("step 2: the shelf and Home icon, the tagline and the hero line", () => {
  it("draws the child's Islander riding Tavi in the Pandanus Weave saddle, from the ride's own drawing; stickers keep today's pictures", async () => {
    const stickers: Record<string, unknown[]> = {};
    for (const state of ["today", "step 2"] as const) {
      switchTo(state);
      if (state === "step 2") {
        for (const bare of [false, true]) {
          await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}><GameIcon id="fruit-bat-flight" size={74} bare={bare} /></IslanderLookContext.Provider>); });
          const [art] = byPrefix(root!.root, "flight-shelf-ride");
          expect(art, `${bare}`).toBeDefined();
          expect(images(root!.root)).toEqual([]);
          expect(rides(art)).toEqual(["island"]);
          expect(count(art, "Islander")).toBe(1);
          islanderIsTheChild(art);
          // No glider, and the old icon's glider-and-Tavi drawing is gone.
          expect(byPrefix(root!.root, "flight-shelf-art")).toHaveLength(0);
          const drawn = new Set(paths(art));
          for (const shape of asPaths([...gliderShapes(FLIGHT_GLIDERS.island), ...taviShapes()])) expect(drawn.has(shape)).toBe(false);
          taviBare(art);
          await unmount();
        }
      }
      await act(async () => { root = TestRenderer.create(<View><StickerArt id="flying-fox" /><StickerArt id="jelly-light" /></View>); });
      stickers[state] = images(root!.root);
      await unmount();
    }
    expect(stickers["step 2"]).toEqual(stickers.today);
    expect(stickers.today.length).toBeGreaterThan(0);
  });

  it("draws the ride shelf picture only at step 2, even drawn outside the shelf table: it reads the whole game, as the closet does", async () => {
    for (const state of ["look checkpoint", "step 2"] as const) {
      switchTo(state);
      // At the look checkpoint the medallion's pictures ride; the shelf, a whole-game surface, must not.
      expect(pictureRides(), state).toBe(true);
      await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}><FlightShelfArt size={74} /></IslanderLookContext.Provider>); });
      expect(byPrefix(root!.root, "flight-shelf-ride").length, state).toBe(state === "step 2" ? 1 : 0);
      await unmount();
    }
  });

  it("says ride in the tagline and hero line, never glider or flying, and the registry changes nowhere else", () => {
    switchTo("step 2");
    const game = flight();
    expect(game.tagline).toBe(FLIGHT_RIDE_TAGLINE);
    expect(game.hero).toBe(FLIGHT_RIDE_HERO);
    expect(game.tagline).toBe("Tap to lift. Ride high through a glowing forest.");
    expect(game.hero).toBe("Your Islander rides Tavi the fruit bat");
    for (const line of [game.tagline, game.hero]) {
      expect(line).toMatch(/\brid(e|es)\b/i);
      expect(line).not.toMatch(/glider|\bfl(y|ies|ying|ap)\b|\bwings?\b/i);
    }
    expect(game.tagline).not.toBe(FLIGHT_TAGLINE);
    expect(game.hero).not.toBe(FLIGHT_HERO);
    switchTo("today");
    const today = { ...flight() };
    switchTo("step 2");
    expect({ ...flight() }).toEqual({ ...today, tagline: FLIGHT_RIDE_TAGLINE, hero: FLIGHT_RIDE_HERO });
  });

  it("uses only words already in the word games' list, and the list never changes", async () => {
    const lexicon = async (state: State) => {
      // A fresh load with the real switch, set here by hand, then put back.
      vi.doUnmock("../src/arcade/games/fruit-bat-flight/play/switch");
      vi.resetModules();
      const sw = await import("../src/arcade/games/fruit-bat-flight/play/switch");
      const flight3d = sw.FLIGHT_3D as Set<string>, ride = sw.RIDE_LOOK as Set<string>;
      const was = { flight: [...flight3d], ride: [...ride] };
      flight3d.clear();
      ride.clear();
      for (const mode of STATES[state].flight) flight3d.add(mode);
      for (const mode of STATES[state].ride) ride.add(mode);
      const words = new Set((await import("../src/wordgames/lexicon")).getWordLexicon());
      const game = (await import("../src/arcade/registry")).arcadeGames.find(g => g.id === "fruit-bat-flight")!;
      const lines = { tagline: game.tagline, hero: game.hero };
      flight3d.clear();
      ride.clear();
      for (const mode of was.flight) flight3d.add(mode);
      for (const mode of was.ride) ride.add(mode);
      return { words, lines };
    };
    const today = await lexicon("today"), step2 = await lexicon("step 2");
    expect(step2.lines).toEqual({ tagline: FLIGHT_RIDE_TAGLINE, hero: FLIGHT_RIDE_HERO });
    // No word leaves the list (that would refuse a child's saved word game) and none joins it.
    expect([...step2.words].sort()).toEqual([...today.words].sort());
    const ownWords = (line: string) => line.toUpperCase().split(/[^A-Z]+/).filter(w => w.length >= 3);
    for (const word of ownWords(step2.lines.tagline)) expect(today.words.has(word), word).toBe(true);
    // The hero line's words too, but Tavi's own name, which today's hero line already says.
    for (const word of ownWords(step2.lines.hero)) expect(today.words.has(word) || ownWords(TODAY_HERO).includes(word), word).toBe(true);
  });
});

describe("step 2: no hat on Tavi anywhere", () => {
  it("draws the level card, Pause sheet and result with Tavi bare, in every world and Endless", async () => {
    switchTo("step 2");
    saveWith(progressWith(60, "sunhat"));
    await act(async () => { root = TestRenderer.create(screen()); });
    for (const [tab, level] of [["World 1", "w1-1"], ["World 2", "w2-1"]] as const) {
      await pressTab(tab);
      const banner = root!.root.findByProps({ testID: "arcade-hero-banner" });
      expect(rides(banner), tab).toEqual(["sunhat"]);
      taviBare(banner);
      await act(async () => { root!.root.findByProps({ testID: `level-${level}` }).props.onPress(); });
      const card = root!.root.findByProps({ testID: "arcade-start-card" }).parent!;
      expect(rides(card), level).toEqual(["sunhat"]);
      taviBare(card);
      islanderIsTheChild(card);
      const dock = root!.root.findByProps({ testID: "arcade-start-dock" });
      await act(async () => { dock.findAll(n => typeof n.props.onPress === "function")[0].props.onPress(); });
      await skipLesson();
      const board = root!.root.findAll(n => String(n.type) === "mock-flight")[0];
      expect(board.props.outfit, level).toBe("sunhat");
      await act(async () => { root!.root.findAll(n => n.props.accessibilityLabel === "Pause" && typeof n.props.onPress === "function")[0].props.onPress(); });
      const [sheet] = pauseSheet();
      expect(rides(sheet), level).toEqual(["sunhat"]);
      taviBare(sheet);
      await act(async () => { (board.props.onResult as (r: object, helped: boolean) => void)({ cleared: true, outcome: "cleared", stars: 3, score: 30, detail: "12 trees" }, false); });
      const result = root!.root.findByProps({ testID: "arcade-result-screen" });
      expect(byPrefix(result, "flight-ride-tavi-sunhat"), level).toHaveLength(1);
      taviBare(result);
      await unmount();
      await act(async () => { root = TestRenderer.create(screen()); });
    }
  });

  it("draws one flat Tavi for every saddle: the same outlines, #522's drawing shape for shape, with no hat added", () => {
    const outlines = (outfit: OutfitId) => { const { behind, front } = rideShapes(FLIGHT_GLIDERS[outfit]); return [...behind, ...front].map(s => s.d); };
    for (const outfit of outfitIds) expect(outlines(outfit), outfit).toEqual(outlines("island"));
    // #522's ride drawing (program/4.0 at 4607c370): 32 shapes under the rider and 2 over them. A shape added to it shows here.
    const { behind, front } = rideShapes(FLIGHT_GLIDERS.island);
    expect([behind.length, front.length]).toEqual([32, 2]);
    expect(sha(outlines("island").join("\n"))).toBe("efe2881f5aeb7fc1a1eb905368b08ab8ab8ed9983542837974c6060dc4be7c17");
  });

  it("draws the medallion's pictures with Tavi bare for every saddle, alone and with the Islander", async () => {
    switchTo("step 2");
    for (const companion of ["pair", "alone"] as const) {
      for (const outfit of outfitIds) {
        await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}><ArcadeArt game="fruit-bat-flight" outfit={outfit} size={108} companion={companion} /></IslanderLookContext.Provider>); });
        taviBare(root!.root);
        await unmount();
      }
    }
  });

  it("builds the 3D Tavi the same for every saddle: only the saddle and its ribbon follow the outfit, and nothing on him is a hat", () => {
    const materials = createMaterials({ curved: false });
    /** Every part of the ride but the Islander (the child's own look) and the saddle with its ribbon, by name and size. */
    const tavi = (outfit: OutfitId) => {
      const rig = buildRide({ ...childLook }, materials, flightGlider(outfit));
      const skip = new Set<Object3D>([rig.islander.root, rig.saddle, ...rig.ribbon]);
      const parts: string[] = [];
      const walk = (o: Object3D, at: string) => {
        if (skip.has(o)) return;
        const here = `${at}/${o.name || o.type}`;
        const m = o as Mesh;
        parts.push(m.isMesh ? `${here}:${m.geometry.getAttribute("position").count}` : here);
        for (const child of o.children) walk(child, here);
      };
      walk(rig.root, "");
      return parts;
    };
    const island = tavi("island");
    expect(island.some(p => p.includes("tavi-head"))).toBe(true);
    for (const part of island) expect(part, part).not.toMatch(/hat|snorkel|badge/i);
    for (const outfit of outfitIds) expect(tavi(outfit), outfit).toEqual(island);
  });

  it("gives an old 2D board Tavi bare too, should a level still play it at step 2", () => {
    switchTo("step 2");
    const p = { seed: 1, helper: false, active: true, outfit: "starlight", onResult: () => {}, onTone: () => {}, onSay: () => false, debug: false, width: 390, height: 700, overlayTop: 0, family: { mode: "solo", strength: "gentle", names: ["Wren"] }, scores: [] };
    const play = arcadePlays["fruit-bat-flight"];
    for (const level of play.levels) {
      const board = play.Board({ ...p, level } as never) as unknown as { type: unknown; props: Record<string, unknown> };
      // Every level plays the new board at step 2, in its saddle; any that didn't would fly the hatless island Tavi.
      expect(board.props.outfit, level.id).toBe(String(board.type) === "mock-scroll" ? "island" : "starlight");
    }
  });
});

/* ---------------------------------------------------------------------------------------------------------------
 * Earned items are never lost (the program lead's condition on #466).
 * ------------------------------------------------------------------------------------------------------------- */

const fixture = (name: string) => readFileSync(`tests/fixtures/flight-saves/${name}`, "utf8");
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const LEARNERS = ["nova", "pip", "wren", "family"] as const;
/**
 * The saves: the frozen 3.0.0 (28) and 4.0.0 (21) ones, and each with Nova choosing Starlight, made from them by
 * 4.0.0 (21)'s own outfit rule (3.0.0 (28)'s is the same line). Between them each outfit is earned (one, two, three
 * and four open) and each is chosen, in a 3.0.0 save and in a 4.0.0 one.
 */
const SAVES = {
  "3.0.0 (28)": { file: "family-3.0.0-28.json", sha: "77ddd0f99cd50c900cef335a5dab0d8fd8a0622685dacaacd37127bab107726a", upgrades: true },
  "4.0.0 (21)": { file: "test-4.0.0-21.json", sha: "4efa8ba3cd59b2b253a71285eba15a543ea756ed49982c5004e7e51c40a62dde", upgrades: false },
  "3.0.0 (28), Starlight chosen": { file: "chose-starlight-3.0.0-28.json", sha: "5612143e561ebb20fdd412067dc4b600c23fdb957927822f9b9a564c4a3ab32b", upgrades: true, from: "family-3.0.0-28.json" },
  "4.0.0 (21), Starlight chosen": { file: "chose-starlight-4.0.0-21.json", sha: "95c6da4d2de43890edbd5762d430bfc4bb84707a37f38c64f524e7bb85005b2f", upgrades: false, from: "test-4.0.0-21.json" },
} as const;
type SaveName = keyof typeof SAVES;
/** What each learner holds, outfit by outfit: earned and chosen. */
const HOLDS: Record<SaveName, Record<(typeof LEARNERS)[number], { open: OutfitId[]; chosen: OutfitId }>> = {
  "3.0.0 (28)": {
    nova: { open: ["island", "sunhat", "explorer", "starlight"], chosen: "explorer" },
    pip: { open: ["island", "sunhat", "explorer"], chosen: "sunhat" },
    wren: { open: ["island"], chosen: "island" },
    family: { open: ["island", "sunhat"], chosen: "island" },
  },
  "4.0.0 (21)": {} as never,
  "3.0.0 (28), Starlight chosen": {} as never,
  "4.0.0 (21), Starlight chosen": {} as never,
};
HOLDS["4.0.0 (21)"] = HOLDS["3.0.0 (28)"];
HOLDS["3.0.0 (28), Starlight chosen"] = { ...HOLDS["3.0.0 (28)"], nova: { ...HOLDS["3.0.0 (28)"].nova, chosen: "starlight" } };
HOLDS["4.0.0 (21), Starlight chosen"] = HOLDS["3.0.0 (28), Starlight chosen"];
const lessRevision = (raw: string) => { const r = JSON.parse(raw).saveRevision; return r ? raw.replace(r, "") : raw; };

/** Opens a stored save through the app's own Store and shows every learner's closet from it, as the closet sheet does. */
async function openAndShowClosets(raw: string) {
  db.raw = raw;
  let seen: ReturnType<typeof useStore> | undefined;
  function Closets() {
    const store = useStore();
    React.useLayoutEffect(() => { seen = store; }, [store]);
    if (!store.ready) return null;
    return <View>{LEARNERS.map(id => <View key={id} testID={`closet-${id}`}><OutfitCloset game={flight()} person={arcadeLearner(store.save.arcade, id)} onSelect={() => {}} /></View>)}</View>;
  }
  await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}><StoreProvider><Closets /></StoreProvider></IslanderLookContext.Provider>); });
  await settle();
  expect(seen!.ready).toBe(true);
  expect(seen!.recovery).toBeNull();
  return seen!.save;
}
/** What one learner's closet shows: the chosen unlock and the open ones, by the name and label the child sees. */
function shown(id: string) {
  const sheet = root!.root.findByProps({ testID: `closet-${id}` });
  const labels = sheet.findAll(n => typeof n.props.accessibilityLabel === "string" && typeof n.props.onPress === "function").map(n => n.props.accessibilityLabel as string);
  return {
    chosen: [...new Set(labels.filter(l => /, (riding|wearing)$/.test(l)).map(l => l.replace(/, (riding|wearing)$/, "")))],
    open: [...new Set(labels.filter(l => !/opens at/.test(l)).map(l => l.replace(/, (riding|wearing|choose saddle|choose outfit)$/, "")))],
    rides: rides(sheet),
  };
}

describe("earned items are never lost", () => {
  it("keeps the frozen saves byte for byte, and makes the Starlight saves from them by the earlier version's own rule, changing only Nova's outfit", () => {
    for (const [name, save] of Object.entries(SAVES)) expect(sha(fixture(save.file)), name).toBe(save.sha);
    for (const save of Object.values(SAVES)) {
      if (!("from" in save)) continue;
      const before = JSON.parse(fixture(save.from));
      const arcade = previous.arcadeTransition(before.arcade, "nova", { type: "outfit", game: "fruit-bat-flight", outfit: "starlight" });
      expect(JSON.stringify({ ...before, arcade }), save.file).toBe(fixture(save.file));
      before.arcade.people.nova.games["fruit-bat-flight"].outfit = "starlight";
      expect(JSON.stringify(before), save.file).toBe(fixture(save.file));
    }
    // Between them: each outfit earned, and each chosen, in a 3.0.0 save and in a 4.0.0 one.
    for (const version of ["3.0.0", "4.0.0"]) {
      const names = (Object.keys(SAVES) as SaveName[]).filter(n => n.startsWith(version));
      const held = names.flatMap(n => Object.values(HOLDS[n]));
      expect(new Set(held.map(h => h.open.length)), version).toEqual(new Set([1, 2, 3, 4]));
      expect(new Set(held.map(h => h.chosen)), version).toEqual(new Set(outfitIds));
      for (const n of names) {
        const people = JSON.parse(fixture(SAVES[n].file)).arcade.people;
        for (const id of LEARNERS) expect({ open: people[id].games["fruit-bat-flight"].unlockedOutfits, chosen: people[id].games["fruit-bat-flight"].outfit }, `${n} ${id}`).toEqual(HOLDS[n][id]);
      }
    }
  });

  for (const name of Object.keys(SAVES) as SaveName[]) {
    it(`${name}: opens at step 2 with every earned and chosen outfit as its saddle, and showing the closet writes nothing`, async () => {
      const raw = fixture(SAVES[name].file);
      const after: Record<string, string> = {};
      for (const state of ["today", "step 2"] as const) {
        switchTo(state);
        Object.assign(db, { preserved: [], writes: 0 });
        const save = await openAndShowClosets(raw);
        for (const id of LEARNERS) {
          const want = HOLDS[name][id];
          // The save keeps the outfit ids it always held.
          const g = gameProgress(arcadeLearner(save.arcade, id), "fruit-bat-flight");
          expect({ open: g.unlockedOutfits, chosen: g.outfit }, `${state} ${id}`).toEqual(want);
          const named = state === "step 2" ? SADDLE_NAMES : outfitNames;
          expect(shown(id), `${state} ${id}`).toEqual({
            chosen: [named[want.chosen]],
            open: want.open.map(o => named[o]),
            rides: state === "step 2" ? outfitIds : [],
          });
        }
        if (SAVES[name].upgrades) {
          // 3.0.0's one envelope upgrade, as in every state: the original kept first, the Arcade untouched.
          expect(db.preserved, state).toEqual([raw]);
          expect(db.writes, state).toBe(1);
          expect(JSON.stringify(JSON.parse(db.raw!).arcade), state).toBe(JSON.stringify(JSON.parse(raw).arcade));
        } else {
          expect(db, state).toEqual({ raw, preserved: [], writes: 0 });
          expect(encodeSave(save)).toBe(raw);
        }
        after[state] = db.raw!;
        await unmount();
        // Opened again, with the closets shown again, the settled save never changes.
        const settled = db.raw!;
        Object.assign(db, { preserved: [], writes: 0 });
        await openAndShowClosets(settled);
        expect(db, `${state} again`).toEqual({ raw: settled, preserved: [], writes: 0 });
        await unmount();
      }
      // Step 2 stores what today stores, byte for byte (but for the random revision id a 3.0.0 upgrade makes).
      expect(lessRevision(after["step 2"])).toBe(lessRevision(after.today));
    });
  }

  it("writes only when the child does something new: choosing a saddle saves its outfit id, and new stars open the next saddle", async () => {
    const raw = fixture(SAVES["4.0.0 (21)"].file);
    /** Opens the real screen (Nova is the active learner), opens the closet and presses `label`; returns the save as written. */
    const choose = async (state: State, title: string, label: string) => {
      switchTo(state);
      db.raw = raw;
      await act(async () => { root = TestRenderer.create(screen()); });
      await settle();
      const visited = db.raw!, writes = db.writes;
      const open = root!.root.findAll(n => typeof n.props.onPress === "function" && textOf(n).includes(title))[0];
      await act(async () => { open.props.onPress(); });
      await settle();
      // Showing the closet wrote nothing: the same bytes, and no write at all.
      expect(db.raw, `${state} closet`).toBe(visited);
      expect(db.writes, `${state} closet writes`).toBe(writes);
      const button = root!.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === "function")[0];
      await act(async () => { button.props.onPress(); });
      await settle();
      await unmount();
      return { visited, chosen: db.raw! };
    };
    const today = await choose("today", "Dress Tavi", "Starlight, choose outfit");
    const step2 = await choose("step 2", "Saddles", "Night Sky Weave, choose saddle");
    // Opening the game's screen records it as the latest game, as it does today: the same bytes in both states.
    expect(lessRevision(step2.visited)).toBe(lessRevision(today.visited));
    // Choosing Night Sky Weave saves exactly what choosing Starlight does today: Nova's outfit, and nothing else.
    expect(lessRevision(step2.chosen)).toBe(lessRevision(today.chosen));
    const nova = (text: string) => JSON.parse(text).arcade.people.nova.games["fruit-bat-flight"];
    expect(nova(step2.chosen)).toEqual({ ...nova(raw), outfit: "starlight" });
    expect(JSON.stringify(JSON.parse(step2.chosen).arcade.people.pip)).toBe(JSON.stringify(JSON.parse(raw).arcade.people.pip));
    expect(step2.chosen).not.toMatch(/saddle|weave|glider|tavi/i);

    // Wren earns nine more stars in World 1: Sunrise Weave opens, as the Sun hat would, and Pandanus Weave stays chosen.
    switchTo("step 2");
    let save = JSON.parse(raw) as Save;
    for (const [i, level] of (["w1-2", "w1-3", "w1-4"] as const).entries()) {
      const as = projectProfile(save, selectLearner(save.learning!, "wren"));
      save = applyArcadeAction(as, { type: "finish", game: "fruit-bat-flight", level, stars: 3, score: 20, round: `saddle-${i}`, name: "Wren" }, { epoch: 1, learner: "wren" }, 1);
    }
    const wren = gameProgress(arcadeLearner(save.arcade, "wren"), "fruit-bat-flight");
    expect(wren).toMatchObject({ outfit: "island", unlockedOutfits: ["island", "sunhat"] });
    expect(Object.keys(wren)).toEqual(Object.keys(JSON.parse(raw).arcade.people.wren.games["fruit-bat-flight"]));
    await act(async () => { root = TestRenderer.create(closet(arcadeLearner(save.arcade, "wren"))); });
    expect(labelled("Pandanus Weave, riding").length).toBeGreaterThan(0);
    expect(labelled("Sunrise Weave, choose saddle").length).toBeGreaterThan(0);
    expect(labelled("Reef Weave, opens at 30 stars").length).toBeGreaterThan(0);
  });

  it("adds no save field: every Fruit Bat record keeps its keys, and the earlier version's own rules read the step-2 save", async () => {
    switchTo("step 2");
    const raw = fixture(SAVES["4.0.0 (21), Starlight chosen"].file);
    const save = await openAndShowClosets(raw);
    await unmount();
    const encoded = encodeSave(save), whole = JSON.parse(encoded), before = JSON.parse(raw);
    expect(Object.keys(whole)).toEqual(Object.keys(before));
    for (const id of LEARNERS) {
      expect(Object.keys(whole.arcade.people[id]), id).toEqual(Object.keys(before.arcade.people[id]));
      expect(Object.keys(whole.arcade.people[id].games["fruit-bat-flight"]), id).toEqual(Object.keys(before.arcade.people[id].games["fruit-bat-flight"]));
    }
    expect(previous.validArcade(whole.arcade)).toBe(true);
    // Those rules refuse a field they don't know, so a saddle field would show here.
    expect(previous.validArcade({ ...whole.arcade, people: { ...whole.arcade.people, nova: { ...whole.arcade.people.nova, games: { ...whole.arcade.people.nova.games, "fruit-bat-flight": { ...whole.arcade.people.nova.games["fruit-bat-flight"], saddle: "starlight" } } } } })).toBe(false);
  });
});
