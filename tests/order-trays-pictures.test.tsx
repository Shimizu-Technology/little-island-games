/**
 * order p1.12 (issue #508): Tall Order's still pictures of the chosen tray, and the Trays closet's cards.
 *
 * - The pictures are proved in the game folder, rendered directly: `OrderCompanionArt`, pair and alone, for each of the
 *   four trays, happy on and off. The pair is the child's own Islander, in their own look, holding the chosen tray with a
 *   short tower, and Rio on the rock; alone, it is the tray and its tower by themselves with Rio on the rock (order
 *   p1.14). Only the tray changes.
 * - While the game is switched off, the arcade medallion draws nothing of Tall Order's own: asked for the pair, it still
 *   draws the reef fish (the medallion's entry stays dormant until the game is turned on).
 * - The shelf icon is the child's Islander with the first tray (order p1.14), drawn only once the game is switched on.
 * - The closet's tap never moves the chosen card (UI-07): every card keeps its place, order and width.
 */
import React from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { ArcadeArt } from "../src/arcade/Art";
import { OutfitCloset } from "../src/arcade/Collection";
import { arcadeShelfArt } from "../src/arcade/shelfArt";
import { emptyArcadeLearner, emptyGameProgress, openedWorlds, outfitIds, type GameProgress, type OutfitId } from "../src/arcade/progress";
import { playableArcade, type ArcadeGame } from "../src/arcade/types";
import { tallOrderGame } from "../src/arcade/games/tall-order/play/game";
import { OrderCompanionArt, PICTURE_FRUIT } from "../src/arcade/games/tall-order/play/pictures";
import { TRAY_DESIGNS } from "../src/arcade/games/tall-order/three/trayLook";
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

/** A look of the child's own, different from the default, so a picture that drew another look would show it. */
const own: IslanderLook = { ...defaultLook, hairStyle: defaultLook.hairStyle, cheeks: "rosy", freckles: "freckles" };
async function draw(node: React.ReactElement, look: IslanderLook = own) {
  let root: TestRenderer.ReactTestRenderer | undefined;
  await act(async () => { root = TestRenderer.create(<IslanderLookContext.Provider value={look}>{node}</IslanderLookContext.Provider>); });
  return root!;
}
const host = (tree: ReactTestInstance, id: string) => tree.findAll(n => n.props.testID === id && typeof n.type === "string");
const fills = (tree: ReactTestInstance) => new Set(tree.findAll(n => typeof n.props.fill === "string").map(n => n.props.fill as string));

