/**
 * CC1.10 (issue #256): Poko's pictures. With World 1, Number Voyage and Endless switched on (here, inside
 * the test only, whatever the app ships), every Canoe Cargo picture shows Poko's own art: the
 * level card, map and Pause sheet show the child's own Islander with Poko on his piling, the closet shows
 * Poko alone in each of the four outfits, and the result card shows Poko alone beside the shared Islander.
 * Every screen that shows an Islander shows exactly one, the child's own, and no screen ever shows Kiko. A
 * world still switched off keeps today's canoe picture and 2D board, and the shelf, Home icon and moon
 * canoe sticker keep today's illustrated picture.
 */
import React, { createContext } from "react";
import { Image, View } from "react-native";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArcadeArt, StickerArt } from "../src/arcade/Art";
import { LevelMap } from "../src/arcade/LevelMap";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadePlays } from "../src/arcade/plays";
import { arcadeGames } from "../src/arcade/registry";
import { emptyArcade, emptyArcadeLearner, emptyGameProgress, openedOutfits, openedWorlds, outfitIds, outfitNames, outfitStars, type GameProgress } from "../src/arcade/progress";
import { cargoLevels } from "../src/arcade/games/canoe-cargo/engine";
import { CARGO_3D } from "../src/arcade/games/canoe-cargo/play/switch";
import { POKO_COAT, POKO_PAINT, PokoArt } from "../src/arcade/games/canoe-cargo/play/pictures";
import { GameIcon } from "../src/components/GameIcon";
import { IslanderLookContext } from "../src/islander/lookContext";
import { defaultLook, type IslanderLook } from "../src/islander/look";
import { StoreProvider } from "../src/state/Store";
import { emptySave } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";
import type { LevelId } from "../src/arcade/types";
import { restoreCargoSwitch } from "./helpers/cargo-switch";

