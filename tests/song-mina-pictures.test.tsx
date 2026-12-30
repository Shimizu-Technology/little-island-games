/**
 * SS1.15 (issue #614): Mina's pictures. With a test-supplied `SONG_3D` (World 1 and Free Play on, the rest off), every
 * Shell Song picture is checked on the real screen:
 *
 * - a 3D level's card, map and Pause sheet show the child's own Islander with Mina in the chosen outfit ("pair"), and
 *   its result shows Mina alone beside the shared `<Companion>` Islander ("alone");
 * - a 2D level's card, map, Pause and result keep today's shelf picture, as they do with the switch empty;
 * - the "Dress Mina" closet shows Mina alone in each of the four outfits, whatever the switch;
 * - every screen that shows an Islander shows exactly one, the child's own, and no screen ever shows Kiko;
 * - a build-38 save's owned and worn Shell Song outfits, written here through the app's own Store, still show as owned
 *   and worn, and choosing one never changes the child's Islander;
 * - the shelf, Home icon and the "singing-shell" and "star-shell" stickers keep their illustrated picture.
 *
 * The switch is supplied through Shell Song's own entry wrapper, `withSong3D`, so the entry under test is plays.tsx's
 * own. No 3D board exists yet, so every level plays the (stubbed) 2D board. `play/choose.ts` keeps `SONG_3D` empty
 * (tests/song-off-switch.test.ts).
 */
import React, { createContext, useEffect, useRef } from "react";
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
import { songLevels } from "../src/arcade/games/shell-song/engine";
import { MINA_PAINT, MINA_SAND, MINA_WEAR, MinaArt } from "../src/arcade/games/shell-song/mina/pictures";
import { GameIcon } from "../src/components/GameIcon";
import { IslanderLookContext } from "../src/islander/lookContext";
import { defaultLook, type IslanderLook } from "../src/islander/look";
import { StoreProvider, useStore } from "../src/state/Store";
import { emptySave } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";
import type { LevelId } from "../src/arcade/types";

const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const fonts = vi.hoisted(() => ({ loaded: false }));
const db = vi.hoisted(() => ({ raw: null as string | null }));
/** The test's own `SONG_3D`: World 1 and Free Play play the 3D shore, every other world the 2D game. */
const ON = ["w1", "endless"] as const;
const song3D = vi.hoisted(() => ({ on: new Set<string>(["w1", "endless"]) }));
/** Sets the test's switch. The wrapper holds this one set, so it is changed in place. */
const switchOn = (...worlds: string[]) => { song3D.on.clear(); for (const w of worlds) song3D.on.add(w); };

// plays.tsx's own Shell Song entry, wrapped with the test's switch.
vi.mock("../src/arcade/games/shell-song/play/entry", async importOriginal => {
  const real = await importOriginal<typeof import("../src/arcade/games/shell-song/play/entry")>();
  return {
    ...real,
    withSong3D: (entry: Parameters<typeof real.withSong3D>[0]) => real.withSong3D(entry, {
      on: song3D.on as never,
      Board3D: (props: unknown) => React.createElement("mock-song-3d", props as Record<string, unknown>),
      Pause3D: () => null,
    }),
  };
});
vi.mock("../src/arcade/games/shell-song/View", () => ({ SongBoard: (props: Record<string, unknown>) => React.createElement("mock-song-2d", props) }));
vi.mock("../src/arcade/games/reef-builder/View", () => ({ ReefBoard: () => null }));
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
vi.mock("../src/arcade/games/scrolling/Art", () => ({ Scenery: () => null }));
vi.mock("../src/arcade/games/scrolling/Teaching", () => ({ Rehearsal: () => null }));
vi.mock("../src/arcade/games/scrolling/Board", () => ({ ScrollBoard: () => null }));
vi.mock("../src/arcade/games/grid/Art", () => ({ GridBackdrop: () => null }));
vi.mock("../src/arcade/action/Art", () => ({ Scene: () => null }));


