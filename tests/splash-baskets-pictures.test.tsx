/**
 * splash p1.16 (issue #484): Fruit Splash's still pictures of the chosen basket, and the Baskets closet's cards.
 *
 * - The pictures are proved in the game folder, rendered directly: `SplashCompanionArt`, pair and alone, for each of the
 *   four baskets, happy on and off. The pair is the child's own Islander, in their own look, holding the chosen basket,
 *   with Flip leaping from the waves; alone, it is the basket on the sand with Flip in the waves. Only the basket changes.
 * - While the game is switched off, the arcade medallion draws nothing of Fruit Splash's own: asked for the pair or
 *   alone picture, it still draws the reef fish (the medallion's entry stays dormant until the game is turned on).
 * - The shelf and Home icon's own picture is the Islander with the basket (splash p1.18), drawn only once the game is
 *   switched on: GameIcon asks `hasArcadeArt` first, and it stays false while the game is off.
 * - The closet's tap never moves the chosen card (UI-07): every card keeps its place, order and width.
 */
import React from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ArcadeArt } from "../src/arcade/Art";
import { OutfitCloset } from "../src/arcade/Collection";
import { arcadeShelfArt } from "../src/arcade/shelfArt";
import { emptyArcadeLearner, emptyGameProgress, openedWorlds, outfitIds, type GameProgress, type OutfitId } from "../src/arcade/progress";
import { playableArcade, type ArcadeGame } from "../src/arcade/types";
import { allArcadeGames } from "../src/arcade/registry";
import { closetCopy } from "../src/arcade/presentation";
import { PICTURE_FLIP, SplashCompanionArt, SplashShelfArt } from "../src/arcade/games/fruit-splash/play/pictures";
import { hasArcadeArt } from "../src/art/illustrated";
import { BASKET_DESIGNS } from "../src/arcade/games/fruit-splash/three/basketLook";
import { IslanderLookContext } from "../src/islander/lookContext";
import { defaultLook, type IslanderLook } from "../src/islander/look";

vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => true }));
vi.mock("react-native", () => ({
  View: "View", Image: "Image", Text: "Text", Pressable: "Pressable", ScrollView: "ScrollView",
  StyleSheet: { create: (s: object) => s, absoluteFill: {}, flatten: (s: unknown) => (Array.isArray(s) ? Object.assign({}, ...s.flat(9).filter(Boolean)) : s) },
  Platform: { OS: "ios", select: (o: Record<string, unknown>) => o.ios },
  useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
  AppState: { addEventListener: () => ({ remove() {} }) },
  AccessibilityInfo: { addEventListener: () => ({ remove() {} }), isReduceMotionEnabled: async () => true, sendAccessibilityEvent: () => {} },
  Animated: {
    createAnimatedComponent: (c: unknown) => c, View: "AnimatedView",
    Value: class { constructor(public value: number) {} setValue(v: number) { this.value = v; } },
    timing: () => ({ start: (cb?: (r: { finished: boolean }) => void) => cb?.({ finished: true }) }),
    spring: () => ({ start: () => {} }),
  },
  PanResponder: { create: () => ({ panHandlers: {} }) },
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock("../src/components/motion", () => ({ easeOut: 0, nativeDriver: true, useReducedMotion: () => true }));
vi.mock("react-native-svg", () => ({
  default: "Svg", Circle: "Circle", ClipPath: "ClipPath", Defs: "Defs", Ellipse: "Ellipse", G: "G", Line: "Line", LinearGradient: "LinearGradient",
  Path: "Path", Polygon: "Polygon", RadialGradient: "RadialGradient", Rect: "Rect", Stop: "Stop", Text: "SvgText",
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: "AnimatedView", createAnimatedComponent: (c: unknown) => c },
  useSharedValue: (v: unknown) => ({ value: v }), useAnimatedStyle: () => ({}), cancelAnimation: () => {},
  Easing: { inOut: () => {}, out: () => {}, sin: {}, quad: {} },
  withDelay: () => 0, withRepeat: () => 0, withSequence: () => 0, withSpring: () => 0, withTiming: () => 0,
}));
vi.mock("../src/islander/rig/Islander", () => ({ Islander: "Islander" }));

beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });

/** A look of the child's own, different from the default, so a picture that drew another look would show it. */
const own: IslanderLook = { ...defaultLook, cheeks: "rosy", freckles: "freckles" };
async function draw(node: React.ReactElement, look: IslanderLook = own) {
  let root: TestRenderer.ReactTestRenderer | undefined;
  await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={look}>{node}</IslanderLookContext.Provider>); });
  return root!;
}
const host = (tree: ReactTestInstance, id: string) => tree.findAll(n => n.props.testID === id && typeof n.type === "string");
const fills = (tree: ReactTestInstance) => new Set(tree.findAll(n => typeof n.props.fill === "string").map(n => n.props.fill as string));

