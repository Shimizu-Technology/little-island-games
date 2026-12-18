/**
 * PP1.08 (issue #231): Palm Patrol's two stickers, "coconut" and "sun-coral", stay untouched and keep drawing
 * today's illustrated sticker picture (spec-palm-patrol: "Everything around the game", Stickers row; Testing
 * Decisions, Regression). The 3D grove's own shelf, Home and closet pictures are separate from them.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import React from "react";
import { Image } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { StickerArt, stickerNames, stickerThemes } from "../src/arcade/Art";
import { stickerIds } from "../src/arcade/progress";

vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => false }));
vi.mock("react-native", () => ({
  View: "View",
  Image: "Image",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  StyleSheet: {
    create: (s: object) => s,
    absoluteFill: {},
    flatten: (s: unknown) => (Array.isArray(s) ? Object.assign({}, ...s.flat(9).filter(Boolean)) : s),
  },
  Platform: { OS: "ios", select: (o: Record<string, unknown>) => o.ios },
  useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
  AppState: { addEventListener: () => ({ remove() {} }) },
}));

vi.mock("react-native-svg", () => ({ default: "Svg", Circle: "Circle", Defs: "Defs", Ellipse: "Ellipse", G: "G", LinearGradient: "LinearGradient", Path: "Path", Rect: "Rect", Stop: "Stop" }));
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

const PALM = ["coconut", "sun-coral"] as const;

describe('the "coconut" and "sun-coral" stickers', () => {
  it("keep their ids, places, names and colours", () => {
    expect(PALM.map((id) => stickerIds.indexOf(id))).toEqual([8, 5]);
    expect(PALM.map((id) => stickerNames[id])).toEqual(["Coconut shade", "Sun coral"]);
    expect(PALM.map((id) => stickerThemes[id])).toEqual([
      { game: "palm-patrol", bg: "#E9F4D8", ring: "#4B8E55", ribbon: "#9C693D", charmBg: "#F4E8D6", charm: "frond" },
      { game: "palm-patrol", bg: "#FFF0D8", ring: "#EA7844", ribbon: "#FFCE45", charmBg: "#FFF5C8", charm: "sun" },
    ]);
  });

  it("draw today's illustrated Palm Patrol picture, byte for byte", async () => {
    // The picture the sticker medallion shows, as program/4.0 ships it.
    expect(createHash("sha256").update(readFileSync("assets/art/arcade/palm-patrol.webp")).digest("hex")).toBe("969b41980d8a019d39c26e7129acefb7bfd16e1cd49899873cf19504b52749f4");
    for (const id of PALM) {
      let root: TestRenderer.ReactTestRenderer | undefined;
      await act(async () => {
        root = TestRenderer.create(<StickerArt id={id} size={84} />);
      });
      expect(root!.root.findByType(Image).props.source).toBe("assets/art/arcade/palm-patrol.webp");
      expect(root!.root.findAll((n) => String(n.type) === "Svg")).toHaveLength(1);
      await act(async () => root!.unmount());
    }
  });
});
