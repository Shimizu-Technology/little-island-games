/**
 * Kiko in the pictures (p1.09, issue #174): where the child's Islander plays Crab Crossing with Kiko
 * (the six worlds and Endless), the level card, map, pause and result show the Islander with Kiko
 * beside them, and never a second Islander. Kiko stays away from Number Lagoon's counting levels, so
 * there the pictures show the Islander alone, as the child then plays. The closet is still
 * "Dress Kiko", with Kiko wearing each outfit under today's names and star counts.
 */
import React, { createContext } from "react";
import { Image, View } from "react-native";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArcadeArt } from "../src/arcade/Art";
import { OutfitCloset } from "../src/arcade/Collection";
import { LevelMap } from "../src/arcade/LevelMap";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadePlays } from "../src/arcade/plays";
import { arcadeGames } from "../src/arcade/registry";
import { emptyArcade, emptyArcadeLearner, emptyGameProgress, outfitIds, outfitNames, outfitStars } from "../src/arcade/progress";
import { crabLevels } from "../src/arcade/games/crab-crossing/engine";
import { CROSSING_3D } from "../src/arcade/games/crab-crossing/play/choose";
import { StoreProvider } from "../src/state/Store";
import { emptySave } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";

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
// The app's own list of games, so its own answer to which worlds show the Islander; only the boards
// and the moving scenery are stand-ins.
vi.mock("../src/arcade/games/crab-crossing/play/Board", () => ({ CrossingBoard: (props: Record<string, unknown>) => React.createElement("mock-board", props) }));
vi.mock("../src/arcade/games/crab-crossing/play/PauseMeter", () => ({ CrossingPauseMeter: () => null }));
vi.mock("../src/arcade/games/rail-parade/play/Board", () => ({ ParadeBoard: () => null }));
vi.mock("../src/arcade/games/rail-parade/play/PauseMeter", () => ({ RailPauseMeter: () => null }));
vi.mock("../src/arcade/games/crab-crossing/View", () => ({ CrabBoard: () => null }));
vi.mock("../src/arcade/games/reef-builder/View", () => ({ ReefBoard: () => null }));
vi.mock("../src/arcade/games/shell-song/View", () => ({ SongBoard: () => null }));
vi.mock("../src/arcade/games/canoe-cargo/Art", () => ({ CargoScene: () => null }));
vi.mock("../src/arcade/games/canoe-cargo/View", () => ({ CargoBoard: () => null }));
vi.mock("../src/arcade/games/scrolling/Art", () => ({ Scenery: () => null }));
vi.mock("../src/arcade/games/scrolling/Teaching", () => ({ Rehearsal: () => null }));
vi.mock("../src/arcade/games/scrolling/Board", () => ({ ScrollBoard: () => null }));
vi.mock("../src/arcade/games/rail-parade/View", () => ({ RailBoard: () => null }));
vi.mock("../src/arcade/games/grid/Art", () => ({ GridBackdrop: () => null }));
vi.mock("../src/arcade/games/grid/Teaching", () => ({ GridTeaching: () => null }));
vi.mock("../src/arcade/action/Art", () => ({ Scene: () => null }));
vi.mock("../src/arcade/action/Teaching", () => ({ Demo: () => null, actionInstruction: () => "" }));
vi.mock("../src/arcade/action/Playfield", () => ({ BeachBoard: () => null, PalmBoard: () => null }));

const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
const count = (n: ReactTestInstance, type: string) => n.findAll(x => x.type === type).length;
const kikos = (n: ReactTestInstance) => n.findAll(x => typeof x.props.testID === "string" && x.props.testID.startsWith("kiko-art-"));
const crab = arcadeGames.find(g => g.id === "crab-crossing")!;
let root: ReturnType<typeof TestRenderer.create> | undefined;

beforeEach(() => {
  vi.stubGlobal("__DEV__", false);
  fonts.loaded = true;
  Object.assign(viewport, { width: 390, height: 844, fontScale: 1 });
  const learning = selectLearner(addLearner(undefined, "Tester", "tester"), "tester");
  db.raw = JSON.stringify({ ...emptySave(), learning });
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.unstubAllGlobals();
});