const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const fonts = vi.hoisted(() => ({ loaded: false }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

// The checkpoint's worlds and Number Voyage, switched on for this file only, whatever the app ships.
vi.mock("../src/arcade/games/canoe-cargo/play/switch", async importOriginal => {
  const real = await importOriginal<typeof import("../src/arcade/games/canoe-cargo/play/switch")>();
  const on = (await import("./helpers/cargo-switch")).emptyCargoSwitch(real).CARGO_3D as Set<string>;
  on.add("w1");
  on.add("learn");
  on.add("endless");
  return real;
});
afterAll(restoreCargoSwitch);
vi.mock("../src/state/storage", () => ({
  storage: {
    get: async () => db.raw,
    set: async (raw: string) => { db.raw = raw; },
    preserve: async () => {},
  },
}));
vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => fonts.loaded }));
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
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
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
  Text: "SvgText",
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
vi.mock("../src/badges/ResultCard", () => ({ BadgeResultCard: () => null }));
vi.mock("../src/arcade/PlayScene", () => ({ PlayScene: "PlayScene" }));
vi.mock("../src/arcade/PlayTeaching", () => ({
  PlayTeaching: ({ onPlay }: { onPlay: () => void }) => <View testID="teach-play" onTouchEnd={onPlay} />,
}));
vi.mock("../src/arcade/Teaching", () => ({
  Teaching: ({ onPlay }: { onPlay: () => void }) => <View testID="teach-play" onTouchEnd={onPlay} />,
}));
vi.mock("../src/arcade/TreasureArt", () => ({ ChestArt: () => null }));
vi.mock("../src/arcade/audio", () => ({ useArcadeAudio: () => ({ say() {}, tone() {} }) }));
vi.mock("../src/arcade/breakClock", () => ({ markArcadePlaying() {}, arcadeBreakDue: () => false, acknowledgeArcadeBreak() {} }));
vi.mock("../src/arcade/loop", () => ({ useArcadeForeground: () => true }));
vi.mock("../src/arcade/games/fruit-bat-flight/Art", () => ({ ShellMedal: () => null }));
vi.mock("../src/islander/rig/Islander", () => ({ Islander: "Islander", IslanderDesk: "IslanderDesk" }));
// The app's own list of games and Canoe Cargo's own entry; only the boards and moving scenery are stand-ins.
vi.mock("../src/arcade/games/canoe-cargo/play/lazy", () => ({
  LazyCargoBoard3D: (props: Record<string, unknown>) => React.createElement("mock-cargo-3d", props),
  CargoPauseExtra: () => null,
}));
vi.mock("../src/arcade/games/canoe-cargo/View", () => ({ CargoBoard: (props: Record<string, unknown>) => React.createElement("mock-cargo-2d", props) }));
vi.mock("../src/arcade/games/canoe-cargo/Art", () => ({ CargoScene: () => null }));
vi.mock("../src/arcade/games/palm-patrol/play/Board", () => ({ PatrolBoard: () => null }));
vi.mock("../src/arcade/games/palm-patrol/play/PauseMeter", () => ({ PalmPauseMeter: () => null }));
vi.mock("../src/arcade/games/rail-parade/play/Board", () => ({ ParadeBoard: () => null }));
vi.mock("../src/arcade/games/rail-parade/View", () => ({ RailBoard: () => null }));
vi.mock("../src/arcade/games/rail-parade/play/PauseMeter", () => ({ RailPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/Board", () => ({ CrossingBoard: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/reef-builder/View", () => ({ ReefBoard: () => null }));
vi.mock("../src/arcade/games/shell-song/View", () => ({ SongBoard: () => null }));
vi.mock("../src/arcade/games/scrolling/Art", () => ({ Scenery: () => null }));
vi.mock("../src/arcade/games/scrolling/Teaching", () => ({ Rehearsal: () => null }));
vi.mock("../src/arcade/games/scrolling/Board", () => ({ ScrollBoard: () => null }));
vi.mock("../src/arcade/games/grid/Art", () => ({ GridBackdrop: () => null }));
vi.mock("../src/arcade/games/grid/Teaching", () => ({ GridTeaching: () => null }));
vi.mock("../src/arcade/action/Art", () => ({ Scene: () => null }));
vi.mock("../src/arcade/action/Teaching", () => ({ Demo: () => null, actionInstruction: () => "" }));
vi.mock("../src/arcade/action/Playfield", () => ({ BeachBoard: () => null, PalmBoard: () => null }));

const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const count = (n: ReactTestInstance, type: string) => n.findAll(x => x.type === type).length;
const byPrefix = (n: ReactTestInstance, prefix: string) => n.findAll(x => typeof x.props.testID === "string" && x.props.testID.startsWith(prefix) && typeof x.type === "string");
const pokos = (n: ReactTestInstance) => byPrefix(n, "cargo-poko-art-").map(k => k.props.testID as string);
const cargo = arcadeGames.find(g => g.id === "canoe-cargo")!;
const play = arcadePlays["canoe-cargo"];
const TODAY = "assets/art/arcade/canoe-cargo.webp";
/** A child's own Islander, not the default one, so a picture that ignores it shows. */
const childLook: IslanderLook = { ...defaultLook, skinTone: "cocoa", hairStyle: "afro-puffs", hairColor: "auburn", outfit: "overalls", hat: "flower-crown" };
/** Everything a picture draws, as text: each shape with its own props, in order. */
function drawing(n: ReactTestInstance | string): string {
  if (typeof n === "string") return n;
  const props = Object.entries(n.props).filter(([k, v]) => k !== "children" && typeof v !== "function").sort(([a], [b]) => a.localeCompare(b));
  return `<${typeof n.type === "string" ? n.type : "?"} ${JSON.stringify(props)}>${n.children.map(drawing).join("")}</>`;
}
let root: ReturnType<typeof TestRenderer.create> | undefined;

/** A real saved Canoe Cargo record with 60 stars, so every outfit is open and Starlight is chosen. */
function starlightProgress(): GameProgress {
  const stars: Partial<Record<LevelId, 1 | 2 | 3>> = Object.fromEntries(cargoLevels.filter(l => l.world !== "learn").slice(0, 20).map(l => [l.id, 3]));
  return { stars, openWorlds: openedWorlds(stars), best: 12, outfit: "starlight", unlockedOutfits: openedOutfits(stars), coached: true };
}
function saveWith(progress: GameProgress, unlockAll = false) {
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  const person = { ...emptyArcadeLearner(), games: { "canoe-cargo": progress } };
  db.raw = JSON.stringify({ ...emptySave(), learning, arcade: { ...emptyArcade(), unlockAll, people: { tester: person } } });
}
const screen = () => <IslanderLookContext.Provider value={childLook}><StoreProvider><ArcadeGameScreen game={cargo} /></StoreProvider></IslanderLookContext.Provider>;
/** Kiko never comes to Canoe Cargo: no Kiko picture and no Islander-with-Kiko picture. */
function noKiko(n: ReactTestInstance, where: string) {
  expect(byPrefix(n, "kiko-art-"), where).toHaveLength(0);
  expect(n.findAll(x => x.props.testID === "crossing-hero-pair" || x.props.testID === "crossing-hero-islander"), where).toHaveLength(0);
}
/**
 * A screen with an Islander shows exactly one, the child's own: the Islander in a picture (never beside the
 * shared Islander) or the shared Islander, never both.
 */
function oneIslander(n: ReactTestInstance, where: string) {
  const drawn = n.findAll(x => String(x.type) === "Islander"), shared = count(n, "Companion");
  expect(drawn.length + shared, `${where}: Islanders`).toBe(1);
  for (const islander of drawn) expect(islander.props.look, where).toBe(childLook);
}
const pressTab = async (label: string) => {
  const tabs = root!.root.findByProps({ testID: "arcade-world-tabs" });
  await act(async () => { tabs.findAll(n => textOf(n) === label && typeof n.props.onPress === "function")[0].props.onPress(); });
};
const skipLesson = async () => {
  const lesson = root!.root.findAll(n => n.props.testID === "teach-play" && typeof n.props.onTouchEnd === "function");
  if (lesson.length) await act(async () => { lesson[0].props.onTouchEnd(); });
};
const pauseSheet = () => root!.root.findAll(n => n.props.testID === "sheet-over-game" && n.props.pointerEvents === "auto" && textOf(n).includes("Your game is paused"));
/** Starts the level on the open card and returns the board it plays. */
async function start(kind: "mock-cargo-3d" | "mock-cargo-2d") {
  const dock = root!.root.findByProps({ testID: "arcade-start-dock" });
  await act(async () => { dock.findAll(n => typeof n.props.onPress === "function")[0].props.onPress(); });
  await skipLesson();
  await act(async () => { await new Promise(r => setTimeout(r, 0)); });
  const board = root!.root.findAll(n => String(n.type) === kind)[0];
  expect(board, kind).toBeDefined();
  return board;
}

beforeEach(() => {
  vi.stubGlobal("__DEV__", false);
  fonts.loaded = true;
  Object.assign(viewport, { width: 390, height: 844, fontScale: 1 });
  saveWith(emptyGameProgress());
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.unstubAllGlobals();
});

describe("Poko's outfits", () => {
  it("are the four saved star unlocks at today's star counts, and the hero still makes the closet \"Dress Poko\"", () => {
    expect(outfitIds).toEqual(["island", "sunhat", "explorer", "starlight"]);
    expect(outfitIds.map(id => outfitStars[id])).toEqual([0, 12, 30, 60]);
    expect(cargo.hero).toBe("Poko the cargo captain");
  });

  it("are drawn in the 3D Poko's own colours, each outfit with its own coat and hat, and the four differently", async () => {
    const { POKO_COATS, POKO_COLOURS } = await import("../src/arcade/games/canoe-cargo/three/poko");
    expect(POKO_PAINT).toEqual(POKO_COLOURS);
    expect(POKO_COAT).toEqual(POKO_COATS);
    const drawn: string[] = [];
    for (const outfit of outfitIds) {
      await act(async () => { root = TestRenderer.create(<PokoArt outfit={outfit} size={96} />); });
      const picture = drawing(root!.root.findAll(x => String(x.type) === "Svg")[0]);
      for (const colour of [POKO_COAT[outfit], POKO_PAINT.beak, POKO_PAINT.body, POKO_PAINT.wing]) expect(picture, `${outfit} ${colour}`).toContain(JSON.stringify(colour));
      // Only hex colours: no CSS colour names in the drawing.
      for (const [, value] of picture.matchAll(/"(?:fill|stroke)","([^"]+)"/g)) expect(value, outfit).toMatch(/^(#[0-9A-F]{6}|none)$/);
      drawn.push(picture);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
    expect(new Set(drawn).size).toBe(outfitIds.length);
  });
});

describe("Poko on his piling", () => {
  /** The perch's own drawn layers, back to front: the piling, then Poko, on every picture that has one. */
  function layers(n: ReactTestInstance) {
    const perches = byPrefix(n, "cargo-poko-perch");
    expect(perches.length).toBeGreaterThan(0);
    return perches.map(perch => perch.children.map(c => typeof c === "string" ? c : c.props.testID === "cargo-poko-piling" ? "piling" : pokos(c).length ? "poko" : "?"));
  }

  it("draws the piling first and Poko on top, so his feet and coat stand in front of it, on the pair and alone pictures", async () => {
    for (const outfit of outfitIds) for (const companion of ["pair", "alone"] as const) for (const happy of [false, true]) {
      await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}><ArcadeArt game="canoe-cargo" outfit={outfit} size={108} happy={happy} companion={companion} /></IslanderLookContext.Provider>); });
      expect(layers(root!.root), `${companion} ${outfit} ${happy}`).toEqual([["piling", "poko"]]);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });
});

