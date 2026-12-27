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
 * buttons ("Carry it", "Carrying"). All nine closets are pinned as they ship, and a test-only Baskets row shows a carry
 * closet never says "wear".
 *
 * order p1.12 (issue #508): Tall Order's row uses it. Its closet is "Trays", its words say carry, and none names
 * Rio. With its switch on it ships, so it is drawn beside the nine with its own hash, and its closet is checked by
 * itself below as well.
 *
 * splash p1.16 (issue #484): Fruit Splash's row uses it too. Its closet is "Baskets", its words say carry, and none
 * names Flip. With its switch on (splash p1.19) it ships, so it is drawn beside the nine with its own hash, and its
 * closet is checked by itself below as well.
 *
 * Fruit Bat A2.6 (issue #466): at Fruit Bat's step 2 with the ride (every mode on its new flight and riding), its row
 * is the Saddles closet, verb "ride". Fruit Bat ships step 2, so as it ships its closet is "Saddles". Since its 2D
 * game went (p1.13), program/4.0's "Dress Tavi" closet is gone too, and the glider era's "Gliders" with the glider
 * (p1.13b).
 *
 * reef rb1.15 (issue #589): Reef Builder's row keeps the outfit words ("Dress Pip", from the registry's hero) and
 * pictures Pip alone in each outfit, where program/4.0 drew the shelf picture in an outfit ring (spec R15). Only Reef
 * Builder's shipped hash changes; its program/4.0 hash stays below as the closet it replaced. The test-only Baskets row
 * now borrows Shell Song, a game with no closet row of its own.
 *
 * song ss1.15 (issue #614): Shell Song's row keeps the outfit words ("Dress Mina", from the registry's hero) and
 * pictures Mina alone in each outfit, where program/4.0 drew the shelf picture in an outfit ring (ruling H8). The closet
 * is not decided by level, so this changes even with `SONG_3D` empty. Only Shell Song's shipped hash changes; its
 * program/4.0 hash stays below as the closet it replaced. The test-only Baskets row now borrows Crab Crossing, a game
 * with no closet row of its own.
 */
import { createHash } from "node:crypto";
import React from "react";
import TestRenderer, { act, type ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OutfitCloset } from "../src/arcade/Collection";
import { StickerArt } from "../src/arcade/Art";
import { arcadeShelfArt } from "../src/arcade/shelfArt";
import { carryButtons, closetCopy, closetTitle, closetWords, type ClosetWords } from "../src/arcade/presentation";
import { allArcadeGames, arcadeGames } from "../src/arcade/registry";
import { tallOrderGame } from "../src/arcade/games/tall-order/play/game";
import { playableArcadeIds, type ArcadeGame, type ArcadeId, type PlayableArcadeId } from "../src/arcade/types";
import { emptyArcadeLearner, outfitIds, outfitNames, outfitStars, type GameProgress } from "../src/arcade/progress";
import { LAUNCHER_DESIGNS } from "../src/arcade/games/palm-patrol/three/launcherLook";
import { BASKET_DESIGNS } from "../src/arcade/games/fruit-splash/three/basketLook";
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
  // program/4.0 had no Tall Order. Its Trays closet, as the switch-on draws it, is its own expectation below.
  "tall-order": "38a30c3c972e3d5d267829a783dc73ebeee50bef5c2b2fe796821aa168bfac86",
  // program/4.0 had no Fruit Splash. Its Baskets closet, as the switch-on draws it with splash p1.20's lighter Flip, is
  // its own expectation below.
  "fruit-splash": "d4178b83db70102f174ee798e278b8d623701c8e3fa12db09c152953f41bad5d",
};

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
  const pips = host("reef-pip-art-"), pipAlone = host("reef-hero-alone"), kikos = host("kiko-art-");
  const minas = host("song-mina-art-"), minaAlone = host("song-hero-alone");
  const islanders = tree.findAll(n => String(n.type) === "Islander").length, pictures = tree.findAll(n => String(n.type) === "Image").length;
  await act(async () => root!.unmount());
  return { text, hash, labels, launchers, pairs, railPairs, rillas, pokos, alone, badges, islanders, pictures, pips, pipAlone, kikos, minas, minaAlone };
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
  it("draws every arcade game's closet byte for byte as program/4.0 did, Rail Parade's, Palm Patrol's and Beach Ball's as their 3D games', Canoe Cargo's as Poko's and Fruit Bat's as its Saddles", async () => {
    expect(arcadeGames.map(g => g.id).sort()).toEqual([...playableArcadeIds].sort());
    const now: Record<string, string> = {};
    for (const id of playableArcadeIds) now[id] = (await closet(id)).hash;
    const { "canoe-cargo": cargo, "fruit-bat-flight": bat, "tall-order": trays, "fruit-splash": baskets, "reef-builder": reef, "shell-song": song, ...others } = now, { "canoe-cargo": cargoBefore, "fruit-bat-flight": batBefore, "tall-order": traysNow, "fruit-splash": basketsNow, "reef-builder": reefBefore, "shell-song": songBefore, ...before } = PROGRAM_4_0;
    expect(others).toEqual(before);
    // Tall Order's Trays closet, new with its switch-on.
    expect(trays).toBe(traysNow);
    // Fruit Splash's Baskets closet, new with its switch-on.
    expect(baskets).toBe(basketsNow);
    // Canoe Cargo's closet draws Poko in each outfit (below), no longer program/4.0's canoe.
    expect(cargo).not.toBe(cargoBefore);
    // Fruit Bat's is its Saddles closet (pinned below), since program/4.0's "Dress Tavi" went with the 2D game (p1.13).
    expect(bat).not.toBe(batBefore);
    // Reef Builder's closet draws Pip in each outfit (below), no longer program/4.0's shelf picture in a ring.
    expect(reef).not.toBe(reefBefore);
    // Shell Song's closet draws Mina in each outfit (below), no longer program/4.0's shelf picture in a ring.
    expect(song).not.toBe(songBefore);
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
    for (const game of arcadeGames) expect(closetTitle(game), game.id).toBe(game.id === "fruit-bat-flight" ? "Saddles" : game.id === "tall-order" ? "Trays" : game.id === "fruit-splash" ? "Baskets" : oldTitle(game));
    // Fruit Bat's was program/4.0's "Dress Tavi"; it is "Saddles". Tall Order, new since program/4.0, has "Trays", and
    // Fruit Splash, also new, has "Baskets".
  });

  it("has a row only for games with their own words; Fruit Bat Flight's is Saddles", async () => {
    expect(Object.keys(closetWords).sort()).toEqual(["beach-ball", "canoe-cargo", "fruit-bat-flight", "fruit-splash", "lagoon-run", "palm-patrol", "rail-parade", "reef-builder", "shell-song", "tall-order"]);
    // Tall Order's row is the Trays closet and Fruit Splash's the Baskets closet, the only two that say carry (below).
    expect(closetWords["tall-order"]!()).toMatchObject({ title: "Trays", ...carryButtons, chooseLabel: "choose tray", picture: "pair" });
    expect(closetWords["fruit-splash"]!()).toMatchObject({ title: "Baskets", ...carryButtons, chooseLabel: "choose basket", picture: "pair" });
    expect(Object.entries(closetWords).filter(([, row]) => row?.()?.verb === "carry").map(([id]) => id)).toEqual(["tall-order", "fruit-splash"]);
    // Rail Parade's row keeps its outfit words and pictures the Islander leading Rilla.
    expect(closetWords["rail-parade"]!()).toMatchObject({ title: "Dress Rilla", picture: "pair" });
    // Palm Patrol's row speaks of launchers and pictures each with the child's Islander.
    expect(closetWords["palm-patrol"]!()).toMatchObject({ title: "Launchers", verb: "use", picture: "pair" });
    // Fruit Bat Flight's row is the Saddles row (below).
    expect(closetWords["fruit-bat-flight"]!()).toMatchObject({ title: "Saddles", verb: "ride" });
    // Canoe Cargo's row keeps the outfit words and pictures Poko alone.
    expect(closetWords["canoe-cargo"]!()).toMatchObject({ title: "Dress Poko", verb: "wear", choose: "Wear it", picture: "alone" });
    // Reef Builder's row keeps the outfit words and pictures Pip alone.
    expect(closetWords["reef-builder"]!()).toMatchObject({ title: "Dress Pip", verb: "wear", intro: "Outfits open with your stars.", choose: "Wear it", chosen: "Wearing", chooseLabel: "choose outfit", chosenLabel: "wearing", picture: "alone" });
    // Shell Song's row keeps the outfit words and pictures Mina alone.
    expect(closetWords["shell-song"]!()).toMatchObject({ title: "Dress Mina", verb: "wear", intro: "Outfits open with your stars.", choose: "Wear it", chosen: "Wearing", chooseLabel: "choose outfit", chosenLabel: "wearing", picture: "alone" });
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

describe("Reef Builder's closet", () => {
  it("keeps \"Dress Pip\" and the outfit words, and draws Pip alone in each outfit in place of the shelf picture and its badge", async () => {
    const reef = arcadeGames.find(g => g.id === "reef-builder")!;
    expect(reef.hero).toBe("Pip the reef fish");
    expect(closetTitle(reef)).toBe("Dress Pip");
    const { text, labels, pips, pipAlone, badges, islanders, pictures, kikos, hash } = await closet("reef-builder");
    expect(hash).not.toBe(PROGRAM_4_0["reef-builder"]);
    expect(text).toContain("Dress Pip");
    expect(text).toContain("Outfits open with your stars.");
    expect(labels).toEqual([`${outfitNames.island}, choose outfit`, `${outfitNames.sunhat}, wearing`, `${outfitNames.explorer}, choose outfit`, `${outfitNames.starlight}, opens at ${outfitStars.starlight} stars`]);
    expect(pips).toEqual(outfitIds.map(id => `reef-pip-art-${id}`));
    expect(pipAlone).toHaveLength(4);
    // Pip alone: no Islander, no Kiko, no shelf picture and no outfit badge in the closet.
    expect(islanders).toBe(0);
    expect(kikos).toEqual([]);
    expect(pictures).toBe(0);
    expect(badges).toEqual([]);
  });
});

describe("Shell Song's closet", () => {
  it("keeps \"Dress Mina\" and the outfit words, and draws Mina alone in each outfit in place of the shelf picture and its badge", async () => {
    const song = arcadeGames.find(g => g.id === "shell-song")!;
    expect(song.hero).toBe("Mina the singing shell");
    expect(closetTitle(song)).toBe("Dress Mina");
    const { text, labels, minas, minaAlone, badges, islanders, pictures, kikos, hash } = await closet("shell-song");
    expect(hash).not.toBe(PROGRAM_4_0["shell-song"]);
    expect(text).toContain("Dress Mina");
    expect(text).toContain("Outfits open with your stars.");
    expect(labels).toEqual([`${outfitNames.island}, choose outfit`, `${outfitNames.sunhat}, wearing`, `${outfitNames.explorer}, choose outfit`, `${outfitNames.starlight}, opens at ${outfitStars.starlight} stars`]);
    expect(minas).toEqual(outfitIds.map(id => `song-mina-art-${id}`));
    expect(minaAlone).toHaveLength(4);
    // Mina alone: no Islander, no Kiko, no shelf picture and no outfit badge in the closet.
    expect(islanders).toBe(0);
    expect(kikos).toEqual([]);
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
    for (const id of playableArcadeIds.filter(id => !["palm-patrol", "rail-parade", "fruit-bat-flight", "tall-order", "fruit-splash"].includes(id))) expect(arcadeShelfArt(id, 74), id).toBeUndefined();
    // Tall Order draws its own picture too (tests/order-trays-pictures.test.tsx).
    expect(arcadeShelfArt("tall-order", 74)).toBeDefined();
    // Fruit Splash draws its own picture too, the Islander with the basket (tests/splash-baskets-pictures.test.tsx).
    expect(arcadeShelfArt("fruit-splash", 74)).toBeDefined();
    // Fruit Bat draws its own, the ride (tests/flight-saddles.test.tsx).
    expect(arcadeShelfArt("fruit-bat-flight", 74)).toBeDefined();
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
   * and the others match program/4.0's, Beach Ball's as its Paddles closet. Fruit Bat's is its step 2 Saddles
   * closet, recorded when it shipped step 2. Reef Builder's is Pip's own closet, recorded with RB1.15 (#589), and
   * Shell Song's Mina's own closet, recorded with SS1.15 (#614).
   */
  const SHIPPED: Record<PlayableArcadeId, string> = {
    "reef-builder": "ae498a5c5b0c8a945bebd50635ccfd62c92b9cf936f216af1404934ce9615ee1",
    "shell-song": "e413826614c13ed1c92018bb731e254c818b93b09133b80255bc642031ca2beb",
    "rail-parade": "0408f3219cc3b7bbf39c4affa555abed215b6c4b4a677f90152ce54d578891f5",
    "crab-crossing": "652112ace8a71af85650f9a471c3ecb2854059830f1d763ffddeefd23b95d31f",
    "palm-patrol": "85667ad62ec3a72dfc722aabe17a4f98099126f5646ca69d3d8aafe12c768fb2",
    "beach-ball": "3f7eba7b9ddd1012c7adb18e211cbd81bc72a96529530846a32e9d21e90709f2",
    "fruit-bat-flight": "71f050ef250d5af2be0f5a17f61f5e61430b7df7c37752c9815c8f6af25fea79",
    "lagoon-run": "6791036898209e5d71d178fd53ceabf3d1816aaaac6f081856b0797a88bec8a1",
    "canoe-cargo": "5e5cdad1ad5969908648f84e0ecd9fc00d978393824ba62920e565126964a74f",
    "tall-order": "38a30c3c972e3d5d267829a783dc73ebeee50bef5c2b2fe796821aa168bfac86",
    "fruit-splash": "d4178b83db70102f174ee798e278b8d623701c8e3fa12db09c152953f41bad5d",
  };
  /** How each game's closet says the child takes up an unlock, as it ships. Only Tall Order's trays and Fruit Splash's baskets carry. */
  const VERBS: Record<PlayableArcadeId, ClosetWords["verb"]> = {
    "reef-builder": "wear", "shell-song": "wear", "rail-parade": "wear", "crab-crossing": "wear", "palm-patrol": "use",
    "beach-ball": "use", "fruit-bat-flight": "ride", "lagoon-run": "fly", "canoe-cargo": "wear", "tall-order": "carry", "fruit-splash": "carry",
  };

  it("draws all nine closets as they ship, each with its own words and verb, and none says carry; Tall Order's trays and Fruit Splash's baskets carry", async () => {
    const now: Record<string, string> = {}, verbs: Record<string, string> = {};
    for (const game of arcadeGames) {
      const drawn = await closet(game.id);
      now[game.id] = drawn.hash;
      verbs[game.id] = closetCopy(game).verb;
      // Today's nine say no carry; Tall Order's trays and Fruit Splash's baskets are the closets that do.
      if (game.id === "tall-order" || game.id === "fruit-splash") expect(drawn.text, game.id).toMatch(/carry|carrying/i);
      else expect(drawn.text, game.id).not.toMatch(/carry|carrying/i);
    }
    expect(Object.keys(now).sort()).toEqual([...playableArcadeIds].sort());
    expect(now).toEqual(SHIPPED);
    expect(verbs).toEqual(VERBS);
  });
});

describe("a closet that says carry", () => {
  /**
   * A test-only Baskets row, borrowing a game with no closet row of its own; it is removed again after each test. It
   * tests the carry buttons without any game's own words; Fruit Splash's real Baskets row is checked by itself below.
   */
  const borrowed = "crab-crossing" as const;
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

describe("Tall Order's Trays closet", () => {
  it("is called Trays, says carry on every button and label, and never wear, outfit, Dress or Rio", async () => {
    expect(closetTitle(tallOrderGame)).toBe("Trays");
    expect(closetCopy(tallOrderGame)).toMatchObject({ title: "Trays", verb: "carry", choose: "Carry it", chosen: "Carrying", chooseLabel: "choose tray", chosenLabel: "carrying" });
    let root: TestRenderer.ReactTestRenderer | undefined;
    const progress: GameProgress = { stars: {}, openWorlds: ["w1"], best: 0, outfit: "sunhat", unlockedOutfits: ["island", "sunhat", "explorer"], coached: true };
    await act(async () => {
      root = TestRenderer.create(<IslanderLookContext.Provider value={defaultLook}><OutfitCloset game={tallOrderGame as ArcadeGame} person={{ ...emptyArcadeLearner(), games: { "tall-order": progress } }} onSelect={() => {}} /></IslanderLookContext.Provider>);
    });
    const tree = root!.root, text = textOf(tree);
    const labels = tree.findAll(n => typeof n.props.label === "string" && typeof n.props.onPress === "function").map(n => n.props.label as string);
    await act(async () => root!.unmount());
    expect(text).toContain("Trays open with your stars. Your Islander carries the one you choose.");
    expect(text).toContain("Carry it");
    expect(text).toContain("Carrying");
    expect(text).not.toMatch(/wear|outfit|Dress|Rio/i);
    expect(labels).toEqual(["Shell weave, choose tray", "Berry weave, carrying", "Lagoon weave, choose tray", `Moonlight weave, opens at ${outfitStars.starlight} stars`]);
  });
});

describe("Fruit Splash's Baskets closet", () => {
  const splash = allArcadeGames.find(g => g.id === "fruit-splash")! as ArcadeGame;
  it("is called Baskets, says carry on every button and label, and never wear, outfit, Dress or Flip", async () => {
    expect(closetTitle(splash)).toBe("Baskets");
    expect(closetCopy(splash)).toMatchObject({ title: "Baskets", verb: "carry", choose: "Carry it", chosen: "Carrying", chooseLabel: "choose basket", chosenLabel: "carrying" });
    // The registry's hero is Flip; no closet word names him.
    expect(splash.hero).toMatch(/^Flip/);
    let root: TestRenderer.ReactTestRenderer | undefined;
    // All of World 1's 24 stars: the first two baskets open, the second chosen; the 30- and 60-star baskets stay locked.
    const stars = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`w1-${i + 1}`, 3])) as GameProgress["stars"];
    const progress: GameProgress = { stars, openWorlds: ["w1"], best: 0, outfit: "sunhat", unlockedOutfits: ["island", "sunhat"], coached: true };
    await act(async () => {
      root = TestRenderer.create(<IslanderLookContext.Provider value={defaultLook}><OutfitCloset game={splash} person={{ ...emptyArcadeLearner(), games: { "fruit-splash": progress } }} onSelect={() => {}} /></IslanderLookContext.Provider>);
    });
    const tree = root!.root, text = textOf(tree);
    const labels = tree.findAll(n => typeof n.props.label === "string" && typeof n.props.onPress === "function").map(n => n.props.label as string);
    await act(async () => root!.unmount());
    expect(text).toContain("Baskets open with your stars. Your Islander carries the one you choose.");
    expect(text).toContain("Carry it");
    expect(text).toContain("Carrying");
    expect(text).not.toMatch(/wear|outfit|Dress|Flip|dolphin/i);
    expect(labels).toEqual([
      `${BASKET_DESIGNS.island.name}, choose basket`, `${BASKET_DESIGNS.sunhat.name}, carrying`,
      `${BASKET_DESIGNS.explorer.name}, opens at ${outfitStars.explorer} stars`, `${BASKET_DESIGNS.starlight.name}, opens at ${outfitStars.starlight} stars`,
    ]);
    expect(labels).toEqual(["Sandbar weave, choose basket", "Coral weave, carrying", "Seafoam weave, opens at 30 stars", "Twilight weave, opens at 60 stars"]);
    // Planted fault: a Baskets row whose intro says "Flip carries the one you choose" fails the Flip check.
  });
});

describe("Fruit Bat Flight's closet with the ride", () => {
  it("is the Saddles row, verb ride", async () => {
    // The pin above holds the Saddles closet and "ride".
    const game = arcadeGames.find(g => g.id === "fruit-bat-flight")!;
    expect(closetWords["fruit-bat-flight"]!()).toMatchObject({ title: "Saddles", verb: "ride", choose: "Ride on it", chosen: "Riding", chooseLabel: "choose saddle", chosenLabel: "riding", picture: "pair" });
    expect(closetTitle(game)).toBe("Saddles");
    const { text, labels } = await closet("fruit-bat-flight");
    expect(text).toContain("Saddles open with your stars. Your Islander rides Tavi on the one you choose.");
    expect(text).not.toMatch(/wear|outfit|Dress|carry|glider/i);
    expect(labels).toEqual(["Pandanus Weave, choose saddle", "Sunrise Weave, riding", "Reef Weave, choose saddle", `Night Sky Weave, opens at ${outfitStars.starlight} stars`]);
  });
});
