/**
 * Rail Parade's new arcade levels (spec: Speed, "What makes each world different", Goals). Only
 * World 1 and Endless are filled in; Worlds 2 to 6 are added as data (p1.04) without engine change.
 * The level card, the goals and the engine read these same numbers.
 */
import type { ArcadeLevel, LevelId } from "../../../types";
import type { Direction } from "../../grid/rules";
import type { ParadeGarden, Square } from "./garden";
import { proved } from "./proved";
import { ARCADE_COLS, ARCADE_ROWS } from "./tuning";

export type ParadeLevel = ArcadeLevel &
  ParadeGarden & {
    readonly target: number;
    readonly stepMs: number;
    /** Seeds the bot proved, Helper off and on. Nothing else is served. */
    readonly seeds: readonly number[];
    readonly rulesVersion: 3;
  };

/** Where every arcade garden starts: three in a line on row 12, facing right, waiting for a swipe. */
export const ARCADE_START: ParadeGarden["start"] = {
  body: [
    { col: 4, row: 12 },
    { col: 3, row: 12 },
    { col: 2, row: 12 },
  ],
  direction: "right" as Direction,
};
/** World 1 level 1 teaches with its first mango three squares straight ahead. */
export const TEACHING_MANGO: Square = { col: 7, row: 12 };
/** The snake arrives at World 1's fifth level. */
export const W1_SNAKE_FROM = 5;

const NAMES = ["First little chick", "Garden party", "Follow the leader", "Around the flowers", "Little explorers", "Parade day", "A growing family", "Home together"];
/** World 1: 263 ms a step at level 1 down to 245 ms at level 8, steady inside each level. */
const W1_STEP = [263, 245] as const;
export const worldStepMs = (range: readonly [number, number], index: number) => Math.round(range[0] - ((index - 1) * (range[0] - range[1])) / 7);

function gardenParade(index: number): ParadeLevel {
  const id = `w1-${index}` as LevelId,
    target = 6 + Math.floor((index - 1) / 2);
  return {
    id,
    world: "w1",
    index,
    name: NAMES[index - 1],
    goals: [`Bring ${target} chicks to the nest`, "At most 1 bump", "No bumps"],
    cols: ARCADE_COLS,
    rows: ARCADE_ROWS,
    hedges: [],
    snake: index >= W1_SNAKE_FROM ? { row: 1, span: 3 } : null,
    start: ARCADE_START,
    firstPickup: index === 1 ? TEACHING_MANGO : null,
    target,
    stepMs: worldStepMs(W1_STEP, index),
    seeds: proved.levels[id] ?? [],
    rulesVersion: 3,
  };
}

export const paradeLevels: readonly ParadeLevel[] = Array.from({ length: 8 }, (_, i) => gardenParade(i + 1));
export const paradeLevel = (id: LevelId): ParadeLevel | undefined => paradeLevels.find((l) => l.id === id);

/** Endless: one fixed open figure-eight (two 2-square fern clumps) and a 4-square snake on row 2. */
export const ENDLESS_GARDEN: ParadeGarden = {
  cols: ARCADE_COLS,
  rows: ARCADE_ROWS,
  hedges: [
    { col: 3, row: 7 },
    { col: 3, row: 8 },
    { col: 8, row: 7 },
    { col: 8, row: 8 },
  ],
  snake: { row: 2, span: 4 },
  start: ARCADE_START,
  firstPickup: null,
  target: null,
  stepMs: null,
};
export const endlessSeeds: readonly number[] = proved.endless;

export const gardenFor = (level: LevelId | "endless"): ParadeGarden | undefined => (level === "endless" ? ENDLESS_GARDEN : paradeLevel(level));
/** The seed a round plays: always one the bot proved, chosen by the caller's entropy. */
export function paradeServedSeed(level: ParadeLevel | "endless", entropy: number): number {
  const pool = level === "endless" ? endlessSeeds : level.seeds;
  if (!pool.length) throw new Error(`no proved seeds for ${level === "endless" ? "endless" : level.id}`);
  return pool[(entropy >>> 0) % pool.length];
}
