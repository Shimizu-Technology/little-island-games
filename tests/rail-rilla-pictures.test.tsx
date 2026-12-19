/**
 * Rilla in the pictures (p1.07, issue #216; p1.12, issue #221). With the checkpoint's World 1 and
 * Endless switched on (set here for this file, put back after), the level card, map, Pause sheet and
 * result show the child's own Islander leading Rilla, who wears the saved outfit, with a chick behind
 * her; on the result card, where the Islander already stands, Rilla and her chick stand beside them.
 * A world still switched off keeps today's Rail Parade picture. The closet ("Dress Rilla") and the
 * shelf and Home icon stay as today until every world is on; with every mode on, as the app ships,
 * the closet shows the Islander leading Rilla in each outfit and the shelf and Home icon the Islander
 * leading Rilla and her chicks.
 */
import React, { createContext } from "react";
import { Image, View } from "react-native";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArcadeArt } from "../src/arcade/Art";
import { OutfitCloset } from "../src/arcade/Collection";
import { LevelMap } from "../src/arcade/LevelMap";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadePlays } from "../src/arcade/plays";
import { arcadeGames } from "../src/arcade/registry";
import { emptyArcade, emptyArcadeLearner, emptyGameProgress, openedOutfits, openedWorlds, outfitIds, outfitNames, outfitStars, type GameProgress } from "../src/arcade/progress";
import { railLevels } from "../src/arcade/games/rail-parade/engine";
import { RAIL_3D } from "../src/arcade/games/rail-parade/play/choose";
import { WEAR } from "../src/arcade/games/rail-parade/three/look";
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

