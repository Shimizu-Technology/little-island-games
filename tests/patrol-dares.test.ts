/**
 * PP1.08 (issue #231): Palm Patrol's two aiming dares in the 3D grove (spec-palm-patrol: "Goals, score, saves,
 * dares and Endless", Testing Decision 16, "Writes that can't happen"). Both are earned on every served seed,
 * Helper off and on, under Twin Toss and with hearts lost, and nothing the Challenge catalogue freezes moves.
 * Aim is volley-based: a Twin Toss pair is one toss, landed once however many beetles it nets.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as previous from "./fixtures/crossing-saves/previous-rules.mjs";
import { botRound, heartsRound, levelOf, provedRound, servedSeeds, shieldRound, type DareRound } from "./helpers/patrol-dares";
import { arcadeDareCatalog, dareMeaning, dareMet, dareRef, daresFor, type ArcadeDare } from "../src/arcade/dares";
import { patrolAim, validPatrol } from "../src/arcade/games/palm-patrol/patrol/engine";
import { TICKS_PER_SECOND } from "../src/arcade/games/palm-patrol/patrol/tuning";
import { validTerminalResult } from "../src/arcade/terminal";
import type { LevelId } from "../src/arcade/types";
import { sha256Hex } from "../src/puzzles/sha256";
import { catalogManifest } from "../src/state/catalogManifest";

const DARES = [
  ["w1-5", 60],
  ["w3-4", 70],
] as const;
const HELPERS = [false, true] as const;
const dareOf = (id: LevelId): ArcadeDare => daresFor("palm-patrol", id)[0];

/** A round that earns its dare: cleared, a valid end and result, every count kept, and aim at least `value`. */
function earns(round: DareRound, id: LevelId, value: number, helper: boolean, where: string) {
  expect(round.problems, where).toEqual([]);
  expect(validPatrol(round.state), where).toBe(true);
  expect(validTerminalResult(round.terminal), where).toBe(true);
  expect(round.result, where).toMatchObject({ cleared: true, helped: helper, facts: { aim: patrolAim(round.state) } });
  expect(round.terminal.facts, where).toEqual(round.result.facts);
  expect(round.state.landed, where).toBeLessThanOrEqual(round.state.shots);
  // Counted here from the totals, apart from the engine's own aim.
  expect(round.state.landed * 100, where).toBeGreaterThanOrEqual(value * round.state.shots);
  expect(dareMet(dareOf(id), round.terminal.cleared, round.terminal.facts), where).toBe(true);
}

describe("both aiming dares can be earned on every served seed", () => {
  it.each(DARES.flatMap(([id, value]) => HELPERS.map((helper) => [id, value, helper] as const)))("%s (aim %i), Helper %s: the proved pool's round", (id, value, helper) => {
    expect(servedSeeds(id)).toHaveLength(8);
    for (const seed of servedSeeds(id)) earns(provedRound(id, seed, helper), id, value, helper, `${id}:${seed}`);
  });

  it.each(HELPERS)("w1-5, Helper %s: World 1 has no dives and no bubbles, so no heart can be lost and no Twin Toss caught", (helper) => {
    for (const seed of servedSeeds("w1-5")) {
      const round = provedRound("w1-5", seed, helper);
      expect(round, `${seed}`).toMatchObject({ bubbleTicks: 0, diveTicks: 0, twinCatches: 0, twinVolleys: 0 });
      // A child who tosses nothing for a whole minute loses nothing either, then earns the dare.
      const idle = botRound("w1-5", seed, helper, { hold: (s) => s.tick < 60 * TICKS_PER_SECOND });
      expect(idle.state.lives.hit, `${seed}`).toBe(0);
      expect(idle.state.tick, `${seed}`).toBeGreaterThan(60 * TICKS_PER_SECOND);
      earns(idle, "w1-5", 60, helper, `w1-5:${seed} after a minute's wait`);
    }
  });

  it.each(HELPERS)("w3-4, Helper %s: a child who lets divers reach the shields catches Twin Toss, tosses with it, and still earns the dare", (helper) => {
    for (const seed of servedSeeds("w3-4")) {
      const round = shieldRound("w3-4", seed, helper), where = `w3-4:${seed} under Twin Toss`;
      expect(round.twinCatches, where).toBeGreaterThanOrEqual(1);
      expect(round.twinVolleys, where).toBeGreaterThanOrEqual(1);
      earns(round, "w3-4", 70, helper, where);
    }
  });

  it.each(HELPERS)("w3-4, Helper %s: losing every heart a clear allows still earns the dare", (helper) => {
    const allowed = helper ? 4 : 2;
    for (const seed of servedSeeds("w3-4"))
      for (let hearts = 1; hearts <= allowed; hearts++) {
        const round = heartsRound("w3-4", seed, helper, hearts), where = `w3-4:${seed} ${hearts} hearts lost`;
        expect(round.state.lives.hit, where).toBe(hearts);
        expect(round.result.stars, where).toBe(hearts === 1 ? 2 : 1);
        earns(round, "w3-4", 70, helper, where);
      }
  });
});