describe("Kiko beside the Islander in Crab Crossing's pictures", () => {
  it("draws the Islander with Kiko for a pair, Kiko alone beside a standing Islander, the Islander alone, and the crab picture otherwise", async () => {
    for (const outfit of outfitIds) {
      await act(async () => { root = TestRenderer.create(<ArcadeArt game="crab-crossing" outfit={outfit} size={108} companion="pair" />); });
      expect(root!.root.findByProps({ testID: "crossing-hero-pair" })).toBeDefined();
      expect(count(root!.root, "Islander")).toBe(1);
      expect(kikos(root!.root).map(k => k.props.testID)).toEqual([`kiko-art-${outfit}`]);
      // Kiko wears the outfit himself, so no badge.
      expect(root!.root.findAll(x => x.props.testID === `outfit-badge-${outfit}`)).toHaveLength(0);
      expect(root!.root.findAllByType(Image)).toHaveLength(0);
      await act(async () => { root!.update(<ArcadeArt game="crab-crossing" outfit={outfit} size={108} companion="alone" />); });
      expect(count(root!.root, "Islander")).toBe(0);
      expect(kikos(root!.root)).toHaveLength(1);
      await act(async () => { root!.update(<ArcadeArt game="crab-crossing" outfit={outfit} size={108} companion="islander" />); });
      expect(root!.root.findByProps({ testID: "crossing-hero-islander" })).toBeDefined();
      expect(count(root!.root, "Islander")).toBe(1);
      expect(kikos(root!.root)).toHaveLength(0);
      expect(root!.root.findAllByType(Image)).toHaveLength(0);
      await act(async () => { root!.update(<ArcadeArt game="crab-crossing" outfit={outfit} size={108} />); });
      expect(kikos(root!.root)).toHaveLength(0);
      expect(root!.root.findByType(Image).props.source).toBe("assets/art/arcade/crab-crossing.webp");
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });

  it("on the map: the six worlds show the Islander with Kiko, Number Lagoon the Islander alone", async () => {
    const person = emptyArcadeLearner();
    person.games["crab-crossing"] = { ...emptyGameProgress(), outfit: "island" };
    await act(async () => {
      root = TestRenderer.create(
        <LevelMap game={crab} person={person} levels={crabLevels} onLevel={() => {}} onOutfits={() => {}} onChest={() => {}} active={false}
          heroWithIslander={arcadePlays["crab-crossing"].heroWithIslander} islanderAlone={arcadePlays["crab-crossing"].islanderAlone} />,
      );
    });
    let banner = root!.root.findByProps({ testID: "arcade-hero-banner" });
    expect(banner.findByProps({ testID: "crossing-hero-pair" })).toBeDefined();
    expect(count(banner, "Islander")).toBe(1);
    expect(kikos(banner)).toHaveLength(1);
    const tabs = root!.root.findByProps({ testID: "arcade-world-tabs" });
    await act(async () => { tabs.findAll(n => textOf(n) === "World 6" && typeof n.props.onPress === "function")[0].props.onPress(); });
    expect(kikos(root!.root.findByProps({ testID: "arcade-hero-banner" }))).toHaveLength(1);
    await act(async () => { tabs.findAll(n => textOf(n) === "Discover" && typeof n.props.onPress === "function")[0].props.onPress(); });
    banner = root!.root.findByProps({ testID: "arcade-hero-banner" });
    expect(banner.findByProps({ testID: "crossing-hero-islander" })).toBeDefined();
    expect(count(banner, "Islander")).toBe(1);
    expect(kikos(banner)).toHaveLength(0);
    expect(banner.findAllByType(Image)).toHaveLength(0);
  });

  it("on the level card and pause: the Islander with Kiko; on the result: Kiko beside the Islander already there, never a second one", async () => {
    await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={crab} /></StoreProvider>); });
    const banner = root!.root.findByProps({ testID: "arcade-hero-banner" });
    expect(count(banner, "Islander")).toBe(1);

    await act(async () => { root!.root.findByProps({ testID: "level-w1-1" }).props.onPress(); });
    const card = root!.root.findByProps({ testID: "arcade-start-card" }).parent!;
    expect(card.findByProps({ testID: "crossing-hero-pair" })).toBeDefined();
    expect(count(card, "Islander")).toBe(1);
    expect(kikos(card)).toHaveLength(1);

    const dock = root!.root.findByProps({ testID: "arcade-start-dock" });
    await act(async () => { dock.findAll(n => typeof n.props.onPress === "function")[0].props.onPress(); });
    await act(async () => { root!.root.findByProps({ testID: "teach-play" }).props.onTouchEnd(); });
    const board = root!.root.findAll(n => String(n.type) === "mock-board")[0];
    expect(board.props.outfit).toBe("island");

    const pauseSheet = () => root!.root.findAll(n => n.props.testID === "sheet-over-game" && n.props.pointerEvents === "auto" && textOf(n).includes("Your game is paused"));
    expect(pauseSheet()).toHaveLength(0);
    await act(async () => { root!.root.findAll(n => n.props.accessibilityLabel === "Pause" && typeof n.props.onPress === "function")[0].props.onPress(); });
    const [sheet] = pauseSheet();
    expect(sheet.findByProps({ testID: "crossing-hero-pair" })).toBeDefined();
    expect(count(sheet, "Islander")).toBe(1);
    expect(kikos(sheet)).toHaveLength(1);
    await act(async () => { board.props.onResult({ cleared: true, stars: 3, score: 400, detail: "Row 40" }); });

    const result = root!.root.findByProps({ testID: "arcade-result-screen" });
    expect(count(result, "Companion")).toBe(1);
    expect(count(result, "Islander")).toBe(0);
    expect(kikos(result)).toHaveLength(1);
    expect(result.findAllByType(Image)).toHaveLength(0);
  });

  it("on Number Lagoon's card, pause and result: the Islander alone, as in play, with no Kiko and no crab", async () => {
    // Nothing is left on the old board: every world plays the 3D crossing, so no card falls back to the crab.
    expect(crab.worlds.every(w => CROSSING_3D.has(w.id))).toBe(true);
    const play = arcadePlays["crab-crossing"];
    for (const w of crab.worlds) expect(!!play.heroWithIslander?.(w.id) !== !!play.islanderAlone?.(w.id), w.id).toBe(true);
    db.raw = JSON.stringify({ ...JSON.parse(db.raw!), arcade: { ...emptyArcade(), unlockAll: true } });
    await act(async () => { root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={crab} /></StoreProvider>); });
    const tabs = root!.root.findByProps({ testID: "arcade-world-tabs" });
    await act(async () => { tabs.findAll(n => textOf(n) === "Discover" && typeof n.props.onPress === "function")[0].props.onPress(); });
    await act(async () => { root!.root.findByProps({ testID: "level-learn-1" }).props.onPress(); });
    const card = root!.root.findByProps({ testID: "arcade-start-card" }).parent!;
    expect(card.findByProps({ testID: "crossing-hero-islander" })).toBeDefined();
    expect(count(card, "Islander")).toBe(1);
    expect(kikos(card)).toHaveLength(0);
    expect(card.findAllByType(Image)).toHaveLength(0);

    const dock = root!.root.findByProps({ testID: "arcade-start-dock" });
    await act(async () => { dock.findAll(n => typeof n.props.onPress === "function")[0].props.onPress(); });
    await act(async () => { root!.root.findByProps({ testID: "teach-play" }).props.onTouchEnd(); });
    const board = root!.root.findAll(n => String(n.type) === "mock-board")[0];
    // The 3D crossing plays it, as a counting level, where Kiko stays away (play/companion.ts).
    expect(board.props.level.counting).toBe(true);

    await act(async () => { root!.root.findAll(n => n.props.accessibilityLabel === "Pause" && typeof n.props.onPress === "function")[0].props.onPress(); });
    const [sheet] = root!.root.findAll(n => n.props.testID === "sheet-over-game" && n.props.pointerEvents === "auto" && textOf(n).includes("Your game is paused"));
    expect(sheet.findByProps({ testID: "crossing-hero-islander" })).toBeDefined();
    expect(count(sheet, "Islander")).toBe(1);
    expect(kikos(sheet)).toHaveLength(0);
    await act(async () => { board.props.onResult({ cleared: true, stars: 3, score: 100, detail: "Pattern done" }); });

    // The result already shows the child's Islander; nothing stands beside them.
    const result = root!.root.findByProps({ testID: "arcade-result-screen" });
    expect(count(result, "Companion")).toBe(1);
    expect(count(result, "Islander")).toBe(0);
    expect(kikos(result)).toHaveLength(0);
    expect(result.findAllByType(Image)).toHaveLength(0);
  });
});

describe("Dress Kiko", () => {
  it("shows Kiko wearing each outfit, with today's names and star counts", async () => {
    const person = emptyArcadeLearner();
    person.games["crab-crossing"] = { ...emptyGameProgress(), unlockedOutfits: ["island", "sunhat"], outfit: "sunhat" };
    await act(async () => { root = TestRenderer.create(<View><OutfitCloset game={crab} person={person} onSelect={() => {}} /></View>); });
    expect(textOf(root!.root)).toContain("Dress Kiko");
    expect(kikos(root!.root).map(k => k.props.testID)).toEqual(outfitIds.map(id => `kiko-art-${id}`));
    expect(count(root!.root, "Islander")).toBe(0);
    for (const id of outfitIds) {
      expect(textOf(root!.root)).toContain(outfitNames[id]);
      if (id === "explorer" || id === "starlight") expect(root!.root.findAll(n => n.props.accessibilityLabel === `${outfitNames[id]}, opens at ${outfitStars[id]} stars`).length).toBeGreaterThan(0);
    }
    expect(root!.root.findAll(n => n.props.accessibilityLabel === "Sun hat, wearing").length).toBeGreaterThan(0);
  });
});