// The checkpoint's worlds (World 1 and Endless), switched on for this file before anything reads them;
// afterAll puts back the set as the app ships it.
const shipped = vi.hoisted(() => ({ modes: [] as string[] }));
vi.mock("../src/arcade/games/rail-parade/play/choose", async importOriginal => {
  const real = await importOriginal<typeof import("../src/arcade/games/rail-parade/play/choose")>();
  const on = real.RAIL_3D as Set<string>;
  shipped.modes = [...on];
  on.clear();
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
// The app's own list of games and Rail Parade's own entry; only the boards and moving scenery are stand-ins.
vi.mock("../src/arcade/games/rail-parade/play/Board", () => ({ ParadeBoard: (props: Record<string, unknown>) => React.createElement("mock-parade", props) }));
vi.mock("../src/arcade/games/rail-parade/View", () => ({ RailBoard: (props: Record<string, unknown>) => React.createElement("mock-rail", props) }));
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
vi.mock("../src/arcade/action/Playfield", () => ({ BeachBoard: () => null, PalmBoard: () => null }));

const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const count = (n: ReactTestInstance, type: string) => n.findAll(x => x.type === type).length;
const byPrefix = (n: ReactTestInstance, prefix: string) => n.findAll(x => typeof x.props.testID === "string" && x.props.testID.startsWith(prefix) && typeof x.type === "string");
const rillas = (n: ReactTestInstance) => byPrefix(n, "rilla-art-");
const chicks = (n: ReactTestInstance) => byPrefix(n, "rail-chick-art");
const rail = arcadeGames.find(g => g.id === "rail-parade")!;
const TODAY = "assets/art/arcade/rail-parade.webp";
/** A child's own Islander, not the default one, so a picture that ignores it shows. */
const childLook: IslanderLook = { ...defaultLook, skinTone: "cocoa", hairStyle: "afro-puffs", hairColor: "auburn", outfit: "overalls", hat: "flower-crown" };
/** Everything Rilla's picture draws, as text: each shape with its own props, in order. */
function drawing(n: ReactTestInstance | string): string {
  if (typeof n === "string") return n;
  const props = Object.entries(n.props).filter(([k, v]) => k !== "children" && typeof v !== "function").sort(([a], [b]) => a.localeCompare(b));
  return `<${String(n.type)} ${JSON.stringify(props)}>${n.children.map(drawing).join("")}</>`;
}
/** The colour each outfit is known by in the garden, so a drawing that skips an outfit shows. */
const outfitColour = { island: WEAR.flower, sunhat: WEAR.straw, explorer: WEAR.snorkel, starlight: WEAR.sash } as const;
let root: ReturnType<typeof TestRenderer.create> | undefined;

/** A real saved Rail Parade record with 60 stars, so every outfit is open and Starlight is worn. */
function starlightProgress(): GameProgress {
  const stars: Partial<Record<LevelId, 1 | 2 | 3>> = Object.fromEntries(railLevels.filter(l => l.world !== "learn").slice(0, 20).map(l => [l.id, 3]));
  return { stars, openWorlds: openedWorlds(stars), best: 12, outfit: "starlight", unlockedOutfits: openedOutfits(stars), coached: true };
}
function saveWith(progress: GameProgress, unlockAll = false) {
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  const person = { ...emptyArcadeLearner(), games: { "rail-parade": progress } };
  db.raw = JSON.stringify({ ...emptySave(), learning, arcade: { ...emptyArcade(), unlockAll, people: { tester: person } } });
}
const screen = () => <IslanderLookContext.Provider value={childLook}><StoreProvider><ArcadeGameScreen game={rail} /></StoreProvider></IslanderLookContext.Provider>;
/** The Islander in a picture is the child's own, never dressed in Rilla's outfit. */
function islanderIsTheChild(n: ReactTestInstance) {
  const [islander] = n.findAll(x => String(x.type) === "Islander");
  expect(islander.props.look).toBe(childLook);
}
const pressTab = async (label: string) => {
  const tabs = root!.root.findByProps({ testID: "arcade-world-tabs" });
  await act(async () => { tabs.findAll(n => textOf(n) === label && typeof n.props.onPress === "function")[0].props.onPress(); });
};
/** A child who has played before goes straight to the round; otherwise past the lesson. */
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
afterAll(() => {
  const on = RAIL_3D as Set<string>;
  on.clear();
  for (const mode of shipped.modes) on.add(mode);
});
/** Runs `body` with every mode switched on, as the app ships, then puts this file's checkpoint back. */
async function everyModeOn(body: () => Promise<void>) {
  const on = RAIL_3D as Set<string>, before = [...on];
  on.clear();
  for (const mode of shipped.modes) on.add(mode);
  try { await body(); } finally { on.clear(); for (const mode of before) on.add(mode); }
}

describe("Rilla in Rail Parade's pictures", () => {
  it("is switched on here for World 1 and Endless only", () => {
    expect([...RAIL_3D].sort()).toEqual(["endless", "w1"]);
    const play = arcadePlays["rail-parade"];
    expect(play.heroWithIslander?.("w1")).toBe(true);
    expect(play.heroWithIslander?.("endless")).toBe(true);
    for (const w of rail.worlds.filter(w => w.id !== "w1")) expect(play.heroWithIslander?.(w.id), w.id).toBe(false);
    expect(play.islanderAlone).toBeUndefined();
  });

  it("draws the Islander leading Rilla in each outfit with a chick, Rilla and her chick alone, and today's picture otherwise", async () => {
    for (const outfit of outfitIds) {
      await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}><ArcadeArt game="rail-parade" outfit={outfit} size={108} companion="pair" /></IslanderLookContext.Provider>); });
      expect(root!.root.findByProps({ testID: "rail-hero-pair" })).toBeDefined();
      expect(count(root!.root, "Islander")).toBe(1);
      islanderIsTheChild(root!.root);
      expect(rillas(root!.root).map(k => k.props.testID)).toEqual([`rilla-art-${outfit}`]);
      expect(chicks(root!.root)).toHaveLength(1);
      // Rilla wears the outfit herself: no badge, no Kiko and no old painting.
      expect(root!.root.findAll(x => x.props.testID === `outfit-badge-${outfit}`)).toHaveLength(0);
      expect(byPrefix(root!.root, "kiko-art-")).toHaveLength(0);
      expect(root!.root.findAllByType(Image)).toHaveLength(0);
      await act(async () => { root!.update(<IslanderLookContext.Provider value={childLook}><ArcadeArt game="rail-parade" outfit={outfit} size={108} companion="alone" /></IslanderLookContext.Provider>); });
      expect(root!.root.findByProps({ testID: "rail-hero-alone" })).toBeDefined();
      expect(count(root!.root, "Islander")).toBe(0);
      expect(rillas(root!.root).map(k => k.props.testID)).toEqual([`rilla-art-${outfit}`]);
      expect(chicks(root!.root)).toHaveLength(1);
      await act(async () => { root!.update(<ArcadeArt game="rail-parade" outfit={outfit} size={108} />); });
      expect(rillas(root!.root)).toHaveLength(0);
      expect(count(root!.root, "Islander")).toBe(0);
      expect(root!.root.findByType(Image).props.source).toBe(TODAY);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });

  it("draws each of Rilla's four outfits differently, in both pictures", async () => {
    for (const companion of ["pair", "alone"] as const) {
      const drawn: string[] = [];
      for (const outfit of outfitIds) {
        await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}><ArcadeArt game="rail-parade" outfit={outfit} size={108} companion={companion} /></IslanderLookContext.Provider>); });
        const [svg] = rillas(root!.root)[0].findAll(x => String(x.type) === "Svg");
        const picture = drawing(svg);
        expect(picture, `${companion} ${outfit}`).toContain(JSON.stringify(outfitColour[outfit]));
        for (const other of outfitIds.filter(o => o !== outfit)) expect(picture, `${companion} ${outfit} wears ${other}`).not.toContain(JSON.stringify(outfitColour[other]));
        drawn.push(picture);
        await act(async () => { root!.unmount(); });
        root = undefined;
      }
      expect(new Set(drawn).size, companion).toBe(outfitIds.length);
    }
  });

  it("keeps Kiko in Crab Crossing's pictures", async () => {
    await act(async () => { root = TestRenderer.create(<ArcadeArt game="crab-crossing" outfit="sunhat" size={108} companion="pair" />); });
    expect(root!.root.findByProps({ testID: "crossing-hero-pair" })).toBeDefined();
    expect(byPrefix(root!.root, "kiko-art-").map(k => k.props.testID)).toEqual(["kiko-art-sunhat"]);
    expect(rillas(root!.root)).toHaveLength(0);
    await act(async () => { root!.update(<ArcadeArt game="crab-crossing" outfit="sunhat" size={108} companion="alone" />); });
    expect(byPrefix(root!.root, "kiko-art-")).toHaveLength(1);
    expect(rillas(root!.root)).toHaveLength(0);
  });

  it("on the map: World 1 shows the Islander leading Rilla, a switched-off world today's picture", async () => {
    const person = emptyArcadeLearner();
    person.games["rail-parade"] = starlightProgress();
    await act(async () => {
      root = TestRenderer.create(
        <IslanderLookContext.Provider value={childLook}>
          <LevelMap game={rail} person={person} levels={arcadePlays["rail-parade"].levels} onLevel={() => {}} onOutfits={() => {}} onChest={() => {}} active={false}
            heroWithIslander={arcadePlays["rail-parade"].heroWithIslander} islanderAlone={arcadePlays["rail-parade"].islanderAlone} />
        </IslanderLookContext.Provider>,
      );
    });
    await pressTab("World 1");
    let banner = root!.root.findByProps({ testID: "arcade-hero-banner" });
    expect(banner.findByProps({ testID: "rail-hero-pair" })).toBeDefined();
    expect(count(banner, "Islander")).toBe(1);
    islanderIsTheChild(banner);
    expect(rillas(banner).map(k => k.props.testID)).toEqual(["rilla-art-starlight"]);
    expect(chicks(banner)).toHaveLength(1);
    for (const world of ["World 2", "World 3", "Discover"]) {
      await pressTab(world);
      banner = root!.root.findByProps({ testID: "arcade-hero-banner" });
      expect(rillas(banner), world).toHaveLength(0);
      expect(count(banner, "Islander"), world).toBe(0);
      expect(banner.findByType(Image).props.source, world).toBe(TODAY);
      expect(banner.findAll(x => x.props.testID === "outfit-badge-starlight").length, world).toBeGreaterThan(0);
    }
  });

  it("World 1's card, pause and result show the Islander leading Rilla in the saved outfit; the round gets that outfit", async () => {
    saveWith(starlightProgress());
    await act(async () => { root = TestRenderer.create(screen()); });
    await pressTab("World 1");
    await act(async () => { root!.root.findByProps({ testID: "level-w1-1" }).props.onPress(); });
    const card = root!.root.findByProps({ testID: "arcade-start-card" }).parent!;
    expect(card.findByProps({ testID: "rail-hero-pair" })).toBeDefined();
    expect(count(card, "Islander")).toBe(1);
    islanderIsTheChild(card);
    expect(rillas(card).map(k => k.props.testID)).toEqual(["rilla-art-starlight"]);
    expect(chicks(card)).toHaveLength(1);
    expect(card.findAllByType(Image)).toHaveLength(0);

    const dock = root!.root.findByProps({ testID: "arcade-start-dock" });
    await act(async () => { dock.findAll(n => typeof n.props.onPress === "function")[0].props.onPress(); });
    await skipLesson();
    const board = root!.root.findAll(n => String(n.type) === "mock-parade")[0];
    // The saved outfit carries over into the round, where the garden dresses Rilla in it.
    expect(board.props.outfit).toBe("starlight");

    expect(pauseSheet()).toHaveLength(0);
    await act(async () => { root!.root.findAll(n => n.props.accessibilityLabel === "Pause" && typeof n.props.onPress === "function")[0].props.onPress(); });
    const [sheet] = pauseSheet();
    expect(sheet.findByProps({ testID: "rail-hero-pair" })).toBeDefined();
    expect(count(sheet, "Islander")).toBe(1);
    islanderIsTheChild(sheet);
    expect(rillas(sheet).map(k => k.props.testID)).toEqual(["rilla-art-starlight"]);
    expect(chicks(sheet)).toHaveLength(1);
    await act(async () => { (board.props.onResult as (r: object, helped: boolean) => void)({ cleared: true, stars: 3, score: 280, detail: "7 chicks" }, false); });

    // The result already shows the child's Islander; Rilla and her chick stand beside them, never a second Islander.
    const result = root!.root.findByProps({ testID: "arcade-result-screen" });
    expect(count(result, "Companion")).toBe(1);
    expect(count(result, "Islander")).toBe(0);
    expect(result.findByProps({ testID: "rail-hero-alone" })).toBeDefined();
    expect(rillas(result).map(k => k.props.testID)).toEqual(["rilla-art-starlight"]);
    expect(chicks(result)).toHaveLength(1);
    expect(result.findAllByType(Image)).toHaveLength(0);
  });

  it("Endless shows the Islander leading Rilla on its card", async () => {
    saveWith(emptyGameProgress(), true);
    await act(async () => { root = TestRenderer.create(screen()); });
    const free = root!.root.findByProps({ testID: "arcade-free-play-card" });
    await act(async () => { free.findAll(n => textOf(n).includes("Play") && typeof n.props.onPress === "function").at(-1)!.props.onPress(); });
    const card = root!.root.findByProps({ testID: "arcade-start-card" }).parent!;
    expect(card.findByProps({ testID: "rail-hero-pair" })).toBeDefined();
    expect(rillas(card).map(k => k.props.testID)).toEqual(["rilla-art-island"]);
  });

  it("a switched-off world's card, pause and result keep today's picture and today's board", async () => {
    saveWith(starlightProgress());
    await act(async () => { root = TestRenderer.create(screen()); });
    await pressTab("World 2");
    await act(async () => { root!.root.findByProps({ testID: "level-w2-1" }).props.onPress(); });
    const card = root!.root.findByProps({ testID: "arcade-start-card" }).parent!;
    expect(rillas(card)).toHaveLength(0);
    expect(count(card, "Islander")).toBe(0);
    expect(card.findByType(Image).props.source).toBe(TODAY);

    const dock = root!.root.findByProps({ testID: "arcade-start-dock" });
    await act(async () => { dock.findAll(n => typeof n.props.onPress === "function")[0].props.onPress(); });
    await skipLesson();
    expect(root!.root.findAll(n => String(n.type) === "mock-parade")).toHaveLength(0);
    const board = root!.root.findAll(n => String(n.type) === "mock-rail")[0];

    await act(async () => { root!.root.findAll(n => n.props.accessibilityLabel === "Pause" && typeof n.props.onPress === "function")[0].props.onPress(); });
    const [sheet] = pauseSheet();
    expect(rillas(sheet)).toHaveLength(0);
    expect(count(sheet, "Islander")).toBe(0);
    expect(sheet.findByType(Image).props.source).toBe(TODAY);
    await act(async () => { (board.props.onResult as (r: object) => void)({ cleared: true, stars: 3, score: 280, detail: "Steps 30" }); });

    const result = root!.root.findByProps({ testID: "arcade-result-screen" });
    expect(count(result, "Companion")).toBe(1);
    expect(rillas(result)).toHaveLength(0);
    expect(result.findByType(Image).props.source).toBe(TODAY);
  });
});

