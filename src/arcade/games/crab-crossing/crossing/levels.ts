/**
 * The crossing level table (spec: Goals, World, Number Lagoon, "What makes each world different").
 * The card, the goals and the engine read these same numbers. All six crossing worlds (48 levels)
 * and Number Lagoon's eight counting levels (read from the same source as today) are served.
 */
import { allLevelIds, levelNumber, worldOf, type ArcadeLevel, type LevelId, type WorldId } from "../../../types";
import type { Recipe } from "./generator";
import { proved } from "./proved";
import { LANE_BAND_MAX, ROWS_PER_SHELL, TRAVEL_PER_SECOND } from "./tuning";

export type CrossingLevel = ArcadeLevel & {
  /** 0 for W1-1 up to 47 for W6-8: where the level sits on the difficulty curve. */
  readonly step: number;
  /** Reach this row to finish. */
  readonly distance: number;
  /** Shells the third star asks for, and how many the course places. */
  readonly shellGoal: number;
  readonly shellsPlaced: number;
  readonly recipe: Recipe;
  /** Number Lagoon's counting levels set this; no traffic, drift, timer, hearts or shells. */
  readonly counting: boolean;
  /** Number Lagoon's target counting sequence; absent on ordinary crossing levels. */
  readonly numbers?: readonly number[];
  /** Seeds the bot proved, Helper off and on. Nothing else is served for crossing levels. */
  readonly seeds: readonly number[];
  readonly rulesVersion: 3;
};

export const LEVELS_PER_WORLD = 8;
/** W6-8's step: the top of the difficulty curve. */
export const LAST_STEP = 6 * LEVELS_PER_WORLD - 1;
/** 0 at W1-1, 1 at W6-8. */
export const curve = (step: number) => Math.max(0, Math.min(1, step / LAST_STEP));
/** About 30 rows at W1-1 up to about 90 at W6-8. */
export const distanceAt = (d: number) => Math.round(30 + 60 * d);
/** About 60% rest strips at W1-1 down to about 25% at W6-8. */
export const restShareAt = (d: number) => 0.6 - 0.35 * d;
/**
 * Lane speeds rise with difficulty and stop at W6-8's. The scale is 1200 / n for a whole n, so a
 * lane that repeats in whole lane-seconds at unit speed repeats in a whole number of lane-travel
 * units at this one: every moment of a row's loop is a moment a tick can reach, and can be checked.
 */
export const speedScaleAt = (d: number) => TRAVEL_PER_SECOND / Math.round(TRAVEL_PER_SECOND / (1 + 0.8 * Math.max(0, Math.min(1, d))));
/** About one shell for every three rows. */
export const shellGoalFor = (distance: number) => Math.round(distance / ROWS_PER_SHELL);
/** At least a third more than asked, so one missed shell never costs the star. */
export const shellsPlacedFor = (goal: number) => Math.ceil(goal + goal / 3);
/** At most 4 hazard rows together in Worlds 1 and 2, 5 in Worlds 3 to 5, 6 in World 6. */
export const maxRunFor = (world: WorldId) => (world === "w1" || world === "w2" ? LANE_BAND_MAX : world === "w6" ? LANE_BAND_MAX + 2 : LANE_BAND_MAX + 1);

/** Sunny Coast's trams start at this level. */
export const SUNNY_TRAMS_FROM = 5;
/** Sunny Coast: roads and wide, slow logs; trams from its fifth level. */
export function sunnyCoast(index: number, d: number): Recipe {
  return {
    restShare: restShareAt(d),
    maxRun: maxRunFor("w1"),
    mix: { road: 0.6, water: 0.4, tram: index >= SUNNY_TRAMS_FROM ? 0.18 : 0 },
    speedScale: speedScaleAt(d),
    vehicles: ["car", "car", "bus"],
    rides: ["log4", "log4", "log3"],
    roadGap: [3, 5],
    waterGap: [1, 2],
    roadSpeed: [1.4, 2.1],
    waterSpeed: [0.55, 0.8],
    tramSpeed: 9,
    blockers: 2,
  };
}

