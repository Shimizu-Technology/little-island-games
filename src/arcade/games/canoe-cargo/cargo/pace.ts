/**
 * Fall time and row sums by level (spec: "Fall speed, layout difficulty and today-against-new
 * tables"; "Number Voyage"). Each level holds one steady fall time with no ramp inside the level.
 * Opening rows, tides and canoe targets come with the world rules, not here.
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