describe("the pictures that wait until every world is on", () => {
  it("ships with every mode on, so these pictures are the new ones in the app", () => {
    expect(shipped.modes).toEqual(["w1", "w2", "w3", "w4", "w5", "w6", "learn", "endless"]);
  });

  const closet = async () => {
    const person = emptyArcadeLearner();
    person.games["rail-parade"] = { ...emptyGameProgress(), unlockedOutfits: ["island", "sunhat"], outfit: "sunhat" };
    await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}><View><OutfitCloset game={rail} person={person} onSelect={() => {}} /></View></IslanderLookContext.Provider>); });
    expect(textOf(root!.root)).toContain("Dress Rilla");
    for (const id of outfitIds) {
      expect(textOf(root!.root)).toContain(outfitNames[id]);
      if (id === "explorer" || id === "starlight") expect(root!.root.findAll(n => n.props.accessibilityLabel === `${outfitNames[id]}, opens at ${outfitStars[id]} stars`).length).toBeGreaterThan(0);
    }
    expect(outfitIds.map(id => outfitStars[id])).toEqual([0, 12, 30, 60]);
    expect(outfitIds.map(id => outfitNames[id])).toEqual(["Island friend", "Sun hat", "Ocean explorer", "Starlight"]);
    expect(root!.root.findAll(n => n.props.accessibilityLabel === "Sun hat, wearing").length).toBeGreaterThan(0);
  };

  it("before then, the closet still says Dress Rilla, with today's picture in each outfit under today's names and star counts", async () => {
    await closet();
    expect(rillas(root!.root)).toHaveLength(0);
    expect(count(root!.root, "Islander")).toBe(0);
    expect(root!.root.findAllByType(Image).map(i => i.props.source)).toEqual(outfitIds.map(() => TODAY));
  });

  it("with every mode on, the closet still dresses Rilla: the child's Islander leads her in each outfit, a chick behind", async () => {
    await everyModeOn(async () => {
      await closet();
      expect(root!.root.findAllByType(Image)).toHaveLength(0);
      expect(root!.root.findAll(x => x.props.testID === "rail-hero-pair" && typeof x.type === "string")).toHaveLength(outfitIds.length);
      // Rilla is the one dressed: one Rilla in each outfit, the child's own Islander never in it.
      expect(rillas(root!.root).map(k => k.props.testID)).toEqual(outfitIds.map(id => `rilla-art-${id}`));
      expect(count(root!.root, "Islander")).toBe(outfitIds.length);
      for (const islander of root!.root.findAll(x => String(x.type) === "Islander")) expect(islander.props.look).toBe(childLook);
      expect(chicks(root!.root)).toHaveLength(outfitIds.length);
      for (const id of outfitIds) expect(root!.root.findAll(x => x.props.testID === `outfit-badge-${id}`)).toHaveLength(0);
    });
  });

  const shelf = async (check: () => void) => {
    for (const bare of [false, true]) {
      await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}><GameIcon id="rail-parade" size={74} bare={bare} /></IslanderLookContext.Provider>); });
      check();
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  };

  it("before then, the shelf and Home icon keep today's Rail Parade picture", async () => {
    await shelf(() => {
      expect(rillas(root!.root)).toHaveLength(0);
      expect(chicks(root!.root)).toHaveLength(0);
      expect(count(root!.root, "Islander")).toBe(0);
      expect(root!.root.findAllByType(Image).length + root!.root.findAll(n => String(n.type) === "Svg").length).toBeGreaterThan(0);
    });
  });

  it("with every mode on, the shelf and Home icon show the child's Islander leading Rilla and her chicks", async () => {
    await everyModeOn(() => shelf(() => {
      const art = root!.root.find(x => x.props.testID === "rail-shelf-art" && typeof x.type === "string");
      expect(art.findAllByType(Image)).toHaveLength(0);
      const [islander] = art.findAll(x => String(x.type) === "Islander");
      expect(islander.props.look).toBe(childLook);
      expect(count(art, "Islander")).toBe(1);
      expect(rillas(art)).toHaveLength(1);
      expect(chicks(art).length).toBeGreaterThanOrEqual(2);
      // The Islander leads: left of Rilla, and Rilla left of every chick, in the order the parade walks.
      const left = (n: ReactTestInstance) => { let p: ReactTestInstance | null = n; while (p && !(p.props.style && typeof p.props.style.left === "number" && p.props.style.position === "absolute")) p = p.parent; return p!.props.style.left as number; };
      const order = [left(islander), left(rillas(art)[0]), ...chicks(art).map(left)];
      expect(order).toEqual([...order].sort((a, b) => a - b));
    }));
  });
});
