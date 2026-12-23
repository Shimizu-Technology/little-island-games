/**
 * Fruit Bat Flight's gliders and whole-game surfaces (p2.09, issue #193), in the off switch's three
 * states (spec: "Two steps on"):
 *
 * - empty: every surface exactly today's;
 * - the checkpoint, Sunset Forest and Endless on (as the app ships, p1.17): the pictures of those modes show the child's
 *   Islander on their glider with Tavi; the closet, its outfits and hats, the shelf and Home icon,
 *   the tagline and the hero line stay today's;
 * - step 2, every mode on: the closet is "Gliders", each saved outfit opening as its glider at the
 *   same stars, the shelf and Home icon are the glider and Tavi, the tagline and hero line are new,
 *   and Tavi wears no hat anywhere.
 *
 * No save field is added or changed: choosing a glider saves the outfit id it always saved.
 *
 * The play table and the dares are built from the switch as they load, so this file empties it as it loads
 * (tests/helpers/flight-switch.ts) and each test switches on the state it names.
 */
import React, { createContext } from "react";
import { Image, View } from "react-native";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArcadeArt, StickerArt } from "../src/arcade/Art";
import { OutfitCloset } from "../src/arcade/Collection";
import { LevelMap } from "../src/arcade/LevelMap";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadePlays } from "../src/arcade/plays";
import { arcadeGames } from "../src/arcade/registry";
import { closetCopy, closetTitle } from "../src/arcade/presentation";
import { emptyArcade, emptyArcadeLearner, emptyGameProgress, openedOutfits, openedWorlds, outfitIds, outfitNames, outfitStars, type GameProgress, type OutfitId } from "../src/arcade/progress";
import { flightLevels } from "../src/arcade/games/scrolling/content";
import { FLIGHT_3D, FLIGHT_EVERY_MODE, flightWholeGame, playsFlight3D } from "../src/arcade/games/fruit-bat-flight/play/choose";
import { FLIGHT_HERO, FLIGHT_TAGLINE } from "../src/arcade/games/fruit-bat-flight/play/whole";
import { gliderShapes, taviShapes } from "../src/arcade/games/fruit-bat-flight/play/drawing";
import { FLIGHT_3D as SWITCH, flightWholeGame as switchWholeGame } from "../src/arcade/games/fruit-bat-flight/play/switch";
import { FLIGHT_GLIDERS } from "../src/arcade/games/fruit-bat-flight/three/gliders";
import { GameIcon } from "../src/components/GameIcon";
import { IslanderLookContext } from "../src/islander/lookContext";
import { defaultLook, type IslanderLook } from "../src/islander/look";
import { StoreProvider } from "../src/state/Store";
import { emptySave, parseSave } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";
import type { LevelId, WorldId } from "../src/arcade/types";
import { flightShipped, restoreFlightSwitch } from "./helpers/flight-switch";
import { restoreRideSwitch } from "./helpers/ride-switch";

const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

