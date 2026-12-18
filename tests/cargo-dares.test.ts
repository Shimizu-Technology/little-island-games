/**
 * CC1.08: Canoe Cargo's two dares in the new canoe hold, with the six Guam cargo bundles. Each dare is
 * checked through the Challenge catalogue's own rule and saved as a mark the way the Arcade screen saves it.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as previous from "./fixtures/crossing-saves/previous-rules.mjs";
import { arcadeDare, arcadeDareCatalog, dareMeaning, dareMet, dareRef, daresFor } from "../src/arcade/dares";
import { bundles } from "../src/arcade/games/canoe-cargo/cargo/bundles";
import { decodeInputs, realEngine, replay } from "../src/arcade/games/canoe-cargo/cargo/bot";
import { cargoResult, createCargo3D, validCargo3D } from "../src/arcade/games/canoe-cargo/cargo/engine";
import { DARE_ROWS } from "../src/arcade/games/canoe-cargo/cargo/prove";
import { provedCargo } from "../src/arcade/games/canoe-cargo/cargo/proved";
import { applyArcadeAction, dareMarked } from "../src/arcade/saveAction";
import { validTerminalResult } from "../src/arcade/terminal";
import type { LevelId } from "../src/arcade/types";
import { selectLearner } from "../src/learn/learners";
import { catalogManifest } from "../src/state/catalogManifest";
import { projectProfile } from "../src/state/profiles";
import { parseSave } from "../src/state/validation";

type Pair = { off: string; on: string };
const proofs: { levels: Record<string, Record<string, Pair>> } = JSON.parse(readFileSync("tests/fixtures/cargo-proofs.json", "utf8"));
const LEVELS = [["w1-6", 4064, 2], ["w5-2", 4065, 3]] as const;
/** The family learner in the program/4.0 save has no dare marks yet, so each run starts from none. */
const before = parseSave(readFileSync("tests/fixtures/cargo-saves/program-4.0-4ef45d69.json", "utf8")),
  fresh = projectProfile(before, selectLearner(before.learning!, "family"));

describe("both dares can be earned on every served seed", () => {
  it("are played with the six Guam cargo bundles, and the proofs ask for the catalogue's own numbers", () => {
    expect(bundles).toHaveLength(6);
    expect(bundles.every((b) => b.cells.length >= 2 && b.cells.length <= 4)).toBe(true);
    expect(DARE_ROWS).toEqual(Object.fromEntries(LEVELS.map(([level, , value]) => [level, value])));
    for (const [level, slot, value] of LEVELS) {
      expect(daresFor("canoe-cargo", level)).toEqual([arcadeDare(slot)]);
      expect(arcadeDare(slot)).toMatchObject({ fact: "rows", at: "least", value });
    }
  });

  it.each(LEVELS.flatMap(([level, slot, value]) => [false, true].map((helper) => [level, slot, value, helper] as const)))("%s (slot %i, %i rows from one bundle), Helper %s: the bot earns it on all 8 served seeds and the mark is saved", (level, slot, value, helper) => {
    const dare = arcadeDare(slot)!, seeds = provedCargo.levels[level], rows: number[] = [];
    expect(seeds).toHaveLength(8);
    for (const seed of seeds) {
      const where = `${level}:${seed} Helper ${helper}`;
      const end = replay(realEngine, createCargo3D(level as LevelId, seed, helper), decodeInputs(proofs.levels[level][seed][helper ? "on" : "off"]));
      const r = cargoResult(end)!;
      expect(validCargo3D(end), where).toBe(true);
      expect(validTerminalResult(r), where).toBe(true);
      expect(r, where).toMatchObject({ cleared: true, stars: 3, helped: helper, facts: { rows: end.bestRows } });
      expect(dareMet(dare, r.cleared, r.facts), where).toBe(true);
      rows.push(r.facts!.rows!);
      // Saved the way the Arcade screen saves a round launched with this dare.
      const saved = applyArcadeAction(fresh, { type: "finish", game: "canoe-cargo", level, stars: r.stars, score: r.score, round: `dare-${seed}`, name: "Family", dare: slot, helped: r.helped, facts: r.facts }, { epoch: 1, learner: "family" }, 1);
      expect(dareMarked(fresh, "family", slot), where).toBe(false);
      expect(dareMarked(saved, "family", slot), where).toBe(true);
    }
    expect(Math.min(...rows)).toBeGreaterThanOrEqual(value);
  });

  it("keeps the rule: one canoe short, or an unfinished level, is not a dare done", () => {
    for (const [, slot, value] of LEVELS) {
      const dare = arcadeDare(slot)!;
      expect(dareMet(dare, true, { rows: value - 1 })).toBe(false);
      expect(dareMet(dare, false, { rows: 4 })).toBe(false);
      expect(dareMet(dare, true, {})).toBe(false);
    }
  });
});

describe("what the Challenge catalogue freezes", () => {
  it("is what the last test build registered, byte for byte", () => {
    expect(JSON.stringify(catalogManifest(arcadeDareCatalog()))).toBe(JSON.stringify(catalogManifest(previous.arcadeDareCatalog())));
  });

  it("keeps every frozen field of both Canoe Cargo dares", () => {
    const frozen = JSON.parse(readFileSync("src/state/save-catalog.json", "utf8")) as { banks: { slot: number; engine: string; rules: number; entries?: { hash: string }[] }[]; dares: [slot: number, dare: unknown][] };
    const [two, three] = LEVELS.map(([level]) => daresFor("canoe-cargo", level)[0]);
    expect([two.slot, three.slot]).toEqual([4064, 4065]);
    expect([two, three].map(dareMeaning)).toEqual(['{"game":"canoe-cargo","level":"w1-6","fact":"rows","at":"least","value":2}', '{"game":"canoe-cargo","level":"w5-2","fact":"rows","at":"least","value":3}']);
    const hashes = [two, three].map((d) => createHash("sha256").update(dareMeaning(d)).digest("hex"));
    expect(hashes).toEqual(["dad753ab609da5174328db1ea439368fb8920385dff935248873ffb010728b35", "26d211263e84edb1513f26dc2908e03899b8a730f731d8b8499514a96231feb4"]);
    expect([two, three].map(dareRef)).toEqual(hashes.map((hash, puzzle) => ({ bank: 508, puzzle, engine: "canoe-cargo", rules: 1, hash })));
    const bank = frozen.banks.find((b) => b.slot === 508)!;
    expect({ engine: bank.engine, rules: bank.rules, hashes: bank.entries!.map((e) => e.hash) }).toEqual({ engine: "canoe-cargo", rules: 1, hashes });
    expect(frozen.dares.filter(([slot]) => slot === 4064 || slot === 4065)).toEqual([0, 1].map((puzzle) => [4064 + puzzle, { kind: "pick-up", help: "allowed", bank: 508, puzzle }]));
  });
});
