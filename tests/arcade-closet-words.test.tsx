/**
 * PP1.10 (issue #233): the closet's words come from a small per-game table in presentation.ts
 * (`closetWords`), one row a game, in place of the old hard-coded Lagoon Run branch. Every arcade game's
 * closet heading, button and copy is byte-identical to `program/4.0`: each game's whole closet is hashed
 * here and checked against the hash recorded on `program/4.0` before the table existed. Palm Patrol has
 * only its 3D game (PP1.17): its closet says "Launchers" and speaks of using a launcher. Rail Parade has
 * only its 3D game (p1.13): its closet pictures the child's Islander leading Rilla.

 * Beach Ball has only its 3D game (BB1.25): its closet is titled Paddles, as program/4.0 drew it with every world
 * on, and the hash below for it was recorded from that shipped closet at d1ed535c.
 *
 * splash p1.01 (issue #469): a closet row can use the verb "carry", for a thing the Islander holds, with its own
 * buttons ("Carry it", "Carrying"). No game uses it yet: all nine closets are pinned as they ship, and a test-only
 * Baskets row shows a carry closet never says "wear".
 *
 * Fruit Bat A2.6 (issue #466): at Fruit Bat's step 2 with the ride (every mode on its new flight and riding), its row
 * is the Saddles closet, verb "ride". Fruit Bat ships step 2 (its gate build), so as it ships its closet is "Saddles";
 * with its switches emptied (`flightOff`) the row gives nothing and its closet is program/4.0's "Dress Tavi".
 */
import { createHash } from "node:crypto";
import React from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OutfitCloset } from "../src/arcade/Collection";
import { StickerArt } from "../src/arcade/Art";
import { arcadeShelfArt } from "../src/arcade/shelfArt";
import { carryButtons, closetCopy, closetTitle, closetWords, type ClosetWords } from "../src/arcade/presentation";
import { arcadeGames } from "../src/arcade/registry";
import { playableArcadeIds, type ArcadeId, type PlayableArcadeId } from "../src/arcade/types";
import { emptyArcadeLearner, outfitIds, outfitNames, outfitStars, type GameProgress } from "../src/arcade/progress";
import { FLIGHT_3D, RIDE_LOOK } from "../src/arcade/games/fruit-bat-flight/play/switch";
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
 * Each arcade game's whole closet as program/4.0 drew it, hashed: every shape, word and label.
 * Rail Parade's is the 3D parade's, as build 26 drew it: the child's Islander leading Rilla in each outfit.
 * Palm Patrol's is the 3D grove's Launchers closet, as program/4.0 drew it at 7849e9fb with every world on.
 */
const PROGRAM_4_0: Record<PlayableArcadeId, string> = {
  "reef-builder": "1d34d08711fc64fa08e7d3424a34df72f8824797ad7a2f9ee4c62e6ff514b2d4",
  "shell-song": "74f7bd6f743c5e25f921d538a6cee5796e516243a0fb1367d2bc9ccf4abfb25a",
  "rail-parade": "0408f3219cc3b7bbf39c4affa555abed215b6c4b4a677f90152ce54d578891f5",
  "crab-crossing": "652112ace8a71af85650f9a471c3ecb2854059830f1d763ffddeefd23b95d31f",
  "palm-patrol": "85667ad62ec3a72dfc722aabe17a4f98099126f5646ca69d3d8aafe12c768fb2",
  // Beach Ball's Paddles closet as program/4.0 shipped it at d1ed535c, every world on; with the switch empty it drew
  // the Dress Bibi closet, bc0334318c9272bf4d0e1ae85410e310f9f87263097ef9acd8eb2eab90df2633, which BB1.25 retired.
  "beach-ball": "3f7eba7b9ddd1012c7adb18e211cbd81bc72a96529530846a32e9d21e90709f2",
  "fruit-bat-flight": "44cd344540010ea139313c4a336cbbc883de6c7dd39d31afdfda123e242e8d45",
  "lagoon-run": "6791036898209e5d71d178fd53ceabf3d1816aaaac6f081856b0797a88bec8a1",
  "canoe-cargo": "fbad93723881c4b5b8689af5be5c12e433a45370097d01f884a96599638d52e7",
};