describe("Canoe Cargo's pictures, with World 1, Number Voyage and Endless switched on in this file only", () => {
  it("is switched on here for World 1, Number Voyage and Endless only, and pictures only those", () => {
    expect([...CARGO_3D].sort()).toEqual(["endless", "learn", "w1"]);
    for (const w of ["w1", "learn", "endless"] as const) expect(play.heroWithIslander?.(w), w).toBe(true);
    for (const w of cargo.worlds.filter(w => !["w1", "learn"].includes(w.id))) expect(play.heroWithIslander?.(w.id), w.id).toBe(false);
    expect(play.islanderAlone).toBeUndefined();
  });

  it("draws the child's Islander with Poko in each outfit, Poko alone without them, and today's picture otherwise", async () => {
    for (const outfit of outfitIds) {
      for (const happy of [false, true]) {
        await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}><ArcadeArt game="canoe-cargo" outfit={outfit} size={108} happy={happy} companion="pair" /></IslanderLookContext.Provider>); });
        expect(root!.root.findByProps({ testID: "cargo-hero-pair" })).toBeDefined();
        oneIslander(root!.root, `pair ${outfit}`);
        expect(pokos(root!.root)).toEqual([`cargo-poko-art-${outfit}`]);
        // The outfit is on Poko: no outfit badge, no Kiko and no canoe painting.
        expect(root!.root.findAll(x => x.props.testID === `outfit-badge-${outfit}`)).toHaveLength(0);
        noKiko(root!.root, `pair ${outfit}`);
        expect(root!.root.findAllByType(Image)).toHaveLength(0);
        await act(async () => { root!.update(<IslanderLookContext.Provider value={childLook}><ArcadeArt game="canoe-cargo" outfit={outfit} size={108} happy={happy} companion="alone" /></IslanderLookContext.Provider>); });
        expect(root!.root.findByProps({ testID: "cargo-hero-alone" })).toBeDefined();
        expect(count(root!.root, "Islander")).toBe(0);
        expect(pokos(root!.root)).toEqual([`cargo-poko-art-${outfit}`]);
        noKiko(root!.root, `alone ${outfit}`);
        await act(async () => { root!.update(<ArcadeArt game="canoe-cargo" outfit={outfit} size={108} />); });
        expect(pokos(root!.root)).toHaveLength(0);
        expect(count(root!.root, "Islander")).toBe(0);
        expect(root!.root.findByType(Image).props.source).toBe(TODAY);
        await act(async () => { root!.unmount(); });
        root = undefined;
      }
    }
  });

  it("on the map: World 1 and Number Voyage show the Islander with Poko in the chosen outfit, a switched-off world today's picture", async () => {
    const person = emptyArcadeLearner();
    person.games["canoe-cargo"] = starlightProgress();
    await act(async () => {
      root = TestRenderer.create(
        <IslanderLookContext.Provider value={childLook}>
          <LevelMap game={cargo} person={person} levels={play.levels} onLevel={() => {}} onOutfits={() => {}} onChest={() => {}} active={false}
            heroWithIslander={play.heroWithIslander} islanderAlone={play.islanderAlone} />
        </IslanderLookContext.Provider>,
      );
    });
    for (const world of ["World 1", "Discover"]) {
      await pressTab(world);
      const banner = root!.root.findByProps({ testID: "arcade-hero-banner" });
      expect(banner.findByProps({ testID: "cargo-hero-pair" }), world).toBeDefined();
      oneIslander(banner, world);
      noKiko(banner, world);
      expect(pokos(banner), world).toEqual(["cargo-poko-art-starlight"]);
    }
    // The map's closet button still says "Dress Poko".
    expect(textOf(root!.root)).toContain("Dress Poko");
    for (const world of ["World 2", "World 3"]) {
      await pressTab(world);
      const banner = root!.root.findByProps({ testID: "arcade-hero-banner" });
      expect(pokos(banner), world).toHaveLength(0);
      expect(count(banner, "Islander"), world).toBe(0);
      noKiko(banner, world);
      expect(banner.findByType(Image).props.source, world).toBe(TODAY);
    }
  });

  for (const [tab, id] of [["World 1", "w1-1"], ["Discover", "learn-1"]] as const) {
    it(`${id}'s card, Pause and result show Poko in the saved outfit with exactly one Islander; the round's 3D Poko wears it`, async () => {
      saveWith(starlightProgress(), true);
      await act(async () => { root = TestRenderer.create(screen()); });
      await pressTab(tab);
      await act(async () => { root!.root.findByProps({ testID: `level-${id}` }).props.onPress(); });
      const card = root!.root.findByProps({ testID: "arcade-start-card" }).parent!;
      expect(card.findByProps({ testID: "cargo-hero-pair" })).toBeDefined();
      oneIslander(card, `${id} card`);
      noKiko(card, `${id} card`);
      expect(pokos(card)).toEqual(["cargo-poko-art-starlight"]);
      expect(card.findAllByType(Image)).toHaveLength(0);

      const board = await start("mock-cargo-3d");
      // The saved outfit carries over into the round, where the 3D harbor dresses Poko in it.
      expect(board.props.outfit).toBe("starlight");

      await act(async () => { root!.root.findAll(n => n.props.accessibilityLabel === "Pause" && typeof n.props.onPress === "function")[0].props.onPress(); });
      const [sheet] = pauseSheet();
      expect(sheet.findByProps({ testID: "cargo-hero-pair" })).toBeDefined();
      oneIslander(sheet, `${id} Pause`);
      noKiko(sheet, `${id} Pause`);
      expect(pokos(sheet)).toEqual(["cargo-poko-art-starlight"]);
      await act(async () => { (board.props.onResult as (r: object, helped: boolean) => void)({ cleared: true, stars: 3, score: 900, detail: "Canoes sent 4" }, false); });

      // The result already shows the child's Islander; Poko stands beside them, never a second Islander.
      const result = root!.root.findByProps({ testID: "arcade-result-screen" });
      oneIslander(result, `${id} result`);
      expect(count(result, "Companion")).toBe(1);
      expect(count(result, "Islander")).toBe(0);
      expect(result.findByProps({ testID: "cargo-hero-alone" })).toBeDefined();
      noKiko(result, `${id} result`);
      expect(pokos(result)).toEqual(["cargo-poko-art-starlight"]);
      expect(result.findAllByType(Image)).toHaveLength(0);
    });
  }

  it("Endless shows the Islander with Poko on its card, and Poko alone on its result", async () => {
    saveWith(emptyGameProgress(), true);
    await act(async () => { root = TestRenderer.create(screen()); });
    const free = root!.root.findByProps({ testID: "arcade-free-play-card" });
    await act(async () => { free.findAll(n => textOf(n).includes("Play") && typeof n.props.onPress === "function").at(-1)!.props.onPress(); });
    const card = root!.root.findByProps({ testID: "arcade-start-card" }).parent!;
    expect(card.findByProps({ testID: "cargo-hero-pair" })).toBeDefined();
    oneIslander(card, "Endless card");
    noKiko(card, "Endless card");
    expect(pokos(card)).toEqual(["cargo-poko-art-island"]);
    const board = await start("mock-cargo-3d");
    expect(board.props.outfit).toBe("island");
    await act(async () => { (board.props.onResult as (r: object, helped: boolean) => void)({ cleared: false, stars: 0, score: 1200, detail: "Rows 12" }, false); });
    const result = root!.root.findByProps({ testID: "arcade-result-screen" });
    oneIslander(result, "Endless result");
    expect(result.findByProps({ testID: "cargo-hero-alone" })).toBeDefined();
    noKiko(result, "Endless result");
    expect(pokos(result)).toEqual(["cargo-poko-art-island"]);
  });

  it("the closet shows Poko alone in all four outfits, with no Islander, no Kiko and no canoe picture", async () => {
    saveWith(starlightProgress(), true);
    await act(async () => { root = TestRenderer.create(screen()); });
    await act(async () => { root!.root.findAll(n => textOf(n) === "Dress Poko" && typeof n.props.onPress === "function")[0].props.onPress(); });
    expect(textOf(root!.root)).toContain("Outfits open with your stars.");
    const all = root!.root.findAll(n => typeof n.props.testID === "string" && n.props.testID === "cargo-hero-alone" && typeof n.type === "string");
    expect(all).toHaveLength(4);
    const art = all.flatMap(a => pokos(a));
    expect(art).toEqual(outfitIds.map(id => `cargo-poko-art-${id}`));
    for (const a of all) {
      expect(count(a, "Islander")).toBe(0);
      expect(a.findAllByType(Image)).toHaveLength(0);
      noKiko(a, "closet");
    }
    expect(byPrefix(root!.root, "outfit-badge-")).toHaveLength(0);
    // Choosing an outfit dresses Poko and leaves the child's Islander as it is.
    const before = JSON.parse(db.raw!).learning;
    await act(async () => { root!.root.findAll(n => n.props.label === `${outfitNames.explorer}, choose outfit` && typeof n.props.onPress === "function")[0].props.onPress(); });
    await act(async () => { await new Promise(r => setTimeout(r, 0)); });
    const saved = JSON.parse(db.raw!);
    expect(saved.arcade.people.tester.games["canoe-cargo"].outfit).toBe("explorer");
    expect(saved.learning).toEqual(before);
  });

  it("a switched-off world's card, Pause and result keep today's picture and 2D board", async () => {
    saveWith(starlightProgress());
    await act(async () => { root = TestRenderer.create(screen()); });
    await pressTab("World 2");
    await act(async () => { root!.root.findByProps({ testID: "level-w2-1" }).props.onPress(); });
    const card = root!.root.findByProps({ testID: "arcade-start-card" }).parent!;
    expect(pokos(card)).toHaveLength(0);
    expect(count(card, "Islander")).toBe(0);
    noKiko(card, "w2 card");
    expect(card.findByType(Image).props.source).toBe(TODAY);
    const board = await start("mock-cargo-2d");
    expect(root!.root.findAll(n => String(n.type) === "mock-cargo-3d")).toHaveLength(0);
    expect(board.props.outfit).toBe("starlight");

    await act(async () => { root!.root.findAll(n => n.props.accessibilityLabel === "Pause" && typeof n.props.onPress === "function")[0].props.onPress(); });
    const [sheet] = pauseSheet();
    expect(pokos(sheet)).toHaveLength(0);
    expect(count(sheet, "Islander")).toBe(0);
    expect(sheet.findByType(Image).props.source).toBe(TODAY);
    await act(async () => { (board.props.onResult as (r: object) => void)({ cleared: true, stars: 3, score: 280, detail: "Rows 9" }); });

    const result = root!.root.findByProps({ testID: "arcade-result-screen" });
    expect(pokos(result)).toHaveLength(0);
    noKiko(result, "w2 result");
    expect(result.findByType(Image).props.source).toBe(TODAY);
  });

  it('keeps the shelf, Home icon and "moon-canoe" sticker on today\'s illustrated picture', async () => {
    for (const el of [<GameIcon key="shelf" id="canoe-cargo" size={74} />, <GameIcon key="home" id="canoe-cargo" size={52} bare />, <StickerArt key="sticker" id="moon-canoe" size={84} />]) {
      await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}>{el}</IslanderLookContext.Provider>); });
      expect(root!.root.findByType(Image).props.source).toBe(TODAY);
      expect(pokos(root!.root)).toHaveLength(0);
      expect(count(root!.root, "Islander")).toBe(0);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });
});