const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const count = (n: ReactTestInstance, type: string) => n.findAll(x => x.type === type).length;
const byPrefix = (n: ReactTestInstance, prefix: string) => n.findAll(x => typeof x.props.testID === "string" && x.props.testID.startsWith(prefix) && typeof x.type === "string");
const minas = (n: ReactTestInstance) => byPrefix(n, "song-mina-art-").map(k => k.props.testID as string);
const hosts = (n: ReactTestInstance, id: string) => n.findAll(x => x.props.testID === id && typeof x.type === "string");
const song = arcadeGames.find(g => g.id === "shell-song")!;
const play = arcadePlays["shell-song"];
const TODAY = "assets/art/arcade/shell-song.webp";
/** A child's own Islander, not the default one, so a picture that ignores it shows. */
const childLook: IslanderLook = { ...defaultLook, skinTone: "cocoa", hairStyle: "afro-puffs", hairColor: "auburn", outfit: "overalls", hat: "flower-crown" };
/** Everything a picture draws, as text: each shape with its own props, in order. */
function drawing(n: ReactTestInstance | string): string {
  if (typeof n === "string") return n;
  const props = Object.entries(n.props).filter(([k, v]) => k !== "children" && typeof v !== "function").sort(([a], [b]) => a.localeCompare(b));
  return `<${typeof n.type === "string" ? n.type : "?"} ${JSON.stringify(props)}>${n.children.map(drawing).join("")}</>`;
}
let root: ReturnType<typeof TestRenderer.create> | undefined;