/** Fruit Bat's two switches, emptied for `fn` and put back as shipped after: its closet and shelf as program/4.0 drew them. */
async function flightOff<T>(fn: () => T | Promise<T>): Promise<T> {
  const sets = [FLIGHT_3D, RIDE_LOOK] as Set<string>[], shipped = sets.map(set => [...set]);
  for (const set of sets) set.clear();
  try {
    return await fn();
  } finally {
    sets.forEach((set, i) => { for (const mode of shipped[i]) set.add(mode); });
  }
}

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
/**
 * program/4.0's own closetTitle, written out here so the table is checked against it and not against itself.
 * Palm Patrol's is "Launchers", the 3D grove's, and Beach Ball's "Paddles", the 3D beach's, as program/4.0 titled
 * them with every world on.
 */
const oldTitle = (game: { id: string; hero: string }) => (game.id === "lagoon-run" ? "Kites" : game.id === "palm-patrol" ? "Launchers" : game.id === "beach-ball" ? "Paddles" : `Dress ${game.hero.split(" the ")[0]}`);

describe("as it ships", () => {
  it("titles Beach Ball's closet Paddles and names its hero as the opponent", async () => {
    const game = arcadeGames.find(g => g.id === "beach-ball")!;
    expect(game.hero).toBe("Bibi, the beach-paddle opponent");
    expect(closetTitle(game)).toBe("Paddles");
    const { text } = await closet("beach-ball");
    expect(text).toContain("Paddles");
    expect(text).not.toMatch(/Dress|Bibi,/);
  });
});