describe("Tall Order's still pictures, drawn directly", () => {
  it.each(outfitIds.flatMap(outfit => [false, true].flatMap(happy => [false, true].map(alone => ({ outfit, happy, alone })))))(
    "%o: the chosen tray, its short tower, and the Islander's own look", async ({ outfit, happy, alone }) => {
      const root = await draw(<OrderCompanionArt size={100} outfit={outfit} happy={happy} alone={alone}/>), tree = root.root;
      const d = TRAY_DESIGNS[outfit];
      // The chosen tray, and no other.
      expect(host(tree, `order-tray-art-${outfit}`)).toHaveLength(1);
      for (const other of outfitIds.filter(o => o !== outfit)) expect(host(tree, `order-tray-art-${other}`)).toHaveLength(0);
      const tray = tree.findAll(n => n.props.testID === `order-tray-art-${outfit}`)[0];
      expect([...fills(tray)].filter(c => c !== "none").sort()).toEqual([...new Set([d.body, d.rim, ...d.strands])].sort());
      // The short tower: three fruit in the 3D fruit's colours.
      expect(tree.findAll(n => String(n.type) === "Circle" && PICTURE_FRUIT.includes(n.props.fill)).map(n => n.props.fill)).toEqual([...PICTURE_FRUIT]);
      const islanders = tree.findAll(n => String(n.type) === "Islander");
      if (alone) {
        // By itself: no Islander, but Rio on the rock (order p1.14); sparkles only after a good round.
        expect(host(tree, "order-hero-alone")).toHaveLength(1);
        expect(islanders).toHaveLength(0);
        expect(host(tree, "order-rio-art")).toHaveLength(1);
        expect(tree.findAll(n => String(n.type) === "Path" && n.props.fill === "#FFD95A")).toHaveLength(happy ? 2 : 0);
      } else {
        // With the Islander, in their own look whatever the tray, and Rio on the rock.
        expect(host(tree, "order-hero-pair")).toHaveLength(1);
        expect(islanders).toHaveLength(1);
        expect(islanders[0].props.look).toBe(own);
        expect(islanders[0].props.pose).toBe(happy ? "cheer" : "carry");
        expect(host(tree, "order-rio-art")).toHaveLength(1);
      }
      await act(async () => root.unmount());
    });

  it("the Islander is drawn the same with every tray: only the tray changes", async () => {
    const islanderOf = async (outfit: OutfitId) => {
      const root = await draw(<OrderCompanionArt size={100} outfit={outfit} happy={false} alone={false}/>);
      const props = root.root.findAll(n => String(n.type) === "Islander").map(n => n.props);
      await act(async () => root.unmount());
      return props;
    };
    const first = await islanderOf("island");
    for (const outfit of outfitIds) expect(await islanderOf(outfit), outfit).toEqual(first);
    // Planted fault: a picture that dressed the Islander for the tray (look={{ ...look, outfit: 'sunhat-…' }}) fails here.
  });

  it("while the game is switched off, the medallion asked for Tall Order's pair still draws the reef fish", async () => {
    expect(playableArcade("tall-order")).toBe(false);
    for (const companion of ["pair", "alone"] as const) {
      const root = await draw(<ArcadeArt game="tall-order" size={100} outfit="sunhat" companion={companion}/>), tree = root.root;
      expect(host(tree, "arcade-medallion-tall-order"), companion).toHaveLength(0);
      expect(host(tree, `order-hero-${companion}`), companion).toHaveLength(0);
      // The reef fish's own body.
      expect(tree.findAll(n => String(n.type) === "Ellipse" && n.props.fill === "#F0C36A"), companion).toHaveLength(1);
      await act(async () => root.unmount());
    }
  });

  it("the shelf icon is the child's Islander holding the first tray, with Rio on the rock", async () => {
    const shelf = arcadeShelfArt("tall-order", 74);
    expect(shelf).toBeDefined();
    const root = await draw(shelf!), tree = root.root;
    expect(host(tree, "order-shelf-art")).toHaveLength(1);
    expect(host(tree, "order-tray-art-island")).toHaveLength(1);
    expect(host(tree, "order-rio-art")).toHaveLength(1);
    expect(tree.findAll(n => String(n.type) === "Islander").map(n => n.props.look)).toEqual([own]);
    await act(async () => root.unmount());
  });
});

describe("the Trays closet's cards", () => {
  /** The closet as a child with the first two trays open sees it (all of World 1's 24 stars), `outfit` chosen. */
  const progress = (outfit: OutfitId): GameProgress => {
    const stars = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`w1-${i + 1}`, 3])) as GameProgress["stars"];
    return { ...emptyGameProgress(), stars, openWorlds: openedWorlds(stars), outfit, unlockedOutfits: ["island", "sunhat"], coached: true };
  };
  const cards = (tree: ReactTestInstance) => tree.findAll(n => String(n.type) === "View" && n.props.style?.width === 148);
  const labels = (tree: ReactTestInstance) => tree.findAll(n => typeof n.props.label === "string" && typeof n.props.onPress === "function");

  it("a tap chooses the tray and never moves the chosen card: every card keeps its place, order and width (UI-07)", async () => {
    let chosen: OutfitId = "island";
    const picked: OutfitId[] = [];
    const closet = () => <OutfitCloset game={tallOrderGame as ArcadeGame} person={{ ...emptyArcadeLearner(), games: { "tall-order": progress(chosen) } }} onSelect={id => picked.push(id)}/>;
    const root = await draw(closet());
    const before = cards(root.root).map(c => ({ width: c.props.style.width, name: labels(c)[0].props.label.split(",")[0] }));
    expect(before.map(c => c.name)).toEqual(outfitIds.map(id => TRAY_DESIGNS[id].name));
    // The tap on the second tray picks it, and the closet drawn with it chosen keeps every card where it was.
    const second = labels(root.root).find(n => n.props.label === "Berry weave, choose tray")!;
    await act(async () => second.props.onPress());
    expect(picked).toEqual(["sunhat"]);
    chosen = "sunhat";
    await act(async () => root.update(<IslanderLookContext.Provider value={own}>{closet()}</IslanderLookContext.Provider>));
    const after = cards(root.root).map(c => ({ width: c.props.style.width, name: labels(c)[0].props.label.split(",")[0] }));
    expect(after).toEqual(before);
    expect(labels(root.root).map(n => n.props.label)).toEqual(["Shell weave, choose tray", "Berry weave, carrying", "Lagoon weave, opens at 30 stars", "Moonlight weave, opens at 60 stars"]);
    await act(async () => root.unmount());
  });
});
