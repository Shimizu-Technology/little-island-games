/**
 * RB1.10 (issue #584): a child's saved Reef Builder progress carries over to the 3D reef untouched.
 *
 * Follows `tests/cargo-progress.test.tsx` and `tests/patrol-progress.test.tsx`:
 * - Opens real 3.0.0 (28) and `program/4.0` saves (`tests/fixtures/reef-saves/`) through the app's
 *   real Store (`StoreProvider` / `useStore`).
 * - Verifies every star, best, unlocked and chosen Pip outfit (0, 12, 30, 60 stars), `"reef-fish"`
 *   and `"rainbow-fish"` sticker, Home icon, family board row and dare mark (`4000`, `4001`) stays
 *   untouched while writing nothing, and encodes back to the exact same bytes.
 * - Verifies playing on in 3D with RB1.08's planning bot on served seeds from `proved.ts` only ever
 *   adds, never lowers any metric, never rescores or recounts stored results, and still passes
 *   `tests/fixtures/reef-saves/previous-rules.mjs`.
 * - Includes a deliberate break probe proving that any unexpected write on load is caught loudly.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import React, { createContext, useLayoutEffect } from "react";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as previous from "./fixtures/reef-saves/previous-rules.mjs";
import * as crossingPrevious from "./fixtures/crossing-saves/previous-rules.mjs";
import { arcadeDare, dareRef } from "../src/arcade/dares";
import { playReef3DBotRound, realReef3DEngine } from "../src/arcade/games/reef-builder/play/bot";
import { applyReef3DTide, createReef3D, reduceReef3D, reef3DResult } from "../src/arcade/games/reef-builder/play/engine3d";
import { provedReef } from "../src/arcade/games/reef-builder/play/proved";
import { arcadeLearner, gameProgress, outfitIds, outfitStars, stickerIds, type ArcadeSave } from "../src/arcade/progress";
import { applyArcadeAction, dareMarked } from "../src/arcade/saveAction";
import { starCount, type ArcadeResult, type LevelId } from "../src/arcade/types";
import { selectLearner } from "../src/learn/learners";
import { creditProgress, saveCatalog, validChallengeProgress } from "../src/state/challenge";
import { progressFor, putProgress } from "../src/state/challengeDrafts";
import { encodeSave, projectProfile } from "../src/state/profiles";
import { StoreProvider, useStore } from "../src/state/Store";
import { parseSave, type Save } from "../src/state/validation";

const db = vi.hoisted(() => ({
  raw: null as string | null,
  preserved: [] as string[],
  writes: 0,
  writeOnStorageLoad: false,
  writeOnRecordLoad: false,
}));
vi.mock("../src/state/storage", () => ({
  storage: {
    get: async () => {
      if (db.writeOnStorageLoad && db.raw !== null) {
        // Real seam break (N1): simulate a broken load writing back through storage.set.
        db.writes++;
      }
      return db.raw;
    },
    set: async (raw: string) => {
      db.raw = raw;
      db.writes++;
    },
    preserve: async (raw: string) => {
      db.preserved.push(raw);
    },
    readDrafts: async () => [],
    writeDraft: async () => {
      db.writes++;
    },
    discardSession: async () => {
      db.writes++;
    },
  },
}));
vi.mock("../src/state/reefRecordStorage", () => {
  const api = {
    get: async (key: string) => {
      if (db.writeOnRecordLoad) {
        // Real seam break (N1): simulate ReefRecords.load removing a key during load.
        await api.remove(key);
      }
      return null;
    },
    set: async () => {
      db.writes++;
    },
    remove: async (_key: string) => {
      db.writes++;
    },
    keys: async () => [],
  };
  return { reefRecordStorage: api };
});
vi.mock("react-native", () => ({ AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock("../src/components/Audio", () => ({ AudioPreferences: createContext({}) }));

const fixture = (name: string) => readFileSync(`tests/fixtures/reef-saves/${name}`, "utf8");
const programBuild = fixture("program-4.0-964880e4.json");
const programEarlier = fixture("program-4.0-87da8bdd.json");
const familyBuild = fixture("family-3.0.0-28.json");

const FREE_4_FISH = 4000;
const FREE_8_FISH = 4001;
const ALL_OUTFITS = ["island", "sunhat", "explorer", "starlight"] as const;
const REEF_STICKERS = ["reef-fish", "rainbow-fish"] as const;

const STAR_P4 = "learner-my43rtyq";
const WAVE_P4 = "learner-my43rukl";
const STAR_300 = "learner-my43u37y";
const WAVE_300 = "learner-my43u3dv";
const FAMILY = "family";

const sha = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");

let store: ReturnType<typeof useStore>;
let root: ReturnType<typeof TestRenderer.create> | undefined;
function Probe() {
  const s = useStore();
  useLayoutEffect(() => {
    store = s;
  }, [s]);
  return null;
}
async function open(raw: string): Promise<Save> {
  db.raw = raw;
  await act(async () => {
    root = TestRenderer.create(
      <StoreProvider>
        <Probe />
      </StoreProvider>,
    );
  });
  expect(store.ready).toBe(true);
  expect(store.recovery).toBeNull();
  return store.save;
}
async function close() {
  await act(async () => {
    root?.unmount();
    root = undefined;
  });
}

beforeEach(() => {
  Object.assign(db, {
    raw: null,
    preserved: [],
    writes: 0,
    writeOnStorageLoad: false,
    writeOnRecordLoad: false,
  });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await close();
  vi.unstubAllGlobals();
});

/** What a child sees of their Reef Builder progress. */
function seen(save: Save, id: string) {
  const person = arcadeLearner(save.arcade, id);
  const g = gameProgress(person, "reef-builder");
  return {
    stars: starCount(g.stars),
    levels: Object.keys(g.stars).length,
    best: g.best,
    outfit: g.outfit,
    outfits: g.unlockedOutfits,
    stickers: person.stickers.length,
    reefStickers: REEF_STICKERS.filter((s) => person.stickers.includes(s)),
    chest: person.chest?.level ?? null,
    dares: [FREE_4_FISH, FREE_8_FISH].filter((slot) => dareMarked(save, id, slot)),
  };
}

