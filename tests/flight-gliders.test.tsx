/**
 * Fruit Bat Flight's gliders and whole-game surfaces (p2.09, issue #193) with the ride off: the glider era, build 30's
 * look. The app ships the ride on (tests/flight-saddles.test.tsx: the closet is "Saddles"); this file empties the
 * ride's switch as it loads (tests/helpers/ride-switch.ts) and holds the gliders: the closet is "Gliders", each saved
 * outfit opening as its glider at the same stars, the shelf and Home icon are the glider and Tavi, the tagline and hero
 * line are the glider's, every world's pictures show the child's Islander on their glider with Tavi, and Tavi wears no
 * hat anywhere. The 2D flight and its switch were retired (p1.13, issue #197), so there is no other state.
 *
 * No save field is added or changed: choosing a glider saves the outfit id it always saved.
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
import { FLIGHT_HERO, FLIGHT_TAGLINE } from "../src/arcade/games/fruit-bat-flight/play/whole";
import { gliderShapes, taviShapes } from "../src/arcade/games/fruit-bat-flight/play/drawing";
import { FLIGHT_GLIDERS } from "../src/arcade/games/fruit-bat-flight/three/gliders";
import { GameIcon } from "../src/components/GameIcon";
import { IslanderLookContext } from "../src/islander/lookContext";
import { defaultLook, type IslanderLook } from "../src/islander/look";
import { StoreProvider } from "../src/state/Store";
import { emptySave, parseSave } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";
import type { LevelId } from "../src/arcade/types";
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
// The glider era's pictures: the ride's switch is emptied (tests/helpers/ride-switch.ts; it ships on since #464, and
// tests/flight-ride-pictures.test.tsx draws the ride's pictures).
vi.mock("../src/arcade/games/fruit-bat-flight/play/switch", async importOriginal => (await import("./helpers/ride-switch")).emptyRideSwitch(await importOriginal()));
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
});
afterEach(async () => {
  await unmount();
  vi.unstubAllGlobals();
});

describe("the whole game with the ride off", () => {
  it("the closet is called Gliders and speaks of flying, the tagline is the glider's, and the hero line names the child's Islander", () => {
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

  it("the shelf and Home icon are the glider and Tavi; stickers keep their illustrated pictures", async () => {
    for (const bare of [false, true]) {
      await act(async () => { root = TestRenderer.create(<GameIcon id="fruit-bat-flight" size={74} bare={bare} />); });
      // Drawn from the same shapes as the pictures: the woven glider and a hatless Tavi, and no painting.
      const [art] = byPrefix(root!.root, "flight-shelf-art");
      expect(images(root!.root), `${bare}`).toEqual([]);
      const drawn = art.findAll(x => String(x.type) === "Path").map(x => x.props.d);
      expect(drawn).toEqual([...gliderShapes(FLIGHT_GLIDERS.island), ...taviShapes()].map(x => x.d));
      expect(count(root!.root, "Islander")).toBe(0);
      await unmount();
    }
    await act(async () => { root = TestRenderer.create(<View><StickerArt id="flying-fox" /><StickerArt id="jelly-light" /></View>); });
    expect(images(root!.root)).toHaveLength(2);
    await unmount();
  });
});

describe("the gliders", () => {
  it("gives the four outfits four gliders with new names, in today's order and at today's stars: 0, 12, 30 and 60", () => {
    expect(outfitIds).toEqual(["island", "sunhat", "explorer", "starlight"]);
    expect(outfitIds.map(id => outfitStars[id])).toEqual([0, 12, 30, 60]);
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
    const choose = async (title: string, label: string) => {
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
    const step2 = await choose("Gliders", "Reef Wave, choose glider");
    const record = (save: { arcade: { people: { tester: { games: Record<string, GameProgress> } } } }) => save.arcade.people.tester.games["fruit-bat-flight"];
    // The same record, field for field, with only the outfit id chosen.
    const want = { ...progressWith(30, "sunhat"), outfit: "explorer" };
    expect(record(step2)).toEqual(want);
    const shape = (v: unknown): unknown => v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, shape((v as Record<string, unknown>)[k])])) : typeof v;
    expect(shape(record(step2))).toEqual(shape(want));
    expect(parseSave(JSON.stringify(step2)).arcade!.people.tester.games["fruit-bat-flight"]).toEqual(want);
    expect(JSON.stringify(step2)).not.toMatch(/glider|tavi/i);
  });

  it("draws the same Tavi, hatless, with every glider, and every board flies the saved outfit's glider", async () => {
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
    const p = { seed: 1, helper: false, active: true, outfit: "starlight", onResult: () => {}, onTone: () => {}, onSay: () => false, debug: false, width: 390, height: 700, overlayTop: 0, family: { mode: "solo", strength: "gentle", names: ["Wren"] }, scores: [] };
    const play = arcadePlays["fruit-bat-flight"];
    const board = (level: unknown) => play.Board({ ...p, level } as never) as unknown as { type: unknown; props: Record<string, unknown> };
    for (const level of [...play.levels, "endless" as const]) expect(board(level).props.outfit, level === "endless" ? level : level.id).toBe("starlight");
  });

  it("puts all of the glider's words in the word games' list already, the same list with the ride on or off", async () => {
    const lexicon = async (ride: boolean) => {
      // A fresh load with the real switch, set here by hand and put back.
      vi.doUnmock("../src/arcade/games/fruit-bat-flight/play/switch");
      vi.resetModules();
      const on = (await import("../src/arcade/games/fruit-bat-flight/play/switch")).RIDE_LOOK as Set<string>;
      const shipped = [...on];
      if (!ride) on.clear();
      const words = new Set((await import("../src/wordgames/lexicon")).getWordLexicon());
      on.clear();
      for (const mode of shipped) on.add(mode);
      return words;
    };
    const off = await lexicon(false), on = await lexicon(true);
    // No word leaves the list (that would refuse a child's saved word game) and none joins it; tests/flight-lexicon.test.ts pins the list itself.
    expect([...on].sort()).toEqual([...off].sort());
    for (const word of FLIGHT_TAGLINE.toUpperCase().split(/[^A-Z]+/).filter(w => w.length >= 3)) expect(off.has(word), word).toBe(true);
  });
});

describe("the pictures in every world", () => {
  it("shows the Islander on the glider with Tavi on the map in every world", async () => {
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
    for (const world of ["World 1", "World 2", "World 6", "Discover"]) {
      await pressTab(world);
      const banner = root!.root.findByProps({ testID: "arcade-hero-banner" });
      expect(banner.findByProps({ testID: "flight-hero-pair" }), world).toBeDefined();
      expect(count(banner, "Islander"), world).toBe(1);
      islanderIsTheChild(banner);
      expect(gliders(banner), world).toEqual(["starlight"]);
      expect(badges(banner), world).toHaveLength(0);
      expect(images(banner), world).toEqual([]);
    }
  });

  it("World 1's card, Pause sheet and result show the Islander's glider and Tavi, one Islander on the result; the round flies the saved outfit's glider", async () => {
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

  it("Endless shows the Islander on the glider with Tavi on its card", async () => {
    saveWith(emptyGameProgress(), true);
    await act(async () => { root = TestRenderer.create(screen()); });
    const free = root!.root.findByProps({ testID: "arcade-free-play-card" });
    await act(async () => { free.findAll(n => textOf(n).includes("Play") && typeof n.props.onPress === "function").at(-1)!.props.onPress(); });
    const card = root!.root.findByProps({ testID: "arcade-start-card" }).parent!;
    expect(card.findByProps({ testID: "flight-hero-pair" })).toBeDefined();
    expect(gliders(card)).toEqual(["island"]);
  });
});