describe("every game's closet", () => {
  it("draws every arcade game's closet byte for byte as program/4.0 did, Rail Parade's, Palm Patrol's and Beach Ball's as their 3D games', and Canoe Cargo's as Poko's", async () => {
    expect(arcadeGames.map(g => g.id).sort()).toEqual([...playableArcadeIds].sort());
    const now: Record<string, string> = {};
    // Fruit Bat ships its step 2 closet (Saddles, below), so its program/4.0 closet is drawn with its switches emptied.
    for (const id of playableArcadeIds) now[id] = id === "fruit-bat-flight" ? await flightOff(async () => (await closet(id)).hash) : (await closet(id)).hash;
    const { "canoe-cargo": cargo, ...others } = now, { "canoe-cargo": cargoBefore, ...before } = PROGRAM_4_0;
    expect(others).toEqual(before);
    // Canoe Cargo's closet draws Poko in each outfit (below), no longer program/4.0's canoe.
    expect(cargo).not.toBe(cargoBefore);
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

  it("gives every game program/4.0's closet title on the map button and the sheet", async () => {
    for (const game of arcadeGames) expect(closetTitle(game), game.id).toBe(game.id === "fruit-bat-flight" ? "Saddles" : oldTitle(game));
    // Fruit Bat's is program/4.0's with its switches emptied; as it ships (step 2) it is "Saddles".
    const flight = arcadeGames.find(g => g.id === "fruit-bat-flight")!;
    const off = await flightOff(() => ({ title: closetTitle(flight), old: oldTitle(flight) }));
    expect(off.title).toBe(off.old);
    expect(off.title).toBe("Dress Tavi");
  });

  it("has a row only for games with their own words; Fruit Bat Flight's is Saddles as shipped, and empty with its switches off", async () => {
    expect(Object.keys(closetWords).sort()).toEqual(["beach-ball", "canoe-cargo", "fruit-bat-flight", "lagoon-run", "palm-patrol", "rail-parade"]);
    // Rail Parade's row keeps its outfit words and pictures the Islander leading Rilla.
    expect(closetWords["rail-parade"]!()).toMatchObject({ title: "Dress Rilla", picture: "pair" });
    // Palm Patrol's row speaks of launchers and pictures each with the child's Islander.
    expect(closetWords["palm-patrol"]!()).toMatchObject({ title: "Launchers", verb: "use", picture: "pair" });
    // Fruit Bat Flight's row gives nothing with its switches emptied; it ships step 2, where it is the Saddles row (below).
    expect(await flightOff(() => closetWords["fruit-bat-flight"]!())).toBeUndefined();
    expect(closetWords["fruit-bat-flight"]!()).toMatchObject({ title: "Saddles", verb: "ride" });
    // Canoe Cargo's row keeps the outfit words and pictures Poko alone.
    expect(closetWords["canoe-cargo"]!()).toMatchObject({ title: "Dress Poko", verb: "wear", choose: "Wear it", picture: "alone" });
    expect(closetWords["lagoon-run"]!()!.title).toBe("Kites");
    // Beach Ball's row speaks of paddles and pictures each paddle alone (tests/beach-paddle-pictures.test.tsx).
    expect(closetWords["beach-ball"]!()).toMatchObject({
      title: "Paddles", verb: "use", intro: "Paddles open with your stars. Your Islander uses the one you choose.",
      choose: "Use it", chosen: "Using", chooseLabel: "choose paddle", chosenLabel: "using", picture: "alone",
    });
  });
});

describe("Palm Patrol's Launchers closet", () => {
  it("titles Palm Patrol's closet Launchers and speaks of using one", async () => {
    const palm = arcadeGames.find(g => g.id === "palm-patrol")!;
    expect(closetTitle(palm)).toBe("Launchers");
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
  });

  it("draws the four launcher and basket designs, each with the child's Islander", async () => {
    const { launchers, pairs, islanders } = await closet("palm-patrol");
    expect(launchers).toEqual(outfitIds.map(id => `palm-launcher-art-${id}`));
    expect(pairs).toHaveLength(4);
    expect(islanders).toBe(4);
  });
});

describe("Canoe Cargo's closet", () => {
  it("keeps \"Dress Poko\" and the outfit words, and draws Poko himself in each outfit in place of the canoe and its badge", async () => {
    const cargo = arcadeGames.find(g => g.id === "canoe-cargo")!;
    expect(cargo.hero).toBe("Poko the cargo captain");
    expect(closetTitle(cargo)).toBe("Dress Poko");
    const { text, labels, pokos, alone, badges, islanders, pictures, hash } = await closet("canoe-cargo");
    expect(hash).not.toBe(PROGRAM_4_0["canoe-cargo"]);
    expect(text).toContain("Dress Poko");
    expect(text).toContain("Outfits open with your stars.");
    expect(labels).toEqual([`${outfitNames.island}, choose outfit`, `${outfitNames.sunhat}, wearing`, `${outfitNames.explorer}, choose outfit`, `${outfitNames.starlight}, opens at ${outfitStars.starlight} stars`]);
    expect(pokos).toEqual(outfitIds.map(id => `cargo-poko-art-${id}`));
    expect(alone).toHaveLength(4);
    // Poko alone: no Islander, no canoe shelf picture and no outfit badge in the closet.
    expect(islanders).toBe(0);
    expect(pictures).toBe(0);
    expect(badges).toEqual([]);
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

  it("gives Palm Patrol, Rail Parade and Fruit Bat Flight their own shelf and Home picture, and keeps every other game's", async () => {
    // Rail Parade always draws its own (tests/rail-rilla-pictures.test.tsx), and so does Palm Patrol.
    for (const id of ["palm-patrol", "rail-parade"] as const) expect(arcadeShelfArt(id, 74), id).toBeDefined();
    for (const id of playableArcadeIds.filter(id => !["palm-patrol", "rail-parade", "fruit-bat-flight"].includes(id))) expect(arcadeShelfArt(id, 74), id).toBeUndefined();
    // Fruit Bat draws its own at step 2, as it ships (tests/flight-saddles.test.tsx), and program/4.0's picture with its switches emptied.
    expect(arcadeShelfArt("fruit-bat-flight", 74)).toBeDefined();
    expect(await flightOff(() => arcadeShelfArt("fruit-bat-flight", 74))).toBeUndefined();
  });

  it('draws the "coconut" and "sun-coral" stickers byte for byte as program/4.0 did', async () => {
    // Hashed on program/4.0 at 7849e9fb, before the 2D Palm Patrol was retired.
    expect(await sticker("coconut")).toBe("f3825c42574f52a36f6a807e4e1561fee076f2b431a41aa10bb62997efc19e0c");
    expect(await sticker("sun-coral")).toBe("f5230b3a804cb3c658937efb31d16a307865381e01abedfb9e58fe1c716cbc70");
  });
});

describe("today's nine closets, as they ship", () => {
  /**
   * These hash each game's whole closet as it ships, every shape, word and label, recorded when the closet verb "carry"
   * was added. Beach Ball's is its 3D game's alone, since BB1.25 removed its switch. Canoe Cargo's is Poko's own closet,
   * and the eight others match program/4.0's, Beach Ball's as its Paddles closet. Fruit Bat's is its step 2 Saddles
   * closet, recorded when it shipped step 2 (its program/4.0 closet is checked above with its switches emptied).
   */
  const SHIPPED: Record<PlayableArcadeId, string> = {
    "reef-builder": "1d34d08711fc64fa08e7d3424a34df72f8824797ad7a2f9ee4c62e6ff514b2d4",
    "shell-song": "74f7bd6f743c5e25f921d538a6cee5796e516243a0fb1367d2bc9ccf4abfb25a",
    "rail-parade": "0408f3219cc3b7bbf39c4affa555abed215b6c4b4a677f90152ce54d578891f5",
    "crab-crossing": "652112ace8a71af85650f9a471c3ecb2854059830f1d763ffddeefd23b95d31f",
    "palm-patrol": "85667ad62ec3a72dfc722aabe17a4f98099126f5646ca69d3d8aafe12c768fb2",
    "beach-ball": "3f7eba7b9ddd1012c7adb18e211cbd81bc72a96529530846a32e9d21e90709f2",
    "fruit-bat-flight": "71f050ef250d5af2be0f5a17f61f5e61430b7df7c37752c9815c8f6af25fea79",
    "lagoon-run": "6791036898209e5d71d178fd53ceabf3d1816aaaac6f081856b0797a88bec8a1",
    "canoe-cargo": "5e5cdad1ad5969908648f84e0ecd9fc00d978393824ba62920e565126964a74f",
  };
  /** How each game's closet says the child takes up an unlock, as it ships. No game carries yet. */
  const VERBS: Record<PlayableArcadeId, ClosetWords["verb"]> = {
    "reef-builder": "wear", "shell-song": "wear", "rail-parade": "wear", "crab-crossing": "wear", "palm-patrol": "use",
    "beach-ball": "use", "fruit-bat-flight": "ride", "lagoon-run": "fly", "canoe-cargo": "wear",
  };

  it("draws all nine closets as they ship, each with its own words and verb, and none says carry", async () => {
    const now: Record<string, string> = {}, verbs: Record<string, string> = {};
    for (const game of arcadeGames) {
      const drawn = await closet(game.id);
      now[game.id] = drawn.hash;
      verbs[game.id] = closetCopy(game).verb;
      expect(drawn.text, game.id).not.toMatch(/carry|carrying/i);
    }
    expect(Object.keys(now).sort()).toEqual([...playableArcadeIds].sort());
    expect(now).toEqual(SHIPPED);
    expect(verbs).toEqual(VERBS);
  });
});

describe("a closet that says carry", () => {
  /** A test-only Baskets row, borrowing a game with no closet row of its own; it is removed again after each test. */
  const borrowed = "reef-builder" as const;
  const baskets = (): ClosetWords => ({
    title: "Baskets", intro: "Baskets open with your stars. Your Islander carries the one you choose.", name: id => outfitNames[id],
    chooseLabel: "choose basket", ...carryButtons,
  });
  beforeEach(() => { expect(closetWords[borrowed]).toBeUndefined(); closetWords[borrowed] = baskets; });
  afterEach(() => { delete closetWords[borrowed]; });

  it("gives the carry verb its own buttons and screen-reader words, never wear", () => {
    expect(carryButtons).toEqual({ verb: "carry", choose: "Carry it", chosen: "Carrying", chosenLabel: "carrying" });
    const words = closetCopy(arcadeGames.find(g => g.id === borrowed)!);
    expect(words).toMatchObject({ title: "Baskets", verb: "carry", choose: "Carry it", chosen: "Carrying", chosenLabel: "carrying" });
  });

  it("draws a carry closet that says carry on every button and label, and never wear, outfit or Dress", async () => {
    const { text, labels } = await closet(borrowed);
    expect(text).toContain("Baskets");
    expect(text).toContain("Carry it");
    expect(text).toContain("Carrying");
    expect(text).not.toMatch(/wear|outfit|Dress/i);
    expect(labels).toEqual([
      `${outfitNames.island}, choose basket`,
      `${outfitNames.sunhat}, carrying`,
      `${outfitNames.explorer}, choose basket`,
      `${outfitNames.starlight}, opens at ${outfitStars.starlight} stars`,
    ]);
  });
});

describe("Fruit Bat Flight's closet at its step 2, with the ride", () => {
  const EVERY = ["w1", "w2", "w3", "w4", "w5", "w6", "learn", "endless"];
  const flight = FLIGHT_3D as Set<string>, ride = RIDE_LOOK as Set<string>;
  const shipped = { flight: [...flight], ride: [...ride] };
  const put = (set: Set<string>, modes: readonly string[]) => { set.clear(); for (const m of modes) set.add(m); };
  afterEach(() => { put(flight, shipped.flight); put(ride, shipped.ride); });

  it("is the Saddles row, verb ride, only when every mode plays the new flight and rides", async () => {
    // As it ships (step 2), every mode is in both switches: the pin above holds the Saddles closet and "ride".
    expect([...flight]).toEqual(EVERY);
    expect([...ride]).toEqual(EVERY);
    expect(closetWords["fruit-bat-flight"]!()).toMatchObject({ title: "Saddles", verb: "ride" });
    // At the look checkpoint (step 1: World 1 and Endless), the row gives nothing.
    put(flight, ["w1", "endless"]);
    put(ride, ["w1", "endless"]);
    expect(closetWords["fruit-bat-flight"]!()).toBeUndefined();
    put(flight, EVERY);
    put(ride, EVERY);
    const game = arcadeGames.find(g => g.id === "fruit-bat-flight")!;
    expect(closetWords["fruit-bat-flight"]!()).toMatchObject({ title: "Saddles", verb: "ride", choose: "Ride on it", chosen: "Riding", chooseLabel: "choose saddle", chosenLabel: "riding", picture: "pair" });
    expect(closetTitle(game)).toBe("Saddles");
    const { text, labels } = await closet("fruit-bat-flight");
    expect(text).toContain("Saddles open with your stars. Your Islander rides Tavi on the one you choose.");
    expect(text).not.toMatch(/wear|outfit|Dress|carry|glider/i);
    expect(labels).toEqual(["Pandanus Weave, choose saddle", "Sunrise Weave, riding", "Reef Weave, choose saddle", `Night Sky Weave, opens at ${outfitStars.starlight} stars`]);
    // One mode short of riding is not step 2's ride.
    ride.delete("learn");
    expect(closetCopy(game).verb).not.toBe("ride");
  });
});