/** Checks that a quiet open wrote nothing and preserves the exact stored bytes. */
function assertQuietOpen(snapshot: typeof db, expectedRaw: string, save: Save): void {
  expect(snapshot.writes, "opening an at-rest save must write nothing").toBe(0);
  expect(snapshot.preserved).toEqual([]);
  expect(snapshot.raw).toBe(expectedRaw);
  expect(encodeSave(save)).toBe(expectedRaw);
}

const as = (save: Save, id: string): Save => projectProfile(save, selectLearner(save.learning!, id));

/** A proved 3D round played by RB1.08's planning bot on a served seed from `proved.ts`. */
function proved3D(level: LevelId, helper: boolean, seat = 0): ArcadeResult & { helped: boolean } {
  const seed = provedReef.levels[level][seat];
  const run = playReef3DBotRound(createReef3D(level, seed, helper), {}, realReef3DEngine);
  expect(run.ok, run.problems.join("; ")).toBe(true);
  expect(run.state.status).toBe("cleared");
  const res = reef3DResult(run.state)!;
  return { ...res, helped: run.state.helped };
}

/** A 2-star 3D round on w1-1 (forced tide after 1 drop, then finished by the planning bot). */
function twoStarTideRound(): ArcadeResult & { helped: boolean } {
  const seed = provedReef.levels["w1-1"][0];
  let s = createReef3D("w1-1", seed, false);
  const first = playReef3DBotRound(s, { until: (st) => st.moves >= 1 }, realReef3DEngine);
  s = applyReef3DTide(first.state);
  const finished = playReef3DBotRound(s, {}, realReef3DEngine);
  expect(finished.ok && finished.state.status === "cleared" && finished.state.tides === 1).toBe(true);
  const res = reef3DResult(finished.state)!;
  expect(res.stars).toBe(2);
  return { ...res, helped: finished.state.helped };
}

/** A short 3D Free Play round played by the planning bot for 12 drops and stopped with Finish. */
function shortEndless(): ArcadeResult & { helped: boolean } {
  const seed = provedReef.endless[0];
  const run = playReef3DBotRound(
    createReef3D("endless", seed, false),
    { until: (st) => st.moves >= 12 },
    realReef3DEngine,
  );
  const stopped = reduceReef3D(run.state, { type: "finish" });
  const res = reef3DResult(stopped)!;
  return { ...res, helped: stopped.helped };
}

