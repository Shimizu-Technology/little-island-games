/**
 * BB1.16 (issue #284): Beach Ball's pictures and its closet. Where a world plays the 3D beach, the level card, map
 * and Pause sheet show the child's own Islander holding the paddle design they chose, and the result card and the
 * closet show the paddle by itself. No picture ever draws Bibi, Kiko or a second Islander. A world still switched off
 * keeps today's picture, and the shelf, the Home icon and the "sea-star" sticker always do.
 *
 * The shipped switch holds World 1 and Free Play. Each test empties it and fills it for itself: empty, World 1 with Free Play, and all eight entries.
 */
import React, { createContext } from "react";
import { Image, View } from "react-native";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArcadeArt, StickerArt } from "../src/arcade/Art";
import { arcadeShelfArt } from "../src/arcade/shelfArt";
import { OutfitCloset } from "../src/arcade/Collection";
import { LevelMap } from "../src/arcade/LevelMap";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadePlays } from "../src/arcade/plays";
import { closetTitle } from "../src/arcade/presentation";
import { arcadeGames } from "../src/arcade/registry";
import { emptyArcade, emptyArcadeLearner, emptyGameProgress, openedOutfits, openedWorlds, outfitIds, outfitStars, type GameProgress, type OutfitId } from "../src/arcade/progress";
import { beachLevels } from "../src/arcade/games/beach-ball/engine";
import { BEACH_3D } from "../src/arcade/games/beach-ball/play/choose";
import { IslanderWithPaddle, PaddleArt } from "../src/arcade/games/beach-ball/play/pictures";
import { PADDLE_DESIGNS } from "../src/arcade/games/beach-ball/three/paddleLook";
import { GameIcon } from "../src/components/GameIcon";
import { IslanderLookContext } from "../src/islander/lookContext";
import { defaultLook, type IslanderLook } from "../src/islander/look";
import { StoreProvider } from "../src/state/Store";
import { emptySave } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";
import { worldIds, type LevelId, type WorldId } from "../src/arcade/types";

const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const fonts = vi.hoisted(() => ({ loaded: false }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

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
// A release build: Free Play reads this before it draws, and then it is the 3D board itself.
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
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
// The app's own list of games and play entries are real; only the boards, lessons and moving scenery are stand-ins.
vi.mock("../src/arcade/games/beach-ball/play/Board", () => ({ BeachBoard3D: (props: Record<string, unknown>) => React.createElement("mock-beach-3d", props) }));
vi.mock("../src/arcade/games/beach-ball/play/PauseMeter", () => ({ BeachPauseMeter: () => null }));
vi.mock("../src/arcade/games/rail-parade/play/Board", () => ({ ParadeBoard: () => null }));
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
vi.mock("../src/arcade/action/Art", () => ({ Scene: () => null }));
vi.mock("../src/arcade/action/Teaching", () => ({ Demo: () => null, actionInstruction: () => "Today's goal" }));
vi.mock("../src/arcade/action/Playfield", () => ({ BeachBoard: (props: Record<string, unknown>) => React.createElement("mock-beach-2d", props), PalmBoard: () => null }));

type Mode = WorldId | "endless";
const ALL: readonly Mode[] = [...worldIds, "endless"];
const STATES: readonly (readonly [string, readonly Mode[]])[] = [["empty", []], ["World 1 and Free Play", ["w1", "endless"]], ["all eight entries", ALL]];
const served = BEACH_3D as Set<Mode>, shipped = [...served];
const switchOn = (modes: readonly Mode[]) => { served.clear(); for (const m of modes) served.add(m); };

const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const count = (n: ReactTestInstance, type: string) => n.findAll(x => String(x.type) === type).length;
const byPrefix = (n: ReactTestInstance, prefix: string) => n.findAll(x => typeof x.props.testID === "string" && x.props.testID.startsWith(prefix) && typeof x.type === "string");
const paddles = (n: ReactTestInstance) => byPrefix(n, "beach-paddle-art-").map(k => k.props.testID as string);
const beach = arcadeGames.find(g => g.id === "beach-ball")!;
const play = arcadePlays["beach-ball"];
const TODAY = "assets/art/arcade/beach-ball.webp";
/** A child's own Islander, not the default one, so a picture that ignores it shows. */
const childLook: IslanderLook = { ...defaultLook, skinTone: "cocoa", hairStyle: "afro-puffs", hairColor: "auburn", outfit: "overalls", hat: "flower-crown" };
/** Everything a picture draws, as text: each shape with its own props, in order. */
function drawing(n: ReactTestInstance | string): string {
  if (typeof n === "string") return n;
  const props = Object.entries(n.props).filter(([k, v]) => k !== "children" && typeof v !== "function").sort(([a], [b]) => a.localeCompare(b));
  return `<${typeof n.type === "string" ? n.type : "?"} ${JSON.stringify(props)}>${n.children.map(drawing).join("")}</>`;
}
let root: ReturnType<typeof TestRenderer.create> | undefined;
const unmount = async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
};
const draw = async (picture: React.ReactElement) => {
  await unmount();
  await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}>{picture}</IslanderLookContext.Provider>); });
  return root!.root;
};

