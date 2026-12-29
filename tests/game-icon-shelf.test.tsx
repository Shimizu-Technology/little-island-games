/**
 * PP1.10 (issue #233): the shelf and Home icon (src/components/GameIcon.tsx) may draw an arcade game's own
 * still picture from src/arcade/shelfArt.tsx. Every other arcade game's icon at the Home, shelf and arcade
 * lobby sizes draws its illustrated picture exactly as `program/4.0` did: each one is hashed here and checked
 * against the hash recorded on `program/4.0`'s own GameIcon.tsx. Palm Patrol has only its 3D game (PP1.17):
 * its icon shows the Islander with the coconut launcher under a palm frond, byte for byte as program/4.0 drew
 * it with every world on. The frond stays inside the tile's rounded corners.
 * Rail Parade's icon shows the Islander leading Rilla and her chicks, byte for byte as build 26 drew it.
 * Fruit Bat Flight ships its step 2 (every mode on and riding Tavi), so its icon is its own, the Islander riding Tavi
 * (tests/flight-saddles.test.tsx). Since its 2D game went (p1.13) it never draws its illustrated picture: with the ride
 * emptied (tests only) its icon is the glider era's own (tests/flight-gliders.test.tsx).
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import React from "react";
import { Image } from "react-native";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { GameIcon } from "../src/components/GameIcon";
import { hasArcadeArt } from "../src/art/illustrated";
import { arcadeGames } from "../src/arcade/registry";
import { arcadeIds, playableArcadeIds, type ArcadeId, type PlayableArcadeId } from "../src/arcade/types";
import { FROND_SHAPE } from "../src/arcade/games/palm-patrol/play/pictures";

vi.mock("react-native", () => ({
  View: "View",
  Image: "Image",
  Text: "Text",
  StyleSheet: { create: (s: object) => s, flatten: (s: unknown) => s },
  Platform: { OS: "ios", select: (o: Record<string, unknown>) => o.ios },
}));
vi.mock("react-native-svg", () => ({
  default: "Svg", Circle: "Circle", ClipPath: "ClipPath", Defs: "Defs", Ellipse: "Ellipse", G: "G", Line: "Line", LinearGradient: "LinearGradient",
  Path: "Path", Polygon: "Polygon", RadialGradient: "RadialGradient", Rect: "Rect", Stop: "Stop", Text: "SvgText",
}));
vi.mock("../src/islander/rig/Islander", () => ({ Islander: "Islander" }));

/** The sizes the app draws a game's icon at: Home's list, the game shelf, and the arcade lobby. */
const SIZES = [52, 74, 120] as const;
/**
 * Each arcade game's icon at every size, plain and bare, as program/4.0 drew it, hashed. Rail Parade's is its own
 * picture, as build 26 drew it, and Palm Patrol's is its own, as program/4.0 drew it at 7849e9fb with every world on.
 */
// Tall Order and Fruit Splash are new since program/4.0 and draw their own pictures, checked on their own below.
const PROGRAM_4_0: Record<Exclude<PlayableArcadeId, "tall-order" | "fruit-splash">, string> = {
  "reef-builder": "3549abaf3df25efc32ea53c5581ba4f32753c1e76b03a531ac025e791fbc3871",
  "shell-song": "765445a6537273fa0a841dd468cb111f6d95915f5d05a9d79c0d7cf848f30a91",
  "rail-parade": "37ee87729444b60b0d83b082d144ec6ef249a734567ff42e98593a1945daac82",
  "crab-crossing": "0ad1c0d9309a3bef6cc8b3411fabb59fd984242f8b8253e31fad051d1e16bb11",
  "palm-patrol": "a866dfbd4a0da98ab0b8a2db58e952283379c9c8f9a525a0c9a16edfc164eae0",
  "beach-ball": "20a9366b19d162b4d0c201822957f3c46296e7776f5163d73dbe6a4bf135419c",
  "fruit-bat-flight": "66972b07c1dcc1b4aa18e6d6ccf632109b6d25acf864c57a822271fa2defb827",
  "lagoon-run": "c8449fe11e70c0b944c2eb9d313e7c0a06ebbe0b59b6683c90507038f6238415",
  "canoe-cargo": "149945a2f226f80961fe054d2031147361d9091083d9270de5a058b853b1933f",
};

