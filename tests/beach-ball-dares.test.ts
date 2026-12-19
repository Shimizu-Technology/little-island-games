/**
 * BB1.18 (issue #286): Beach Ball's two rally dares in the new pure 3D engine, all the way to the
 * learner's saved mark (spec-beach-ball: Testing Decisions item 16). A bot that sees only the court plays
 * each dare with gentle still blocks against Gentle Bibi on the shared list of 40 seeds, with Helper off
 * and on, and must earn it in most of them. Every result that earns it goes through the Arcade's own
 * save path, and the mark is still there after the save is closed and opened again. Each thing that must not write a mark is shown to write none, and what the Challenge catalogue freezes
 * for both dares is pinned by value.
 *
 * tests/beach-ball-dares-broken.test.ts proves these same checks fail when broken. Run with
 * DARE_TABLE=1 to print each match.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as previous from "./fixtures/crossing-saves/previous-rules.mjs";
import { arcadeDare, arcadeDareCatalog, dareMeaning, dareMet, dareRef, daresFor } from "../src/arcade/dares";
import { beachPlayFixed, beachPlayReduce, beachPlayResult, createBeachPlay } from "../src/arcade/games/beach-ball/play/engine";
import { applyArcadeAction } from "../src/arcade/saveAction";
import type { LevelId } from "../src/arcade/types";
import { selectLearner } from "../src/learn/learners";
import { complete } from "../src/state/challenge";
import { catalogManifest } from "../src/state/catalogManifest";
import { projectProfile } from "../src/state/profiles";
import { parseSave } from "../src/state/validation";
import { DARE_SEEDS, EARNED_AT_LEAST, ONE_SEED, RALLY_DARES, dareEarned, dareRecord, finishAction, handed, markIsSaved, noMarkIsSaved, oftenEnough, playDare, playTogether, rallyIsOneBalls, reloaded, twoBallsTested, type DareRun } from "./helpers/beach-dares";

/** Fern has no dare mark and no star on either dare level in the save the 4.0.0 (21) test build wrote. */
const old = parseSave(readFileSync("tests/fixtures/beach-saves/test-4.0.0-21.json", "utf8")),
  fern = projectProfile(old, selectLearner(old.learning!, "fern")),
  as = { epoch: 1, learner: "fern" };

const played = new Map<string, DareRun[]>();
/** The 40 matches of one dare with one Helper setting, played once and shared by the checks that read them. */
function matches(level: LevelId, value: number, helper: boolean) {
  const key = `${level} ${helper}`;
  if (!played.has(key)) played.set(key, DARE_SEEDS.map((seed) => playDare(level, seed, helper, { gentleUntil: value })));
  return played.get(key)!;
}
const CASES = RALLY_DARES.flatMap(([level, slot, value]) => [false, true].map((helper) => [level, value, helper ? "on" : "off", slot] as const));

