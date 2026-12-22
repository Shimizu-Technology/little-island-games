/**
 * BB1.18 (issue #286): Beach Ball's shelf card, Home icon and "sea-star" sticker stay on today's
 * illustrated picture, byte for byte (spec-beach-ball: "Everything around the game"), whichever of its
 * worlds the 3D switch turns on.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import React from "react";
import { Image } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StickerArt, stickerNames, stickerThemes } from "../src/arcade/Art";
import { BEACH_3D } from "../src/arcade/games/beach-ball/play/choose";
import { stickerIds } from "../src/arcade/progress";
import { worldIds } from "../src/arcade/types";
import { GameIcon } from "../src/components/GameIcon";

vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => false }));
vi.mock("react-native", () => ({
  View: "View",
  Image: "Image",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  StyleSheet: { create: (s: object) => s, absoluteFill: {}, flatten: (s: unknown) => (Array.isArray(s) ? Object.assign({}, ...s.flat(9).filter(Boolean)) : s) },
  Platform: { OS: "ios", select: (o: Record<string, unknown>) => o.ios },
  useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
  AppState: { addEventListener: () => ({ remove() {} }) },
}));
vi.mock("react-native-svg", () => ({
  default: "Svg", Circle: "Circle", ClipPath: "ClipPath", Defs: "Defs", Ellipse: "Ellipse", G: "G", Line: "Line", LinearGradient: "LinearGradient",
  Path: "Path", Polygon: "Polygon", RadialGradient: "RadialGradient", Rect: "Rect", Stop: "Stop", Text: "SvgText",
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
vi.mock("../src/islander/rig/Islander", () => ({ Islander: "Islander" }));

const PICTURE = "assets/art/arcade/beach-ball.webp";
// Every test here starts from an empty switch, and the shipped worlds go back once the file is done.
const served = BEACH_3D as Set<string>, shipped = [...served];
beforeEach(() => { served.clear(); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); });
afterEach(() => { vi.unstubAllGlobals(); });
afterAll(() => { served.clear(); for (const m of shipped) served.add(m); });

/** The pictures an element draws. */
async function pictures(element: React.ReactElement) {
  let root: TestRenderer.ReactTestRenderer | undefined;
  await act(async () => { root = TestRenderer.create(element); });
  const found = root!.root.findAllByType(Image).map((i) => i.props.source as unknown);
  await act(async () => root!.unmount());
  return found;
}

describe("Beach Ball's own picture", () => {
  it("is the same file, byte for byte, as in the 4.0.0 (21) test build", () => {
    expect(createHash("sha256").update(readFileSync(PICTURE)).digest("hex")).toBe("6ab4eca08918623168bc7b2f6633c225cec0561e20a946e439d3f270ff443a67");
  });

  it.each([["empty", []], ["checkpoint", ["w1", "endless"]], ["every mode", [...worldIds, "endless"]]])("switch %s: is on the Home icon, the shelf card and the sticker", async (_state, on) => {
    for (const mode of on) served.add(mode);
    // These are the sizes of Home's list, the game shelf and the arcade lobby.
    for (const size of [52, 74, 120]) for (const bare of [false, true]) expect(await pictures(<GameIcon id="beach-ball" size={size} bare={bare} />), `${size}`).toEqual([PICTURE]);
    expect(await pictures(<StickerArt id="sea-star" size={84} />)).toEqual([PICTURE]);
  });

  it("keeps the sticker's id, place, name and colours", () => {
    expect(stickerIds.indexOf("sea-star")).toBe(14);
    expect(stickerNames["sea-star"]).toBe("Five bright arms");
    expect(stickerThemes["sea-star"]).toEqual({ game: "beach-ball", bg: "#DFF1FA", ring: "#3B95C4", ribbon: "#FFCE45", charmBg: "#FFF3C6", charm: "seastar" });
  });
});