vi.mock("../src/arcade/games/canoe-cargo/play/Backdrop", () => ({ CargoScene: () => null }));
vi.mock("../src/state/storage", () => ({
  storage: {
    get: async () => db.raw,
    set: async (raw: string) => { db.raw = raw; },
    preserve: async () => {},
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
// The glider era's pictures: the ride's switch is emptied too (tests/helpers/ride-switch.ts; it ships on since #464, and
// tests/flight-ride-pictures.test.tsx draws the ride's pictures).
vi.mock("../src/arcade/games/fruit-bat-flight/play/switch", async importOriginal => {
  const real = (await import("./helpers/ride-switch")).emptyRideSwitch(await importOriginal());
  return (await import("./helpers/flight-switch")).emptyFlightSwitch(real);
});
afterAll(restoreFlightSwitch);
afterAll(restoreRideSwitch);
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
const STATES = {
  empty: [] as Mode[],
  checkpoint: ["w1", "endless"] as Mode[],
  "all on": [...FLIGHT_EVERY_MODE],
} as const;
type State = keyof typeof STATES;
/** Switches the given modes on, for this test only, from the set this file emptied as it loaded. */
function switchTo(state: State) {
  const on = FLIGHT_3D as Set<Mode>;
  on.clear();
  for (const mode of STATES[state]) on.add(mode);
}

const TODAY = "assets/art/arcade/fruit-bat-flight.webp";
const TODAY_TAGLINE = "Little wings. A glowing forest adventure.";
const TODAY_HERO = "Tavi the fruit bat";
const flight = () => arcadeGames.find(g => g.id === "fruit-bat-flight")!;
const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const count = (n: ReactTestInstance, type: string) => n.findAll(x => x.type === type).length;
const byPrefix = (n: ReactTestInstance, prefix: string) => n.findAll(x => typeof x.props.testID === "string" && x.props.testID.startsWith(prefix) && typeof x.type === "string");
const badges = (n: ReactTestInstance) => byPrefix(n, "outfit-badge-");
const gliders = (n: ReactTestInstance) => byPrefix(n, "flight-glider-art-").map(g => g.props.testID.slice("flight-glider-art-".length));
const images = (n: ReactTestInstance) => n.findAllByType(Image).map(i => i.props.source);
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
let root: ReturnType<typeof TestRenderer.create> | undefined;
const unmount = async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
};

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
function saveWith(progress: GameProgress, unlockAll = false) {
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  const person = { ...emptyArcadeLearner(), games: { "fruit-bat-flight": progress } };
  db.raw = JSON.stringify({ ...emptySave(), learning, arcade: { ...emptyArcade(), unlockAll, people: { tester: person } } });
}
const screen = () => <IslanderLookContext.Provider value={childLook}><StoreProvider><ArcadeGameScreen game={flight()} /></StoreProvider></IslanderLookContext.Provider>;
const pressTab = async (label: string) => {
  const tabs = root!.root.findByProps({ testID: "arcade-world-tabs" });
  await act(async () => { tabs.findAll(n => textOf(n) === label && typeof n.props.onPress === "function")[0].props.onPress(); });
};
const skipLesson = async () => {
  const lesson = root!.root.findAll(n => n.props.testID === "teach-play" && typeof n.props.onTouchEnd === "function");
  if (lesson.length) await act(async () => { lesson[0].props.onTouchEnd(); });
};
const pauseSheet = () => root!.root.findAll(n => n.props.testID === "sheet-over-game" && n.props.pointerEvents === "auto" && textOf(n).includes("Your game is paused"));
const closet = (progress: GameProgress, onSelect: (id: OutfitId) => void = () => {}) => {
  const person = emptyArcadeLearner();
  person.games["fruit-bat-flight"] = progress;
  return <IslanderLookContext.Provider value={childLook}><View><OutfitCloset game={flight()} person={person} onSelect={onSelect} /></View></IslanderLookContext.Provider>;
};
const labelled = (label: string) => root!.root.findAll(n => n.props.accessibilityLabel === label);

beforeEach(() => {
  vi.stubGlobal("__DEV__", false);
  Object.assign(viewport, { width: 390, height: 844, fontScale: 1 });
  saveWith(emptyGameProgress());
  switchTo("empty");
});
afterEach(async () => {
  await unmount();
  switchTo("empty");
  vi.unstubAllGlobals();
});

describe("the whole game waits for step 2", () => {
  it("ships at the checkpoint, and step 2 means every world, Number Canopy and Endless", () => {
    expect(flightShipped.modes).toEqual(STATES.checkpoint);
    expect(FLIGHT_EVERY_MODE).toEqual(["w1", "w2", "w3", "w4", "w5", "w6", "learn", "endless"]);
    for (const state of ["empty", "checkpoint"] as const) {
      switchTo(state);
      expect(flightWholeGame(), state).toBe(false);
    }
    // One mode short of every mode is still not step 2.
    switchTo("all on");
    (FLIGHT_3D as Set<Mode>).delete("learn");
    expect(flightWholeGame()).toBe(false);
    switchTo("all on");
    expect(flightWholeGame()).toBe(true);
  });

  for (const state of ["empty", "checkpoint"] as const) {
    it(`${state}: keeps today's tagline, hero line, closet name and words`, () => {
      switchTo(state);
      const game = flight();
      expect(game.tagline).toBe(TODAY_TAGLINE);
      expect(game.hero).toBe(TODAY_HERO);
      expect(closetTitle(game)).toBe("Dress Tavi");
      expect(closetCopy(game).picture).toBeUndefined();
      // The registry entry reads as today's, key for key.
      expect({ ...game }).toEqual({ id: "fruit-bat-flight", name: "Fruit Bat Flight", tagline: TODAY_TAGLINE, color: "#51456F", surface: "#E7DCEF", subject: "math", twoPlayer: false, worlds: game.worlds, hero: TODAY_HERO });
    });

    it(`${state}: the closet shows today's outfits, names, star counts and hats on Tavi`, async () => {
      switchTo(state);
      await act(async () => { root = TestRenderer.create(closet(progressWith(30, "sunhat"))); });
      const text = textOf(root!.root);
      expect(text).toContain("Dress Tavi");
      expect(text).toContain("Outfits open with your stars.");
      for (const id of outfitIds) expect(text).toContain(outfitNames[id]);
      expect(labelled("Sun hat, wearing").length).toBeGreaterThan(0);
      expect(labelled("Ocean explorer, choose outfit").length).toBeGreaterThan(0);
      expect(labelled("Starlight, opens at 60 stars").length).toBeGreaterThan(0);
      expect(images(root!.root)).toEqual(outfitIds.map(() => TODAY));
      // Tavi keeps his hats here until step 2: the sun hat, the snorkel and the starlight badges.
      expect(badges(root!.root).map(b => b.props.testID)).toEqual(["outfit-badge-sunhat", "outfit-badge-explorer", "outfit-badge-starlight"]);
      expect(byPrefix(root!.root, "flight-hero-")).toHaveLength(0);
      expect(text).not.toContain("Glider");
    });

    it(`${state}: the shelf and Home icon keep today's picture`, async () => {
      switchTo(state);
      for (const bare of [false, true]) {
        await act(async () => { root = TestRenderer.create(<GameIcon id="fruit-bat-flight" size={74} bare={bare} />); });
        expect(images(root!.root)).toEqual([TODAY]);
        expect(byPrefix(root!.root, "flight-")).toHaveLength(0);
        await unmount();
      }
    });
  }

  it("all on: the closet is called Gliders and speaks of flying, the tagline is new, and the hero line names the child's Islander", () => {
    switchTo("all on");
    const game = flight();
    expect(game.tagline).toBe(FLIGHT_TAGLINE);
    expect(game.hero).toBe(FLIGHT_HERO);
    expect(game.hero).toMatch(/^Your Islander/);
    const own = closetCopy(game);
    expect(closetTitle(game)).toBe("Gliders");
    expect(own.verb).toBe("fly");
    expect(own.picture).toBe("pair");
    const words = [own.title, own.intro, own.choose, own.chosen, own.chooseLabel, own.chosenLabel].join(" ");
    expect(words).toMatch(/fl(y|ies|ying)/i);
    expect(words).not.toMatch(/wear|dress|outfit|hat/i);
  });

  it("all on: the shelf and Home icon are the glider and Tavi; stickers keep today's pictures", async () => {
    const stickerSources: Record<string, unknown[]> = {};
    for (const state of ["empty", "all on"] as const) {
      switchTo(state);
      for (const bare of [false, true]) {
        await act(async () => { root = TestRenderer.create(<GameIcon id="fruit-bat-flight" size={74} bare={bare} />); });
        if (state === "empty") expect(images(root!.root), `${state} ${bare}`).toEqual([TODAY]);
        else {
          // Drawn from the same shapes as the pictures: the woven glider and a hatless Tavi, and no painting.
          const [art] = byPrefix(root!.root, "flight-shelf-art");
          expect(images(root!.root), `${state} ${bare}`).toEqual([]);
          const drawn = art.findAll(x => String(x.type) === "Path").map(x => x.props.d);
          expect(drawn).toEqual([...gliderShapes(FLIGHT_GLIDERS.island), ...taviShapes()].map(x => x.d));
          expect(count(root!.root, "Islander")).toBe(0);
        }
        await unmount();
      }
      await act(async () => { root = TestRenderer.create(<View><StickerArt id="flying-fox" /><StickerArt id="jelly-light" /></View>); });
      stickerSources[state] = images(root!.root);
      await unmount();
    }
    expect(stickerSources["all on"]).toEqual(stickerSources.empty);
    expect(stickerSources.empty.length).toBeGreaterThan(0);
  });
});

describe("the gliders at step 2", () => {
  it("gives the four outfits four gliders with new names, in today's order and at today's stars: 0, 12, 30 and 60", () => {
    expect(outfitIds).toEqual(["island", "sunhat", "explorer", "starlight"]);
    expect(outfitIds.map(id => outfitStars[id])).toEqual([0, 12, 30, 60]);
    switchTo("all on");
    const words = closetCopy(flight());
    const names = outfitIds.map(id => words.name(id));
    expect(names).toEqual(outfitIds.map(id => FLIGHT_GLIDERS[id].name));
    expect(new Set(names).size).toBe(4);
    for (const id of outfitIds) {
      expect(FLIGHT_GLIDERS[id].id).toBe(id);
      expect(Object.values(outfitNames)).not.toContain(words.name(id));
    }
    // Opened by the stars exactly as the outfits are.
    for (const [earned, open] of [[0, ["island"]], [11, ["island"]], [12, ["island", "sunhat"]], [29, ["island", "sunhat"]], [30, ["island", "sunhat", "explorer"]], [59, ["island", "sunhat", "explorer"]], [60, outfitIds]] as const) {
      expect(progressWith(earned, "island").unlockedOutfits, `${earned} stars`).toEqual(open);
    }
  });

  it("shows each saved outfit as its glider in the closet, unlocked and chosen as before, with the child's Islander and Tavi", async () => {
    switchTo("all on");
    const chosen: OutfitId[] = [];
    await act(async () => { root = TestRenderer.create(closet(progressWith(30, "sunhat"), id => chosen.push(id))); });
    const text = textOf(root!.root);
    expect(text).toContain("Gliders");
    expect(text).toContain(closetCopy(flight()).intro);
    expect(text).not.toMatch(/wear|outfit|dress/i);
    for (const id of outfitIds) expect(text).toContain(FLIGHT_GLIDERS[id].name);
    expect(labelled("Woven Pandanus Leaf, choose glider").length).toBeGreaterThan(0);
    expect(labelled("Sunrise Weave, flying").length).toBeGreaterThan(0);
    expect(labelled("Reef Wave, choose glider").length).toBeGreaterThan(0);
    expect(labelled("Night Sky, opens at 60 stars").length).toBeGreaterThan(0);
    // Each card is the Islander on that glider with Tavi; no painting, no hat badge.
    expect(byPrefix(root!.root, "flight-hero-pair")).toHaveLength(4);
    expect(gliders(root!.root)).toEqual(outfitIds);
    islanderIsTheChild(root!.root);
    expect(images(root!.root)).toEqual([]);
    expect(badges(root!.root)).toHaveLength(0);
    // Choosing a glider chooses its outfit id, as before.
    const reef = root!.root.findAll(n => n.props.accessibilityLabel === "Reef Wave, choose glider" && typeof n.props.onPress === "function")[0];
    await act(async () => { reef.props.onPress(); });
    expect(chosen).toEqual(["explorer"]);
    const night = root!.root.findAll(n => n.props.accessibilityLabel === "Night Sky, opens at 60 stars" && n.props.disabled === true);
    expect(night.length).toBeGreaterThan(0);
  });

  it("saves the chosen glider as the outfit id it always saved: no new save field and no changed one", async () => {
    /** Opens the closet on the real screen, chooses the third unlock, and returns the save as written. */
    const choose = async (state: State, title: string, label: string) => {
      switchTo(state);
      saveWith(progressWith(30, "sunhat"));
      await act(async () => { root = TestRenderer.create(screen()); });
      const open = root!.root.findAll(n => typeof n.props.onPress === "function" && textOf(n).includes(title))[0];
      await act(async () => { open.props.onPress(); });
      const third = root!.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === "function")[0];
      await act(async () => { third.props.onPress(); });
      for (let i = 0; i < 5; i++) await act(async () => { await new Promise(r => setTimeout(r, 5)); });
      await unmount();
      return JSON.parse(db.raw!);
    };
    const today = await choose("empty", "Dress Tavi", "Ocean explorer, choose outfit");
    const step2 = await choose("all on", "Gliders", "Reef Wave, choose glider");
    const record = (save: { arcade: { people: { tester: { games: Record<string, GameProgress> } } } }) => save.arcade.people.tester.games["fruit-bat-flight"];
    expect(record(today).outfit).toBe("explorer");
    // The same record, field for field, and the same save around it.
    expect(record(step2)).toEqual(record(today));
    const shape = (v: unknown): unknown => v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, shape((v as Record<string, unknown>)[k])])) : typeof v;
    expect(shape(step2)).toEqual(shape(today));
    expect(parseSave(JSON.stringify(step2)).arcade!.people.tester.games["fruit-bat-flight"]).toEqual(record(today));
    expect(JSON.stringify(step2)).not.toMatch(/glider|tavi/i);
  });

  it("draws the same Tavi, hatless, with every glider, and gives the 2D board no hat either", async () => {
    switchTo("all on");
    const tavis = { pair: new Set<string>(), alone: new Set<string>() };
    for (const companion of ["pair", "alone"] as const) {
      for (const outfit of outfitIds) {
        await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}><ArcadeArt game="fruit-bat-flight" outfit={outfit} size={108} companion={companion} /></IslanderLookContext.Provider>); });
        expect(badges(root!.root), `${companion} ${outfit}`).toHaveLength(0);
        expect(images(root!.root)).toEqual([]);
        expect(gliders(root!.root)).toEqual([outfit]);
        const [tavi] = byPrefix(root!.root, "flight-tavi-art");
        tavis[companion].add(drawing(tavi));
        expect(count(root!.root, "Islander")).toBe(companion === "pair" ? 1 : 0);
        if (companion === "pair") islanderIsTheChild(root!.root);
        await unmount();
      }
    }
    // One Tavi drawing whatever the glider, and it is the hatless one the shelf icon draws.
    expect(tavis.pair.size).toBe(1);
    expect(tavis.alone.size).toBe(1);
    expect(JSON.stringify(taviShapes())).not.toMatch(/hat/i);
    // A world the new rules don't describe yet keeps the old board even at step 2 (play/choose.ts): there Tavi flies bare too.
    const p = { seed: 1, helper: false, active: true, outfit: "starlight", onResult: () => {}, onTone: () => {}, onSay: () => false, debug: false, width: 390, height: 700, overlayTop: 0, family: { mode: "solo", strength: "gentle", names: ["Wren"] }, scores: [] };
    const play = arcadePlays["fruit-bat-flight"];
    const board = (level: unknown) => play.Board({ ...p, level } as never) as unknown as { type: unknown; props: Record<string, unknown> };
    const old = play.levels.filter(l => !playsFlight3D(l));
    for (const level of old) expect(board(level).props.outfit, level.id).toBe("island");
    for (const level of play.levels.filter(l => playsFlight3D(l))) expect(board(level).props.outfit, level.id).toBe("starlight");
    // With the switch empty, today's board wears today's outfit.
    switchTo("empty");
    for (const level of [play.level("w1-1"), play.level("w6-8")]) expect(board(level).props.outfit).toBe("starlight");
  });

  it("puts all of the new words in the word games' list already, and takes none of today's out", async () => {
    const lexicon = async (state: State) => {
      // A fresh load with the real switch (tests/helpers/flight-switch.ts), set here by hand.
      vi.doUnmock("../src/arcade/games/fruit-bat-flight/play/switch");
      vi.resetModules();
      const choose = await import("../src/arcade/games/fruit-bat-flight/play/choose");
      const on = choose.FLIGHT_3D as Set<Mode>;
      on.clear();
      for (const mode of STATES[state]) on.add(mode);
      const words = new Set((await import("../src/wordgames/lexicon")).getWordLexicon());
      on.clear();
      return words;
    };
    const today = await lexicon("empty"), step2 = await lexicon("all on");
    // No word leaves the list (that would refuse a child's saved word game) and none joins it; tests/flight-lexicon.test.ts pins the list itself.
    expect([...step2].sort()).toEqual([...today].sort());
    for (const word of FLIGHT_TAGLINE.toUpperCase().split(/[^A-Z]+/).filter(w => w.length >= 3)) expect(today.has(word), word).toBe(true);
  });

  it("reads the switch from play/switch.ts, which imports nothing, and counts every mode there", () => {
    expect(SWITCH).toBe(FLIGHT_3D);
    // Its own list of modes is the arcade's: switching each one off alone leaves step 2.
    switchTo("all on");
    expect(switchWholeGame()).toBe(true);
    for (const mode of FLIGHT_EVERY_MODE) {
      (FLIGHT_3D as Set<Mode>).delete(mode);
      expect(switchWholeGame(), mode).toBe(false);
      (FLIGHT_3D as Set<Mode>).add(mode);
    }
    expect(switchWholeGame).toBe(flightWholeGame);
  });
});

