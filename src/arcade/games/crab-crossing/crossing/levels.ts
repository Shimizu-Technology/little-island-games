/**
 * The crossing level table (spec: Goals, World, "What makes each world different"). The card, the
 * goals and the engine read these same numbers. World 1 is served now; Worlds 2 to 6 join the table
 * later (p1.05) as more entries with their own recipe, with no engine change.
 */
import { levelNumber, worldOf, type ArcadeLevel, type LevelId, type WorldId } from "../../../types";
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
  /** Number Lagoon's levels set this; no counting level is served by this engine yet. */
  readonly counting: boolean;
  /** Seeds the bot proved, Helper off and on. Nothing else is served. */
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

/** Today's names; p1.07 rewrites any that promise burrows. */
const NAMES: Partial<Record<WorldId, readonly string[]>> = {
  w1: ["To the sea!", "Look, then hop", "Lagoon friends", "Two cozy burrows", "Coastal explorer", "Catch a canoe", "Island traffic", "Home by the waves"],
};
const RECIPES: Partial<Record<WorldId, (index: number, d: number) => Recipe>> = { w1: sunnyCoast };

export const crossingGoals = (distance: number, shellGoal: number) =>
  [`Reach row ${distance}`, `Reach row ${distance} with at most 1 bump`, `No bumps and ${shellGoal} shells`] as const;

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

/** Every level this engine serves. */
export const crossingLevels: readonly CrossingLevel[] = (Object.keys(RECIPES) as WorldId[]).flatMap((w) =>
  Array.from({ length: LEVELS_PER_WORLD }, (_, i) => makeLevel(`${w}-${i + 1}` as LevelId)),
);
export const crossingLevel = (id: LevelId): CrossingLevel | undefined => crossingLevels.find((l) => l.id === id);
/** Every level's recipe, proved or not: the proving script searches these. */
export const candidateLevel = makeLevel;

/** The seed a round plays. Only a proved seed is ever served; with none the level cannot start. */
export function crossingSeed(level: CrossingLevel | "endless", entropy: number): number {
  if (level === "endless") return entropy >>> 0;
  if (!level.seeds.length) throw new Error(`${level.id} has no proved seeds`);
  return level.seeds[(entropy >>> 0) % level.seeds.length];
}
