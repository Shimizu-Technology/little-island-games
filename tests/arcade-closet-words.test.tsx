/**
 * PP1.10 (issue #233): the closet's words come from a small per-game table in presentation.ts
 * (`closetWords`), one row a game, in place of the old hard-coded Lagoon Run branch. With `PALM_3D`
 * empty, every arcade game's closet heading, button and copy is byte-identical to
 * `program/4.0`: each game's whole closet is hashed here and checked against the hash recorded on
 * `program/4.0` before the table existed. With a world switched on in a test's own set, Palm Patrol's
 * closet says "Launchers" and speaks of using a launcher, and no other game's closet changes. PP1.16
 * ships the set holding every world, Number Grove and Endless (the gate build), so the app shows the Launchers
 * closet; each test here starts from an empty set and the shipped worlds are put back afterwards.
 * Rail Parade has only its 3D game (p1.13): its closet pictures the child's Islander leading Rilla.
 * BB1.19 ships Beach Ball's switch holding World 1 and Free Play (the checkpoint), so the app shows its Paddles closet;
 * its set is held the same way.
 */
import { createHash } from "node:crypto";
import React from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OutfitCloset } from "../src/arcade/Collection";
import { StickerArt } from "../src/arcade/Art";
import { arcadeShelfArt } from "../src/arcade/shelfArt";
import { closetTitle, closetWords } from "../src/arcade/presentation";
import { arcadeGames } from "../src/arcade/registry";
import { arcadeIds, type ArcadeId } from "../src/arcade/types";
import { emptyArcadeLearner, outfitIds, outfitNames, outfitStars, type GameProgress } from "../src/arcade/progress";
import { PALM_3D } from "../src/arcade/games/palm-patrol/play/switch";
import { CARGO_3D } from "../src/arcade/games/canoe-cargo/play/switch";
import { BEACH_3D } from "../src/arcade/games/beach-ball/play/choose";
import { LAUNCHER_DESIGNS } from "../src/arcade/games/palm-patrol/three/launcherLook";
import { IslanderLookContext } from "../src/islander/lookContext";
import { defaultLook } from "../src/islander/look";

vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => true }));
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
  AccessibilityInfo: { addEventListener: () => ({ remove() {} }), isReduceMotionEnabled: async () => true, sendAccessibilityEvent: () => {} },
  Animated: {
    createAnimatedComponent: (c: unknown) => c,
    View: "AnimatedView",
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

/**
 * Each arcade game's whole closet as program/4.0 drew it (PALM_3D empty), hashed: every shape, word and label.
 * Rail Parade's is the 3D parade's, as build 26 drew it: the child's Islander leading Rilla in each outfit.
 */
const PROGRAM_4_0: Record<ArcadeId, string> = {
  "reef-builder": "1d34d08711fc64fa08e7d3424a34df72f8824797ad7a2f9ee4c62e6ff514b2d4",
  "shell-song": "74f7bd6f743c5e25f921d538a6cee5796e516243a0fb1367d2bc9ccf4abfb25a",
  "rail-parade": "0408f3219cc3b7bbf39c4affa555abed215b6c4b4a677f90152ce54d578891f5",
  "crab-crossing": "652112ace8a71af85650f9a471c3ecb2854059830f1d763ffddeefd23b95d31f",
  "palm-patrol": "d1236aa7fafb9a5cfb410c08d4cb6e263951baf5d1d7322b7a8860029da5c425",
  "beach-ball": "bc0334318c9272bf4d0e1ae85410e310f9f87263097ef9acd8eb2eab90df2633",
  "fruit-bat-flight": "44cd344540010ea139313c4a336cbbc883de6c7dd39d31afdfda123e242e8d45",
  "lagoon-run": "6791036898209e5d71d178fd53ceabf3d1816aaaac6f081856b0797a88bec8a1",
  "canoe-cargo": "fbad93723881c4b5b8689af5be5c12e433a45370097d01f884a96599638d52e7",
};

// These tests start from an empty switch and add the worlds they need; afterwards the shipped worlds go back.
const world = PALM_3D as Set<string>, shipped = [...world];
// Canoe Cargo's and Beach Ball's switches are held the same way.
const hold = CARGO_3D as Set<string>, holdShipped = [...hold];
const beach = BEACH_3D as Set<string>, beachShipped = [...beach];
beforeEach(() => { world.clear(); hold.clear(); beach.clear(); });
afterEach(() => {
  world.clear(); for (const w of shipped) world.add(w);
  hold.clear(); for (const w of holdShipped) hold.add(w);
  beach.clear(); for (const w of beachShipped) beach.add(w);
});

/** A learner with every outfit open and Sun hat chosen, so the closet shows every kind of button. */
function person(game: ArcadeId) {
  const progress: GameProgress = { stars: {}, openWorlds: ["w1"], best: 0, outfit: "sunhat", unlockedOutfits: ["island", "sunhat", "explorer"], coached: true };
  return { ...emptyArcadeLearner(), games: { [game]: progress } };
}
/** An element's type by name: a host element's own, or a component's name, never its source code. */
const typeName = (type: unknown) => (typeof type === "string" ? type : (type as { displayName?: string; name?: string }).displayName ?? (type as { name?: string }).name ?? "?");
/** Everything the closet draws, as text: each element with its own props, in order. */
function drawing(n: ReactTestInstance | string): string {
  if (typeof n === "string") return n;
  const props = Object.entries(n.props).filter(([k, v]) => k !== "children" && typeof v !== "function").sort(([a], [b]) => a.localeCompare(b));
  return `<${typeName(n.type)} ${JSON.stringify(props)}>${n.children.map(drawing).join("")}</>`;
}
const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === "string" ? c : textOf(c))).join("");
async function closet(id: ArcadeId) {
  const game = arcadeGames.find(g => g.id === id)!;
  let root: TestRenderer.ReactTestRenderer | undefined;
  await act(async () => {
    root = TestRenderer.create(<IslanderLookContext.Provider value={defaultLook}><OutfitCloset game={game} person={person(id)} onSelect={() => {}} /></IslanderLookContext.Provider>);
  });
  const tree = root!.root, text = textOf(tree), hash = createHash("sha256").update(drawing(tree)).digest("hex");
  const labels = tree.findAll(n => typeof n.props.label === "string" && typeof n.props.onPress === "function").map(n => n.props.label as string);
  const host = (prefix: string) => tree.findAll(n => typeof n.props.testID === "string" && n.props.testID.startsWith(prefix) && typeof n.type === "string").map(n => n.props.testID as string);
  const launchers = host("palm-launcher-art-"), pairs = host("palm-hero-pair"), railPairs = host("rail-hero-pair"), rillas = host("rilla-art-");
  const pokos = host("cargo-poko-art-"), alone = host("cargo-hero-alone"), badges = host("outfit-badge-");
  const islanders = tree.findAll(n => String(n.type) === "Islander").length, pictures = tree.findAll(n => String(n.type) === "Image").length;
  await act(async () => root!.unmount());
  return { text, hash, labels, launchers, pairs, railPairs, rillas, pokos, alone, badges, islanders, pictures };
}
/** program/4.0's own closetTitle, written out here so the table is checked against it and not against itself. */
const oldTitle = (game: { id: string; hero: string }) => (game.id === "lagoon-run" ? "Kites" : `Dress ${game.hero.split(" the ")[0]}`);

describe("as it ships for the gate build", () => {
  it("ships every world, Number Grove and Endless on, so Palm Patrol's closet is titled Launchers in the app", () => {
    expect(shipped).toEqual(["w1", "w2", "w3", "w4", "w5", "w6", "learn", "endless"]);
    for (const w of shipped) world.add(w);
    expect(closetTitle(arcadeGames.find(g => g.id === "palm-patrol")!)).toBe("Launchers");
  });

  it("ships Beach Ball's World 1 and Free Play on, so its closet is titled Paddles and its hero is the opponent", async () => {
    expect(beachShipped).toEqual(["w1", "endless"]);
    for (const w of beachShipped) beach.add(w);
    const game = arcadeGames.find(g => g.id === "beach-ball")!;
    expect(game.hero).toBe("Bibi, the beach-paddle opponent");
    expect(closetTitle(game)).toBe("Paddles");
    const { text } = await closet("beach-ball");
    expect(text).toContain("Paddles");
    expect(text).not.toMatch(/Dress|Bibi,/);
  });
});