/** A real saved Shell Song record with 60 stars, so every outfit is open and Starlight is chosen. */
function starlightProgress(): GameProgress {
  const stars: Partial<Record<LevelId, 1 | 2 | 3>> = Object.fromEntries(songLevels.filter(l => l.world !== "learn").slice(0, 20).map(l => [l.id, 3]));
  return { stars, openWorlds: openedWorlds(stars), best: 12, outfit: "starlight", unlockedOutfits: openedOutfits(stars), coached: true };
}
function saveWith(progress: GameProgress, unlockAll = false) {
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  const person = { ...emptyArcadeLearner(), games: { "shell-song": progress } };
  db.raw = JSON.stringify({ ...emptySave(), learning, arcade: { ...emptyArcade(), unlockAll, people: { tester: person } } });
}
const screen = () => <IslanderLookContext.Provider value={childLook}><StoreProvider><ArcadeGameScreen game={song} /></StoreProvider></IslanderLookContext.Provider>;
/** Kiko never comes to Shell Song: no Kiko picture and no Islander-with-Kiko picture. */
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
/** Today's 2D picture: the shelf painting in the medallion, with no Mina, no Islander and no Kiko in it. */
function today(n: ReactTestInstance, where: string) {
  expect(n.findAllByType(Image).map(i => i.props.source), where).toEqual([TODAY]);
  expect(minas(n), where).toHaveLength(0);
  expect(hosts(n, "song-hero-pair"), where).toHaveLength(0);
  expect(hosts(n, "song-hero-alone"), where).toHaveLength(0);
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
/** Starts the level on the open card and returns the board it plays (3D for switched-on worlds, 2D otherwise). */
async function start() {
  const dock = root!.root.findByProps({ testID: "arcade-start-dock" });
  await act(async () => { dock.findAll(n => typeof n.props.onPress === "function")[0].props.onPress(); });
  await skipLesson();
  await act(async () => { await new Promise(r => setTimeout(r, 0)); });
  const boards = root!.root.findAll(n => String(n.type) === "mock-song-2d" || String(n.type) === "mock-song-3d");
  expect(boards).toHaveLength(1);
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
  await act(async () => { (board.props.onResult as (r: object, helped: boolean) => void)({ cleared, stars: cleared ? 3 : 0, score: 900, detail: "Tunes 4" }, false); });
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

describe("Mina's outfits", () => {
  it("are the four saved star unlocks at today's star counts, and the hero still makes the closet \"Dress Mina\"", () => {
    expect(outfitIds).toEqual(["island", "sunhat", "explorer", "starlight"]);
    expect(outfitIds.map(id => outfitStars[id])).toEqual([0, 12, 30, 60]);
    expect(song.hero).toBe("Mina the singing shell");
  });

  it("are drawn in Mina's own colours, each outfit with its own wear, and the four differently", async () => {
    const wear: Record<OutfitId, string[]> = { island: [], sunhat: [MINA_WEAR.straw, MINA_WEAR.brim, MINA_WEAR.ribbon], explorer: [MINA_WEAR.lens, MINA_WEAR.maskRim, MINA_WEAR.snorkel], starlight: [MINA_WEAR.star, MINA_WEAR.starEdge, MINA_WEAR.crown] };
    const drawn: string[] = [];
    for (const outfit of outfitIds) for (const cheer of [false, true]) {
      await act(async () => { root = TestRenderer.create(<MinaArt outfit={outfit} size={96} cheer={cheer} />); });
      const picture = drawing(root!.root.findAll(x => String(x.type) === "Svg")[0]);
      for (const colour of [MINA_PAINT.shell, MINA_PAINT.spire, MINA_PAINT.band, MINA_PAINT.lip, MINA_PAINT.eye, MINA_PAINT.cheek, MINA_PAINT.mouth, ...wear[outfit]]) expect(picture, `${outfit} ${colour}`).toContain(JSON.stringify(colour));
      // Another outfit's wear is never drawn on this one.
      for (const other of outfitIds.filter(o => o !== outfit)) for (const colour of wear[other].filter(c => !wear[outfit].includes(c))) expect(picture, `${outfit} without ${other}`).not.toContain(JSON.stringify(colour));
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
  it("is true for 3D worlds only: the switched-on worlds and Free Play, never a 2D world", () => {
    const worlds = [...song.worlds.map(w => w.id), "endless" as const];
    expect(worlds).toEqual(["w1", "w2", "w3", "w4", "w5", "w6", "learn", "endless"]);
    for (const w of worlds) expect(play.heroWithIslander?.(w), w).toBe((ON as readonly string[]).includes(w));
    // Another switch: only its own worlds (Sound a Word stays wholly 2D until SS1.20).
    switchOn("w3", "learn");
    for (const w of worlds) expect(play.heroWithIslander?.(w), w).toBe(w === "w3");
    // With every world off, no world shows the Islander.
    switchOn();
    for (const w of worlds) expect(play.heroWithIslander?.(w), w).toBe(false);
    expect(play.islanderAlone).toBeUndefined();
  });
});

describe("Mina's pictures", () => {
  it("draws the child's Islander with Mina in each outfit, Mina alone without them, and today's picture with no companion", async () => {
    for (const outfit of outfitIds) {
      for (const happy of [false, true]) {
        await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}><ArcadeArt game="shell-song" outfit={outfit} size={108} happy={happy} companion="pair" /></IslanderLookContext.Provider>); });
        expect(hosts(root!.root, "song-hero-pair")).toHaveLength(1);
        oneIslander(root!.root, `pair ${outfit}`);
        expect(root!.root.findAll(x => String(x.type) === "Islander")[0].props.pose).toBe(happy ? "cheer" : "idle");
        expect(minas(root!.root)).toEqual([`song-mina-art-${outfit}`]);
        // The outfit is on Mina: no outfit badge, no Kiko and no shelf painting.
        expect(byPrefix(root!.root, "outfit-badge-")).toHaveLength(0);
        noKiko(root!.root, `pair ${outfit}`);
        expect(root!.root.findAllByType(Image)).toHaveLength(0);
        await act(async () => { root!.update(<IslanderLookContext.Provider value={childLook}><ArcadeArt game="shell-song" outfit={outfit} size={108} happy={happy} companion="alone" /></IslanderLookContext.Provider>); });
        expect(hosts(root!.root, "song-hero-alone")).toHaveLength(1);
        expect(count(root!.root, "Islander")).toBe(0);
        expect(minas(root!.root)).toEqual([`song-mina-art-${outfit}`]);
        noKiko(root!.root, `alone ${outfit}`);
        expect(root!.root.findAllByType(Image)).toHaveLength(0);
        await act(async () => { root!.update(<ArcadeArt game="shell-song" outfit={outfit} size={108} />); });
        today(root!.root, `no companion ${outfit}`);
        await act(async () => { root!.unmount(); });
        root = undefined;
      }
    }
  });

  it("keeps Mina's sand oval inside the medallion's ring, with clear space, at every size, alone and in the pair", async () => {
    // Where the oval reaches, measured from the drawn tree: the medallion centres the art, each wrapper View offsets it,
    // and the oval's Svg draws a 100 by 100 box at its own width.
    const sizes = [48, 64, 72, 76, 88, 96, 108, 120, 160];
    for (const companion of ["pair", "alone"] as const) {
      for (const outfit of outfitIds) {
        for (const size of sizes) {
          await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}><ArcadeArt game="shell-song" outfit={outfit} size={size} companion={companion} /></IslanderLookContext.Provider>); });
          const medallion = hosts(root!.root, "arcade-medallion-shell-song")[0];
          const hero = hosts(root!.root, `song-hero-${companion}`)[0];
          const sand = root!.root.findAll(x => String(x.type) === "Ellipse" && x.props.fill === MINA_SAND);
          expect(sand, `${companion} ${outfit} ${size}`).toHaveLength(1);
          const svg = sand[0].parent!;
          expect(String(svg.type)).toBe("Svg");
          const scale = (svg.props.width as number) / 100;
          let x = (size - (hero.props.style.width as number)) / 2, y = x;
          for (let n: ReactTestInstance | null = svg.parent; n && n !== hero; n = n.parent) {
            if (String(n.type) === "View") { x += n.props.style?.left ?? 0; y += n.props.style?.top ?? 0; }
          }
          const { cx, cy, rx, ry } = sand[0].props as { cx: number; cy: number; rx: number; ry: number };
          let reach = 0;
          for (let a = 0; a < 2 * Math.PI; a += Math.PI / 180) {
            reach = Math.max(reach, Math.hypot(x + scale * (cx + rx * Math.cos(a)) - size / 2, y + scale * (cy + ry * Math.sin(a)) - size / 2));
          }
          const ring = size / 2 - (medallion.props.style.borderWidth as number);
          expect(ring - reach, `${companion} ${outfit} at ${size}: the oval reaches ${reach.toFixed(1)} of the ring's ${ring}`).toBeGreaterThanOrEqual(size * 0.025);
          await act(async () => { root!.unmount(); });
          root = undefined;
        }
      }
    }
  });

  it("on the map: World 1 shows the Islander with Mina in the chosen outfit, and the 2D worlds today's picture", async () => {
    const person = emptyArcadeLearner();
    person.games["shell-song"] = starlightProgress();
    await act(async () => {
      root = TestRenderer.create(
        <IslanderLookContext.Provider value={childLook}>
          <LevelMap game={song} person={person} levels={play.levels} onLevel={() => {}} onOutfits={() => {}} onChest={() => {}} active={false}
            heroWithIslander={play.heroWithIslander} islanderAlone={play.islanderAlone} />
        </IslanderLookContext.Provider>,
      );
    });
    for (const world of ["World 1", "World 2", "World 4", "World 6", "Discover"]) {
      await pressTab(world);
      const banner = root!.root.findByProps({ testID: "arcade-hero-banner" });
      if (world === "World 1") {
        expect(hosts(banner, "song-hero-pair"), world).toHaveLength(1);
        oneIslander(banner, world);
        noKiko(banner, world);
        expect(minas(banner), world).toEqual(["song-mina-art-starlight"]);
      } else today(banner, world);
    }
    // The map's closet button still says "Dress Mina".
    expect(textOf(root!.root)).toContain("Dress Mina");
  });

  it("w1-1's card, Pause and result show Mina in the saved outfit with exactly one Islander", async () => {
    saveWith(starlightProgress(), true);
    await act(async () => { root = TestRenderer.create(screen(), { createNodeMock: arenaHost(() => arenaOf(viewport, { top: 0, bottom: 0, left: 0, right: 0 })) }); });
    const card = await openCard("World 1", "w1-1");
    expect(hosts(card, "song-hero-pair")).toHaveLength(1);
    oneIslander(card, "w1-1 card");
    noKiko(card, "w1-1 card");
    expect(minas(card)).toEqual(["song-mina-art-starlight"]);
    expect(card.findAllByType(Image)).toHaveLength(0);

    const board = await start();
    expect(board.props.outfit).toBe("starlight");
    const sheet = await pause();
    expect(hosts(sheet, "song-hero-pair")).toHaveLength(1);
    oneIslander(sheet, "w1-1 Pause");
    noKiko(sheet, "w1-1 Pause");
    expect(minas(sheet)).toEqual(["song-mina-art-starlight"]);

    // The result already shows the child's Islander; Mina sings beside them, never a second Islander.
    const result = await finish(board, true);
    oneIslander(result, "w1-1 result");
    expect(count(result, "Companion")).toBe(1);
    expect(count(result, "Islander")).toBe(0);
    expect(hosts(result, "song-hero-alone")).toHaveLength(1);
    noKiko(result, "w1-1 result");
    expect(minas(result)).toEqual(["song-mina-art-starlight"]);
    expect(result.findAllByType(Image)).toHaveLength(0);
  });

  for (const [tab, id] of [["World 2", "w2-1"], ["Discover", "learn-1"]] as const) {
    it(`${id}, a 2D level, keeps today's picture on its card, Pause and result, with the shared Islander alone on the result`, async () => {
      saveWith(starlightProgress(), true);
      await act(async () => { root = TestRenderer.create(screen(), { createNodeMock: arenaHost(() => arenaOf(viewport, { top: 0, bottom: 0, left: 0, right: 0 })) }); });
      const card = await openCard(tab, id);
      today(card, `${id} card`);
      const board = await start();
      today(await pause(), `${id} Pause`);
      const result = await finish(board, true);
      expect(count(result, "Companion")).toBe(1);
      oneIslander(result, `${id} result`);
      today(result, `${id} result`);
    });
  }

  it("Free Play shows the Islander with Mina on its card and Pause, and Mina alone on its result", async () => {
    saveWith(emptyGameProgress(), true);
    await act(async () => { root = TestRenderer.create(screen(), { createNodeMock: arenaHost(() => arenaOf(viewport, { top: 0, bottom: 0, left: 0, right: 0 })) }); });
    const free = root!.root.findByProps({ testID: "arcade-free-play-card" });
    await act(async () => { free.findAll(n => textOf(n).includes("Play") && typeof n.props.onPress === "function").at(-1)!.props.onPress(); });
    const card = root!.root.findByProps({ testID: "arcade-start-card" }).parent!;
    expect(hosts(card, "song-hero-pair")).toHaveLength(1);
    oneIslander(card, "Free Play card");
    noKiko(card, "Free Play card");
    expect(minas(card)).toEqual(["song-mina-art-island"]);
    const board = await start();
    const sheet = await pause();
    expect(hosts(sheet, "song-hero-pair")).toHaveLength(1);
    oneIslander(sheet, "Free Play Pause");
    noKiko(sheet, "Free Play Pause");
    const result = await finish(board, false);
    oneIslander(result, "Free Play result");
    expect(hosts(result, "song-hero-alone")).toHaveLength(1);
    noKiko(result, "Free Play result");
    expect(minas(result)).toEqual(["song-mina-art-island"]);
  });

  it("with the switch empty, World 1's card, Pause and result keep today's picture too", async () => {
    switchOn();
    saveWith(starlightProgress(), true);
    await act(async () => { root = TestRenderer.create(screen(), { createNodeMock: arenaHost(() => arenaOf(viewport, { top: 0, bottom: 0, left: 0, right: 0 })) }); });
    const card = await openCard("World 1", "w1-1");
    today(card, "w1-1 card, switch empty");
    const board = await start();
    today(await pause(), "w1-1 Pause, switch empty");
    const result = await finish(board, true);
    oneIslander(result, "w1-1 result, switch empty");
    today(result, "w1-1 result, switch empty");
  });
});