/** Saves a finished 3D round the exact way the Arcade screen saves it. */
function finish(
  save: Save,
  id: string,
  level: LevelId | "endless",
  r: ArcadeResult & { helped: boolean },
  round: string,
  name: string,
  dare?: number,
): Save {
  const next = applyArcadeAction(
    as(save, id),
    {
      type: "finish",
      game: "reef-builder",
      level,
      stars: r.cleared ? r.stars : 0,
      score: r.score,
      round,
      name,
      ...(r.facts ? { facts: r.facts } : {}),
      ...(dare !== undefined ? { dare, helped: r.helped } : {}),
    },
    { epoch: 1, learner: id },
    1,
  );
  expect(next.arcade, `${round} was saved`).not.toBe(save.arcade);
  return next;
}

describe("a Reef Builder save from an earlier version", () => {
  it("keeps the frozen fixture files byte for byte", () => {
    expect(sha(programBuild)).toBe("080d57dc8127a36a3a7a28b934a1b4fb4091ca90fb235d9176fd0e754a55ad3d");
    expect(sha(programEarlier)).toBe("36d467b00d82f1d3a12f9c5276ebb9dc521ff2454e3c80de6334b19d23a49213");
    expect(sha(familyBuild)).toBe("8b922d4c509ac77064298509a9079530548c3f4aeba80e1f3bd52a11dbaf369e");
    expect(sha(fixture("previous-rules.mjs"))).toBe("4db3274acc1738fa7fdfa5df642a1fe290beac0c1e17942b9e48c297e844ac22");
  });

  it("keeps Pip's outfits opening at 0, 12, 30 and 60 stars", () => {
    expect(outfitIds).toEqual(ALL_OUTFITS);
    expect(outfitIds.map((id) => outfitStars[id])).toEqual([0, 12, 30, 60]);
  });

  it("opens the program/4.0 save with every star, best, Pip outfit, sticker, board row and dare mark untouched, writing nothing", async () => {
    const save = await open(programBuild);

    expect(seen(save, FAMILY)).toEqual({
      stars: 14,
      levels: 5,
      best: 1820,
      outfit: "sunhat",
      outfits: ["island", "sunhat"],
      stickers: 1,
      reefStickers: ["reef-fish"],
      chest: "w2-1",
      dares: [],
    });
    expect(seen(save, STAR_P4)).toEqual({
      stars: 3,
      levels: 2,
      best: 990,
      outfit: "island",
      outfits: ["island"],
      stickers: 0,
      reefStickers: [],
      chest: "w1-2",
      dares: [],
    });
    expect(seen(save, WAVE_P4)).toEqual({
      stars: 0,
      levels: 0,
      best: 0,
      outfit: "island",
      outfits: ["island"],
      stickers: 0,
      reefStickers: [],
      chest: "w1-1",
      dares: [],
    });
    expect(save.arcade!.scores.filter((s) => s.game === "reef-builder")).toEqual([
      { game: "reef-builder", name: "Family", score: 1820 },
      { game: "reef-builder", name: "Coral", score: 1500 },
      { game: "reef-builder", name: "Shelly", score: 1210 },
      { game: "reef-builder", name: "Star", score: 990 },
      { game: "reef-builder", name: "Reed", score: 880 },
    ]);

    // Nothing written and the exact bytes encode back identically.
    assertQuietOpen(db, programBuild, save);
    const oldArcade = (JSON.parse(programBuild) as { arcade: ArcadeSave }).arcade;
    expect(JSON.stringify(save.arcade)).toBe(JSON.stringify(oldArcade));
  });

  it("upgrades the 3.0.0 family save once with its Arcade Reef progress byte-identical, then writes nothing", async () => {
    const old = JSON.parse(familyBuild) as { arcade: ArcadeSave };
    const save = await open(familyBuild);

    expect(seen(save, FAMILY)).toEqual({
      stars: 16,
      levels: 8,
      best: 1820,
      outfit: "sunhat",
      outfits: ["island", "sunhat"],
      stickers: 1,
      reefStickers: ["reef-fish"],
      chest: null,
      dares: [],
    });
    expect(seen(save, STAR_300)).toEqual({
      stars: 16,
      levels: 8,
      best: 990,
      outfit: "island",
      outfits: ["island", "sunhat"],
      stickers: 0,
      reefStickers: [],
      chest: "w1-1",
      dares: [],
    });
    expect(seen(save, WAVE_300)).toEqual({
      stars: 0,
      levels: 0,
      best: 0,
      outfit: "island",
      outfits: ["island"],
      stickers: 0,
      reefStickers: [],
      chest: "w1-1",
      dares: [],
    });
    expect(save.arcade!.scores.filter((s) => s.game === "reef-builder")).toEqual([
      { game: "reef-builder", name: "Family", score: 1820 },
      { game: "reef-builder", name: "Coral", score: 1500 },
      { game: "reef-builder", name: "Shelly", score: 1210 },
      { game: "reef-builder", name: "Star", score: 990 },
    ]);

    // 4.0's one envelope upgrade preserves the original first and leaves every Arcade byte identical.
    expect(db.preserved).toEqual([familyBuild]);
    expect(db.writes).toBe(1);
    expect(JSON.stringify(JSON.parse(db.raw!).arcade)).toBe(JSON.stringify(old.arcade));

    const settled = db.raw!;
    await close();
    Object.assign(db, { raw: null, preserved: [], writes: 0 });
    const reopened = await open(settled);
    expect(reopened).toEqual(save);
    assertQuietOpen(db, settled, reopened);
  });

  it("keeps both reef-fish and rainbow-fish stickers, every Pip outfit threshold (0, 12, 30, 60), and both marked dares (4000, 4001) untouched with zero writes", async () => {
    // Build a genuine 60-star save in memory from the real program/4.0 fixture with all four Pip outfits
    // unlocked (0, 12, 30, 60), "starlight" chosen, both Reef stickers ("reef-fish", "rainbow-fish"),
    // and both dares marked (4000 on w1-4, 4001 on w5-4). Never writes to committed fixtures.
    let built = parseSave(programBuild);
    const levelsFor60: LevelId[] = [
      "w1-1", "w1-2", "w1-3", "w1-4", "w1-5", "w1-6", "w1-7", "w1-8",
      "w2-1", "w2-2", "w2-3", "w2-4", "w2-5", "w2-6", "w2-7", "w2-8",
      "w3-1", "w3-2", "w3-3", "w5-4",
    ];
    for (const [idx, lvl] of levelsFor60.entries()) {
      const dare = lvl === "w1-4" ? FREE_4_FISH : lvl === "w5-4" ? FREE_8_FISH : undefined;
      const fish = lvl === "w5-4" ? 8 : lvl === "w1-4" ? 4 : 1;
      const r: ArcadeResult & { helped: boolean } = {
        cleared: true,
        outcome: "cleared",
        stars: 3,
        score: 700,
        detail: "3 stars",
        facts: { fish },
        helped: false,
      };
      built = finish(built, FAMILY, lvl, r, `pre-60-${idx}`, "Family", dare);
    }
    built = applyArcadeAction(
      as(built, FAMILY),
      { type: "outfit", game: "reef-builder", outfit: "starlight" },
      { epoch: 1, learner: FAMILY },
      1,
    );
    const enriched: Save = {
      ...built,
      arcade: {
        ...built.arcade!,
        people: {
          ...built.arcade!.people,
          [FAMILY]: {
            ...built.arcade!.people[FAMILY],
            stickers: ["reef-fish", "rainbow-fish"],
          },
        },
      },
    };
    const encoded = encodeSave(enriched);
    expect(previous.validArcade(JSON.parse(encoded).arcade)).toBe(true);

    const opened = await open(encoded);
    expect(seen(opened, FAMILY)).toMatchObject({
      stars: 60,
      outfit: "starlight",
      outfits: [...ALL_OUTFITS],
      reefStickers: ["reef-fish", "rainbow-fish"],
      dares: [FREE_4_FISH, FREE_8_FISH],
    });
    assertQuietOpen(db, encoded, opened);
  });

  it("keeps true and false dare marks (4000 and 4001) untouched at rest with zero writes when derived from the real fixture by setting only the dare marks (N4)", async () => {
    // Derive from the real program/4.0 fixture in memory by setting ONLY the Challenge dare marks:
    // Family = [4000: true, 4001: true], Star = [4000: true, 4001: false], Wave = [4000: false, 4001: false].
    const base = parseSave(programBuild);
    const markDaresOnly = (save: Save, id: string, slots: readonly number[]): Save => {
      let current = save;
      for (const slot of slots) {
        const dare = arcadeDare(slot)!;
        const progress = progressFor(current, id)!;
        const credited = creditProgress(
          progress,
          dareRef(dare),
          { event: "independent", awards: 0, dares: [slot], cost: null, solution: null },
          saveCatalog,
        );
        expect(validChallengeProgress(credited, id, saveCatalog), `${id} dare ${slot}`).toBe(true);
        current = putProgress(current, id, credited);
      }
      return current;
    };

    let derived = markDaresOnly(base, FAMILY, [FREE_4_FISH, FREE_8_FISH]);
    derived = markDaresOnly(derived, STAR_P4, [FREE_4_FISH]);
    // Arcade state is byte-identical to the real fixture; only Challenge dare marks were set in memory.
    expect(JSON.stringify(derived.arcade)).toBe(JSON.stringify(base.arcade));

    const encoded = encodeSave(derived);
    expect(previous.validArcade(JSON.parse(encoded).arcade)).toBe(true);
    const catalog = crossingPrevious.arcadeDareCatalog();
    for (const id of [FAMILY, STAR_P4, WAVE_P4]) {
      expect(crossingPrevious.validChallengeProgress(derived.profiles!.people[id].challenge!, id, catalog), id).toBe(true);
    }

    const opened = await open(encoded);
    expect(seen(opened, FAMILY).dares).toEqual([FREE_4_FISH, FREE_8_FISH]);
    expect(seen(opened, STAR_P4).dares).toEqual([FREE_4_FISH]);
    expect(seen(opened, WAVE_P4).dares).toEqual([]);
    expect(dareMarked(opened, FAMILY, FREE_4_FISH)).toBe(true);
    expect(dareMarked(opened, FAMILY, FREE_8_FISH)).toBe(true);
    expect(dareMarked(opened, STAR_P4, FREE_4_FISH)).toBe(true);
    expect(dareMarked(opened, STAR_P4, FREE_8_FISH)).toBe(false);
    expect(dareMarked(opened, WAVE_P4, FREE_4_FISH)).toBe(false);
    expect(dareMarked(opened, WAVE_P4, FREE_8_FISH)).toBe(false);
    assertQuietOpen(db, encoded, opened);

    // Playing a W5-4 round that misses the 8-fish dare must never clear an existing 4001 mark.
    const missedW54: ArcadeResult & { helped: boolean } = {
      cleared: true,
      outcome: "cleared",
      stars: 2,
      score: 500,
      detail: "2 stars",
      facts: { fish: 3 },
      helped: false,
    };
    const afterMiss = finish(opened, FAMILY, "w5-4", missedW54, "rb110-dare-miss", "Family", FREE_8_FISH);
    expect(seen(afterMiss, FAMILY).dares).toEqual([FREE_4_FISH, FREE_8_FISH]);
  });

  it("deliberate break probe (N1): real Store load writes through reefRecordStorage or storage fail the at-rest assertion loudly", async () => {
    // 1. Real ReefRecords.load seam break: removing a record key during load trips db.writes > 0.
    db.writeOnRecordLoad = true;
    const openedWithRecordWrite = await open(programBuild);
    expect(db.writes).toBeGreaterThan(0);
    expect(() => assertQuietOpen(db, programBuild, openedWithRecordWrite)).toThrow(
      /opening an at-rest save must write nothing/,
    );
    await close();

    // 2. Real family-storage load seam break: writing through storage during load trips db.writes > 0.
    Object.assign(db, { raw: null, preserved: [], writes: 0, writeOnRecordLoad: false, writeOnStorageLoad: true });
    const openedWithStorageWrite = await open(programBuild);
    expect(db.writes).toBeGreaterThan(0);
    expect(() => assertQuietOpen(db, programBuild, openedWithStorageWrite)).toThrow(
      /opening an at-rest save must write nothing/,
    );
  });
});

