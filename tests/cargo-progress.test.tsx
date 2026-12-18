/**
 * CC1.08: a child's saved Canoe Cargo progress carries over to the new canoe hold. The saves were
 * played by earlier versions' own code (tests/fixtures/cargo-saves/README.md) and open through the
 * app's real Store. New rounds come from the planning bot's proved runs on the new pure engine.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import React, { createContext, useLayoutEffect } from "react";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as previous from "./fixtures/crossing-saves/previous-rules.mjs";
import { decodeInputs, realEngine, replay } from "../src/arcade/games/canoe-cargo/cargo/bot";
import { cargoResult, createCargo3D, type CargoState } from "../src/arcade/games/canoe-cargo/cargo/engine";
import { provedCargo } from "../src/arcade/games/canoe-cargo/cargo/proved";
import { arcadeLearner, gameProgress, outfitIds, outfitStars, stickerIds, type ArcadeSave } from "../src/arcade/progress";
import { applyArcadeAction, dareMarked } from "../src/arcade/saveAction";
import { starCount, type ArcadeResult, type LevelId } from "../src/arcade/types";
import { selectLearner } from "../src/learn/learners";
import { encodeSave, projectProfile } from "../src/state/profiles";
import { StoreProvider, useStore } from "../src/state/Store";
import { cargoSettings, parseSave, type Save } from "../src/state/validation";

const db = vi.hoisted(() => ({ raw: null as string | null, preserved: [] as string[], writes: 0 }));
vi.mock("../src/state/storage", () => ({
  storage: {
    get: async () => db.raw,
    set: async (raw: string) => { db.raw = raw; db.writes++; },
    preserve: async (raw: string) => { db.preserved.push(raw); },
    readDrafts: async () => [],
    writeDraft: async () => { db.writes++; },
    discardSession: async () => { db.writes++; },
  },
}));
vi.mock("react-native", () => ({ AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock("../src/components/Audio", () => ({ AudioPreferences: createContext({}) }));

const fixture = (name: string) => readFileSync(`tests/fixtures/cargo-saves/${name}`, "utf8");
const programBuild = fixture("program-4.0-4ef45d69.json"), familyBuild = fixture("family-3.0.0-28.json");
const TWO_AT_ONCE = 4064, THREE_AT_ONCE = 4065, ALL_OUTFITS = ["island", "sunhat", "explorer", "starlight"];

let store: ReturnType<typeof useStore>, root: ReturnType<typeof TestRenderer.create> | undefined;
function Probe() { const s = useStore(); useLayoutEffect(() => { store = s; }, [s]); return null; }
async function open(raw: string) {
  db.raw = raw;
  await act(async () => { root = TestRenderer.create(<StoreProvider><Probe /></StoreProvider>); });
  expect(store.ready).toBe(true);
  expect(store.recovery).toBeNull();
  return store.save;
}
async function close() { await act(async () => { root?.unmount(); root = undefined; }); }
beforeEach(() => { Object.assign(db, { raw: null, preserved: [], writes: 0 }); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); });
afterEach(async () => { await close(); vi.unstubAllGlobals(); });

/** What a child sees of their Canoe Cargo progress. */
function seen(save: Save, id: string) {
  const person = arcadeLearner(save.arcade, id), g = gameProgress(person, "canoe-cargo");
  return { stars: starCount(g.stars), levels: Object.keys(g.stars).length, best: g.best, outfit: g.outfit, outfits: g.unlockedOutfits, stickers: person.stickers.length, moonCanoe: person.stickers.includes("moon-canoe"), chest: person.chest?.level ?? null, dares: [TWO_AT_ONCE, THREE_AT_ONCE].filter((slot) => dareMarked(save, id, slot)) };
}
const as = (save: Save, id: string): Save => projectProfile(save, selectLearner(save.learning!, id));