/** What the build-38 writer does through the app's own Store, then reports back. */
type Step = (store: ReturnType<typeof useStore>) => boolean | void;
/**
 * Runs each step once the Store is ready, one per Store update: every step writes the save, so the next runs only once
 * the Store has re-rendered with that write.
 */
function Writer({ steps, done }: { steps: Step[]; done: () => void }) {
  const store = useStore();
  const at = useRef(0);
  useEffect(() => {
    if (!store.ready) return;
    if (at.current === steps.length) { done(); return; }
    const step = at.current++;
    expect(steps[step](store), `step ${step}`).not.toBe(false);
  }, [store, steps, done]);
  return null;
}

/**
 * A family save as this build (38) writes it, through its own Store, with made-up learner names: Family earns 12 stars
 * in Shell Song, which opens the sun hat, and wears it; Wren, a second learner, earns 2 stars and keeps the island friend.
 */
async function build38Save(): Promise<string> {
  db.raw = null;
  const owner = (store: ReturnType<typeof useStore>) => store.save.learning?.active ?? "family";
  const expected = (store: ReturnType<typeof useStore>) => ({ epoch: store.epoch, learner: owner(store) });
  let n = 0;
  const finishLevel = (level: LevelId, stars: 1 | 2 | 3): Step => store => store.arcade({ type: "finish", game: "shell-song", level, stars, score: 40 + stars, round: `song-38-${n++}`, name: "Family" }, expected(store));
  const steps: Step[] = [
    store => store.arcade({ type: "visit", game: "shell-song" }, expected(store)),
    finishLevel("w1-1", 3), finishLevel("w1-2", 3), finishLevel("w1-3", 3), finishLevel("w1-4", 3),
    store => store.arcade({ type: "skip-chest", round: store.save.arcade!.people[owner(store)].chest!.round }, expected(store)),
    store => store.arcade({ type: "outfit", game: "shell-song", outfit: "sunhat" }, expected(store)),
    store => store.addLearner("Wren"),
    finishLevel("w1-1", 2),
  ];
  let resolve!: () => void;
  const finished = new Promise<void>(r => { resolve = r; });
  await act(async () => { root = TestRenderer.create(<StoreProvider><Writer steps={steps} done={() => resolve()} /></StoreProvider>); });
  await act(async () => { await finished; await new Promise(r => setTimeout(r, 0)); });
  await act(async () => { root!.unmount(); });
  root = undefined;
  // Opened twice more, as a family device would, so its one-time migrations have settled and the save is at rest.
  for (let open = 0; open < 2; open++) {
    let settle!: () => void;
    const settled = new Promise<void>(r => { settle = r; });
    await act(async () => { root = TestRenderer.create(<StoreProvider><Writer steps={[]} done={() => settle()} /></StoreProvider>); });
    await act(async () => { await settled; await new Promise(r => setTimeout(r, 0)); });
    await act(async () => { root!.unmount(); });
    root = undefined;
  }
  return db.raw!;
}

