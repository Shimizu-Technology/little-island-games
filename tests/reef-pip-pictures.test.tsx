/**
 * RB1.15 (issue #589): Pip's pictures. With a test-supplied `REEF_3D` (World 1 and Free Play on, the rest off), every
 * Reef Builder picture is checked on the real screen:
 *
 * - a 3D level's card, map and Pause sheet show the child's own Islander with Pip in the chosen outfit ("pair"), and
 *   its result shows Pip alone beside the shared `<Companion>` Islander ("alone");
 * - a 2D level's card, map, Pause and result keep today's shelf picture, as they do with the switch empty;
 * - the "Dress Pip" closet shows Pip alone in each of the four outfits, whatever the switch;
 * - every screen that shows an Islander shows exactly one, the child's own, and no screen ever shows Kiko;
 * - a build-37 save's owned and worn Reef outfits still show as owned and worn, and choosing one never changes the
 *   child's Islander;
 * - the shelf, Home icon and the "reef-fish" and "rainbow-fish" stickers keep their illustrated picture.
 *
 * The switch is supplied through Reef Builder's own entry wrapper, `withReef3D`, with a stand-in 3D board, so the
 * entry under test is plays.tsx's own. `play/choose.ts` keeps `REEF_3D` empty (tests/reef-off-switch.test.ts).
 */
import { readFileSync } from "node:fs";
import React, { createContext } from "react";
import { Image, View } from "react-native";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { arenaHost, arenaOf } from './helpers/arena';
import { ArcadeArt, StickerArt } from "../src/arcade/Art";
import { LevelMap } from "../src/arcade/LevelMap";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadePlays } from "../src/arcade/plays";
import { arcadeGames } from "../src/arcade/registry";
import { emptyArcade, emptyArcadeLearner, emptyGameProgress, openedOutfits, openedWorlds, outfitIds, outfitNames, outfitStars, type GameProgress, type OutfitId } from "../src/arcade/progress";
import { reefLevels } from "../src/arcade/games/reef-builder/engine";
import { PIP_PAINT, PIP_WEAR, PipArt } from "../src/arcade/games/reef-builder/pip/pictures";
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
/** The test's own `REEF_3D`: World 1 and Free Play play the 3D reef, every other world the 2D one. */
const ON = ["w1", "endless"] as const;
const reef3D = vi.hoisted(() => ({ on: new Set<string>(["w1", "endless"]) }));
/** Sets the test's switch. The wrapper holds this one set, so it is changed in place. */
const switchOn = (...worlds: string[]) => { reef3D.on.clear(); for (const w of worlds) reef3D.on.add(w); };

