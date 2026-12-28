/**
 * Reef Builder 3D level table (all 56 levels: w1-1..w6-8 and learn-1..learn-8)
 * plus Free Play ("endless") rules configuration.
 *
 * Keeps every level ID, world ID, level name, line target and rock layout while moving
 * to steady per-level coral pools and tide-based star goals (3 hearts, or 5 with Helper;
 * Make Ten has no hearts and awards 3 stars on completion). Pure data only.
 */
import { allLevelIds, levelNumber, worldIds, worldOf, type ArcadeLevel, type LevelId, type WorldId } from "../../../types";

export type ReefWorld = Exclude<WorldId, "learn">;
export const REEF_WORLDS: readonly ReefWorld[] = worldIds.filter((world) => world !== "learn");

export const WORLD_HEARTS = 3;
export const HELPER_HEARTS = 5;
export const MAKE_TEN_SUM = 10 as const;

export type Reef3DLevel = ArcadeLevel & {
  /** Lines to clear (Worlds 1–6) or lines of 10 to make (Make Ten). */
  readonly target: number;
  /** Steady coral pool size inside the level (1..14; 1 = Polyp only for Make Ten). */
  readonly pool: number;
  /** Permanent rock cell indices on the 8×8 board (0..63), sorted ascending. */
  readonly rocks: readonly number[];
  /** Base hearts without Helper (3 for Worlds 1–6, 0 for Make Ten). */
  readonly hearts: number;
  /** Hearts with Helper (5 for Worlds 1–6, 0 for Make Ten). */
  readonly helperHearts: number;
  /** Target line sum for Make Ten Reef; omitted for Worlds 1–6. */
  readonly targetSum?: typeof MAKE_TEN_SUM;
};

export type Reef3DFreePlayConfig = {
  readonly id: "endless";
  /** Starting coral pool (World 1's 7 corals). */
  readonly initialPool: 7;
  /** Maximum coral pool reached after 7 steps (all 14 corals). */
  readonly maxPool: 14;
  /** Lines cleared between each pool growth step (10 lines → reaches 14 at 70 lines). */
  readonly poolStepLines: 10;
  /** Free Play has no rocks. */
  readonly rocks: readonly number[];
  readonly hearts: typeof WORLD_HEARTS;
  readonly helperHearts: typeof HELPER_HEARTS;
  /** Lines cleared between scenery palette shifts. */
  readonly sceneryStepLines: 15;
};

export const REEF_3D_FREE_PLAY: Reef3DFreePlayConfig = Object.freeze({
  id: "endless",
  initialPool: 7,
  maxPool: 14,
  poolStepLines: 10,
  rocks: Object.freeze([]),
  hearts: WORLD_HEARTS,
  helperHearts: HELPER_HEARTS,
  sceneryStepLines: 15,
});

/**
 * Active coral pool size in Free Play for a given number of cleared lines
 * (defaults to 7 at 0..9, +1 per 10 lines, capped at 14 at 70+).
 */
export function endlessPoolAtLines(
  lines: number,
  initialPool: number = REEF_3D_FREE_PLAY.initialPool,
  poolStepLines: number = REEF_3D_FREE_PLAY.poolStepLines,
  maxPool: number = REEF_3D_FREE_PLAY.maxPool,
): number {
  const cleared = Math.max(0, Math.floor(lines));
  return Math.min(maxPool, initialPool + Math.floor(cleared / poolStepLines));
}

const WORLD_RANK: Readonly<Record<WorldId, number>> = {
  w1: 0,
  w2: 1,
  w3: 2,
  w4: 3,
  w5: 4,
  w6: 5,
  learn: 0,
};

const WORLD_LEVEL_PREFIXES = [
  "Little lagoon",
  "Corner garden",
  "Deep reef",
  "Current caves",
  "Winding nursery",
  "Scattered atoll",
] as const;

const LEARN_LEVEL_NAMES = [
  "Two corals make ten",
  "Ten along the reef",
  "Find a number partner",
  "A cross of ten",
  "Three number corals",
  "Ten in two directions",
  "Leave room for ten",
  "A reef full of tens",
] as const;

const WORLD_ROCKS: Readonly<Record<WorldId, readonly number[]>> = Object.freeze({
  w1: Object.freeze([]),
  w2: Object.freeze([]),
  w3: Object.freeze([]),
  w4: Object.freeze([18, 45]),
  w5: Object.freeze([10, 26, 37, 53]),
  w6: Object.freeze([9, 22, 33, 46, 49, 62]),
  learn: Object.freeze([]),
});

function levelPool(world: WorldId, index: number): number {
  if (world === "learn") return 1;
  if (world === "w1") return index <= 4 ? 7 : 8;
  if (world === "w2") return index <= 4 ? 11 : 12;
  if (world === "w3") return index <= 4 ? 13 : 14;
  return 14;
}

/** All 56 Reef Builder 3D levels in canonical map order (w1-1..w6-8, learn-1..learn-8). */
export const reef3DLevels: readonly Reef3DLevel[] = allLevelIds.map((id) => {
  const index = levelNumber(id);
  const world = worldOf(id);
  const rank = WORLD_RANK[world];
  const learning = world === "learn";
  const target = learning ? 2 + Math.floor((index - 1) / 2) : 3 + rank * 2 + Math.floor((index - 1) / 3);
  const pool = levelPool(world, index);
  const rocks = Object.freeze([...WORLD_ROCKS[world]]);
  const name = learning ? LEARN_LEVEL_NAMES[index - 1] : `${WORLD_LEVEL_PREFIXES[rank]} ${index}`;
  const goals: readonly [string, string, string] = learning
    ? [`Make ${target} lines of 10`, "Take your time with each sum", "Finish for 3 stars"]
    : [`Clear ${target} lines`, "Need one tide at most", "Need no tide"];

  return {
    id,
    world,
    index,
    name,
    goals,
    target,
    pool,
    rocks,
    hearts: learning ? 0 : WORLD_HEARTS,
    helperHearts: learning ? 0 : HELPER_HEARTS,
    ...(learning ? { targetSum: MAKE_TEN_SUM } : {}),
  };
});

const LEVELS_BY_ID: ReadonlyMap<string, Reef3DLevel> = new Map(reef3DLevels.map((l) => [l.id, l]));

/** Look up a 3D level by ID, or undefined when unknown. */
export function reef3DLevel(id: string): Reef3DLevel | undefined {
  return LEVELS_BY_ID.get(id);
}

/** All 56 canonical 3D level IDs. */
export const reef3DLevelIds: readonly LevelId[] = reef3DLevels.map((l) => l.id);