type Pair = { off: string; on: string };
const proofs: { levels: Record<string, Record<string, Pair>>; recovery: { levels: Record<string, { seed: number; off: string[]; on: string[] }> }; endless: { seeds: Record<string, Pair> } } = JSON.parse(readFileSync("tests/fixtures/cargo-proofs.json", "utf8"));
/** The proving bot's own saved round on a served seed, replayed through the new engine. */
function proved(level: LevelId, helper: boolean, seat = 0): ArcadeResult & { helped: boolean } {
  const seed = provedCargo.levels[level][seat];
  return cargoResult(replay(realEngine, createCargo3D(level, seed, helper), decodeInputs(proofs.levels[level][seed][helper ? "on" : "off"])))!;
}
/** A round on w1-1 where a Big Wave Rescue came (the first kept recovery run after one load): two stars. */
function rescued(): ArcadeResult & { helped: boolean } {
  const { seed, off } = proofs.recovery.levels["w1-1"];
  return cargoResult(replay(realEngine, createCargo3D("w1-1", seed), decodeInputs(off[1])))!;
}
/** A short Endless round, finished from Pause after the first 60 of a proved run's inputs. */
function shortEndless(): ArcadeResult & { helped: boolean } {
  const seed = provedCargo.endless[0];
  const s: CargoState = replay(realEngine, createCargo3D("endless", seed), decodeInputs(proofs.endless.seeds[seed].off).slice(0, 60));
  return cargoResult(realEngine.reduce(s, { type: "finish" }))!;
}
/** A finished round of the new game, saved the way the Arcade screen saves it. */
function finish(save: Save, id: string, level: LevelId | "endless", r: ArcadeResult & { helped: boolean }, round: string, name: string, dare?: number): Save {
  const next = applyArcadeAction(as(save, id), { type: "finish", game: "canoe-cargo", level, stars: r.cleared ? r.stars : 0, score: r.score, round, name, ...(dare !== undefined ? { dare, helped: r.helped } : {}), ...(r.facts ? { facts: r.facts } : {}) }, { epoch: 1, learner: id }, 1);
  expect(next.arcade, `${round} was saved`).not.toBe(save.arcade);
  return next;
}

describe("a save from an earlier version", () => {
  it("keeps the frozen files byte for byte", () => {
    const sha = (text: string) => createHash("sha256").update(text).digest("hex");
    expect(sha(programBuild)).toBe("2a5c05db91942011c6c0be275d23cef96e40fe41ca034732f06ae984cd4d4393");
    expect(sha(familyBuild)).toBe("5ebed7bfbb8a2a7fd352f6fb896b7b33de845c7441663220a8ea89e4ed773361");
  });

  it("the outfits still open at 0, 12, 30 and 60 stars", () => {
    expect(outfitIds).toEqual(ALL_OUTFITS);
    expect(outfitIds.map((id) => outfitStars[id])).toEqual([0, 12, 30, 60]);
  });

  it("opens the program/4.0 save with every star, best, outfit, sticker and dare mark, and writes nothing", async () => {
    const save = await open(programBuild);
    expect(seen(save, "nova")).toEqual({ stars: 95, levels: 34, best: 2290, outfit: "explorer", outfits: ALL_OUTFITS, stickers: 16, moonCanoe: true, chest: "w3-1", dares: [TWO_AT_ONCE, THREE_AT_ONCE] });
    expect(seen(save, "pip")).toEqual({ stars: 37, levels: 13, best: 935, outfit: "sunhat", outfits: ["island", "sunhat", "explorer"], stickers: 1, moonCanoe: true, chest: null, dares: [TWO_AT_ONCE] });
    expect(seen(save, "family")).toEqual({ stars: 6, levels: 2, best: 530, outfit: "island", outfits: ["island"], stickers: 0, moonCanoe: false, chest: null, dares: [] });
    expect(save.arcade!.scores).toEqual([{ game: "canoe-cargo", name: "Nova", score: 2290 }, { game: "canoe-cargo", name: "Tala", score: 490 }]);
    // Neither Canoe Cargo setting is in this save; both read as their defaults without being written.
    expect(save.settings).toEqual({ sound: true, help: true });
    expect(cargoSettings(save.settings)).toEqual({ showCargoButtons: false, cargoDragFeel: "standard" });
    expect(db).toEqual({ raw: programBuild, preserved: [], writes: 0 });
    // What the app holds would save back as the very same bytes.
    expect(encodeSave(save)).toBe(programBuild);
  });

  it("upgrades the 3.0.0 family save once with its Arcade progress untouched, then writes nothing", async () => {
    const old = JSON.parse(familyBuild) as { arcade: ArcadeSave }, save = await open(familyBuild);
    expect(seen(save, "nova")).toEqual({ stars: 67, levels: 24, best: 2290, outfit: "explorer", outfits: ALL_OUTFITS, stickers: 16, moonCanoe: true, chest: "w3-1", dares: [] });
    expect(seen(save, "pip")).toEqual({ stars: 37, levels: 13, best: 975, outfit: "sunhat", outfits: ["island", "sunhat", "explorer"], stickers: 1, moonCanoe: true, chest: null, dares: [] });
    expect(seen(save, "family")).toEqual({ stars: 6, levels: 2, best: 530, outfit: "island", outfits: ["island"], stickers: 0, moonCanoe: false, chest: null, dares: [] });
    expect(cargoSettings(save.settings)).toEqual({ showCargoButtons: false, cargoDragFeel: "standard" });
    // 4.0's one envelope upgrade keeps the original first; it changes nothing under Arcade and adds no setting.
    expect(db.preserved).toEqual([familyBuild]);
    expect(db.writes).toBe(1);
    expect(JSON.stringify(JSON.parse(db.raw!).arcade)).toBe(JSON.stringify(old.arcade));
    expect(JSON.parse(db.raw!).settings).toEqual(JSON.parse(familyBuild).settings);
    const settled = db.raw!;
    await close();
    expect(await open(settled)).toEqual(save);
    expect(db).toEqual({ raw: settled, preserved: [familyBuild], writes: 1 });
  });
});

