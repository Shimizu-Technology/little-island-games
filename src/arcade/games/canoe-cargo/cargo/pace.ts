/**
 * Fall time, row sums, canoe targets and tide rules by level (spec: "Fall speed, layout difficulty
 * and today-against-new tables"; "Number Voyage"). Each level holds one steady fall time with no ramp
 * inside the level.
 *
 * Worlds 1 to 6, Endless (issues CC1.03 and CC1.07) and Number Voyage (CC1.13) have their full
 * tables here.
 */
import { levelNumber, validLevelId, worldOf, type LevelId } from "../../../types";
import { COLS } from "./tuning";

export type CargoLevelId = LevelId | "endless";

/** W1..W6 level 1 fall time and the step to each next level, in milliseconds a row. */
const WORLD_START_MS = [950, 740, 570, 445, 375, 328] as const;
const WORLD_STEP_MS = [25, 20, 15, 8, 5, 4] as const;
/** Free Play: one tier for each 10 rows sent, capped at the seventh (0.300 s a row). */
export const ENDLESS_TIER_MS = [800, 700, 600, 500, 420, 350, 300] as const;
export const ENDLESS_TIER_ROWS = 10;
/** Number Voyage target sums, learn-1..learn-8 (non-decreasing). */
export const VOYAGE_SUMS = [9, 9, 12, 12, 15, 15, 18, 21] as const;
/** Canoes to send in Number Voyage, learn-1..learn-8. A row that makes the sum sails two. */
export const VOYAGE_TARGETS = [4, 4, 5, 5, 6, 6, 7, 7] as const;
/** How many bundles in a hundred are worth 1, 2 and 3. */
export type ValueShares = readonly [ones: number, twos: number, threes: number];
/**
 * The shares of 1s, 2s and 3s Number Voyage deals, learn-1..learn-8, or null where the three are
 * equally likely. A row has 9 spaces, so a sum of 9 needs nine 1s and a sum of 12 mostly 1s; the first
 * four levels deal more 1s so that fewer bundles have to be stacked out of the way (issue #439).
 */
export const VOYAGE_SHARES: readonly (ValueShares | null)[] = [[60, 25, 15], [60, 25, 15], [50, 35, 15], [50, 35, 15], null, null, null, null];
/** Number Voyage opens with one row of numbered stuck crates around a 4-wide gap, as today's game does. */
export const VOYAGE_OPENING_ROWS = 1;

export const validCargoLevel = (v: unknown): v is CargoLevelId => v === "endless" || validLevelId(v);
/** Number Voyage: untimed, numbered parcels, matching rows sail twice. */
export const isVoyage = (level: CargoLevelId) => level !== "endless" && worldOf(level) === "learn";
export const voyageSum = (level: CargoLevelId) => (isVoyage(level) ? VOYAGE_SUMS[levelNumber(level as LevelId) - 1] : 0);
export const voyageShares = (level: CargoLevelId): ValueShares | null => (isVoyage(level) ? VOYAGE_SHARES[levelNumber(level as LevelId) - 1] : null);
/**
 * The number on each of a Number Voyage level's opening crates: the sum divided by the 9 columns,
 * rounded down and kept to 1..3, as in today's game (1 for sums 9 to 15, 2 for 18 and 21). Every other
 * stuck crate is worth 1.
 */
export const openingValue = (level: CargoLevelId) => (isVoyage(level) ? Math.max(1, Math.min(3, Math.floor(voyageSum(level) / COLS))) : 1);
/**
 * The learning skill a Number Voyage level credits, by its target sum: adding within 10 for 9, within
 * 20 for 12 to 18 and within 100 for 21. Only the 3D game reads it (play/entry.tsx); today's 2D levels
 * keep crediting their own sums, so credit a child has already earned is never moved.
 */
export function voyageSkill(level: CargoLevelId): string | null {
  const sum = voyageSum(level);
  return sum ? `num.add-within-${sum <= 10 ? 10 : sum <= 20 ? 20 : 100}` : null;
}
export const endlessTier = (lines: number) => Math.min(ENDLESS_TIER_MS.length - 1, Math.floor(lines / ENDLESS_TIER_ROWS));

/** Milliseconds a row at normal gravity before Helper; null in Number Voyage, where bundles wait. */
export function fallMs(level: CargoLevelId, lines: number): number | null {
  if (level === "endless") return ENDLESS_TIER_MS[endlessTier(lines)];
  if (isVoyage(level)) return null;
  const world = worldIndex(level);
  return WORLD_START_MS[world] - (levelNumber(level) - 1) * WORLD_STEP_MS[world];
}

/** The world index 0..5 of an arcade level (w1..w6), or -1 for Number Voyage and Endless. */
export function worldIndex(level: CargoLevelId): number {
  if (level === "endless" || isVoyage(level)) return -1;
  return Number(worldOf(level).slice(1)) - 1;
}

