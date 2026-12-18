/**
 * The arcade medallion (src/arcade/Art.tsx) draws on the map, level card, Pause sheet and result of
 * every game, and a game may hand it its own companion picture (`companionArt`). Such a picture must
 * be drawing code only, so loading Art.tsx must never pull in the 3D library or Reanimated's worklets:
 * any of them in its import graph fails this file. Each guarded module is replaced by one that throws
 * the moment it is loaded, so the import below fails and names it.
 */
import { describe, expect, it, vi } from "vitest";

const blocked = vi.hoisted(() => (name: string) => () => {
  throw new Error(`src/arcade/Art.tsx must not load ${name}: a companion picture is drawing code only`);
});

vi.mock("three", blocked("three"));
vi.mock("three/examples/jsm/geometries/RoundedBoxGeometry.js", blocked("three"));
vi.mock("three/examples/jsm/utils/BufferGeometryUtils.js", blocked("three"));
vi.mock("expo-gl", blocked("expo-gl"));
vi.mock("react-native-reanimated", blocked("react-native-reanimated"));
vi.mock("react-native-worklets", blocked("react-native-worklets"));
// Stand-ins for the native view libraries, which cannot load under Node.
vi.mock("react-native", () => ({
  View: "View",
  Image: "Image",
  Text: "Text",
  StyleSheet: { create: (s: object) => s, flatten: (s: unknown) => s },
  Platform: { OS: "ios", select: (o: Record<string, unknown>) => o.ios },
}));
vi.mock("react-native-svg", () => ({
  default: "Svg",
  Circle: "Circle",
  ClipPath: "ClipPath",
  Defs: "Defs",
  Ellipse: "Ellipse",
  G: "G",
  Line: "Line",
  LinearGradient: "LinearGradient",
  Path: "Path",
  Polygon: "Polygon",
  RadialGradient: "RadialGradient",
  Rect: "Rect",
  Stop: "Stop",
  Text: "SvgText",
}));

describe("the arcade medallion's imports", () => {
  it("load without the 3D library or Reanimated", async () => {
    const art = await import("../src/arcade/Art");
    expect(art.ArcadeArt).toBeTypeOf("function");
  });
});