/** An element's type by name: a host element's own, or a component's name, never its source code. */
const typeName = (type: unknown) => (typeof type === "string" ? type : (type as { displayName?: string; name?: string }).displayName ?? (type as { name?: string }).name ?? "?");
/** Everything an icon draws, as text: each element with its own props, in order. */
function drawing(n: ReactTestInstance | string): string {
  if (typeof n === "string") return n;
  const props = Object.entries(n.props).filter(([k, v]) => k !== "children" && typeof v !== "function").sort(([a], [b]) => a.localeCompare(b));
  return `<${typeName(n.type)} ${JSON.stringify(props)}>${n.children.map(drawing).join("")}</>`;
}
/** One icon as drawn, with what the checks below read from it. */
async function icon(id: ArcadeId, size: number, bare: boolean) {
  let root: TestRenderer.ReactTestRenderer | undefined;
  await act(async () => { root = TestRenderer.create(<GameIcon id={id} size={size} bare={bare} />); });
  const tree = root!.root;
  const images = tree.findAllByType(Image).map(i => i.props.source as unknown);
  const shelf = tree.findAll(n => n.props.testID === "palm-shelf-art" && typeof n.type === "string");
  const shelfSize = shelf.length ? (shelf[0].props.style as { width: number }).width : null;
  const rail = tree.findAll(n => n.props.testID === "rail-shelf-art" && typeof n.type === "string").length;
  const text = drawing(tree);
  await act(async () => root!.unmount());
  return { images, shelf: shelf.length, shelfSize, rail, text };
}
/** Every size of one game's icon, plain and bare, hashed together. */
async function iconHash(id: ArcadeId) {
  const all: string[] = [];
  for (const size of SIZES) for (const bare of [false, true]) all.push((await icon(id, size, bare)).text);
  return createHash("sha256").update(all.join("\n")).digest("hex");
}
const shelfIds = () => arcadeIds.filter(id => hasArcadeArt(id));

describe("every game's icon", () => {
  it("draws Rail Parade's own picture, as it ships, and no illustrated one", async () => {
    for (const size of SIZES) for (const bare of [false, true]) {
      const drawn = await icon("rail-parade", size, bare);
      expect(drawn.images, `${size} ${bare}`).toEqual([]);
      expect(drawn.rail, `${size} ${bare}`).toBe(1);
    }
    expect(await iconHash("rail-parade")).toBe(PROGRAM_4_0["rail-parade"]);
  });

  it("draws every arcade game's icon at the Home, shelf and lobby sizes from its illustrated picture, as program/4.0 did, Rail Parade's and Palm Patrol's from their own", async () => {
    // Art for every playable game; a switched-off game draws none of its own.
    expect(shelfIds().sort()).toEqual([...playableArcadeIds].sort());
    const now: Record<string, string> = { "rail-parade": await iconHash("rail-parade"), "palm-patrol": await iconHash("palm-patrol") };
    // Fruit Bat draws its own (below), so only its program/4.0 hash is left out here.
    // Tall Order and Fruit Splash, new since program/4.0, draw their own too (below).
    for (const id of shelfIds().filter(id => id !== "rail-parade" && id !== "palm-patrol" && id !== "fruit-bat-flight" && id !== "tall-order" && id !== "fruit-splash")) {
      for (const size of SIZES) for (const bare of [false, true]) {
        const drawn = await icon(id, size, bare);
        expect(drawn.images, `${id} ${size} ${bare}`).toEqual([`assets/art/arcade/${id}.webp`]);
        expect(drawn.shelf, `${id} ${size}`).toBe(0);
      }
      now[id] = await iconHash(id);
    }
    const { "fruit-bat-flight": batBefore, ...before } = PROGRAM_4_0;
    expect(now).toEqual(before);
    expect(await iconHash("fruit-bat-flight")).not.toBe(batBefore);
  });

  it("draws Fruit Bat's own picture as it ships (step 2), the Islander riding Tavi, and no illustrated one", async () => {
    for (const size of SIZES) for (const bare of [false, true]) {
      let root: TestRenderer.ReactTestRenderer | undefined;
      await act(async () => { root = TestRenderer.create(<GameIcon id="fruit-bat-flight" size={size} bare={bare} />); });
      expect(root!.root.findAllByType(Image), `${size} ${bare}`).toHaveLength(0);
      expect(root!.root.findAll(n => n.props.testID === "flight-shelf-ride" && typeof n.type === "string"), `${size} ${bare}`).toHaveLength(1);
      await act(async () => root!.unmount());
    }
  });

  it("draws Tall Order's own picture at every size, and no illustrated one", async () => {
    for (const size of SIZES) for (const bare of [false, true]) {
      let root: TestRenderer.ReactTestRenderer | undefined;
      await act(async () => { root = TestRenderer.create(<GameIcon id="tall-order" size={size} bare={bare} />); });
      expect(root!.root.findAllByType(Image), `${size} ${bare}`).toHaveLength(0);
      expect(root!.root.findAll(n => n.props.testID === "order-shelf-art" && typeof n.type === "string"), `${size} ${bare}`).toHaveLength(1);
      await act(async () => root!.unmount());
    }
  });

  it("draws Fruit Splash's own picture at every size, the Islander with the basket, and no illustrated one", async () => {
    for (const size of SIZES) for (const bare of [false, true]) {
      let root: TestRenderer.ReactTestRenderer | undefined;
      await act(async () => { root = TestRenderer.create(<GameIcon id="fruit-splash" size={size} bare={bare} />); });
      expect(root!.root.findAllByType(Image), `${size} ${bare}`).toHaveLength(0);
      expect(root!.root.findAll(n => n.props.testID === "splash-shelf-art" && typeof n.type === "string"), `${size} ${bare}`).toHaveLength(1);
      await act(async () => root!.unmount());
    }
  });
});