/**
 * Plays on from an earlier save using 3D rounds driven by RB1.08's planning bot:
 * - a 2-star round on an already-3-star level (must not lower stars);
 * - a 3-star round raising an earlier 2-star level (`w2-1`) and earning both dares (`4000`, `4001`);
 * - a short Free Play round with a lower score (must not lower `best` or board rows).
 */
function playOn(raw: string, starId: string, waveId: string): Save {
  let save = parseSave(raw);
  const twoStars = twoStarTideRound();
  const short = shortEndless();
  expect(short.cleared).toBe(false);
  expect(short.stars).toBe(0);

  // Family: 2 stars on w1-1 (already 3 stars), 3 stars on w2-1, both dares on w1-4 & w5-4, and a lower Endless.
  save = finish(save, FAMILY, "w1-1", twoStars, "rb110-1", "Family");
  save = finish(save, FAMILY, "w2-1", proved3D("w2-1", false), "rb110-2", "Family");
  save = finish(save, FAMILY, "w1-4", proved3D("w1-4", false), "rb110-3", "Family", FREE_4_FISH);
  save = finish(save, FAMILY, "w5-4", proved3D("w5-4", false), "rb110-4", "Family", FREE_8_FISH);
  save = finish(save, FAMILY, "endless", short, "rb110-5", "Family");

  // Star: earns w1-4 dare with Helper on.
  save = finish(save, starId, "w1-4", proved3D("w1-4", true), "rb110-6", "Star", FREE_4_FISH);

  // Wave: first Reef Builder level cleared in 3D.
  save = finish(save, waveId, "w1-1", proved3D("w1-1", false), "rb110-7", "Wave");
  return as(save, FAMILY);
}

