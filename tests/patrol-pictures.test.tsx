/**
 * PP1.10 (issue #233): Palm Patrol's pictures. With World 1 and Endless switched on (here, inside the test
 * only), the level card, map, Pause sheet and closet show the child's own Islander with Coco, the wooden
 * coconut launcher and woven basket, in the design chosen in the closet; on the result card, where the
 * Islander already stands, the launcher stands beside them. The shelf and Home icon show the Islander with
 * the coconut launcher under a palm frond. A world still switched off keeps today's picture, words and 2D
 * board, and the "coconut" and "sun-coral" stickers keep today's illustrated picture.
 */
import React, { createContext } from "react";
import { Image, View } from "react-native";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArcadeArt, StickerArt } from "../src/arcade/Art";
import { arcadeShelfArt } from "../src/arcade/shelfArt";
import { LevelMap } from "../src/arcade/LevelMap";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadePlays } from "../src/arcade/plays";
import { arcadeGames } from "../src/arcade/registry";
import { emptyArcade, emptyArcadeLearner, emptyGameProgress, openedOutfits, openedWorlds, outfitIds, outfitStars, type GameProgress, type OutfitId } from "../src/arcade/progress";
import { palmLevels } from "../src/arcade/games/palm-patrol/engine";
import { PALM_3D } from "../src/arcade/games/palm-patrol/play/switch";
import { launcherFor } from "../src/arcade/games/palm-patrol/play/launchers";
import { PATROL_TEACHING } from "../src/arcade/games/palm-patrol/play/words";
import { LauncherArt } from "../src/arcade/games/palm-patrol/play/pictures";
import { LAUNCHER_DESIGNS } from "../src/arcade/games/palm-patrol/three/launcherLook";
import { LAUNCHER_DESIGNS as GROVE_DESIGNS } from "../src/arcade/games/palm-patrol/three/launcher";
import { GameIcon } from "../src/components/GameIcon";
import { IslanderLookContext } from "../src/islander/lookContext";
import { defaultLook, type IslanderLook } from "../src/islander/look";
import { StoreProvider } from "../src/state/Store";
import { emptySave } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";
import type { LevelId } from "../src/arcade/types";