/** Canoes to send in World 1, w1-1 to w1-8. */
export const W1_TARGETS = [4, 4, 5, 5, 6, 6, 7, 7] as const;
/** Canoes to send by world (rows) and level (columns), w1-1 to w6-8: non-decreasing across all 48 levels. */
export const WORLD_TARGETS: readonly (readonly number[])[] = [
  W1_TARGETS,
  [7, 7, 7, 8, 8, 8, 9, 9],
  [9, 9, 9, 10, 10, 10, 11, 11],
  [11, 11, 11, 12, 12, 12, 13, 13],
  [13, 13, 13, 14, 14, 14, 15, 15],
  [15, 15, 15, 16, 16, 16, 17, 17],
];

/** The canoes a level must send, or null in Endless, which never has a target. */
export function cargoTarget(level: CargoLevelId): number | null {
  if (level === "endless") return null;
  if (isVoyage(level)) return VOYAGE_TARGETS[levelNumber(level) - 1];
  return WORLD_TARGETS[worldIndex(level)][levelNumber(level) - 1];
}

/** Rows of stuck crates a world's levels open with: none in World 1, one more in each world after. */
export const WORLD_OPENING_ROWS = [0, 1, 2, 3, 4, 5] as const;
/** Opening rows for a level: one in Number Voyage, and none in Endless, which starts empty. */
export const openingRows = (level: CargoLevelId) => {
  if (level === "endless") return 0;
  return isVoyage(level) ? VOYAGE_OPENING_ROWS : WORLD_OPENING_ROWS[worldIndex(level)];
};
/**
 * The open columns of opening row `j` (counted up from the keel) in a level: a 4-wide gap, so each
 * opening row holds 5 stuck crates. World 6's rows leave their crates on alternating left and right
 * edges, World 5's gaps step 2 columns a row, and the others (Number Voyage included) step 1 column
 * a row from the level's number. These are today's opening layouts (../engine.ts), kept so each level's hold looks the same.
 */
export const OPENING_GAP = 4;
export function openingGap(level: CargoLevelId, j: number): number {
  const world = worldIndex(level),
    index = level === "endless" ? 0 : levelNumber(level as LevelId),
    positions = COLS - OPENING_GAP + 1;
  if (world === 5) return j % 2 ? 0 : positions - 1;
  if (world === 4) return (j * 2 + index) % positions;
  return (index + j) % positions;
}

/**
 * A rising tide rule: each rise inserts a bottom row of stuck crates with an open gap `width`
 * columns wide, every `every` loads before Helper. A shifting gap moves SHIFT_STEP columns a rise;
 * any other gap starts at a random column. A 2-wide gap at a random column serves both the narrow
 * tides and World 6's crowded tides, which differ only in where they are used.
 */
export type TideRule = { readonly width: 2 | 3 | 4; readonly shift: boolean; readonly every: number };
/** Endless tides by speed tier: none in the first tier, then a wide 4, a shifting 3 and a narrow 2 gap, arriving more often. */
export const ENDLESS_TIDES: readonly (TideRule | null)[] = [
  null,
  { width: 4, shift: false, every: 14 },
  { width: 4, shift: false, every: 12 },
  { width: 3, shift: true, every: 11 },
  { width: 3, shift: true, every: 10 },
  { width: 2, shift: false, every: 9 },
  { width: 2, shift: false, every: 8 },
];
/**
 * World tides, one steady rule a level with no change inside it: none in Worlds 1 and 2, then World
 * 3's wide 4-column gap, World 4's narrow 2, World 5's shifting 3 and World 6's crowded 2.
 */
export const WORLD_TIDE_SHAPES: readonly ({ readonly width: 2 | 3 | 4; readonly shift: boolean } | null)[] = [
  null,
  null,
  { width: 4, shift: false },
  { width: 2, shift: false },
  { width: 3, shift: true },
  { width: 2, shift: false },
];
/** Loads between tide rows before Helper, by world (rows) and level (columns); 0 where no tide rises. */
export const WORLD_TIDE_LOADS: readonly (readonly number[])[] = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0],
  [12, 12, 11, 11, 10, 10, 9, 9],
  [10, 10, 10, 9, 9, 9, 8, 8],
  [9, 9, 9, 8, 8, 8, 7, 7],
  [8, 8, 8, 7, 7, 7, 6, 6],
];
/** The tide rule in force after `lines` rows have sailed, or null where no tide rises. A level's rule never changes inside it. */
export function tideRule(level: CargoLevelId, lines: number): TideRule | null {
  if (level === "endless") return ENDLESS_TIDES[endlessTier(lines)];
  const world = worldIndex(level),
    shape = world < 0 ? null : WORLD_TIDE_SHAPES[world];
  return shape && { ...shape, every: WORLD_TIDE_LOADS[world][levelNumber(level as LevelId) - 1] };
}