describe("playing on in the 3D reef from an earlier save", () => {
  it.each([
    ["program/4.0", programBuild, STAR_P4, WAVE_P4],
    ["3.0.0", familyBuild, STAR_300, WAVE_300],
  ] as const)(
    "only ever adds after %s: no star, best, outfit, sticker, board row or dare mark is lowered",
    async (_name, saved, starId, waveId) => {
      const settledRaw = encodeSave(await open(saved));
      const before = parseSave(settledRaw);
      const after = playOn(settledRaw, starId, waveId);

      // Family's w1-1 stays 3 stars despite a 2-star tide round; w1-4 & w5-4 dares are marked.
      const famBefore = gameProgress(arcadeLearner(before.arcade, FAMILY), "reef-builder");
      const famAfter = gameProgress(arcadeLearner(after.arcade, FAMILY), "reef-builder");
      expect(famAfter.stars["w1-1"]).toBe(3);
      expect(famAfter.stars["w2-1"]).toBe(3);
      expect(seen(after, FAMILY).dares).toEqual([FREE_4_FISH, FREE_8_FISH]);
      expect(famAfter.best).toBeGreaterThanOrEqual(famBefore.best);
      expect(famAfter.outfit).toBe(famBefore.outfit);
      expect(famAfter.unlockedOutfits).toEqual(expect.arrayContaining(famBefore.unlockedOutfits));

      // Every learner's stars, best, outfits, stickers and dares are equal or higher.
      for (const id of [FAMILY, starId, waveId]) {
        const b = seen(before, id);
        const a = seen(after, id);
        expect(a.stars, id).toBeGreaterThanOrEqual(b.stars);
        expect(a.levels, id).toBeGreaterThanOrEqual(b.levels);
        expect(a.best, id).toBeGreaterThanOrEqual(b.best);
        expect(a.outfit, id).toBe(b.outfit);
        expect(a.outfits, id).toEqual(expect.arrayContaining(b.outfits));
        expect(a.stickers, id).toBeGreaterThanOrEqual(b.stickers);
        expect(a.reefStickers, id).toEqual(expect.arrayContaining(b.reefStickers));
        expect(a.dares, id).toEqual(expect.arrayContaining(b.dares));

        const gBefore = gameProgress(arcadeLearner(before.arcade, id), "reef-builder");
        const gAfter = gameProgress(arcadeLearner(after.arcade, id), "reef-builder");
        for (const [lvl, st] of Object.entries(gBefore.stars)) {
          expect(gAfter.stars[lvl as LevelId]!, `${id} ${lvl}`).toBeGreaterThanOrEqual(st!);
        }
        expect(Object.keys(gAfter)).toEqual(Object.keys(gBefore));
      }

      // Board keeps top 5 Reef rows sorted descending, never lowering a name still on the board.
      const reefScoresAfter = after.arcade!.scores.filter((s) => s.game === "reef-builder");
      expect(reefScoresAfter.length).toBeLessThanOrEqual(5);
      expect(reefScoresAfter.map((r) => r.score)).toEqual([...reefScoresAfter.map((r) => r.score)].sort((a, b) => b - a));
      for (const oldRow of before.arcade!.scores.filter((s) => s.game === "reef-builder")) {
        const match = reefScoresAfter.find((r) => r.name === oldRow.name);
        if (match) expect(match.score, oldRow.name).toBeGreaterThanOrEqual(oldRow.score);
      }

      // Star earned w1-4 dare with Helper on; Wave cleared w1-1.
      expect(seen(after, starId).dares).toContain(FREE_4_FISH);
      expect(seen(after, waveId).stars).toBe(3);

      // Written save is accepted by the previous version's own Arcade and Challenge rules.
      const encoded = encodeSave(after);
      const parsed = parseSave(encoded);
      expect(previous.validArcade(parsed.arcade)).toBe(true);
      expect(previous.migrateArcade(parsed.arcade!)).toBe(parsed.arcade);

      const catalog = crossingPrevious.arcadeDareCatalog();
      for (const id of [FAMILY, starId, waveId]) {
        const ch = parsed.profiles!.people[id].challenge!;
        expect(crossingPrevious.validChallengeProgress(ch, id, catalog), id).toBe(true);
        expect(
          [FREE_4_FISH, FREE_8_FISH].filter((slot) => crossingPrevious.dareBits(ch.dares)![slot]),
          id,
        ).toEqual(seen(parsed, id).dares);
      }

      const backAgain = previous.arcadeTransition(parsed.arcade, FAMILY, {
        type: "finish",
        game: "reef-builder",
        level: "w6-1",
        stars: 1,
        score: 200,
        round: "back-again-reef",
        name: "Family",
      });
      expect(backAgain.people[FAMILY].games["reef-builder"]!.stars["w6-1"]).toBe(1);
    },
  );

  it("refuses any unknown Reef Builder field in the family save", () => {
    const arcade = JSON.parse(programBuild).arcade;
    expect(previous.validArcade(arcade)).toBe(true);
    expect(previous.validArcade({ ...arcade, reef3d: 1 })).toBe(false);
    arcade.people[FAMILY].games["reef-builder"].tides = 2;
    expect(previous.validArcade(arcade)).toBe(false);
  });
});