const splashGame = allArcadeGames.find(g => g.id === "fruit-splash")! as ArcadeGame;
const colours = (d: (typeof BASKET_DESIGNS)[OutfitId]) => [...new Set([...d.sides, d.inside, d.bottom, ...d.rim, ...d.handle])].sort();

describe("Fruit Splash's still pictures, drawn directly", () => {
  it.each(outfitIds.flatMap(outfit => [false, true].flatMap(happy => [false, true].map(alone => ({ outfit, happy, alone })))))(
    "%o: the chosen basket, Flip in the waves, and the Islander's own look", async ({ outfit, happy, alone }) => {
      const root = await draw(<SplashCompanionArt size={100} outfit={outfit} happy={happy} alone={alone}/>), tree = root.root;
      // The chosen basket, and no other.
      expect(host(tree, `splash-basket-art-${outfit}`)).toHaveLength(1);
      for (const other of outfitIds.filter(o => o !== outfit)) expect(host(tree, `splash-basket-art-${other}`)).toHaveLength(0);
      const basket = tree.findAll(n => n.props.testID === `splash-basket-art-${outfit}`)[0];
      const strokes = new Set(basket.findAll(n => typeof n.props.stroke === "string").map(n => n.props.stroke as string));
      const drawn = [...new Set([...fills(basket), ...strokes])].filter(c => c !== "none" && c !== "#2E211B"), d = BASKET_DESIGNS[outfit];
      // Every colour drawn is the design's own, and its strands, inside, base, light rim and handle all show.
      expect(drawn.filter(c => !colours(d).includes(c)), outfit).toEqual([]);
      expect(drawn, outfit).toEqual(expect.arrayContaining([...d.sides, d.inside, d.bottom, d.rim[1], d.handle[0]]));
      // Flip leaps from the waves in every picture.
      expect(host(tree, "splash-flip-art")).toHaveLength(1);
      const islanders = tree.findAll(n => String(n.type) === "Islander");
      if (alone) {
        expect(host(tree, "splash-hero-alone")).toHaveLength(1);
        expect(islanders).toHaveLength(0);
        expect(tree.findAll(n => String(n.type) === "Path" && n.props.fill === "#FFD95A")).toHaveLength(happy ? 2 : 0);
      } else {
        expect(host(tree, "splash-hero-pair")).toHaveLength(1);
        expect(islanders).toHaveLength(1);
        expect(islanders[0].props.look).toBe(own);
        expect(islanders[0].props.pose).toBe(happy ? "cheer" : "carry");
      }
      await act(async () => root.unmount());
    });

  it("the Islander is drawn the same with every basket: only the basket changes", async () => {
    const islanderOf = async (outfit: OutfitId) => {
      const root = await draw(<SplashCompanionArt size={100} outfit={outfit} happy={false} alone={false}/>);
      const props = root.root.findAll(n => String(n.type) === "Islander").map(n => n.props);
      await act(async () => root.unmount());
      return props;
    };
    const first = await islanderOf("island");
    expect(first[0].look).toBe(own);
    for (const outfit of outfitIds) expect(await islanderOf(outfit), outfit).toEqual(first);
    // Planted fault: a picture that dressed the Islander for the basket (look={{ ...look, outfit: ... }}) fails here.
  });

  it("while the game is switched off, the medallion asked for Fruit Splash's pair or alone picture still draws the reef fish", async () => {
    expect(playableArcade("fruit-splash")).toBe(false);
    for (const companion of ["pair", "alone"] as const) {
      const root = await draw(<ArcadeArt game="fruit-splash" size={100} outfit="sunhat" companion={companion}/>), tree = root.root;
      expect(host(tree, "arcade-medallion-fruit-splash"), companion).toHaveLength(0);
      expect(host(tree, `splash-hero-${companion}`), companion).toHaveLength(0);
      // The reef fish's own body.
      expect(tree.findAll(n => String(n.type) === "Ellipse" && n.props.fill === "#F0C36A"), companion).toHaveLength(1);
      await act(async () => root.unmount());
    }
  });

  it("the shelf icon is the Islander with the basket, and stays dormant while the game is off", () => {
    const art = arcadeShelfArt("fruit-splash", 74);
    expect(art?.type).toBe(SplashShelfArt);
    expect(art?.props).toEqual({ size: 74 });
    expect(hasArcadeArt("fruit-splash")).toBe(false);
  });

  it("the pictures' Flip uses the 3D dolphin's own colours", async () => {
    const { FLIP_COLOURS } = await import("../src/arcade/games/fruit-splash/three/pieces");
    expect(PICTURE_FLIP).toEqual({ back: FLIP_COLOURS.back, flank: FLIP_COLOURS.flank, belly: FLIP_COLOURS.belly });
  });
});