/** A real saved Beach Ball record with 60 stars, so every paddle design is open, and the one given is chosen. */
function progress(outfit: OutfitId = "starlight"): GameProgress {
  const stars: Partial<Record<LevelId, 1 | 2 | 3>> = Object.fromEntries(beachLevels.filter(l => l.world !== "learn").slice(0, 20).map(l => [l.id, 3]));
  return { stars, openWorlds: openedWorlds(stars), best: 12, outfit, unlockedOutfits: openedOutfits(stars), coached: true };
}
function saveWith(p: GameProgress) {
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  const person = { ...emptyArcadeLearner(), games: { "beach-ball": p } };
  db.raw = JSON.stringify({ ...emptySave(), learning, arcade: { ...emptyArcade(), unlockAll: true, people: { tester: person } } });
}
const savedProgress = () => JSON.parse(db.raw!).arcade.people.tester.games["beach-ball"] as GameProgress;

/** No picture here may draw Crab Crossing's hero, which the shared medallion falls back to for a game with no picture of its own. */
function noKiko(n: ReactTestInstance, where: string) {
  for (const prefix of ["kiko-art-", "crossing-hero-"]) expect(byPrefix(n, prefix), `${where} ${prefix}`).toHaveLength(0);
}
/** The Islander holding the paddle: exactly one Islander, the child's own, with the one design and no old picture or badge. */
function holdsPaddle(n: ReactTestInstance, design: OutfitId, where: string) {
  expect(byPrefix(n, "beach-hero-pair"), where).toHaveLength(1);
  expect(byPrefix(n, "beach-hero-alone"), where).toHaveLength(0);
  const islanders = n.findAll(x => String(x.type) === "Islander");
  expect(islanders, where).toHaveLength(1);
  expect(islanders[0].props.look, where).toBe(childLook);
  expect(paddles(n), where).toEqual([`beach-paddle-art-${design}`]);
  expect(n.findAllByType(Image), where).toHaveLength(0);
  expect(byPrefix(n, "outfit-badge-"), where).toHaveLength(0);
  noKiko(n, where);
}
/** Today's picture: the illustrated beach ball, with no Islander and no paddle. */
function todaysPicture(n: ReactTestInstance, where: string) {
  expect(n.findByType(Image).props.source, where).toBe(TODAY);
  expect(paddles(n), where).toHaveLength(0);
  expect(byPrefix(n, "beach-hero-"), where).toHaveLength(0);
  expect(count(n, "Islander"), where).toBe(0);
  noKiko(n, where);
}

