import React, { createContext } from "react";
import { Image, ScrollView, StyleSheet, Text, View } from "react-native";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { arenaHost, arenaOf } from "./helpers/arena";
import Svg from "react-native-svg";
import { ArcadeArt, StarDisplay, StickerArt, stickerNames, stickerThemes } from "../src/arcade/Art";
import { OutfitCloset, StickerBook } from "../src/arcade/Collection";
import { StarReveal } from "../src/arcade/Juice";
import { LevelMap } from "../src/arcade/LevelMap";
import { ArcadeGameScreen } from "../src/arcade/ArcadeScreen";
import { arcadeGames } from "../src/arcade/registry";
import { emptyArcadeLearner, emptyGameProgress, stickerIds } from "../src/arcade/progress";
import { cargoLevels } from "../src/arcade/games/canoe-cargo/play/choose";
import { StoreProvider } from "../src/state/Store";
import { emptySave } from "../src/state/validation";
import { addLearner, selectLearner } from "../src/learn/learners";
import { theme } from "../src/ui/theme";

const viewport = vi.hoisted(() => ({ width: 390, height: 844, fontScale: 1 }));
const fonts = vi.hoisted(() => ({ loaded: false }));
const db = vi.hoisted(() => ({ raw: null as string | null }));

// The arcade screen reads Reduce Motion and the screen reader for its result card's entrance.
vi.mock("../src/components/screenReader", () => ({ useScreenReader: () => false, announce() {} }));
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
    BackHandler: { addEventListener: () => ({ remove: () => {} }) }, Keyboard: { dismiss: () => {} },
    KeyboardAvoidingView: "KeyboardAvoidingView",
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
vi.mock("../src/arcade/plays", async () => {
  const { cargoLevel, cargoLevels: levels } = await import("../src/arcade/games/canoe-cargo/play/choose");
  return {
    arcadePlays: {
      "canoe-cargo": {
        level: cargoLevel,
        levels,
        speech: () => "",
        goal: () => "Pack full rows. Send the cargo sailing.",
        clearedTitle: "Cargo away, captain!",
        learningSkill: () => null,
        Board: (props: Record<string, unknown>) => React.createElement("mock-board", props),
        Scene: () => null,
      },
    },
  };
});

const flat = (style: unknown) => StyleSheet.flatten(style as never) as Record<string, unknown> | undefined;
const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
let root: ReturnType<typeof TestRenderer.create> | undefined;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("__DEV__", false);
  fonts.loaded = false;
  Object.assign(viewport, { width: 390, height: 844, fontScale: 1 });
  db.raw = JSON.stringify({ ...emptySave(), learning: selectLearner(addLearner(undefined, "Kalani", "kalani"), "kalani") });
});
afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  vi.unstubAllGlobals();
});