describe("the pictures follow the switch, world by world", () => {
  it("shows the Islander on the glider with Tavi on the map for a world that plays the new game, and today's picture for one that doesn't", async () => {
    switchTo("checkpoint");
    const person = emptyArcadeLearner();
    person.games["fruit-bat-flight"] = progressWith(60, "starlight");
    const play = arcadePlays["fruit-bat-flight"];
    await act(async () => {
      root = TestRenderer.create(
        <IslanderLookContext.Provider value={childLook}>
          <LevelMap game={flight()} person={person} levels={play.levels} onLevel={() => {}} onOutfits={() => {}} onChest={() => {}} active={false}
            heroWithIslander={play.heroWithIslander} islanderAlone={play.islanderAlone} />
        </IslanderLookContext.Provider>,
      );
    });
    await pressTab("World 1");
    let banner = root!.root.findByProps({ testID: "arcade-hero-banner" });
    expect(banner.findByProps({ testID: "flight-hero-pair" })).toBeDefined();
    expect(count(banner, "Islander")).toBe(1);
    islanderIsTheChild(banner);
    expect(gliders(banner)).toEqual(["starlight"]);
    expect(badges(banner)).toHaveLength(0);
    for (const world of ["World 2", "Discover"]) {
      await pressTab(world);
      banner = root!.root.findByProps({ testID: "arcade-hero-banner" });
      expect(byPrefix(banner, "flight-hero-"), world).toHaveLength(0);
      expect(count(banner, "Islander"), world).toBe(0);
      expect(images(banner), world).toEqual([TODAY]);
      expect(badges(banner).length, world).toBeGreaterThan(0);
    }
  });

  it("World 1's card, Pause sheet and result show the Islander's glider and Tavi, one Islander on the result; the round flies the saved outfit's glider", async () => {
    switchTo("checkpoint");
    saveWith(progressWith(60, "starlight"));
    await act(async () => { root = TestRenderer.create(screen()); });
    await pressTab("World 1");
    await act(async () => { root!.root.findByProps({ testID: "level-w1-1" }).props.onPress(); });
    const card = root!.root.findByProps({ testID: "arcade-start-card" }).parent!;
    expect(card.findByProps({ testID: "flight-hero-pair" })).toBeDefined();
    expect(count(card, "Islander")).toBe(1);
    islanderIsTheChild(card);
    expect(gliders(card)).toEqual(["starlight"]);
    expect(images(card)).toEqual([]);

    const dock = root!.root.findByProps({ testID: "arcade-start-dock" });
    await act(async () => { dock.findAll(n => typeof n.props.onPress === "function")[0].props.onPress(); });
    await skipLesson();
    const board = root!.root.findAll(n => String(n.type) === "mock-flight")[0];
    expect(board.props.outfit).toBe("starlight");
    expect(board.props.best).toBeNull();

    await act(async () => { root!.root.findAll(n => n.props.accessibilityLabel === "Pause" && typeof n.props.onPress === "function")[0].props.onPress(); });
    const [sheet] = pauseSheet();
    expect(sheet.findByProps({ testID: "flight-hero-pair" })).toBeDefined();
    expect(count(sheet, "Islander")).toBe(1);
    islanderIsTheChild(sheet);
    expect(gliders(sheet)).toEqual(["starlight"]);
    await act(async () => { (board.props.onResult as (r: object, helped: boolean) => void)({ cleared: true, outcome: "cleared", stars: 3, score: 30, detail: "12 trees" }, false); });

    const result = root!.root.findByProps({ testID: "arcade-result-screen" });
    expect(count(result, "Companion")).toBe(1);
    expect(count(result, "Islander")).toBe(0);
    expect(result.findByProps({ testID: "flight-hero-alone" })).toBeDefined();
    expect(gliders(result)).toEqual(["starlight"]);
    expect(byPrefix(result, "flight-tavi-art")).toHaveLength(1);
    expect(images(result)).toEqual([]);
  });

  it("a world still off keeps today's card, Pause sheet, result and board", async () => {
    switchTo("checkpoint");
    saveWith(progressWith(60, "starlight"));
    await act(async () => { root = TestRenderer.create(screen()); });
    await pressTab("World 2");
    await act(async () => { root!.root.findByProps({ testID: "level-w2-1" }).props.onPress(); });
    const card = root!.root.findByProps({ testID: "arcade-start-card" }).parent!;
    expect(byPrefix(card, "flight-")).toHaveLength(0);
    expect(count(card, "Islander")).toBe(0);
    expect(images(card)).toEqual([TODAY]);

    const dock = root!.root.findByProps({ testID: "arcade-start-dock" });
    await act(async () => { dock.findAll(n => typeof n.props.onPress === "function")[0].props.onPress(); });
    await skipLesson();
    expect(root!.root.findAll(n => String(n.type) === "mock-flight")).toHaveLength(0);
    const board = root!.root.findAll(n => String(n.type) === "mock-scroll")[0];
    expect(board.props.outfit).toBe("starlight");

    await act(async () => { root!.root.findAll(n => n.props.accessibilityLabel === "Pause" && typeof n.props.onPress === "function")[0].props.onPress(); });
    const [sheet] = pauseSheet();
    expect(byPrefix(sheet, "flight-")).toHaveLength(0);
    expect(images(sheet)).toEqual([TODAY]);
    await act(async () => { (board.props.onResult as (r: object) => void)({ cleared: true, stars: 3, score: 280, detail: "Fruit 20" }); });
    const result = root!.root.findByProps({ testID: "arcade-result-screen" });
    expect(byPrefix(result, "flight-")).toHaveLength(0);
    expect(images(result)).toEqual([TODAY]);
  });

  it("with the switch empty, World 1 keeps today's card and board", async () => {
    saveWith(progressWith(60, "starlight"));
    await act(async () => { root = TestRenderer.create(screen()); });
    await pressTab("World 1");
    await act(async () => { root!.root.findByProps({ testID: "level-w1-1" }).props.onPress(); });
    const card = root!.root.findByProps({ testID: "arcade-start-card" }).parent!;
    expect(byPrefix(card, "flight-")).toHaveLength(0);
    expect(images(card)).toEqual([TODAY]);
    expect(badges(card).map(b => b.props.testID)).toEqual(["outfit-badge-starlight"]);
  });

  it("Endless shows the Islander on the glider with Tavi on its card at the checkpoint", async () => {
    switchTo("checkpoint");
    saveWith(emptyGameProgress(), true);
    await act(async () => { root = TestRenderer.create(screen()); });
    const free = root!.root.findByProps({ testID: "arcade-free-play-card" });
    await act(async () => { free.findAll(n => textOf(n).includes("Play") && typeof n.props.onPress === "function").at(-1)!.props.onPress(); });
    const card = root!.root.findByProps({ testID: "arcade-start-card" }).parent!;
    expect(card.findByProps({ testID: "flight-hero-pair" })).toBeDefined();
    expect(gliders(card)).toEqual(["island"]);
  });
});