/**
 * The old save after new rounds: a better one, a worse one, a dare already marked, a shorter Endless,
 * and both dares earned for the first time with Helper on.
 */
function playOn(raw: string) {
  let save = parseSave(raw);
  const twoStars = rescued(), short = shortEndless();
  expect(twoStars).toMatchObject({ cleared: true, stars: 2 });
  expect(short).toMatchObject({ cleared: false, stars: 0 });
  save = finish(save, "nova", "w1-7", proved("w1-7", false), "new-1", "Nova");
  save = finish(save, "nova", "w1-1", twoStars, "new-2", "Nova");
  save = finish(save, "nova", "w1-6", proved("w1-6", false), "new-3", "Nova", TWO_AT_ONCE);
  save = finish(save, "nova", "endless", short, "new-4", "Nova");
  save = finish(save, "pip", "w5-2", proved("w5-2", true), "new-5", "Pip", THREE_AT_ONCE);
  save = finish(save, "family", "w1-6", proved("w1-6", true), "new-6", "Family", TWO_AT_ONCE);
  return as(save, "nova");
}

describe("playing on from an earlier save with the new canoe hold", () => {
  it.each([["program/4.0", programBuild], ["3.0.0", familyBuild]])("only ever adds after %s: no star, best, outfit, sticker or mark is lowered", async (_name, saved) => {
    // The app plays on from what the Store opened, so the 3.0.0 save has had its one envelope upgrade.
    const raw = encodeSave(await open(saved)), before = parseSave(raw), after = playOn(raw), old = gameProgress(arcadeLearner(before.arcade, "nova"), "canoe-cargo").stars;
    expect([old["w1-1"], old["w1-6"], old["w1-7"]]).toEqual([3, 2, 2]);
    // W1-6 and W1-7 go from 2 stars to the new hold's 3; a rescue on W1-1 and a shorter Endless change nothing.
    expect(gameProgress(arcadeLearner(after.arcade, "nova"), "canoe-cargo").stars).toMatchObject({ "w1-1": 3, "w1-6": 3, "w1-7": 3 });
    expect(seen(after, "nova")).toEqual({ ...seen(before, "nova"), stars: seen(before, "nova").stars + 2, dares: [TWO_AT_ONCE, ...seen(before, "nova").dares.filter((d) => d !== TWO_AT_ONCE)] });
    expect(after.arcade!.scores.filter((s) => s.game === "canoe-cargo")).toEqual(before.arcade!.scores.filter((s) => s.game === "canoe-cargo"));
    // Pip earns "Three canoes at once" with Helper on; the level adds its stars and a chest, and the outfits follow the stars.
    const pip = seen(after, "pip"), r = proved("w5-2", true);
    expect(r).toMatchObject({ cleared: true, stars: 3, helped: true });
    expect(pip).toMatchObject({ stars: seen(before, "pip").stars + 3, levels: seen(before, "pip").levels + 1, best: Math.max(seen(before, "pip").best, r.score), outfit: "sunhat", moonCanoe: true, chest: "w5-2" });
    expect(pip.dares).toEqual([...seen(before, "pip").dares, THREE_AT_ONCE]);
    // Family earns "Two canoes at once" with Helper on.
    expect(seen(after, "family")).toMatchObject({ levels: 3, outfit: "island", dares: [TWO_AT_ONCE] });
    for (const id of ["nova", "pip", "family"]) {
      expect(Object.keys(arcadeLearner(after.arcade, id))).toEqual(Object.keys(arcadeLearner(before.arcade, id)));
      expect(Object.keys(gameProgress(arcadeLearner(after.arcade, id), "canoe-cargo"))).toEqual(Object.keys(gameProgress(arcadeLearner(before.arcade, id), "canoe-cargo")));
    }
  });
});