describe("the bot earns both dares in the new engine", () => {
  it.each(CASES)("%s, a rally of %i, Helper %s: from the court alone, with still blocks only, and the mark is saved and reloaded", (level, value, helper, slot) => {
    const dare = arcadeDare(slot)!,
      runs = matches(level, value, helper === "on");
    if (process.env.DARE_TABLE) console.log(`${level} Helper ${helper}: earned ${runs.filter((r) => dareEarned(r, value).length === 0).length} of ${runs.length}, longest ${Math.max(...runs.map((r) => r.longest))}\n${runs.map((r) => `  ${r.seed}: rally ${r.longest}, through the other ball's point ${r.through}, both added ${r.together}, ${r.end.points.join(":")}, ${r.result?.stars} stars`).join("\n")}`);
    expect(daresFor("beach-ball", level)).toEqual([dare]);
    expect(dare).toMatchObject({ fact: "rally", at: "least", value });
    expect(oftenEnough(runs, value, EARNED_AT_LEAST[level][helper])).toEqual([]);
    for (const run of runs) {
      const long = run.longest >= value;
      // Every match is won with still blocks. A short rally is the only reason a match may not earn the dare.
      expect(dareEarned(run, value)).toEqual(long ? [] : [expect.stringContaining(`the longest rally was ${run.longest}, under ${value}`)]);
      expect(rallyIsOneBalls(run)).toEqual([]);
      const r = handed(run.result!);
      expect(dareMet(dare, r.cleared, r.facts)).toBe(long);
      if (long) expect(markIsSaved(fern, "fern", slot, level, r)).toEqual([]);
    }
  });

  it.each(["off", "on"])("w4-1, Helper %s: a point on one ball never cuts the other ball's rally short, and two rallies never add up", (helper) => {
    const runs = matches("w4-1", 8, helper === "on");
    expect(runs.every((r) => r.end.balls.length === 2)).toBe(true);
    expect(twoBallsTested(runs, 8)).toEqual([]);
    expect(runs.flatMap(rallyIsOneBalls)).toEqual([]);
  });

  it("keeps the rule: one hit short, or a match not won, is not a dare done", () => {
    for (const [, slot, value] of RALLY_DARES) {
      const dare = arcadeDare(slot)!;
      expect(dareMet(dare, true, { rally: value })).toBe(true);
      expect(dareMet(dare, true, { rally: value - 1 })).toBe(false);
      expect(dareMet(dare, false, { rally: 60 })).toBe(false);
      expect(dareMet(dare, true, {})).toBe(false);
    }
  });

  it("keeps a helped mark and a later one earned alone apart: a helped run never counts as independent", () => {
    expect([complete(0, "helped"), complete(0, "independent")]).toEqual([2, 5]);
    for (const [level, slot, value] of RALLY_DARES) {
      const [off, on] = [false, true].map((h) => handed(matches(level, value, h).find((r) => r.seed === ONE_SEED)!.result!));
      const play = (save: typeof fern, r: typeof on, round: string) => reloaded(applyArcadeAction(save, finishAction(level, r, round, "Fern", slot), as, 1));
      const helped = play(play(fern, on, "one"), on, "two");
      expect(dareRecord(helped, "fern", slot)).toEqual({ mark: true, kept: 2 });
      const alone = play(helped, off, "three");
      expect(dareRecord(alone, "fern", slot)).toEqual({ mark: true, kept: 5 });
      // Playing with Helper afterwards takes nothing away.
      expect(dareRecord(play(alone, on, "four"), "fern", slot)).toEqual({ mark: true, kept: 5 });
    }
  });
});

describe("rounds that write no mark, each with a rally long enough for the dare", () => {
  it.each(CASES)("%s, a rally of %i, Helper %s: a match the child loses", (level, value, helper, slot) => {
    const run = playDare(level, ONE_SEED, helper === "on", { gentleUntil: value, thenLose: true }),
      r = handed(run.result!);
    expect(r).toMatchObject({ cleared: false, outcome: "game-over", stars: 0 });
    expect(r.facts!.rally).toBeGreaterThanOrEqual(value);
    const action = finishAction(level, r, "lost", "Fern", slot);
    expect(noMarkIsSaved(fern, "fern", action)).toEqual([]);
    // The round itself was accepted, so the mark is refused for the loss and nothing else.
    expect(applyArcadeAction(fern, action, as, 1).arcade!.people.fern.rounds).toContain("lost");
  });

  it.each(["off", "on"])("Free Play stopped with Finish, Helper %s", (helper) => {
    const run = playDare("endless", ONE_SEED, helper === "on", { gentleUntil: 8 }),
      r = handed(run.result!);
    expect(r).toMatchObject({ cleared: false, outcome: "stopped", stars: 0 });
    expect(r.facts!.rally).toBeGreaterThanOrEqual(8);
    // The screen launches no dare in Free Play, and the save path refuses a round that claims one.
    expect(noMarkIsSaved(fern, "fern", finishAction("endless", r, "stopped", "Fern"))).toEqual([]);
    for (const [level, slot] of RALLY_DARES) {
      const claimed = finishAction("endless", r, "stopped", "Fern", slot);
      expect(applyArcadeAction(fern, claimed, as, 1)).toBe(fern);
      // Nor would a stopped result of the dare's own level write one.
      expect(noMarkIsSaved(fern, "fern", { ...claimed, level } as typeof claimed)).toEqual([]);
    }
  });

  it("a level left in the middle has no result to save, and Finish does not end it", () => {
    for (const [level] of RALLY_DARES) {
      const s = createBeachPlay(level, 11);
      expect(beachPlayReduce(s, { type: "finish" })).toBe(s);
      expect([beachPlayResult(s), beachPlayFixed(s), beachPlayFixed(beachPlayReduce(s, { type: "pause" }))]).toEqual([null, null, null]);
    }
  });

  /** The Arcade screen launches no dare for two players; tests/beach-ball-screen.test.tsx plays that through the real screen. */
  it.each(CASES)("%s, a rally of %i, Helper %s: a two-player match, saved with no dare as the screen does", (level, value, helper) => {
    const s = playTogether(level, ONE_SEED, helper === "on", value),
      r = handed(beachPlayResult(s)!);
    expect(r.cleared).toBe(true);
    expect(r.facts!.rally).toBeGreaterThanOrEqual(value);
    expect(noMarkIsSaved(fern, "fern", finishAction(level, r, "together", "Fern & Biscuit"))).toEqual([]);
  });
});

/** Everything the catalogue freezes for the two dares, by value. */
const FROZEN = [
  { slot: 4040, bank: 505, puzzle: 0, rules: 1, engine: "beach-ball", hash: "485f8ad3236413aad2a8f6b2172941cb0d568267979bb75d86effd2b45f9b06f", ordinal: 517120 },
  { slot: 4041, bank: 505, puzzle: 1, rules: 1, engine: "beach-ball", hash: "e6f59f7d7e5805990c1d073006aee16e2de11dc6d603f54819e570b80d5c143b", ordinal: 517121 },
];
const MEANINGS = ['{"game":"beach-ball","level":"w2-1","fact":"rally","at":"least","value":6}', '{"game":"beach-ball","level":"w4-1","fact":"rally","at":"least","value":8}'];

describe("what the Challenge catalogue freezes for the two dares", () => {
  const dares = RALLY_DARES.map(([level]) => daresFor("beach-ball", level)[0]),
    entries = FROZEN.map(({ ordinal, hash }) => ({ ordinal, hash })),
    bank = { slot: 505, engine: "beach-ball", rules: 1, entries, awards: [0, 0], cove: false };

  it("is every field by value, as the app registers them", () => {
    expect(dares.map((d) => d.slot)).toEqual([4040, 4041]);
    expect(dares.map(dareMeaning)).toEqual(MEANINGS);
    expect(FROZEN.map((f) => f.hash)).toEqual(MEANINGS.map((m) => createHash("sha256").update(m).digest("hex")));
    expect(dares.map(dareRef)).toEqual(FROZEN.map(({ bank, puzzle, engine, rules, hash }) => ({ bank, puzzle, engine, rules, hash })));
    const catalog = arcadeDareCatalog();
    expect(catalog.banks.get(505)).toEqual(bank);
    for (const { slot, puzzle } of FROZEN) expect(catalog.dares.get(slot)).toEqual({ kind: "pick-up", help: "allowed", bank: 505, puzzle });
  });

  it("is what the save file's own frozen list holds", () => {
    const frozen = JSON.parse(readFileSync("src/state/save-catalog.json", "utf8")) as { banks: { slot: number }[]; dares: [slot: number, dare: unknown][] };
    expect(JSON.stringify(frozen.banks.find((b) => b.slot === 505))).toBe(JSON.stringify(arcadeDareCatalog().banks.get(505)));
    expect(frozen.dares.filter(([slot]) => slot >= 4040 && slot < 4048)).toEqual(FROZEN.map(({ slot, puzzle }) => [slot, { kind: "pick-up", help: "allowed", bank: 505, puzzle }]));
  });

  it("is, with every other dare, what the 4.0.0 (21) test build registered, byte for byte", () => {
    expect(JSON.stringify(catalogManifest(arcadeDareCatalog()))).toBe(JSON.stringify(catalogManifest(previous.arcadeDareCatalog())));
  });
});