describe("Wave 1A Clean 4.0 Arcade shell overhaul", () => {
  it("renders illustrated WebP medallions (Lagoon Run: the child's Islander) and preserves outfit badges", async () => {
    for (const game of arcadeGames) {
      await act(async () => { root = TestRenderer.create(<ArcadeArt game={game.id} size={96} outfit="sunhat" />); });
      // Lagoon Run's runner is the child's own Islander, so its medallion draws them instead of stock art.
      if (game.id === "lagoon-run") expect(root!.root.findByProps({ testID: "lagoon-medallion-islander" })).toBeDefined();
      else expect(root!.root.findByType(Image).props.source).toBe(`assets/art/arcade/${game.id}.webp`);
      expect(root!.root.findByProps({ testID: "outfit-badge-sunhat" })).toBeDefined();
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });

  it("uses glossy golden stars and warm cream unearned stars (never flat muddy grey)", async () => {
    await act(async () => {
      root = TestRenderer.create(
        <>
          <StarDisplay stars={2} size={20} />
          <StarReveal stars={1} onTone={() => {}} active={false} />
        </>,
      );
    });
    // On its own, with no words beside it, a star row speaks.
    const spoken = root!.root.findByType(StarDisplay).findByType(Svg).props;
    expect([spoken.accessible, spoken.accessibilityLabel, spoken["aria-hidden"]]).toEqual([true, "2 of 3 stars", undefined]);
    const serialized = JSON.stringify(root!.toJSON());
    expect(serialized).toContain("#FFCE45");
    expect(serialized).toContain("#F5B425");
    expect(serialized).toContain("#E8DCC8");
    expect(serialized).not.toContain("#779AA0");
    expect(serialized).not.toContain("#E8E9E2");
  });

  it("renders LevelMap, StartCard, and ResultScreen on a sunlit #FFF6E5 canvas with zero dark #24536A boxes", async () => {
    fonts.loaded = true;
    const canoe = arcadeGames.find(g => g.id === "canoe-cargo")!;
    await act(async () => {
      root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={canoe} /></StoreProvider>, { createNodeMock: arenaHost(() => arenaOf(viewport, { top: 0, bottom: 0, left: 0, right: 0 })) });
    });

    // LevelMap checks
    const header = root!.root.findByProps({ testID: "arcade-header" });
    expect(flat(header.props.style)?.backgroundColor).toBe("#FFF6E5");
    const worldTabs = root!.root.findByProps({ testID: "arcade-world-tabs" });
    expect(worldTabs.type).toBe(ScrollView);
    expect(worldTabs.props.horizontal).toBe(true);
    const heroBanner = root!.root.findByProps({ testID: "arcade-hero-banner" });
    expect(heroBanner.findByType(Image).props.source).toBe("assets/art/arcade/canoe-cargo.webp");
    expect(JSON.stringify(root!.toJSON())).not.toContain("#24536A");
    expect(JSON.stringify(root!.toJSON())).not.toContain("#1E4D60");
    // A level's button says its stars, so a screen reader must not stop on the picture of them as well.
    expect(root!.root.findByProps({ testID: "level-w1-1" }).props.accessibilityLabel).toMatch(/, 0 stars/);
    const starRows = root!.root.findAllByType(StarDisplay);
    expect(starRows).toHaveLength(8);
    expect(starRows.every(row => row.findByType(Svg).props['aria-hidden'])).toBe(true);
    for (const row of starRows) expect(row.findAll(n => n.props.accessible === true || !!n.props.accessibilityLabel)).toEqual([]);

    // Open W1-1 Start Card
    await act(async () => {
      root!.root.findByProps({ testID: "level-w1-1" }).props.onPress();
    });
    const startCard = root!.root.findByProps({ testID: "arcade-start-card" });
    expect(flat(startCard.props.style)?.backgroundColor).toBe("#FFFDF8");
    const startDock = root!.root.findByProps({ testID: "arcade-start-dock" });
    const startBtn = startDock.findAll(n => textOf(n) === "Show me & play")[0];
    expect(startBtn).toBeDefined();
    expect(JSON.stringify(root!.toJSON())).not.toContain("#24536A");

    // Start round via Teach -> Board -> Result Screen
    await act(async () => {
      startDock.findAll(n => typeof n.props.onPress === "function")[0].props.onPress();
    });
    await act(async () => {
      root!.root.findByProps({ testID: "teach-play" }).props.onTouchEnd();
    });
    const board = root!.root.findAll(n => String(n.type) === "mock-board")[0];
    await act(async () => {
      board.props.onResult({ cleared: true, stars: 3, score: 420, detail: "5 canoes sailed · 17 loads packed" });
    });

    const resultCard = root!.root.findByProps({ testID: "arcade-result-card" });
    expect(flat(resultCard.props.style)?.backgroundColor).toBe("#FFFDF8");
    const resultJson = JSON.stringify(root!.toJSON());
    expect(resultJson).toContain("assets/art/arcade/canoe-cargo.webp");
    expect(resultJson).toContain("5 canoes sailed · 17 loads packed");
    expect(resultJson).not.toContain("#24536A");
    expect(resultJson).not.toContain("#1E4D60");

    // Nunito ExtraBold applied without synthetic bold
    const heading = resultCard.find(n => n.type === Text && n.props.accessibilityRole === "header");
    expect(flat(heading.props.style)?.fontFamily).toBe(theme.fontFamily["800"]);
    expect(flat(heading.props.style)?.fontWeight).toBe("normal");
  });

  it("renders OutfitCloset and StickerBook with warm storybook cards, illustrated WebP medallions, and Nunito headings", async () => {
    fonts.loaded = true;
    const canoe = arcadeGames.find(g => g.id === "canoe-cargo")!;
    const person = emptyArcadeLearner();
    person.stickers = ["moon-canoe", "reef-fish", "singing-shell"];
    person.games["canoe-cargo"] = { ...emptyGameProgress(), unlockedOutfits: ["island", "sunhat"], outfit: "sunhat" };
    await act(async () => {
      root = TestRenderer.create(
        <View>
          <View testID="closet-wrap"><OutfitCloset game={canoe} person={person} onSelect={() => {}} /></View>
          <View testID="book-wrap"><StickerBook person={person} /></View>
        </View>,
      );
    });
    // Canoe Cargo's closet draws Poko himself in each outfit (tests/arcade-closet-words.test.tsx), not the canoe picture.
    const closetWrap = root!.root.findByProps({ testID: "closet-wrap" });
    const pokos = closetWrap.findAll(n => typeof n.type === "string" && String(n.props.testID ?? "").startsWith("cargo-poko-art-"));
    expect(pokos.map(n => n.props.testID)).toEqual(["island", "sunhat", "explorer", "starlight"].map(id => `cargo-poko-art-${id}`));
    expect(closetWrap.findAllByType(Image)).toHaveLength(0);

    const bookWrap = root!.root.findByProps({ testID: "book-wrap" });
    const bookImages = bookWrap.findAllByType(Image);
    expect(bookImages).toHaveLength(stickerIds.length);
    expect(bookImages.every(img => typeof img.props.source === "string" && /^assets\/art\/arcade\/[a-z-]+\.webp$/.test(img.props.source))).toBe(true);

    // Every sticker keeps its own illustrated medallion, distinct theme border/charm, and earned/unearned label
    const charms = new Set<string>();
    for (const id of stickerIds) {
      const stickerNode = bookWrap.findByProps({ testID: `sticker-art-${id}` });
      expect(stickerNode.findByType(Image).props.source).toBe(`assets/art/arcade/${stickerThemes[id].game}.webp`);
      expect(flat(stickerNode.props.style)?.borderColor).toBe(stickerThemes[id].ring);
      expect(bookWrap.findByProps({ testID: `sticker-charm-${id}` })).toBeDefined();
      charms.add(stickerThemes[id].charm);
      const found = person.stickers.includes(id);
      expect(bookWrap.findByProps({ accessibilityLabel: `${stickerNames[id]}, ${found ? "collected" : "waiting in a chest"}` })).toBeDefined();
    }
    expect(charms.size).toBe(stickerIds.length);
    // Zero legacy flat SVG mascot viewBoxes (ReefFish/Shell 160×160 or flat 100×100 stickers) remain inside StickerBook
    const bookSvgs = bookWrap.findAll(n => String(n.type) === "Svg");
    expect(bookSvgs.every(svg => svg.props.viewBox === "0 0 28 28")).toBe(true);

    const dressHeading = root!.root.find(n => n.type === Text && textOf(n) === "Dress Poko");
    expect(flat(dressHeading.props.style)?.fontFamily).toBe(theme.fontFamily["800"]);
    expect(flat(dressHeading.props.style)?.fontWeight).toBe("normal");
  });

  it("renders StickerArt standalone with illustrated WebP art and zero legacy flat SVG mascots", async () => {
    for (const id of stickerIds) {
      await act(async () => { root = TestRenderer.create(<StickerArt id={id} size={84} />); });
      const img = root!.root.findByType(Image);
      expect(img.props.source).toBe(`assets/art/arcade/${stickerThemes[id].game}.webp`);
      const svgs = root!.root.findAll(n => String(n.type) === "Svg");
      expect(svgs).toHaveLength(1);
      expect(svgs[0].props.viewBox).toBe("0 0 28 28");
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });

  it("emphasizes Try again / Play again with coral primary fill and espresso ink when Next level is absent", async () => {
    fonts.loaded = true;
    const canoe = arcadeGames.find(g => g.id === "canoe-cargo")!;
    await act(async () => {
      root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={canoe} /></StoreProvider>, { createNodeMock: arenaHost(() => arenaOf(viewport, { top: 0, bottom: 0, left: 0, right: 0 })) });
    });
    await act(async () => { root!.root.findByProps({ testID: "level-w1-1" }).props.onPress(); });
    const startDock = root!.root.findByProps({ testID: "arcade-start-dock" });
    await act(async () => { startDock.findAll(n => typeof n.props.onPress === "function")[0].props.onPress(); });
    await act(async () => { root!.root.findByProps({ testID: "teach-play" }).props.onTouchEnd(); });

    // Lost round ("So close!") -> Try again is the primary coral CTA with espresso ink
    const board = root!.root.findAll(n => String(n.type) === "mock-board")[0];
    await act(async () => {
      board.props.onResult({ cleared: false, stars: 0, score: 60, detail: "Board filled up." });
    });
    const resultScreen = root!.root.findByProps({ testID: "arcade-result-screen" });
    const tryAgainBtn = resultScreen.find(n => String(n.type) === "Pressable" && n.props.accessibilityRole === "button" && textOf(n) === "Try again");
    expect(flat(tryAgainBtn.props.style)?.backgroundColor).toBe(theme.colors.coral);
    const tryAgainText = tryAgainBtn.findByType(Text);
    expect(flat(tryAgainText.props.style)?.color).toBe(theme.colors.frame);
    const mapBtn = resultScreen.find(n => String(n.type) === "Pressable" && n.props.accessibilityRole === "button" && textOf(n) === "Map");
    expect(flat(mapBtn.props.style)?.backgroundColor).toBe("#FFFDF8");

    // Stopped result -> Play again is also the primary coral CTA with espresso ink
    await act(async () => { tryAgainBtn.props.onPress(); });
    const board2 = root!.root.findAll(n => String(n.type) === "mock-board")[0];
    await act(async () => {
      board2.props.onResult({ cleared: false, outcome: "stopped", stars: 0, score: 80, detail: "Stopped early." });
    });
    const resultScreen2 = root!.root.findByProps({ testID: "arcade-result-screen" });
    const playAgainPrimary = resultScreen2.find(n => String(n.type) === "Pressable" && n.props.accessibilityRole === "button" && textOf(n) === "Play again");
    expect(flat(playAgainPrimary.props.style)?.backgroundColor).toBe(theme.colors.coral);
    expect(flat(playAgainPrimary.findByType(Text).props.style)?.color).toBe(theme.colors.frame);
  });

  it("titles a lost round “So close!” with Try again, and a stopped round “A lovely place to stop”", async () => {
    fonts.loaded = true;
    const canoe = arcadeGames.find(g => g.id === "canoe-cargo")!;
    await act(async () => {
      root = TestRenderer.create(<StoreProvider><ArcadeGameScreen game={canoe} /></StoreProvider>, { createNodeMock: arenaHost(() => arenaOf(viewport, { top: 0, bottom: 0, left: 0, right: 0 })) });
    });
    await act(async () => { root!.root.findByProps({ testID: "level-w1-1" }).props.onPress(); });
    const startDock = root!.root.findByProps({ testID: "arcade-start-dock" });
    await act(async () => { startDock.findAll(n => typeof n.props.onPress === "function")[0].props.onPress(); });
    await act(async () => { root!.root.findByProps({ testID: "teach-play" }).props.onTouchEnd(); });
    const title = () => textOf(root!.root.findByProps({ testID: "arcade-result-card" }).findAll(n => n.type === Text)[0]);
    const buttons = () => root!.root.findByProps({ testID: "arcade-result-screen" })
      .findAll(n => String(n.type) === "Pressable" && n.props.accessibilityRole === "button").map(textOf);

    await act(async () => {
      root!.root.findAll(n => String(n.type) === "mock-board")[0].props.onResult({ cleared: false, outcome: "game-over", stars: 0, score: 60, detail: "Board filled up." });
    });
    expect(title()).toBe("So close!");
    expect(buttons()).toContain("Try again");
    expect(JSON.stringify(root!.toJSON())).not.toContain("Game over");

    const tryAgain = root!.root.findByProps({ testID: "arcade-result-screen" })
      .find(n => String(n.type) === "Pressable" && n.props.accessibilityRole === "button" && textOf(n) === "Try again");
    await act(async () => { tryAgain.props.onPress(); });
    await act(async () => {
      root!.root.findAll(n => String(n.type) === "mock-board")[0].props.onResult({ cleared: false, outcome: "stopped", stars: 0, score: 80, detail: "Stopped early." });
    });
    expect(title()).toBe("A lovely place to stop");
  });

  it("renders LevelMap compactly at 320×568 with a single coral Play · W1-1 primary CTA", async () => {
    Object.assign(viewport, { width: 320, height: 568 });
    const canoe = arcadeGames.find(g => g.id === "canoe-cargo")!;
    await act(async () => {
      root = TestRenderer.create(
        <LevelMap
          game={canoe}
          person={emptyArcadeLearner()}
          levels={cargoLevels}
          onLevel={() => {}}
          onOutfits={() => {}}
          onChest={() => {}}
          active={false}
        />,
      );
    });
    const heroBanner = root!.root.findByProps({ testID: "arcade-hero-banner" });
    expect(heroBanner.findAll(n => n.type === Text && textOf(n) === "Play · W1-1")).toHaveLength(1);
    const plaque = root!.root.findByProps({ testID: "world-header-plaque" });
    expect(flat(plaque.props.style)?.backgroundColor).toBe("rgba(255, 253, 248, 0.94)");
  });
});