describe("a save written by the new version, read by the previous version's own rules", () => {
  const people = (save: Save) => save.learning!.people.map((p) => p.id);
  /** Opens an earlier save, changes both Canoe Cargo settings through the Store, then plays on. */
  async function written(raw: string) {
    await open(raw);
    await act(async () => { store.settings({ showCargoButtons: true, cargoDragFeel: "snappy" }); });
    const changed = db.raw!;
    await close();
    expect(JSON.parse(changed).settings).toMatchObject({ showCargoButtons: true, cargoDragFeel: "snappy" });
    expect(JSON.stringify(JSON.parse(changed).arcade)).toBe(JSON.stringify(JSON.parse(raw).arcade));
    const encoded = encodeSave(playOn(changed));
    if (process.env.CARGO_NEW_SAVE && raw === programBuild) writeFileSync(process.env.CARGO_NEW_SAVE, encoded);
    return encoded;
  }

  it.each([["program/4.0", programBuild], ["3.0.0", familyBuild]])("accepts every learner's progress from %s with both settings set, and can play on", async (_name, raw) => {
    const encoded = await written(raw), save = parseSave(encoded), whole = JSON.parse(encoded);
    expect(cargoSettings(save.settings)).toEqual({ showCargoButtons: true, cargoDragFeel: "snappy" });
    // The previous version's rules below read only Arcade and Challenge, so the rest of the envelope is held to the program/4.0 save's shape:
    // the same version, the same top-level keys, and settings that gain only the two Canoe Cargo fields.
    expect(whole.version).toBe(3);
    expect(Object.keys(whole).sort()).toEqual(Object.keys(JSON.parse(programBuild)).sort());
    expect(whole.settings).toEqual({ ...JSON.parse(raw).settings, showCargoButtons: true, cargoDragFeel: "snappy" });
    // The previous version checks every Arcade field exactly, so this also proves no unknown field.
    expect(previous.validArcade(save.arcade)).toBe(true);
    expect(previous.migrateArcade(save.arcade!)).toBe(save.arcade);
    const catalog = previous.arcadeDareCatalog();
    for (const id of people(save)) {
      const challenge = save.profiles!.people[id].challenge!;
      expect(previous.validChallengeProgress(challenge, id, catalog), id).toBe(true);
      expect([TWO_AT_ONCE, THREE_AT_ONCE].filter((slot) => previous.dareBits(challenge.dares)![slot])).toEqual(seen(save, id).dares);
    }
    const next = previous.arcadeTransition(save.arcade, "nova", { type: "finish", game: "canoe-cargo", level: "w6-1", stars: 1, score: 200, round: "back-again", name: "Nova" });
    expect(next.people.nova.games["canoe-cargo"]!.stars).toEqual({ ...gameProgress(arcadeLearner(save.arcade, "nova"), "canoe-cargo").stars, "w6-1": 1 });
  });

  it("saves nothing about a round in progress", async () => {
    const encoded = await written(programBuild), save = parseSave(encoded);
    // A round lives only in memory: no learner carries a session for it, and no round state is in the bytes.
    for (const id of people(save)) expect(Object.keys(arcadeLearner(save.arcade, id))).toEqual(["helper", "helperDefaultV2", "games", "stickers", "rounds", "chest"]);
    expect(Object.keys(save.arcade!)).toEqual(Object.keys(JSON.parse(programBuild).arcade));
    expect(save.sessions).toEqual(JSON.parse(programBuild).sessions);
    for (const key of ["bestRows", "holdUsed", "rescues", "board"]) expect(encoded).not.toContain(`"${key}"`);
  });

  it("would refuse a save with an Arcade field those rules don't know", () => {
    const arcade = JSON.parse(programBuild).arcade;
    expect(previous.validArcade(arcade)).toBe(true);
    expect(previous.validArcade({ ...arcade, cargo: 1 })).toBe(false);
    expect(previous.validArcade({ ...arcade, people: { ...arcade.people, nova: { ...arcade.people.nova, round: "r" } } })).toBe(false);
    arcade.people.nova.games["canoe-cargo"].rows = 3;
    expect(previous.validArcade(arcade)).toBe(false);
  });
});

describe("the moon canoe sticker and the shelf icon", () => {
  it("stay exactly as they were", () => {
    const sha = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");
    // The sticker and shelf picture, the sticker's id and place in the album, and its name and colours.
    expect(sha(readFileSync("assets/art/arcade/canoe-cargo.webp"))).toBe("ddd6e834618e77795d699666a0636b5ad8fd8f1bd9d9b475e371754140632354");
    expect(stickerIds.indexOf("moon-canoe")).toBe(4);
    const art = readFileSync("src/arcade/Art.tsx", "utf8");
    expect(art).toContain('"moon-canoe": "Moon canoe"');
    expect(art).toContain('  "moon-canoe": { game: "canoe-cargo", bg: "#F9EBD2", ring: "#D98E36", ribbon: "#4A66A0", charmBg: "#E8EEFC", charm: "moon" },');
    // The Home and shelf vector icon draws the same falling blocks over the same canoe, on the same colour.
    const icon = readFileSync("src/components/GameIcon.tsx", "utf8");
    expect(icon).toContain('    case "canoe-cargo": return <><Blocks falling/><Path d="M15 85Q28 91 43 85L37 93H22Z" fill="#A77D52" strokeWidth={2}/><Line d="M31 82L25 93" color={coral} width={2}/></>;');
    expect(icon).toContain('"canoe-cargo": "#F3E0C1"');
  });
});