describe("with PALM_3D empty", () => {
  it("draws every arcade game's closet byte for byte as program/4.0 did, Rail Parade's as the 3D parade's", async () => {
    expect(arcadeGames.map(g => g.id).sort()).toEqual([...arcadeIds].sort());
    const now: Record<string, string> = {};
    for (const id of arcadeIds) now[id] = (await closet(id)).hash;
    expect(now).toEqual(PROGRAM_4_0);
  });

  it("keeps Rail Parade's closet words, picturing the child's Islander leading Rilla in each outfit", async () => {
    const shipped = await closet("rail-parade");
    expect(shipped.text).toContain("Dress Rilla");
    expect(shipped.text).toContain("Outfits open with your stars.");
    expect(shipped.labels).toEqual([`${outfitNames.island}, choose outfit`, `${outfitNames.sunhat}, wearing`, `${outfitNames.explorer}, choose outfit`, `${outfitNames.starlight}, opens at ${outfitStars.starlight} stars`]);
    expect(shipped.railPairs).toHaveLength(4);
    expect(shipped.rillas).toEqual(outfitIds.map(id => `rilla-art-${id}`));
    expect(shipped.islanders).toBe(4);
  });

  it("gives every game program/4.0's closet title on the map button and the sheet", () => {
    for (const game of arcadeGames) expect(closetTitle(game), game.id).toBe(oldTitle(game));
  });

  it("has a row only for games with their own words, and Palm Patrol's, Fruit Bat Flight's and Canoe Cargo's rows are empty", async () => {
    expect(Object.keys(closetWords).sort()).toEqual(["beach-ball", "canoe-cargo", "fruit-bat-flight", "lagoon-run", "palm-patrol", "rail-parade"]);
    // Rail Parade's row keeps its outfit words and pictures the Islander leading Rilla.
    expect(closetWords["rail-parade"]!()).toMatchObject({ title: "Dress Rilla", picture: "pair" });
    expect(closetWords["palm-patrol"]!()).toBeUndefined();
    // Fruit Bat Flight's Gliders words come only at its step 2 (tests/flight-gliders.test.tsx).
    expect(closetWords["fruit-bat-flight"]!()).toBeUndefined();
    expect(closetWords["canoe-cargo"]!()).toBeUndefined();
    expect(closetWords["lagoon-run"]!()!.title).toBe("Kites");
    // Beach Ball's row speaks of paddles only with a world on (tests/beach-paddle-pictures.test.tsx); empty, it is today's outfit closet.
    expect(closetWords["beach-ball"]!()).toMatchObject({ title: "Dress Bibi", verb: "wear", choose: "Wear it" });
    expect(closetWords["beach-ball"]!()!.picture).toBeUndefined();
  });
});

describe("with a world switched on in the test's own set, starting from an empty set", () => {
  it("titles Palm Patrol's closet Launchers and speaks of using one, for any switched-on world", async () => {
    for (const on of ["w1", "endless", "w4"]) {
      world.clear();
      world.add(on);
      const palm = arcadeGames.find(g => g.id === "palm-patrol")!;
      expect(closetTitle(palm), on).toBe("Launchers");
      const { text, labels } = await closet("palm-patrol");
      expect(text).toContain("Launchers");
      expect(text).toContain("Launchers open with your stars. Your Islander uses one to toss nets.");
      expect(text).not.toMatch(/wear|outfit|Dress/i);
      expect(text).toContain("Using");
      expect(text).toContain("Use it");
      for (const id of outfitIds) expect(text).toContain(LAUNCHER_DESIGNS[id].name);
      expect(labels).toEqual([
        `${LAUNCHER_DESIGNS.island.name}, choose launcher`,
        `${LAUNCHER_DESIGNS.sunhat.name}, using`,
        `${LAUNCHER_DESIGNS.explorer.name}, choose launcher`,
        `${LAUNCHER_DESIGNS.starlight.name}, opens at ${outfitStars.starlight} stars`,
      ]);
    }
  });

  it("draws the four launcher and basket designs, each with the child's Islander", async () => {
    world.add("w1");
    const { launchers, pairs, islanders } = await closet("palm-patrol");
    expect(launchers).toEqual(outfitIds.map(id => `palm-launcher-art-${id}`));
    expect(pairs).toHaveLength(4);
    expect(islanders).toBe(4);
  });

  it("changes no other game's closet: only Palm Patrol's words and pictures switch on", async () => {
    const rail = (await closet("rail-parade")).hash;
    world.add("w1");
    for (const id of arcadeIds) {
      const game = arcadeGames.find(g => g.id === id)!;
      if (id === "palm-patrol") {
        expect((await closet(id)).hash).not.toBe(PROGRAM_4_0[id]);
        continue;
      }
      // Rail Parade's closet stays as it ships (every mode on); every other is program/4.0's.
      expect((await closet(id)).hash, id).toBe(id === "rail-parade" ? rail : PROGRAM_4_0[id]);
      expect(closetTitle(game), id).toBe(oldTitle(game));
    }
  });
});