describe("the reef-fish and rainbow-fish stickers, shelf picture and Home icon", () => {
  it("stay exactly as they were", () => {
    // Shelf picture bytes.
    expect(sha(readFileSync("assets/art/arcade/reef-builder.webp"))).toBe(
      "5aa83e434c8b499a5c36341c63f44cd13b6bad76d774a292f64ae64bd6679512",
    );
    // Sticker ids, positions, names and colours.
    expect(stickerIds.indexOf("reef-fish")).toBe(0);
    expect(stickerIds.indexOf("rainbow-fish")).toBe(6);
    const art = readFileSync("src/arcade/Art.tsx", "utf8");
    expect(art).toContain('"reef-fish": "Pip\'s first reef"');
    expect(art).toContain('"rainbow-fish": "Rainbow swimmer"');
    expect(art).toContain(
      '  "reef-fish": { game: "reef-builder", bg: "#DDF3EE", ring: "#2E9689", ribbon: "#FF7A5C", charmBg: "#FFEBE4", charm: "bubble" },',
    );
    expect(art).toContain(
      '  "rainbow-fish": { game: "reef-builder", bg: "#FFF0D6", ring: "#EB7E44", ribbon: "#FFCE45", charmBg: "#FFF5C8", charm: "rainbow" },',
    );
    // Home and shelf vector icon and backdrop colour.
    const icon = readFileSync("src/components/GameIcon.tsx", "utf8");
    expect(icon).toContain(
      '    case "reef-builder": return <><Grid count={4}/><Blocks/><Path d="M27 60V48M27 54L21 50M46 42V27M46 34L52 29M65 60V49" stroke={cream} strokeWidth={2.5} fill="none" strokeLinecap="round"/></>;',
    );
    expect(icon).toContain('"reef-builder": "#CDE8E2"');
  });
});