// plays.tsx's own Reef entry, wrapped with the test's switch and a stand-in 3D board.
vi.mock("../src/arcade/games/reef-builder/play/entry", async importOriginal => {
  const real = await importOriginal<typeof import("../src/arcade/games/reef-builder/play/entry")>();
  return {
    ...real,
    withReef3D: (entry: Parameters<typeof real.withReef3D>[0]) =>
      real.withReef3D(entry, { on: reef3D.on as never, Board3D: props => React.createElement("mock-reef-3d", props) }),
  };
});
vi.mock("../src/arcade/games/reef-builder/View", () => ({ ReefBoard: (props: Record<string, unknown>) => React.createElement("mock-reef-2d", props) }));
vi.mock("../src/arcade/games/canoe-cargo/play/Backdrop", () => ({ CargoScene: () => null }));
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
vi.mock("../src/arcade/games/canoe-cargo/play/lazy", () => ({ LazyCargoBoard3D: () => null, CargoPauseExtra: () => null }));
vi.mock("../src/arcade/games/palm-patrol/play/Board", () => ({ PatrolBoard: () => null }));
vi.mock("../src/arcade/games/palm-patrol/play/PauseMeter", () => ({ PalmPauseMeter: () => null }));
vi.mock("../src/arcade/games/rail-parade/play/Board", () => ({ ParadeBoard: () => null }));
vi.mock("../src/arcade/games/rail-parade/play/PauseMeter", () => ({ RailPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/Board", () => ({ CrossingBoard: () => null }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/shell-song/View", () => ({ SongBoard: () => null }));
vi.mock("../src/arcade/games/scrolling/Art", () => ({ Scenery: () => null }));
vi.mock("../src/arcade/games/scrolling/Teaching", () => ({ Rehearsal: () => null }));
vi.mock("../src/arcade/games/scrolling/Board", () => ({ ScrollBoard: () => null }));
vi.mock("../src/arcade/games/grid/Art", () => ({ GridBackdrop: () => null }));
vi.mock("../src/arcade/action/Art", () => ({ Scene: () => null }));

const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const count = (n: ReactTestInstance, type: string) => n.findAll(x => x.type === type).length;
const byPrefix = (n: ReactTestInstance, prefix: string) => n.findAll(x => typeof x.props.testID === "string" && x.props.testID.startsWith(prefix) && typeof x.type === "string");
const pips = (n: ReactTestInstance) => byPrefix(n, "reef-pip-art-").map(k => k.props.testID as string);
const hosts = (n: ReactTestInstance, id: string) => n.findAll(x => x.props.testID === id && typeof x.type === "string");
const reef = arcadeGames.find(g => g.id === "reef-builder")!;
const play = arcadePlays["reef-builder"];
const TODAY = "assets/art/arcade/reef-builder.webp";
/** A child's own Islander, not the default one, so a picture that ignores it shows. */
const childLook: IslanderLook = { ...defaultLook, skinTone: "cocoa", hairStyle: "afro-puffs", hairColor: "auburn", outfit: "overalls", hat: "flower-crown" };
/** Everything a picture draws, as text: each shape with its own props, in order. */
function drawing(n: ReactTestInstance | string): string {
  if (typeof n === "string") return n;
  const props = Object.entries(n.props).filter(([k, v]) => k !== "children" && typeof v !== "function").sort(([a], [b]) => a.localeCompare(b));
  return `<${typeof n.type === "string" ? n.type : "?"} ${JSON.stringify(props)}>${n.children.map(drawing).join("")}</>`;
}
let root: ReturnType<typeof TestRenderer.create> | undefined;

/** A real saved Reef Builder record with 60 stars, so every outfit is open and Starlight is chosen. */
function starlightProgress(): GameProgress {
  const stars: Partial<Record<LevelId, 1 | 2 | 3>> = Object.fromEntries(reefLevels.filter(l => l.world !== "learn").slice(0, 20).map(l => [l.id, 3]));
  return { stars, openWorlds: openedWorlds(stars), best: 12, outfit: "starlight", unlockedOutfits: openedOutfits(stars), coached: true };
}
function saveWith(progress: GameProgress, unlockAll = false) {
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  const person = { ...emptyArcadeLearner(), games: { "reef-builder": progress } };
  db.raw = JSON.stringify({ ...emptySave(), learning, arcade: { ...emptyArcade(), unlockAll, people: { tester: person } } });
}
const screen = () => <IslanderLookContext.Provider value={childLook}><StoreProvider><ArcadeGameScreen game={reef} /></StoreProvider></IslanderLookContext.Provider>;
/** Kiko never comes to Reef Builder: no Kiko picture and no Islander-with-Kiko picture. */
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
/** Today's 2D picture: the shelf painting in the medallion, with no Pip, no Islander and no Kiko in it. */
function today(n: ReactTestInstance, where: string) {
  expect(n.findAllByType(Image).map(i => i.props.source), where).toEqual([TODAY]);
  expect(pips(n), where).toHaveLength(0);
  expect(hosts(n, "reef-hero-pair"), where).toHaveLength(0);
  expect(hosts(n, "reef-hero-alone"), where).toHaveLength(0);
  expect(n.findAll(x => String(x.type) === "Islander"), where).toHaveLength(0);
  noKiko(n, where);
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
async function start(kind: "mock-reef-3d" | "mock-reef-2d") {
  const dock = root!.root.findByProps({ testID: "arcade-start-dock" });
  await act(async () => { dock.findAll(n => typeof n.props.onPress === "function")[0].props.onPress(); });
  await skipLesson();
  await act(async () => { await new Promise(r => setTimeout(r, 0)); });
  const boards = root!.root.findAll(n => String(n.type) === "mock-reef-3d" || String(n.type) === "mock-reef-2d");
  expect(boards.map(b => String(b.type)), kind).toEqual([kind]);
  return boards[0];
}
const openCard = async (tab: string, id: LevelId) => {
  await pressTab(tab);
  await act(async () => { root!.root.findByProps({ testID: `level-${id}` }).props.onPress(); });
  return root!.root.findByProps({ testID: "arcade-start-card" }).parent!;
};
const pause = async () => {
  await act(async () => { root!.root.findAll(n => n.props.accessibilityLabel === "Pause" && typeof n.props.onPress === "function")[0].props.onPress(); });
  const [sheet] = pauseSheet();
  expect(sheet).toBeDefined();
  return sheet;
};
const finish = async (board: ReactTestInstance, cleared: boolean) => {
  await act(async () => { (board.props.onResult as (r: object, helped: boolean) => void)({ cleared, stars: cleared ? 3 : 0, score: 900, detail: "Lines 5" }, false); });
  return root!.root.findByProps({ testID: "arcade-result-screen" });
};

beforeEach(() => {
  vi.stubGlobal("__DEV__", false);
  fonts.loaded = true;
  Object.assign(viewport, { width: 390, height: 844, fontScale: 1 });
  switchOn(...ON);
  saveWith(emptyGameProgress());
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.unstubAllGlobals();
});

describe("Pip's outfits", () => {
  it("are the four saved star unlocks at today's star counts, and the hero still makes the closet \"Dress Pip\"", () => {
    expect(outfitIds).toEqual(["island", "sunhat", "explorer", "starlight"]);
    expect(outfitIds.map(id => outfitStars[id])).toEqual([0, 12, 30, 60]);
    expect(reef.hero).toBe("Pip the reef fish");
  });

  it("are drawn in the 3D Pip's own colours, each outfit with its own wear, and the four differently", async () => {
    const { PIP_COLOURS, PIP_OUTFIT_COLOURS } = await import("../src/arcade/games/reef-builder/three/pip");
    expect(PIP_PAINT).toEqual(PIP_COLOURS);
    expect(PIP_WEAR).toEqual(PIP_OUTFIT_COLOURS);
    const wear: Record<OutfitId, string[]> = { island: [], sunhat: [PIP_WEAR.straw, PIP_WEAR.brim, PIP_WEAR.ribbon], explorer: [PIP_WEAR.lens, PIP_WEAR.maskRim, PIP_WEAR.snorkel], starlight: [PIP_WEAR.star, PIP_WEAR.starEdge] };
    const drawn: string[] = [];
    for (const outfit of outfitIds) for (const cheer of [false, true]) {
      await act(async () => { root = TestRenderer.create(<PipArt outfit={outfit} size={96} cheer={cheer} />); });
      const picture = drawing(root!.root.findAll(x => String(x.type) === "Svg")[0]);
      for (const colour of [PIP_PAINT.body, PIP_PAINT.band, PIP_PAINT.tail, PIP_PAINT.fin, PIP_PAINT.cheek, ...wear[outfit]]) expect(picture, `${outfit} ${colour}`).toContain(JSON.stringify(colour));
      // Only hex colours: no CSS colour names in the drawing.
      for (const [, value] of picture.matchAll(/"(?:fill|stroke)","([^"]+)"/g)) expect(value, outfit).toMatch(/^(#[0-9A-F]{6}|none)$/);
      // Every fill and stroke has a colour: none is missing.
      expect(picture, outfit).not.toMatch(/"(?:fill|stroke)",null/);
      drawn.push(picture);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
    expect(new Set(drawn).size).toBe(outfitIds.length * 2);
  });
});

describe("heroWithIslander", () => {
  it("is true for 3D levels only: the switched-on worlds and Free Play, never a 2D world", () => {
    for (const w of [...reef.worlds.map(w => w.id), "endless" as const]) expect(play.heroWithIslander?.(w), w).toBe((ON as readonly string[]).includes(w));
    // Another switch: only its own worlds.
    switchOn("w3", "learn");
    for (const w of [...reef.worlds.map(w => w.id), "endless" as const]) expect(play.heroWithIslander?.(w), w).toBe(w === "w3" || w === "learn");
    expect(play.islanderAlone).toBeUndefined();
  });
});

describe("Pip's pictures", () => {
  it("draws the child's Islander with Pip in each outfit, Pip alone without them, and today's picture with no companion", async () => {
    for (const outfit of outfitIds) {
      for (const happy of [false, true]) {
        await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}><ArcadeArt game="reef-builder" outfit={outfit} size={108} happy={happy} companion="pair" /></IslanderLookContext.Provider>); });
        expect(hosts(root!.root, "reef-hero-pair")).toHaveLength(1);
        oneIslander(root!.root, `pair ${outfit}`);
        expect(root!.root.findAll(x => String(x.type) === "Islander")[0].props.pose).toBe(happy ? "cheer" : "idle");
        expect(pips(root!.root)).toEqual([`reef-pip-art-${outfit}`]);
        // The outfit is on Pip: no outfit badge, no Kiko and no shelf painting.
        expect(byPrefix(root!.root, "outfit-badge-")).toHaveLength(0);
        noKiko(root!.root, `pair ${outfit}`);
        expect(root!.root.findAllByType(Image)).toHaveLength(0);
        await act(async () => { root!.update(<IslanderLookContext.Provider value={childLook}><ArcadeArt game="reef-builder" outfit={outfit} size={108} happy={happy} companion="alone" /></IslanderLookContext.Provider>); });
        expect(hosts(root!.root, "reef-hero-alone")).toHaveLength(1);
        expect(count(root!.root, "Islander")).toBe(0);
        expect(pips(root!.root)).toEqual([`reef-pip-art-${outfit}`]);
        noKiko(root!.root, `alone ${outfit}`);
        expect(root!.root.findAllByType(Image)).toHaveLength(0);
        await act(async () => { root!.update(<ArcadeArt game="reef-builder" outfit={outfit} size={108} />); });
        today(root!.root, `no companion ${outfit}`);
        await act(async () => { root!.unmount(); });
        root = undefined;
      }
    }
  });

  it("on the map: World 1 shows the Islander with Pip in the chosen outfit, and the 2D worlds today's picture", async () => {
    const person = emptyArcadeLearner();
    person.games["reef-builder"] = starlightProgress();
    await act(async () => {
      root = TestRenderer.create(
        <IslanderLookContext.Provider value={childLook}>
          <LevelMap game={reef} person={person} levels={play.levels} onLevel={() => {}} onOutfits={() => {}} onChest={() => {}} active={false}
            heroWithIslander={play.heroWithIslander} islanderAlone={play.islanderAlone} />
        </IslanderLookContext.Provider>,
      );
    });
    for (const world of ["World 1", "World 2", "World 3", "Discover"]) {
      await pressTab(world);
      const banner = root!.root.findByProps({ testID: "arcade-hero-banner" });
      if (world === "World 1") {
        expect(hosts(banner, "reef-hero-pair"), world).toHaveLength(1);
        oneIslander(banner, world);
        noKiko(banner, world);
        expect(pips(banner), world).toEqual(["reef-pip-art-starlight"]);
      } else today(banner, world);
    }
    // The map's closet button still says "Dress Pip".
    expect(textOf(root!.root)).toContain("Dress Pip");
  });

  it("w1-1's card, Pause and result show Pip in the saved outfit with exactly one Islander, and the 3D board plays it", async () => {
    saveWith(starlightProgress(), true);
    await act(async () => { root = TestRenderer.create(screen(), { createNodeMock: arenaHost(() => arenaOf(viewport, { top: 0, bottom: 0, left: 0, right: 0 })) }); });
    const card = await openCard("World 1", "w1-1");
    expect(hosts(card, "reef-hero-pair")).toHaveLength(1);
    oneIslander(card, "w1-1 card");
    noKiko(card, "w1-1 card");
    expect(pips(card)).toEqual(["reef-pip-art-starlight"]);
    expect(card.findAllByType(Image)).toHaveLength(0);

    const board = await start("mock-reef-3d");
    expect(board.props.outfit).toBe("starlight");
    const sheet = await pause();
    expect(hosts(sheet, "reef-hero-pair")).toHaveLength(1);
    oneIslander(sheet, "w1-1 Pause");
    noKiko(sheet, "w1-1 Pause");
    expect(pips(sheet)).toEqual(["reef-pip-art-starlight"]);

    // The result already shows the child's Islander; Pip swims beside them, never a second Islander.
    const result = await finish(board, true);
    oneIslander(result, "w1-1 result");
    expect(count(result, "Companion")).toBe(1);
    expect(count(result, "Islander")).toBe(0);
    expect(hosts(result, "reef-hero-alone")).toHaveLength(1);
    noKiko(result, "w1-1 result");
    expect(pips(result)).toEqual(["reef-pip-art-starlight"]);
    expect(result.findAllByType(Image)).toHaveLength(0);
  });

  for (const [tab, id] of [["World 2", "w2-1"], ["Discover", "learn-1"]] as const) {
    it(`${id}, a 2D level, keeps today's picture on its card, Pause and result, with the shared Islander alone on the result`, async () => {
      saveWith(starlightProgress(), true);
      await act(async () => { root = TestRenderer.create(screen(), { createNodeMock: arenaHost(() => arenaOf(viewport, { top: 0, bottom: 0, left: 0, right: 0 })) }); });
      const card = await openCard(tab, id);
      today(card, `${id} card`);
      const board = await start("mock-reef-2d");
      today(await pause(), `${id} Pause`);
      const result = await finish(board, true);
      expect(count(result, "Companion")).toBe(1);
      oneIslander(result, `${id} result`);
      today(result, `${id} result`);
    });
  }

  it("Free Play shows the Islander with Pip on its card, and Pip alone on its result", async () => {
    saveWith(emptyGameProgress(), true);
    await act(async () => { root = TestRenderer.create(screen(), { createNodeMock: arenaHost(() => arenaOf(viewport, { top: 0, bottom: 0, left: 0, right: 0 })) }); });
    const free = root!.root.findByProps({ testID: "arcade-free-play-card" });
    await act(async () => { free.findAll(n => textOf(n).includes("Play") && typeof n.props.onPress === "function").at(-1)!.props.onPress(); });
    const card = root!.root.findByProps({ testID: "arcade-start-card" }).parent!;
    expect(hosts(card, "reef-hero-pair")).toHaveLength(1);
    oneIslander(card, "Free Play card");
    noKiko(card, "Free Play card");
    expect(pips(card)).toEqual(["reef-pip-art-island"]);
    const board = await start("mock-reef-3d");
    const sheet = await pause();
    expect(hosts(sheet, "reef-hero-pair")).toHaveLength(1);
    oneIslander(sheet, "Free Play Pause");
    const result = await finish(board, false);
    oneIslander(result, "Free Play result");
    expect(hosts(result, "reef-hero-alone")).toHaveLength(1);
    noKiko(result, "Free Play result");
    expect(pips(result)).toEqual(["reef-pip-art-island"]);
  });

  it("with the switch empty, World 1's card, Pause and result keep today's picture too", async () => {
    switchOn();
    saveWith(starlightProgress(), true);
    await act(async () => { root = TestRenderer.create(screen(), { createNodeMock: arenaHost(() => arenaOf(viewport, { top: 0, bottom: 0, left: 0, right: 0 })) }); });
    const card = await openCard("World 1", "w1-1");
    today(card, "w1-1 card, switch empty");
    const board = await start("mock-reef-2d");
    today(await pause(), "w1-1 Pause, switch empty");
    const result = await finish(board, true);
    oneIslander(result, "w1-1 result, switch empty");
    today(result, "w1-1 result, switch empty");
  });
});

