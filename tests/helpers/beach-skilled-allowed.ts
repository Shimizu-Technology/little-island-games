/**
 * The ledger of matches the skilled bot may end with 2 stars instead of 3, under the family's ruling
 * beach-ball-skilled-bot-1 (spec-beach-ball: required target 6, and "Skilled bot check"). In each of
 * them two balls land together, too far apart for any hand to meet both, and that costs one point.
 *
 * The ruling allows at most 10 such matches in all, at most one on a level, and none on a one-ball
 * level. No test file plays the whole sweep, so the limit is kept here: tests/beach-skilled-bot.test.ts
 * holds this list to it, and every sweep file holds the misses it sees to this list exactly.
 */
import type { Strength } from "../../src/arcade/games/beach-ball/play/engine";
import type { LevelId } from "../../src/arcade/types";

export type AllowedMiss = { level: LevelId; strength: Strength; helper: boolean; seed: number };

/** The ruling allows this many entries, and a change to the bot or the game may not raise it. */
export const ALLOWED_MOST = 10;

export const ALLOWED_MISSES: readonly AllowedMiss[] = [
  // The best possible hand falls 22.8 u short of the second ball here.
  { level: "w3-6", strength: "zippy", helper: false, seed: 301923 },
  // The best possible hand falls 75.4 u short of the second ball here.
  { level: "w3-7", strength: "zippy", helper: false, seed: 103948 },
  // The best possible hand falls 48.8 u short of the second ball here.
  { level: "w3-8", strength: "gentle", helper: false, seed: 88110 },
  // The best possible hand falls 24.0 u short of the second ball here.
  { level: "w4-4", strength: "steady", helper: false, seed: 32677 },
  // The best possible hand falls 39.2 u short of the second ball here.
  { level: "w5-1", strength: "steady", helper: true, seed: 246490 },
  // The best possible hand falls 13.1 u short of the second ball here.
  { level: "w5-2", strength: "steady", helper: false, seed: 175219 },
  // The best possible hand falls 39.5 u short of the second ball here.
  { level: "w5-3", strength: "steady", helper: true, seed: 246490 },
  // The best possible hand falls 83.8 u short of the second ball here.
  { level: "w5-8", strength: "zippy", helper: false, seed: 294004 },
];