/** Canoe Lagoon: most hazard rows are water, and canoes are the most common ride. */
export function canoeLagoon(_index: number, d: number): Recipe {
  return {
    restShare: restShareAt(d),
    maxRun: maxRunFor("w2"),
    mix: { road: 0.18, water: 0.74, tram: 0.08 },
    speedScale: speedScaleAt(d),
    vehicles: ["car", "car", "bus"],
    rides: ["canoe", "canoe", "canoe", "canoe", "log3", "raft"],
    roadGap: [3, 5],
    waterGap: [1, 1],
    roadSpeed: [1.4, 2.1],
    waterSpeed: [0.55, 0.8],
    tramSpeed: 9,
    blockers: 2,
    waterBand: [1, 3],
  };
}

/** Moonlit Tide: night light; the highest share of tram rows of any world. */
export function moonlitTide(_index: number, d: number): Recipe {
  return {
    restShare: restShareAt(d),
    maxRun: maxRunFor("w3"),
    mix: { road: 0.26, water: 0.16, tram: 0.58 },
    speedScale: speedScaleAt(d),
    vehicles: ["car", "car", "bus"],
    rides: ["log3", "raft", "canoe"],
    roadGap: [3, 5],
    waterGap: [1, 2],
    roadSpeed: [1.4, 2.1],
    waterSpeed: [0.55, 0.8],
    tramSpeed: 9,
    blockers: 2,
    waterBand: [1, 2],
  };
}

/** Mangrove Channels: lagoon bands of 3 or 4 rows (widest of any world); clumps leave two ways through. */
export function mangroveChannels(_index: number, d: number): Recipe {
  return {
    restShare: restShareAt(d),
    maxRun: maxRunFor("w4"),
    mix: { road: 0.34, water: 0.56, tram: 0.1 },
    speedScale: speedScaleAt(d),
    vehicles: ["car", "car", "bus"],
    rides: ["log4", "log4", "log3", "canoe"],
    roadGap: [3, 5],
    waterGap: [1, 1],
    roadSpeed: [1.4, 2.1],
    waterSpeed: [0.55, 0.8],
    tramSpeed: 9,
    blockers: 2,
    waterBand: [3, 4],
    clumps: true,
  };
}

/** Rainy Coast: widest range of road speeds; every road band has at least two vehicle kinds. */
export function rainyCoast(_index: number, d: number): Recipe {
  return {
    restShare: restShareAt(d),
    maxRun: maxRunFor("w5"),
    mix: { road: 0.62, water: 0.26, tram: 0.12 },
    speedScale: speedScaleAt(d),
    vehicles: ["car", "bus"],
    rides: ["log3", "raft", "canoe"],
    roadGap: [3, 5],
    waterGap: [1, 2],
    roadSpeed: [0.7, 2.1],
    waterSpeed: [0.55, 0.8],
    tramSpeed: 9,
    blockers: 2,
    waterBand: [1, 2],
    mixedRoadBand: true,
  };
}

/** Sunrise Sandbar: the only world with a hazard run of 6, broken by single sandbar rows. */
export function sunriseSandbar(_index: number, d: number): Recipe {
  return {
    restShare: restShareAt(d),
    maxRun: maxRunFor("w6"),
    mix: { road: 0.45, water: 0.43, tram: 0.12 },
    speedScale: speedScaleAt(d),
    vehicles: ["car", "car", "bus"],
    rides: ["log4", "log3", "raft", "canoe"],
    roadGap: [3, 5],
    waterGap: [1, 2],
    roadSpeed: [1.4, 2.1],
    waterSpeed: [0.55, 0.8],
    tramSpeed: 9,
    blockers: 2,
    waterBand: [1, 2],
    singleSandbars: true,
  };
}

/** Each world's eight level names, the same in every world. */
const BASE_NAMES = ["To the sea!", "Look, then hop", "Lagoon friends", "Rest on the sand", "Coastal explorer", "Catch a canoe", "Island traffic", "Home by the waves"] as const;
const NAMES: Partial<Record<WorldId, readonly string[]>> = {
  w1: BASE_NAMES,
  w2: BASE_NAMES,
  w3: BASE_NAMES,
  w4: BASE_NAMES,
  w5: BASE_NAMES,
  w6: BASE_NAMES,
};
const RECIPES: Partial<Record<WorldId, (index: number, d: number) => Recipe>> = {
  w1: sunnyCoast,
  w2: canoeLagoon,
  w3: moonlitTide,
  w4: mangroveChannels,
  w5: rainyCoast,
  w6: sunriseSandbar,
};

export const crossingGoals = (distance: number, shellGoal: number) =>
  [`Reach row ${distance}`, `Reach row ${distance} with at most 1 bump`, `No bumps and ${shellGoal} shells`] as const;