describe("the Baskets closet's cards", () => {
  /** The closet as a child with the first two baskets open sees it (all of World 1's 24 stars), `outfit` chosen. */
  const progress = (outfit: OutfitId): GameProgress => {
    const stars = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`w1-${i + 1}`, 3])) as GameProgress["stars"];
    return { ...emptyGameProgress(), stars, openWorlds: openedWorlds(stars), outfit, unlockedOutfits: ["island", "sunhat"], coached: true };
  };
  const cards = (tree: ReactTestInstance) => tree.findAll(n => String(n.type) === "View" && n.props.style?.width === 148);
  const labels = (tree: ReactTestInstance) => tree.findAll(n => typeof n.props.label === "string" && typeof n.props.onPress === "function");

  it("a tap chooses the basket and never moves the chosen card: every card keeps its place, order and width (UI-07)", async () => {
    let chosen: OutfitId = "island";
    const picked: OutfitId[] = [];
    const closet = () => <OutfitCloset game={splashGame} person={{ ...emptyArcadeLearner(), games: { "fruit-splash": progress(chosen) } }} onSelect={id => picked.push(id)}/>;
    const root = await draw(closet());
    const place = (tree: ReactTestInstance) => cards(tree).map(c => ({ width: c.props.style.width, name: labels(c)[0].props.label.split(",")[0] }));
    const before = place(root.root);
    expect(before.map(c => c.name)).toEqual(outfitIds.map(id => BASKET_DESIGNS[id].name));
    const second = labels(root.root).find(n => n.props.label === "Coral weave, choose basket")!;
    await act(async () => second.props.onPress());
    expect(picked).toEqual(["sunhat"]);
    chosen = "sunhat";
    await act(async () => root.update(<IslanderLookContext.Provider value={own}>{closet()}</IslanderLookContext.Provider>));
    expect(place(root.root)).toEqual(before);
    // The 30- and 60-star baskets stay locked in Phase 1.
    expect(labels(root.root).map(n => n.props.label)).toEqual(["Sandbar weave, choose basket", "Coral weave, carrying", "Seafoam weave, opens at 30 stars", "Twilight weave, opens at 60 stars"]);
    await act(async () => root.unmount());
    // Planted fault: a closet that moves the chosen card to the front fails the place check.
  });
});

describe("the basket names", () => {
  const firstWord = (name: string) => name.toLowerCase().split(/[\s-]+/)[0];
  /** Every name a basket shares, whole or by its first word, case-insensitively, with another game's closet designs. */
  const clashes = (names: readonly string[]) => {
    const others = allArcadeGames.filter(g => g.id !== "fruit-splash").flatMap(g => outfitIds.map(id => ({ game: g.id, name: closetCopy(g).name(id) })));
    // A first word clashes when either is the start of the other ("Pandan" and "Pandanus" too).
    const leads = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);
    return names.flatMap(n => others.filter(o => o.name.toLowerCase() === n.toLowerCase() || leads(firstWord(o.name), firstWord(n))).map(o => `${n} ~ ${o.game}: ${o.name}`));
  };

  it("share no whole name and no first word with any other game's closet design, case-insensitively", () => {
    const names = outfitIds.map(id => BASKET_DESIGNS[id].name);
    // Every other game's closet is compared: Fruit Bat's saddles, Tall Order's trays, the kites, launchers, paddles and outfits.
    const games = new Set(allArcadeGames.filter(g => g.id !== "fruit-splash").map(g => g.id));
    expect(games).toContain("fruit-bat-flight");
    expect(games).toContain("tall-order");
    expect(clashes(names)).toEqual([]);
    expect(names).toEqual(["Sandbar weave", "Coral weave", "Seafoam weave", "Twilight weave"]);
  });

  it("planted faults: a basket reusing a saddle's name, in any case, or the stem of its first word, clashes", () => {
    const saddle = closetCopy(allArcadeGames.find(g => g.id === "fruit-bat-flight")!).name("sunhat");
    expect(clashes([saddle])).not.toEqual([]);
    expect(clashes([saddle.toLowerCase()])).not.toEqual([]);
    expect(clashes(["PANDAN weave"])).not.toEqual([]);
  });
});