describe("the dare rule", () => {
  it("needs the level cleared and aim at the value: 6 of 10 is 60, 59.9 is not", () => {
    const [six, seven] = DARES.map(([id]) => dareOf(id));
    const aim = (landed: number, shots: number) => ({ aim: patrolAim({ landed, shots }) });
    expect(dareMet(six, true, aim(6, 10))).toBe(true);
    expect(dareMet(six, true, aim(599, 1000))).toBe(false);
    expect(dareMet(seven, true, aim(7, 10))).toBe(true);
    expect(dareMet(seven, true, aim(69, 100))).toBe(false);
    expect(dareMet(seven, false, aim(10, 10))).toBe(false);
    expect(dareMet(six, true, undefined)).toBe(false);
  });

  it("refuses a round that says more landed than were tossed, which Twin Toss can never make", () => {
    const round = shieldRound("w3-4", servedSeeds("w3-4")[0], false);
    expect(validPatrol(round.state)).toBe(true);
    expect(validPatrol({ ...round.state, landed: round.state.shots + 1 })).toBe(false);
  });
});

describe("what the Challenge catalogue freezes", () => {
  it("is byte for byte what the last test build registered, and what the save catalogue froze", () => {
    expect(JSON.stringify(catalogManifest(arcadeDareCatalog()))).toBe(JSON.stringify(catalogManifest(previous.arcadeDareCatalog())));
    const frozen = JSON.parse(readFileSync("src/state/save-catalog.json", "utf8")) as {
      banks: { slot: number; engine: string; rules: number; entries?: { ordinal: number; hash: string }[] }[];
      dares: [slot: number, dare: unknown][];
    };
    const [one, two] = DARES.map(([id]) => dareOf(id));
    expect([one, two].map(({ slot, game, level, fact, at, value }) => ({ slot, game, level, fact, at, value }))).toEqual([
      { slot: 4032, game: "palm-patrol", level: "w1-5", fact: "aim", at: "least", value: 60 },
      { slot: 4033, game: "palm-patrol", level: "w3-4", fact: "aim", at: "least", value: 70 },
    ]);
    const meanings = ['{"game":"palm-patrol","level":"w1-5","fact":"aim","at":"least","value":60}', '{"game":"palm-patrol","level":"w3-4","fact":"aim","at":"least","value":70}'];
    expect([one, two].map(dareMeaning)).toEqual(meanings);
    const hashes = ["57ea846e9164b5054d4c82e3d372e1834a6d440f8fb6162b2340eeeeb0266eaf", "902b6485aa0327180c885078621ef25be137d74315fae89ac162570282e56d1a"];
    expect(meanings.map(sha256Hex)).toEqual(hashes);
    expect([one, two].map(dareRef)).toEqual(hashes.map((hash, puzzle) => ({ bank: 504, puzzle, engine: "palm-patrol", rules: 1, hash })));
    expect(frozen.banks.find((b) => b.slot === 504)).toMatchObject({ slot: 504, engine: "palm-patrol", rules: 1, entries: hashes.map((hash, i) => ({ ordinal: 504 * 1024 + i, hash })) });
    expect(frozen.dares.filter(([slot]) => slot === 4032 || slot === 4033)).toEqual([0, 1].map((puzzle) => [4032 + puzzle, { kind: "pick-up", help: "allowed", bank: 504, puzzle }]));
  });

  it("keeps the dare words a child already saw", () => {
    expect(DARES.map(([id]) => [dareOf(id).title, dareOf(id).detail])).toEqual([
      ["Land 6 of 10 tosses", "Aim well: land 6 of every 10 coconuts. Bumps are fine."],
      ["Land 7 of 10 tosses", "Aim well: land 7 of every 10 coconuts. Bumps are fine."],
    ]);
    // The levels the dares name are still served in 3D.
    for (const [id] of DARES) expect(levelOf(id).id).toBe(id);
  });
});