describe("the Dress Pip closet", () => {
  const openCloset = async () => {
    await act(async () => { root!.root.findAll(n => textOf(n) === "Dress Pip" && typeof n.props.onPress === "function")[0].props.onPress(); });
    expect(textOf(root!.root)).toContain("Outfits open with your stars.");
  };
  const closetLabels = () => root!.root.findAll(n => typeof n.props.label === "string" && /, (choose outfit|wearing|opens at \d+ stars)$/.test(n.props.label) && typeof n.props.onPress === "function").map(n => n.props.label as string);

  for (const on of [[...ON], []]) {
    it(`shows Pip alone in all four outfits, with no Islander, no Kiko and no shelf picture (switch ${on.length ? "on" : "empty"})`, async () => {
      switchOn(...on);
      saveWith(starlightProgress(), true);
      await act(async () => { root = TestRenderer.create(screen(), { createNodeMock: arenaHost(() => arenaOf(viewport, { top: 0, bottom: 0, left: 0, right: 0 })) }); });
      await openCloset();
      const all = hosts(root!.root, "reef-hero-alone");
      expect(all).toHaveLength(4);
      expect(all.flatMap(a => pips(a))).toEqual(outfitIds.map(id => `reef-pip-art-${id}`));
      for (const a of all) {
        expect(count(a, "Islander")).toBe(0);
        expect(a.findAllByType(Image)).toHaveLength(0);
        noKiko(a, "closet");
      }
      // The closet's four medallions carry no outfit badge: the outfit is on Pip.
      const tiles = hosts(root!.root, "arcade-medallion-reef-builder").filter(m => hosts(m, "reef-hero-alone").length);
      expect(tiles).toHaveLength(4);
      for (const tile of tiles) expect(byPrefix(tile, "outfit-badge-")).toHaveLength(0);
      noKiko(root!.root, "closet sheet");
      // Choosing an outfit dresses Pip and leaves the child's Islander as it is.
      const before = JSON.parse(db.raw!);
      await act(async () => { root!.root.findAll(n => n.props.label === `${outfitNames.explorer}, choose outfit` && typeof n.props.onPress === "function")[0].props.onPress(); });
      await act(async () => { await new Promise(r => setTimeout(r, 0)); });
      const saved = JSON.parse(db.raw!);
      expect(saved.arcade.people.tester.games["reef-builder"].outfit).toBe("explorer");
      expect(saved.learning).toEqual(before.learning);
      expect(saved.personalization).toEqual(before.personalization);
    });
  }

  it("shows a build-37 save's owned and worn Reef outfits as owned and worn, and changes nothing in it", async () => {
    // A family save as program/4.0 wrote it for build 37 (tests/fixtures/reef-saves/README.md): Family owns the
    // island friend and the sun hat and wears the sun hat; Star owns and wears only the island friend.
    const raw = readFileSync("tests/fixtures/reef-saves/program-4.0-964880e4.json", "utf8"), fixture = JSON.parse(raw);
    const family = fixture.arcade.people.family.games["reef-builder"], star = fixture.arcade.people["learner-my43rtyq"].games["reef-builder"];
    expect([family.unlockedOutfits, family.outfit]).toEqual([["island", "sunhat"], "sunhat"]);
    expect([star.unlockedOutfits, star.outfit]).toEqual([["island"], "island"]);
    expect(fixture.learning.active).toBe("family");
    db.raw = raw;
    await act(async () => { root = TestRenderer.create(screen(), { createNodeMock: arenaHost(() => arenaOf(viewport, { top: 0, bottom: 0, left: 0, right: 0 })) }); });
    await act(async () => { await new Promise(r => setTimeout(r, 0)); });
    await openCloset();
    expect(closetLabels()).toEqual([`${outfitNames.island}, choose outfit`, `${outfitNames.sunhat}, wearing`, `${outfitNames.explorer}, opens at ${outfitStars.explorer} stars`, `${outfitNames.starlight}, opens at ${outfitStars.starlight} stars`]);
    expect(hosts(root!.root, "reef-hero-alone").flatMap(a => pips(a))).toEqual(outfitIds.map(id => `reef-pip-art-${id}`));
    // Every learner's Reef progress, stickers and Islander are as the save holds them.
    const now = JSON.parse(db.raw!);
    for (const id of Object.keys(fixture.arcade.people)) {
      expect(now.arcade.people[id].games["reef-builder"], id).toEqual(fixture.arcade.people[id].games["reef-builder"]);
      expect(now.arcade.people[id].stickers, id).toEqual(fixture.arcade.people[id].stickers);
    }
    expect(now.personalization).toEqual(fixture.personalization);
  });
});

describe("the shelf, Home icon and stickers", () => {
  it('keep today\'s illustrated picture, as do the "reef-fish" and "rainbow-fish" stickers', async () => {
    for (const el of [<GameIcon key="shelf" id="reef-builder" size={74} />, <GameIcon key="home" id="reef-builder" size={52} bare />, <StickerArt key="reef-fish" id="reef-fish" size={84} />, <StickerArt key="rainbow-fish" id="rainbow-fish" size={84} />]) {
      await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}>{el}</IslanderLookContext.Provider>); });
      expect(root!.root.findByType(Image).props.source).toBe(TODAY);
      expect(pips(root!.root)).toHaveLength(0);
      expect(count(root!.root, "Islander")).toBe(0);
      noKiko(root!.root, String(el.key));
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });
});