/** Columns of the three stepping stones on each Number Lagoon stone row, centered with water beside each stone. */
export const STONE_COLS = [2, 4, 6] as const;

export const countingGoals = (name: string, numbers: readonly number[]) =>
  [`${name}: ${numbers.join(" → ")} · no timer`, "At most 1 wrong stone", "No wrong stones"] as const;

const COUNTING_RECIPE: Recipe = {
  restShare: 1,
  maxRun: 0,
  mix: { road: 0, water: 0, tram: 0 },
  speedScale: 1,
  vehicles: ["car"],
  rides: ["log4"],
  roadGap: [4, 5],
  waterGap: [1, 2],
  roadSpeed: [1, 1],
  waterSpeed: [0.5, 0.5],
  tramSpeed: 9,
  blockers: 0,
};

/** Build a Number Lagoon level descriptor from its id, name and target number sequence. */
export function makeCountingLevel(id: LevelId, index: number, name: string, numbers: readonly number[]): CrossingLevel {
  return {
    id,
    world: "learn",
    index,
    step: 0,
    name,
    goals: countingGoals(name, numbers),
    distance: Math.max(1, numbers.length * 2 - 1),
    shellGoal: 0,
    shellsPlaced: 0,
    recipe: COUNTING_RECIPE,
    counting: true,
    numbers: [...numbers],
    seeds: [],
    rulesVersion: 3,
  };
}

function makeLevel(id: LevelId): CrossingLevel {
  const world = worldOf(id),
    index = levelNumber(id),
    step = (Number(world.slice(1)) - 1) * LEVELS_PER_WORLD + index - 1,
    d = curve(step),
    distance = distanceAt(d),
    shellGoal = shellGoalFor(distance);
  return {
    id,
    world,
    index,
    step,
    name: NAMES[world]![index - 1],
    goals: crossingGoals(distance, shellGoal),
    distance,
    shellGoal,
    shellsPlaced: shellsPlacedFor(shellGoal),
    recipe: RECIPES[world]!(index, d),
    counting: false,
    seeds: proved.levels[id] ?? [],
    rulesVersion: 3,
  };
}

/** The 48 ordinary crossing levels (Worlds 1–6) on the difficulty curve. */
export const crossingLevels: readonly CrossingLevel[] = (Object.keys(RECIPES) as WorldId[]).flatMap((w) =>
  Array.from({ length: LEVELS_PER_WORLD }, (_, i) => makeLevel(`${w}-${i + 1}` as LevelId)),
);
/**
 * Number Lagoon's eight counting patterns, unchanged since 2.x: levels 2, 5 and 8 count back, levels 3–5
 * count by 2 and levels 6–8 by 5, nine numbers each. The names are the ones saves and cards have always shown.
 */
export function countingPattern(index: number): { name: string; numbers: number[] } {
  const back = [2, 5, 8].includes(index),
    skip = index >= 6 ? 5 : index >= 3 ? 2 : 1;
  return {
    name: `${back ? "Count back" : "Count on"}${skip > 1 ? ` by ${skip}` : ""}`,
    numbers: Array.from({ length: 9 }, (_, i) => (back ? 9 - i : i + 1) * skip),
  };
}
/** Number Lagoon's eight counting levels. */
export const countingLevels: readonly CrossingLevel[] = Array.from({ length: LEVELS_PER_WORLD }, (_, i) => {
  const { name, numbers } = countingPattern(i + 1);
  return makeCountingLevel(`learn-${i + 1}` as LevelId, i + 1, name, numbers);
});

export const crossingLevel = (id: LevelId): CrossingLevel | undefined =>
  crossingLevels.find((l) => l.id === id) ?? countingLevels.find((l) => l.id === id);
/** Every Crab Crossing level in the arcade's level order: Worlds 1–6, then Number Lagoon. */
export const allCrossingLevels: readonly CrossingLevel[] = allLevelIds.map((id) => crossingLevel(id)!);
/** Every ordinary level's recipe, proved or not: the proving script searches these. */
export const candidateLevel = makeLevel;

/** The seed a round plays. Crossing levels serve only proved seeds; Endless and Number Lagoon take any uint32 seed. */
export function crossingSeed(level: CrossingLevel | "endless", entropy: number): number {
  if (level === "endless" || level.counting) return entropy >>> 0;
  if (!level.seeds.length) throw new Error(`${level.id} has no proved seeds`);
  return level.seeds[(entropy >>> 0) % level.seeds.length];
}