const pressTab = async (label: string) => {
  const tabs = root!.root.findByProps({ testID: "arcade-world-tabs" });
  await act(async () => { tabs.findAll(n => textOf(n) === label && typeof n.props.onPress === "function")[0].props.onPress(); });
};
const tabOf = (world: WorldId) => (world === "learn" ? "Discover" : `World ${world.slice(1)}`);
const pauseSheet = () => root!.root.findAll(n => n.props.testID === "sheet-over-game" && n.props.pointerEvents === "auto" && textOf(n).includes("Your game is paused"));

/** Opens a world's first level, or Free Play, on the real screen and gives back its level card. */
async function openCard(mode: Mode) {
  await unmount();
  await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={childLook}><StoreProvider><ArcadeGameScreen game={beach} /></StoreProvider></IslanderLookContext.Provider>); });
  if (mode === "endless") {
    const free = root!.root.findByProps({ testID: "arcade-free-play-card" });
    await act(async () => { free.findAll(n => textOf(n).includes("Play") && typeof n.props.onPress === "function").at(-1)!.props.onPress(); });
  } else {
    await pressTab(tabOf(mode));
    await act(async () => { root!.root.findByProps({ testID: `level-${mode}-1` }).props.onPress(); });
  }
  return root!.root.findByProps({ testID: "arcade-start-card" }).parent!;
}
/** Starts the round from its card and gives back its board: the 3D one or today's. */
async function startRound() {
  const dock = root!.root.findByProps({ testID: "arcade-start-dock" });
  await act(async () => { dock.findAll(n => typeof n.props.onPress === "function")[0].props.onPress(); });
  const lesson = root!.root.findAll(n => n.props.testID === "teach-play" && typeof n.props.onTouchEnd === "function");
  if (lesson.length) await act(async () => { lesson[0].props.onTouchEnd(); });
  // A 3D board's lazy parts arrive a few turns later, so the round is given the time it needs on a busy machine.
  const boards = () => root!.root.findAll(n => ["mock-beach-3d", "mock-beach-2d"].includes(String(n.type)));
  for (let turn = 0; turn < 400 && (turn === 0 || !boards().length); turn++) await act(async () => { await new Promise(r => setTimeout(r, turn ? 5 : 0)); });
  return boards()[0];
}

beforeEach(() => {
  served.clear();
  vi.stubGlobal("__DEV__", false);
  fonts.loaded = true;
  Object.assign(viewport, { width: 390, height: 844, fontScale: 1 });
  saveWith(progress());
});
afterEach(async () => {
  await unmount();
  vi.unstubAllGlobals();
});
// Every test here starts from an empty switch and turns on only the modes it names, and the shipped worlds go back once the file is done.
afterAll(() => { served.clear(); for (const m of shipped) served.add(m); });

// The app ships World 1 and Free Play on for the family checkpoint (BB1.19), as the set read when this file loaded shows.
it("ships with World 1 and Free Play on for the checkpoint", () => {
  expect(shipped).toEqual(["w1", "endless"]);
});