describe("Palm Patrol's own picture", () => {
  it("draws Palm Patrol's own still picture at every size, inside the tile, and no illustrated picture", async () => {
    for (const size of SIZES) for (const bare of [false, true]) {
      const drawn = await icon("palm-patrol", size, bare);
      expect(drawn.shelf, `${size} ${bare}`).toBe(1);
      expect(drawn.shelfSize, `${size}`).toBeCloseTo(size * 0.92);
      expect(drawn.images, `${size}`).toEqual([]);
    }
  });
});

describe("GameIcon.tsx", () => {
  it("names no game in the branch that asks for a game's own picture", () => {
    const src = readFileSync("src/components/GameIcon.tsx", "utf8");
    const start = src.indexOf("if (hasArcadeArt(id)) {");
    const branch = src.slice(start, src.indexOf("\n  }\n", start));
    expect(branch).toContain("arcadeShelfArt(id,");
    for (const game of arcadeGames) {
      expect(branch, game.id).not.toContain(game.id);
      expect(branch, game.name).not.toContain(game.name);
    }
  });
});

describe("the frond on Palm Patrol's shelf picture", () => {
  /**
   * The icon tile is a square with corners rounded at a quarter of its side, and the picture sits in it at
   * 0.92 of its side, centred. A point of the picture (in its 100 by 100 box) is inside the tile when it is
   * at least `margin` (in tile sides) inside the rounded square.
   */
  function inTile([x, y]: readonly [number, number], margin: number) {
    const tx = 0.04 + (0.92 * x) / 100, ty = 0.04 + (0.92 * y) / 100;
    const cx = Math.min(0.75, Math.max(0.25, tx)), cy = Math.min(0.75, Math.max(0.25, ty));
    return Math.hypot(tx - cx, ty - cy) <= 0.25 - margin && tx >= margin && ty >= margin && tx <= 1 - margin && ty <= 1 - margin;
  }
  const quad = (a: readonly number[], b: readonly number[], c: readonly number[], t: number) =>
    [0, 1].map(i => (1 - t) ** 2 * a[i] + 2 * t * (1 - t) * b[i] + t ** 2 * c[i]) as [number, number];
  const steps = Array.from({ length: 51 }, (_, i) => i / 50);
  /** Half a stroke's width in tile sides, plus a little room. */
  const room = (stroke: number) => (0.92 * stroke) / 200 + 0.01;

  it("keeps its stem, every leaflet and the sand inside the tile's rounded corners, at every size", () => {
    const { stem, leaflets, leafletLength: l, leafletBulge: b, sand } = FROND_SHAPE;
    for (const t of steps) expect(inTile(quad(stem.start, stem.bend, stem.end, t), room(stem.width)), `stem ${t}`).toBe(true);
    for (const [x, y, a] of leaflets) {
      const r = (a * Math.PI) / 180;
      for (const side of [-1, 1]) for (const t of steps) {
        const [px, py] = quad([0, 0], [side * b, l / 2], [0, l], t);
        const point: [number, number] = [x + px * Math.cos(r) - py * Math.sin(r), y + px * Math.sin(r) + py * Math.cos(r)];
        expect(inTile(point, room(1.2)), `leaflet at ${x} ${t}`).toBe(true);
      }
    }
    for (const t of steps) {
      const angle = t * Math.PI * 2;
      expect(inTile([sand.cx + sand.rx * Math.cos(angle), sand.cy + sand.ry * Math.sin(angle)], 0.01), `sand ${t}`).toBe(true);
    }
    // Every size draws the same picture scaled, so one check covers 52, 74 and 120 pt alike.
  });
});