describe("with a Canoe Cargo world switched on in the test's own set, starting from an empty set", () => {
  it("draws Poko himself in each outfit as it ships (every world, Number Voyage and Endless)", async () => {
    expect(holdShipped).toEqual(["w1", "w2", "w3", "w4", "w5", "w6", "learn", "endless"]);
    for (const w of holdShipped) hold.add(w);
    expect(closetTitle(arcadeGames.find(g => g.id === "canoe-cargo")!)).toBe("Dress Poko");
    expect((await closet("canoe-cargo")).pokos).toEqual(outfitIds.map(id => `cargo-poko-art-${id}`));
  });

  it("keeps \"Dress Poko\" and today's outfit words, and draws Poko himself in each outfit in place of the canoe and its badge", async () => {
    for (const on of ["w1", "endless", "learn"]) {
      hold.clear();
      hold.add(on);
      const cargo = arcadeGames.find(g => g.id === "canoe-cargo")!;
      expect(cargo.hero).toBe("Poko the cargo captain");
      expect(closetTitle(cargo), on).toBe("Dress Poko");
      const { text, labels, pokos, alone, badges, islanders, pictures, hash } = await closet("canoe-cargo");
      expect(hash, on).not.toBe(PROGRAM_4_0["canoe-cargo"]);
      expect(text).toContain("Dress Poko");
      expect(text).toContain("Outfits open with your stars.");
      expect(labels).toEqual([`${outfitNames.island}, choose outfit`, `${outfitNames.sunhat}, wearing`, `${outfitNames.explorer}, choose outfit`, `${outfitNames.starlight}, opens at ${outfitStars.starlight} stars`]);
      expect(pokos).toEqual(outfitIds.map(id => `cargo-poko-art-${id}`));
      expect(alone).toHaveLength(4);
      // Poko alone: no Islander, no canoe shelf picture and no outfit badge in the closet.
      expect(islanders).toBe(0);
      expect(pictures).toBe(0);
      expect(badges).toEqual([]);
    }
  });

  it("changes no other game's closet: only Canoe Cargo's pictures switch on", async () => {
    const rail = (await closet("rail-parade")).hash;
    hold.add("w1");
    hold.add("endless");
    for (const id of arcadeIds.filter(id => id !== "canoe-cargo")) {
      const game = arcadeGames.find(g => g.id === id)!;
      expect((await closet(id)).hash, id).toBe(id === "rail-parade" ? rail : PROGRAM_4_0[id]);
      expect(closetTitle(game), id).toBe(oldTitle(game));
    }
  });
});

describe("the shelf and Home icon, and the stickers", () => {
  /** A sticker as drawn, hashed: every shape, word and prop. */
  async function sticker(id: "coconut" | "sun-coral") {
    let root: TestRenderer.ReactTestRenderer | undefined;
    await act(async () => { root = TestRenderer.create(<StickerArt id={id} size={84} />); });
    const hash = createHash("sha256").update(drawing(root!.root)).digest("hex");
    await act(async () => root!.unmount());
    return hash;
  }

  it("keeps today's shelf and Home picture for Palm Patrol until a world is switched on, and every other game's always", () => {
    // Rail Parade always draws its own (tests/rail-rilla-pictures.test.tsx).
    expect(arcadeShelfArt("rail-parade", 74)).toBeDefined();
    for (const id of arcadeIds.filter(id => id !== "rail-parade")) expect(arcadeShelfArt(id, 74), id).toBeUndefined();
    world.add("w1");
    expect(arcadeShelfArt("palm-patrol", 74)).toBeDefined();
    for (const id of arcadeIds.filter(id => id !== "palm-patrol" && id !== "rail-parade")) expect(arcadeShelfArt(id, 74), id).toBeUndefined();
  });

  it('draws the "coconut" and "sun-coral" stickers byte for byte the same with a world switched on', async () => {
    for (const id of ["coconut", "sun-coral"] as const) {
      const off = await sticker(id);
      world.add("w1");
      world.add("endless");
      expect(await sticker(id), id).toBe(off);
      world.clear();
    }
  });
});