describe("the two pictures", () => {
  it("IslanderWithPaddle draws the child's own Islander with each design, and PaddleArt the design by itself", async () => {
    for (const design of outfitIds) for (const happy of [false, true]) {
      holdsPaddle(await draw(<IslanderWithPaddle design={design} size={96} happy={happy} />), design, design);
      const alone = await draw(<PaddleArt design={design} size={96} happy={happy} />);
      expect(byPrefix(alone, "beach-hero-alone")).toHaveLength(1);
      expect(count(alone, "Islander")).toBe(0);
      expect(paddles(alone)).toEqual([`beach-paddle-art-${design}`]);
    }
  });

  it("draws each design in its own 3D paddle's colours, and the four differently, in hex colours only", async () => {
    const drawn: string[] = [];
    for (const design of outfitIds) {
      const picture = drawing((await draw(<PaddleArt design={design} size={96} />)).findAll(x => String(x.type) === "Svg")[0]);
      const own = PADDLE_DESIGNS[design];
      for (const colour of [own.wood, own.woodDeep, own.grain, own.trim, own.trimDeep, own.accent]) expect(picture, `${design} ${colour}`).toContain(JSON.stringify(colour));
      for (const other of outfitIds.filter(o => o !== design)) expect(picture, `${design} has ${other}'s wood`).not.toContain(JSON.stringify(PADDLE_DESIGNS[other].wood));
      for (const [, colour] of picture.matchAll(/"(?:fill|stroke)","([^"]+)"/g)) expect(colour, design).toMatch(/^(#[0-9A-F]{6}|none)$/);
      drawn.push(picture);
    }
    expect(new Set(drawn).size).toBe(outfitIds.length);
  });

  it("are what the shared medallion draws for Beach Ball, and without a companion it keeps today's picture and badge", async () => {
    for (const outfit of outfitIds) {
      holdsPaddle(await draw(<ArcadeArt game="beach-ball" outfit={outfit} size={108} companion="pair" />), outfit, outfit);
      const alone = await draw(<ArcadeArt game="beach-ball" outfit={outfit} size={108} companion="alone" />);
      expect(paddles(alone)).toEqual([`beach-paddle-art-${outfit}`]);
      expect(count(alone, "Islander")).toBe(0);
      noKiko(alone, outfit);
      const today = await draw(<ArcadeArt game="beach-ball" outfit={outfit} size={108} />);
      todaysPicture(today, outfit);
      expect(byPrefix(today, "outfit-badge-")).toHaveLength(outfit === "island" ? 0 : 1);
    }
  });
});

