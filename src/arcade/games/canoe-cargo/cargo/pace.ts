/**
 * Fall time, row sums, canoe targets and tide rules by level (spec: "Fall speed, layout difficulty
 * and today-against-new tables"; "Number Voyage"). Each level holds one steady fall time with no ramp
 * inside the level.
 *
 * World 1 and Endless have their full tables here. Worlds 2 to 6 keep their fall times but have no
 * canoe target, opening rows or tides until CC1.07 sets their tables, and Number Voyage gets its
 * target with its own rules in CC1.13; until then those rounds run open-ended.
 */
import { levelNumber, validLevelId, worldOf, type LevelId } from "../../../types";

export type CargoLevelId = LevelId | "endless";

/** W1..W6 level 1 fall time and the step to each next level, in milliseconds a row. */
const WORLD_START_MS = [950, 740, 570, 445, 375, 328] as const;
const WORLD_STEP_MS = [25, 20, 15, 8, 5, 4] as const;
/** Free Play: one tier for each 10 rows sent, capped at the seventh (0.300 s a row). */
export const ENDLESS_TIER_MS = [800, 700, 600, 500, 420, 350, 300] as const;
export const ENDLESS_TIER_ROWS = 10;
/** Number Voyage target sums, learn-1..learn-8 (non-decreasing). */
export const VOYAGE_SUMS = [9, 9, 12, 12, 15, 15, 18, 21] as const;

export const validCargoLevel = (v: unknown): v is CargoLevelId => v === "endless" || validLevelId(v);
/** Number Voyage: untimed, numbered parcels, matching rows sail twice. */
export const isVoyage = (level: CargoLevelId) => level !== "endless" && worldOf(level) === "learn";
export const voyageSum = (level: CargoLevelId) => (isVoyage(level) ? VOYAGE_SUMS[levelNumber(level as LevelId) - 1] : 0);
export const endlessTier = (lines: number) => Math.min(ENDLESS_TIER_MS.length - 1, Math.floor(lines / ENDLESS_TIER_ROWS));

/** Milliseconds a row at normal gravity before Helper; null in Number Voyage, where bundles wait. */
export function fallMs(level: CargoLevelId, lines: number): number | null {
  if (level === "endless") return ENDLESS_TIER_MS[endlessTier(lines)];
  if (isVoyage(level)) return null;
  const world = Number(worldOf(level).slice(1)) - 1;
  return WORLD_START_MS[world] - (levelNumber(level) - 1) * WORLD_STEP_MS[world];
}

/** Canoes to send in World 1, w1-1 to w1-8. */
export const W1_TARGETS = [4, 4, 5, 5, 6, 6, 7, 7] as const;

/** The canoes a level must send, or null where the round has no target yet (Endless never has one). */
export function cargoTarget(level: CargoLevelId): number | null {
  if (level === "endless" || worldOf(level) !== "w1") return null;
  return W1_TARGETS[levelNumber(level) - 1];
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
/** The tide rule in force after `lines` rows have sailed, or null where no tide rises. */
export function tideRule(level: CargoLevelId, lines: number): TideRule | null {
  return level === "endless" ? ENDLESS_TIDES[endlessTier(lines)] : null;
}