const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const fonts = vi.hoisted(() => ({ loaded: false }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

// The checkpoint's worlds, World 1 and Endless, which the app ships with since PP1.11; they are set here too, so
// this file keeps testing them if the shipped set changes.
vi.mock("../src/arcade/games/palm-patrol/play/switch", async importOriginal => {
  const real = await importOriginal<typeof import("../src/arcade/games/palm-patrol/play/switch")>();
  const on = real.PALM_3D as Set<string>;
  on.add("w1");
  on.add("endless");
  return real;
});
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
  PlayTeaching: ({ onPlay, detail }: { onPlay: () => void; detail: string }) => <View testID="teach-play" accessibilityHint={detail} onTouchEnd={onPlay} />,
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
// The app's own list of games and Rail Parade's own entry; only the boards and moving scenery are stand-ins.
vi.mock("../src/arcade/games/palm-patrol/play/Board", () => ({ PatrolBoard: (props: Record<string, unknown>) => React.createElement("mock-patrol", props) }));
vi.mock("../src/arcade/games/palm-patrol/play/PauseMeter", () => ({ PalmPauseMeter: () => null }));
vi.mock("../src/arcade/games/rail-parade/play/Board", () => ({ ParadeBoard: () => null }));
vi.mock("../src/arcade/games/rail-parade/View", () => ({ RailBoard: () => null }));
vi.mock("../src/arcade/games/rail-parade/play/PauseMeter", () => ({ RailPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/Board", () => ({ CrossingBoard: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/reef-builder/View", () => ({ ReefBoard: () => null }));
vi.mock("../src/arcade/games/shell-song/View", () => ({ SongBoard: () => null }));
vi.mock("../src/arcade/games/canoe-cargo/Art", () => ({ CargoScene: () => null }));
vi.mock("../src/arcade/games/canoe-cargo/View", () => ({ CargoBoard: () => null }));
vi.mock("../src/arcade/games/scrolling/Art", () => ({ Scenery: () => null }));
vi.mock("../src/arcade/games/scrolling/Teaching", () => ({ Rehearsal: () => null }));
vi.mock("../src/arcade/games/scrolling/Board", () => ({ ScrollBoard: () => null }));
vi.mock("../src/arcade/games/grid/Art", () => ({ GridBackdrop: () => null }));
vi.mock("../src/arcade/games/grid/Teaching", () => ({ GridTeaching: () => null }));
vi.mock("../src/arcade/action/Art", () => ({ Scene: () => null }));
vi.mock("../src/arcade/action/Teaching", () => ({ Demo: () => null, actionInstruction: () => "" }));
vi.mock("../src/arcade/action/Playfield", () => ({ BeachBoard: () => null, PalmBoard: (props: Record<string, unknown>) => React.createElement("mock-palm-2d", props) }));


const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const count = (n: ReactTestInstance, type: string) => n.findAll(x => x.type === type).length;
const byPrefix = (n: ReactTestInstance, prefix: string) => n.findAll(x => typeof x.props.testID === "string" && x.props.testID.startsWith(prefix) && typeof x.type === "string");
const launchers = (n: ReactTestInstance) => byPrefix(n, "palm-launcher-art-").map(k => k.props.testID as string);
const palm = arcadeGames.find(g => g.id === "palm-patrol")!;
const play = arcadePlays["palm-patrol"];
const TODAY = "assets/art/arcade/palm-patrol.webp";
/** A child's own Islander, not the default one, so a picture that ignores it shows. */
const childLook: IslanderLook = { ...defaultLook, skinTone: "cocoa", hairStyle: "afro-puffs", hairColor: "auburn", outfit: "overalls", hat: "flower-crown" };
/** Everything a picture draws, as text: each shape with its own props, in order. */
function drawing(n: ReactTestInstance | string): string {
  if (typeof n === "string") return n;
  const props = Object.entries(n.props).filter(([k, v]) => k !== "children" && typeof v !== "function").sort(([a], [b]) => a.localeCompare(b));
  return `<${typeof n.type === "string" ? n.type : "?"} ${JSON.stringify(props)}>${n.children.map(drawing).join("")}</>`;
}
let root: ReturnType<typeof TestRenderer.create> | undefined;

/** A real saved Palm Patrol record with 60 stars, so every launcher design is open and Starlight is chosen. */
function starlightProgress(): GameProgress {
  const stars: Partial<Record<LevelId, 1 | 2 | 3>> = Object.fromEntries(palmLevels.filter(l => l.world !== "learn").slice(0, 20).map(l => [l.id, 3]));
  return { stars, openWorlds: openedWorlds(stars), best: 12, outfit: "starlight", unlockedOutfits: openedOutfits(stars), coached: true };
}
function saveWith(progress: GameProgress, unlockAll = false) {
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  const person = { ...emptyArcadeLearner(), games: { "palm-patrol": progress } };
  db.raw = JSON.stringify({ ...emptySave(), learning, arcade: { ...emptyArcade(), unlockAll, people: { tester: person } } });
}
const screen = () => <IslanderLookContext.Provider value={childLook}><StoreProvider><ArcadeGameScreen game={palm} /></StoreProvider></IslanderLookContext.Provider>;
/** The Islander in a picture is the child's own: the launcher design never changes their look. */
function islanderIsTheChild(n: ReactTestInstance) {
  const islanders = n.findAll(x => String(x.type) === "Islander");
  expect(islanders.length).toBeGreaterThan(0);
  for (const islander of islanders) expect(islander.props.look).toBe(childLook);
}
const pressTab = async (label: string) => {
  const tabs = root!.root.findByProps({ testID: "arcade-world-tabs" });
  await act(async () => { tabs.findAll(n => textOf(n) === label && typeof n.props.onPress === "function")[0].props.onPress(); });
};
/** Opens "Show me" from the card and returns the words under its lesson. */
const showMeWords = async () => {
  await act(async () => { root!.root.findAll(n => textOf(n) === "How to play · show me" && typeof n.props.onPress === "function")[0].props.onPress(); });
  const lesson = root!.root.findAll(n => n.props.testID === "teach-play" && typeof n.props.onTouchEnd === "function");
  if (!lesson.length) throw new Error(`no lesson: ${root!.root.findAll(n => typeof n.props.testID === "string").map(n => n.props.testID).join(",")}`);
  const words = lesson[0].props.accessibilityHint as string;
  await act(async () => { lesson[0].props.onTouchEnd(); });
  return words;
};
const skipLesson = async () => {
  const lesson = root!.root.findAll(n => n.props.testID === "teach-play" && typeof n.props.onTouchEnd === "function");
  if (lesson.length) await act(async () => { lesson[0].props.onTouchEnd(); });
};
const pauseSheet = () => root!.root.findAll(n => n.props.testID === "sheet-over-game" && n.props.pointerEvents === "auto" && textOf(n).includes("Your game is paused"));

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

describe("Coco's launcher designs", () => {
  it("are the four star unlocks, one to one, at today's star counts, under the spec's names", () => {
    expect(outfitIds.map(id => outfitStars[id])).toEqual([0, 12, 30, 60]);
    for (const id of outfitIds) {
      expect(launcherFor(id), id).toBe(id);
      expect(LAUNCHER_DESIGNS[id].id).toBe(id);
    }
    expect(LAUNCHER_DESIGNS.island.name).toBe("Island launcher");
    expect(LAUNCHER_DESIGNS.sunhat.name).toBe("Sun-hat basket");
    expect(LAUNCHER_DESIGNS.explorer.name).toBe("Ocean explorer");
    expect(LAUNCHER_DESIGNS.starlight.name).toBe("Starlight");
    // The 3D launcher and the pictures draw from the very same designs.
    expect(GROVE_DESIGNS).toBe(LAUNCHER_DESIGNS);
  });
});

describe("Palm Patrol's pictures, with World 1 and Endless switched on in this file only", () => {
  it("is switched on here for World 1 and Endless only, and pictures only those", () => {
    expect([...PALM_3D].sort()).toEqual(["endless", "w1"]);
    expect(play.heroWithIslander?.("w1")).toBe(true);
    expect(play.heroWithIslander?.("endless")).toBe(true);
    for (const w of palm.worlds.filter(w => w.id !== "w1")) expect(play.heroWithIslander?.(w.id), w.id).toBe(false);
    expect(play.islanderAlone).toBeUndefined();
  });

  it("draws the child's Islander with the launcher in each design, the launcher alone beside them, and today's picture otherwise", async () => {
    for (const outfit of outfitIds) {
      await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}><ArcadeArt game="palm-patrol" outfit={outfit} size={108} companion="pair" /></IslanderLookContext.Provider>); });
      expect(root!.root.findByProps({ testID: "palm-hero-pair" })).toBeDefined();
      expect(count(root!.root, "Islander")).toBe(1);
      islanderIsTheChild(root!.root);
      expect(launchers(root!.root)).toEqual([`palm-launcher-art-${outfit}`]);
      // The design is on the launcher: no outfit badge, no Kiko and no old painting.
      expect(root!.root.findAll(x => x.props.testID === `outfit-badge-${outfit}`)).toHaveLength(0);
      expect(byPrefix(root!.root, "kiko-art-")).toHaveLength(0);
      expect(root!.root.findAllByType(Image)).toHaveLength(0);
      await act(async () => { root!.update(<IslanderLookContext.Provider value={childLook}><ArcadeArt game="palm-patrol" outfit={outfit} size={108} companion="alone" /></IslanderLookContext.Provider>); });
      expect(root!.root.findByProps({ testID: "palm-hero-alone" })).toBeDefined();
      expect(count(root!.root, "Islander")).toBe(0);
      expect(launchers(root!.root)).toEqual([`palm-launcher-art-${outfit}`]);
      await act(async () => { root!.update(<ArcadeArt game="palm-patrol" outfit={outfit} size={108} />); });
      expect(launchers(root!.root)).toHaveLength(0);
      expect(count(root!.root, "Islander")).toBe(0);
      expect(root!.root.findByType(Image).props.source).toBe(TODAY);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });

  it("draws each design in its own colours, and the four differently", async () => {
    const drawn: string[] = [];
    for (const design of outfitIds) {
      await act(async () => { root = TestRenderer.create(<LauncherArt design={design} size={96} />); });
      const picture = drawing(root!.root.findAll(x => String(x.type) === "Svg")[0]);
      const own = LAUNCHER_DESIGNS[design];
      for (const colour of [own.cart, own.trim, own.basket, own.barrel, own.wheel]) expect(picture, `${design} ${colour}`).toContain(JSON.stringify(colour));
      for (const other of outfitIds.filter(o => o !== design)) expect(picture, `${design} has ${other}'s cart`).not.toContain(JSON.stringify(LAUNCHER_DESIGNS[other].cart));
      drawn.push(picture);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
    expect(new Set(drawn).size).toBe(outfitIds.length);
  });

  it("on the map: World 1 shows the Islander with the chosen launcher, a switched-off world today's picture", async () => {
    const person = emptyArcadeLearner();
    person.games["palm-patrol"] = starlightProgress();
    await act(async () => {
      root = TestRenderer.create(
        <IslanderLookContext.Provider value={childLook}>
          <LevelMap game={palm} person={person} levels={play.levels} onLevel={() => {}} onOutfits={() => {}} onChest={() => {}} active={false}
            heroWithIslander={play.heroWithIslander} islanderAlone={play.islanderAlone} />
        </IslanderLookContext.Provider>,
      );
    });
    await pressTab("World 1");
    let banner = root!.root.findByProps({ testID: "arcade-hero-banner" });
    expect(banner.findByProps({ testID: "palm-hero-pair" })).toBeDefined();
    islanderIsTheChild(banner);
    expect(launchers(banner)).toEqual(["palm-launcher-art-starlight"]);
    // The map's closet button says Launchers while a world plays the 3D grove.
    expect(textOf(root!.root)).toContain("Launchers");
    expect(textOf(root!.root)).not.toContain("Dress Coco");
    for (const world of ["World 2", "World 3", "Discover"]) {
      await pressTab(world);
      banner = root!.root.findByProps({ testID: "arcade-hero-banner" });
      expect(launchers(banner), world).toHaveLength(0);
      expect(count(banner, "Islander"), world).toBe(0);
      expect(banner.findByType(Image).props.source, world).toBe(TODAY);
    }
  });

  it("World 1's card, Show me, Pause and result show the Islander with the saved launcher; the round gets that design", async () => {
    saveWith(starlightProgress());
    await act(async () => { root = TestRenderer.create(screen()); });
    await pressTab("World 1");
    await act(async () => { root!.root.findByProps({ testID: "level-w1-1" }).props.onPress(); });
    const card = root!.root.findByProps({ testID: "arcade-start-card" }).parent!;
    expect(card.findByProps({ testID: "palm-hero-pair" })).toBeDefined();
    expect(count(card, "Islander")).toBe(1);
    islanderIsTheChild(card);
    expect(launchers(card)).toEqual(["palm-launcher-art-starlight"]);
    expect(card.findAllByType(Image)).toHaveLength(0);
    expect(textOf(card)).not.toMatch(/\bCoco\b/);
    // PP1.15's final words under the lesson: the Islander moves, and Coco is never the one moving.
    expect(await showMeWords()).toBe(PATROL_TEACHING);
    expect(PATROL_TEACHING).toMatch(/below your Islander and slide/);

    const dock = root!.root.findByProps({ testID: "arcade-start-dock" });
    await act(async () => { dock.findAll(n => typeof n.props.onPress === "function")[0].props.onPress(); });
    await skipLesson();
    await act(async () => { await new Promise(r => setTimeout(r, 0)); });
    const board = root!.root.findAll(n => String(n.type) === "mock-patrol")[0];
    // The saved outfit carries over into the round, where the grove draws it as its launcher design.
    expect(board.props.outfit).toBe("starlight");
    expect(launcherFor(board.props.outfit as OutfitId)).toBe("starlight");

    await act(async () => { root!.root.findAll(n => n.props.accessibilityLabel === "Pause" && typeof n.props.onPress === "function")[0].props.onPress(); });
    const [sheet] = pauseSheet();
    expect(sheet.findByProps({ testID: "palm-hero-pair" })).toBeDefined();
    islanderIsTheChild(sheet);
    expect(launchers(sheet)).toEqual(["palm-launcher-art-starlight"]);
    expect(textOf(sheet)).not.toMatch(/\bCoco\b/);
    await act(async () => { (board.props.onResult as (r: object, helped: boolean) => void)({ cleared: true, stars: 3, score: 280, detail: "Beetles netted 7 · 80% aim · 0 hearts lost" }, false); });

    // The result already shows the child's Islander; Coco's launcher stands beside them, never a second Islander.
    const result = root!.root.findByProps({ testID: "arcade-result-screen" });
    expect(count(result, "Companion")).toBe(1);
    expect(count(result, "Islander")).toBe(0);
    expect(result.findByProps({ testID: "palm-hero-alone" })).toBeDefined();
    expect(launchers(result)).toEqual(["palm-launcher-art-starlight"]);
    expect(result.findAllByType(Image)).toHaveLength(0);
    expect(textOf(result)).not.toMatch(/\bCoco\b/);
  });

  it("Endless shows the Islander with the launcher on its card", async () => {
    saveWith(emptyGameProgress(), true);
    await act(async () => { root = TestRenderer.create(screen()); });
    const free = root!.root.findByProps({ testID: "arcade-free-play-card" });
    await act(async () => { free.findAll(n => textOf(n).includes("Play") && typeof n.props.onPress === "function").at(-1)!.props.onPress(); });
    const card = root!.root.findByProps({ testID: "arcade-start-card" }).parent!;
    expect(card.findByProps({ testID: "palm-hero-pair" })).toBeDefined();
    expect(launchers(card)).toEqual(["palm-launcher-art-island"]);
  });

  it("a switched-off world's card, Show me, Pause and result keep today's picture, words and 2D board", async () => {
    saveWith(starlightProgress());
    await act(async () => { root = TestRenderer.create(screen()); });
    await pressTab("World 2");
    await act(async () => { root!.root.findByProps({ testID: "level-w2-1" }).props.onPress(); });
    const card = root!.root.findByProps({ testID: "arcade-start-card" }).parent!;
    expect(launchers(card)).toHaveLength(0);
    expect(count(card, "Islander")).toBe(0);
    expect(card.findByType(Image).props.source).toBe(TODAY);
    expect(await showMeWords()).toMatch(/^Slide anywhere to move Coco\. Tap to toss\./);

    const dock = root!.root.findByProps({ testID: "arcade-start-dock" });
    await act(async () => { dock.findAll(n => typeof n.props.onPress === "function")[0].props.onPress(); });
    await skipLesson();
    expect(root!.root.findAll(n => String(n.type) === "mock-patrol")).toHaveLength(0);
    const board = root!.root.findAll(n => String(n.type) === "mock-palm-2d")[0];

    await act(async () => { root!.root.findAll(n => n.props.accessibilityLabel === "Pause" && typeof n.props.onPress === "function")[0].props.onPress(); });
    const [sheet] = pauseSheet();
    expect(launchers(sheet)).toHaveLength(0);
    expect(count(sheet, "Islander")).toBe(0);
    expect(sheet.findByType(Image).props.source).toBe(TODAY);
    await act(async () => { (board.props.onResult as (r: object) => void)({ cleared: true, stars: 3, score: 280, detail: "Beetles 9" }); });

    const result = root!.root.findByProps({ testID: "arcade-result-screen" });
    expect(launchers(result)).toHaveLength(0);
    expect(result.findByType(Image).props.source).toBe(TODAY);
  });

  it("the shelf and Home icon show the Islander with the coconut launcher and a palm frond", async () => {
    for (const bare of [false, true]) {
      await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}><GameIcon id="palm-patrol" size={74} bare={bare} /></IslanderLookContext.Provider>); });
      const still = root!.root.findByProps({ testID: "palm-shelf-art" });
      expect(still).toBeDefined();
      islanderIsTheChild(still);
      expect(launchers(still)).toEqual(["palm-launcher-art-island"]);
      expect(root!.root.findAllByType(Image)).toHaveLength(0);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
    // Every other arcade game keeps its own shelf picture: Rail Parade, with every mode on (p1.12), draws its own still.
    expect((arcadeShelfArt("rail-parade", 74)?.type as { name?: string } | undefined)?.name).toBe("RailShelfArt");
    expect(arcadeShelfArt("crab-crossing", 74)).toBeUndefined();
  });

  it('keeps the "coconut" and "sun-coral" stickers on today\'s illustrated picture', async () => {
    for (const id of ["coconut", "sun-coral"] as const) {
      await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}><StickerArt id={id} size={84} /></IslanderLookContext.Provider>); });
      expect(root!.root.findByType(Image).props.source).toBe(TODAY);
      expect(launchers(root!.root)).toHaveLength(0);
      expect(root!.root.findAll(n => n.props.testID === "palm-shelf-art")).toHaveLength(0);
      expect(count(root!.root, "Islander")).toBe(0);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });
});