describe("the Dress Mina closet", () => {
  const openCloset = async () => {
    await act(async () => { root!.root.findAll(n => textOf(n) === "Dress Mina" && typeof n.props.onPress === "function")[0].props.onPress(); });
    expect(textOf(root!.root)).toContain("Outfits open with your stars.");
  };
  const closetLabels = () => root!.root.findAll(n => typeof n.props.label === "string" && /, (choose outfit|wearing|opens at \d+ stars)$/.test(n.props.label) && typeof n.props.onPress === "function").map(n => n.props.label as string);

  for (const on of [[...ON], []]) {
    it(`shows Mina alone in all four outfits, with no Islander, no Kiko and no shelf picture (switch ${on.length ? "on" : "empty"})`, async () => {
      switchOn(...on);
      saveWith(starlightProgress(), true);
      await act(async () => { root = TestRenderer.create(screen(), { createNodeMock: arenaHost(() => arenaOf(viewport, { top: 0, bottom: 0, left: 0, right: 0 })) }); });
      await openCloset();
      const all = hosts(root!.root, "song-hero-alone");
      expect(all).toHaveLength(4);
      expect(all.flatMap(a => minas(a))).toEqual(outfitIds.map(id => `song-mina-art-${id}`));
      for (const a of all) {
        expect(count(a, "Islander")).toBe(0);
        expect(a.findAllByType(Image)).toHaveLength(0);
        noKiko(a, "closet");
      }
      // The closet's four medallions carry no outfit badge: the outfit is on Mina.
      const tiles = hosts(root!.root, "arcade-medallion-shell-song").filter(m => hosts(m, "song-hero-alone").length);
      expect(tiles).toHaveLength(4);
      for (const tile of tiles) expect(byPrefix(tile, "outfit-badge-")).toHaveLength(0);
      noKiko(root!.root, "closet sheet");
      // Choosing an outfit dresses Mina and leaves the child's Islander as it is.
      const before = JSON.parse(db.raw!);
      await act(async () => { root!.root.findAll(n => n.props.label === `${outfitNames.explorer}, choose outfit` && typeof n.props.onPress === "function")[0].props.onPress(); });
      await act(async () => { await new Promise(r => setTimeout(r, 0)); });
      const saved = JSON.parse(db.raw!);
      expect(saved.arcade.people.tester.games["shell-song"].outfit).toBe("explorer");
      expect(saved.learning).toEqual(before.learning);
      expect(saved.personalization).toEqual(before.personalization);
    });
  }

  it("shows a build-38 save's owned and worn Shell Song outfits as owned and worn, and changes nothing in it", async () => {
    const raw = await build38Save(), saved = JSON.parse(raw);
    const people = saved.learning.people.map((p: { id: string; name: string }) => p);
    const wren = people.find((p: { name: string }) => p.name === "Wren").id as string;
    const family = saved.arcade.people.family.games["shell-song"], second = saved.arcade.people[wren].games["shell-song"];
    // The save holds what the Store wrote: Family owns and wears the sun hat; Wren owns and wears only the island friend.
    expect([family.unlockedOutfits, family.outfit]).toEqual([["island", "sunhat"], "sunhat"]);
    expect([second.unlockedOutfits, second.outfit]).toEqual([["island"], "island"]);

    // Family's closet.
    db.raw = JSON.stringify({ ...saved, learning: selectLearner(saved.learning, "family") });
    const familyRaw = db.raw;
    await act(async () => { root = TestRenderer.create(screen(), { createNodeMock: arenaHost(() => arenaOf(viewport, { top: 0, bottom: 0, left: 0, right: 0 })) }); });
    await act(async () => { await new Promise(r => setTimeout(r, 0)); });
    await openCloset();
    expect(closetLabels()).toEqual([`${outfitNames.island}, choose outfit`, `${outfitNames.sunhat}, wearing`, `${outfitNames.explorer}, opens at ${outfitStars.explorer} stars`, `${outfitNames.starlight}, opens at ${outfitStars.starlight} stars`]);
    expect(hosts(root!.root, "song-hero-alone").flatMap(a => minas(a))).toEqual(outfitIds.map(id => `song-mina-art-${id}`));
    await act(async () => { root!.unmount(); });
    root = undefined;
    // Every learner's Shell Song progress, stickers and Islander are as the save holds them.
    const after = JSON.parse(db.raw!), held = JSON.parse(familyRaw);
    for (const id of Object.keys(held.arcade.people)) {
      expect(after.arcade.people[id].games["shell-song"], id).toEqual(held.arcade.people[id].games["shell-song"]);
      expect(after.arcade.people[id].stickers, id).toEqual(held.arcade.people[id].stickers);
    }
    expect(after.personalization).toEqual(held.personalization);

    // Wren's closet, from the same save.
    db.raw = raw;
    await act(async () => { root = TestRenderer.create(screen(), { createNodeMock: arenaHost(() => arenaOf(viewport, { top: 0, bottom: 0, left: 0, right: 0 })) }); });
    await act(async () => { await new Promise(r => setTimeout(r, 0)); });
    await openCloset();
    expect(closetLabels()).toEqual([`${outfitNames.island}, wearing`, `${outfitNames.sunhat}, opens at ${outfitStars.sunhat} stars`, `${outfitNames.explorer}, opens at ${outfitStars.explorer} stars`, `${outfitNames.starlight}, opens at ${outfitStars.starlight} stars`]);
    expect(JSON.parse(db.raw!).arcade.people[wren].games["shell-song"]).toEqual(second);
  });
});

describe("the shelf, Home icon and stickers", () => {
  it('keep today\'s illustrated picture, as do the "singing-shell" and "star-shell" stickers', async () => {
    for (const el of [<GameIcon key="shelf" id="shell-song" size={74} />, <GameIcon key="home" id="shell-song" size={52} bare />, <StickerArt key="singing-shell" id="singing-shell" size={84} />, <StickerArt key="star-shell" id="star-shell" size={84} />]) {
      await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}>{el}</IslanderLookContext.Provider>); });
      expect(root!.root.findByType(Image).props.source, String(el.key)).toBe(TODAY);
      expect(minas(root!.root)).toHaveLength(0);
      expect(count(root!.root, "Islander")).toBe(0);
      noKiko(root!.root, String(el.key));
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });
});