describe.each(STATES)("with the switch holding %s", (_, modes) => {
  beforeEach(() => switchOn(modes));

  it("pictures the Islander for exactly the worlds it holds", () => {
    for (const mode of ALL) expect(play.heroWithIslander!(mode), mode).toBe(modes.includes(mode));
    expect(play.islanderAlone).toBeUndefined();
  });

  it("draws each world's picture on the map", async () => {
    const person = { ...emptyArcadeLearner(), games: { "beach-ball": progress("explorer") } };
    const map = await draw(<LevelMap game={beach} person={person} levels={play.levels} onLevel={() => {}} onOutfits={() => {}} onChest={() => {}} active={false} heroWithIslander={play.heroWithIslander} islanderAlone={play.islanderAlone} />);
    for (const world of worldIds) {
      await pressTab(tabOf(world));
      const banner = map.findByProps({ testID: "arcade-hero-banner" });
      if (modes.includes(world)) holdsPaddle(banner, "explorer", world);
      else todaysPicture(banner, world);
    }
    // The map's closet button speaks of paddles as soon as any world plays the 3D beach.
    expect(textOf(map).includes("Paddles")).toBe(modes.length > 0);
    expect(textOf(map).includes("Dress Bibi")).toBe(modes.length === 0);
  });

  it.each(["w1", "w2", "learn", "endless"] as const)("draws %s's level card, Pause sheet and result, and hands the round the saved design", async mode => {
    const on = modes.includes(mode);
    const card = await openCard(mode);
    if (on) holdsPaddle(card, "starlight", "card"); else todaysPicture(card, "card");

    const board = await startRound();
    expect(String(board.type)).toBe(on ? "mock-beach-3d" : "mock-beach-2d");
    expect(board.props.outfit).toBe("starlight");

    await act(async () => { root!.root.findAll(n => n.props.accessibilityLabel === "Pause" && typeof n.props.onPress === "function")[0].props.onPress(); });
    const [sheet] = pauseSheet();
    if (on) holdsPaddle(sheet, "starlight", "Pause"); else todaysPicture(sheet, "Pause");

    await act(async () => { (board.props.onResult as (r: object, helped: boolean) => void)({ cleared: true, stars: 3, score: 280, detail: "5 : 0 · best rally 7" }, false); });
    const result = root!.root.findByProps({ testID: "arcade-result-screen" });
    // The result already shows the child's Islander, so the paddle stands beside them and no second Islander is drawn.
    expect(count(result, "Companion")).toBe(1);
    expect(count(result, "Islander")).toBe(0);
    noKiko(result, "result");
    if (on) {
      expect(byPrefix(result, "beach-hero-alone")).toHaveLength(1);
      expect(paddles(result)).toEqual(["beach-paddle-art-starlight"]);
      expect(result.findAllByType(Image)).toHaveLength(0);
    } else todaysPicture(result, "result");
  });

  it("names the closet and pictures every unlock", async () => {
    const on = modes.length > 0;
    expect(closetTitle(beach)).toBe(on ? "Paddles" : "Dress Bibi");
    const person = { ...emptyArcadeLearner(), games: { "beach-ball": { ...emptyGameProgress(), outfit: "sunhat" as const, unlockedOutfits: ["island", "sunhat", "explorer"] as OutfitId[] } } };
    const chosen: OutfitId[] = [];
    const closet = await draw(<OutfitCloset game={beach} person={person} onSelect={id => chosen.push(id)} />);
    const text = textOf(closet);
    const buttons = closet.findAll(n => typeof n.props.label === "string" && typeof n.props.onPress === "function");
    expect(count(closet, "Islander")).toBe(0);
    noKiko(closet, "closet");
    if (on) {
      expect(text).toContain("Paddles open with your stars. Your Islander uses the one you choose.");
      expect(text).not.toMatch(/wear|outfit|Dress|Bibi/i);
      for (const word of ["Use it", "Using"]) expect(text).toContain(word);
      expect(buttons.map(b => b.props.label)).toEqual(["Island paddle, choose paddle", "Sun-hat paddle, using", "Explorer paddle, choose paddle", "Starlight paddle, opens at 60 stars"]);
      expect(paddles(closet)).toEqual(outfitIds.map(id => `beach-paddle-art-${id}`));
      expect(closet.findAllByType(Image)).toHaveLength(0);
      expect(byPrefix(closet, "outfit-badge-")).toHaveLength(0);
    } else {
      expect(text).toContain("Dress Bibi");
      expect(text).toContain("Wear it");
      expect(text).not.toMatch(/paddle/i);
      expect(paddles(closet)).toHaveLength(0);
      expect(closet.findAllByType(Image).map(i => i.props.source)).toEqual(outfitIds.map(() => TODAY));
    }
    // Choosing hands back the same saved ID either way.
    await act(async () => { buttons[2].props.onPress(); });
    expect(chosen).toEqual(["explorer"]);
  });

  it("keeps the shelf card, the Home icon and the sea-star sticker on today's picture", async () => {
    expect(arcadeShelfArt("beach-ball", 74)).toBeUndefined();
    for (const picture of [<GameIcon key="icon" id="beach-ball" size={74} />, <GameIcon key="bare" id="beach-ball" size={74} bare />, <StickerArt key="sticker" id="sea-star" size={84} />]) todaysPicture(await draw(picture), String(picture.key));
  });
});

describe("the saved unlocks", () => {
  it("are the four paddle designs, one to one, at today's star counts, under the spec's names", () => {
    expect(outfitIds.map(id => outfitStars[id])).toEqual([0, 12, 30, 60]);
    for (const id of outfitIds) expect(PADDLE_DESIGNS[id].id).toBe(id);
    expect(outfitIds.map(id => PADDLE_DESIGNS[id].name).join(" / ")).toBe("Island paddle / Sun-hat paddle / Explorer paddle / Starlight paddle");
  });

  it("open as the matching paddle whichever is chosen, and leave the Islander and the saved record as they were", async () => {
    switchOn(["w1", "endless"]);
    for (const design of outfitIds) {
      saveWith(progress(design));
      const before = savedProgress();
      holdsPaddle(await openCard("w1"), design, design);
      const board = await startRound();
      expect(board.props.outfit).toBe(design);
      expect(savedProgress()).toEqual(before);
    }
  });
});
