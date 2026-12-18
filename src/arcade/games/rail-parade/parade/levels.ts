/**
 * Rail Parade's new arcade levels (spec: Speed, "What makes each world different", Goals): all six
 * worlds as data over the same engine rules. The level card, the goals and the engine read these
 * same numbers.
 */
import { wordEntry } from "../../../../learn/kit/reading";
import type { ArcadeLevel, LevelId, WorldId } from "../../../types";
import { songWords } from "../../shell-song/engine";
import type { Direction } from "../../grid/rules";
import type { ParadeGarden, Square } from "./garden";
import { proved } from "./proved";
import { ARCADE_COLS, ARCADE_ROWS, LEARN_COLS, LEARN_ROWS, LEARN_STEP_MS } from "./tuning";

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
/** A level's steady step time: from the world's first level to its eighth in even steps, rounded to whole ms. */
export const worldStepMs = (range: readonly [number, number], index: number) => Math.round(range[0] - ((index - 1) * (range[0] - range[1])) / 7);

/** Hedge squares from [col, row] pairs. */
const cells = (pairs: readonly (readonly [number, number])[]): Square[] => pairs.map(([col, row]) => ({ col, row }));
/** A straight run of hedge squares. */
const run = (col: number, row: number, length: number, across: boolean): [number, number][] => Array.from({ length }, (_, i) => (across ? [col + i, row] : [col, row + i]));

export type ParadeWorld = {
  readonly world: Exclude<WorldId, "learn">;
  /** Chicks to the nest at level 1; one more every second level. */
  readonly chicks: number;
  /** Steady step time in ms at level 1 and level 8 (spec: Whole-curve calm-down). */
  readonly step: readonly [number, number];
  readonly hedges: readonly Square[];
  /** The snake's patrol row and length (World 1 has it from level 5). */
  readonly snake: { readonly row: number; readonly span: number };
};

/**
 * The six worlds (spec: "What makes each world different"). Each layout keeps the outer ring, the
 * bottom two rows and the snake's row free of hedges, with every open square connected and two
 * ways out of each (tests/parade-worlds.test.ts).
 */
export const PARADE_WORLDS: readonly ParadeWorld[] = [
  // Open sunlit lawn.
  { world: "w1", chicks: 6, step: [263, 245], hedges: [], snake: { row: 1, span: 3 } },
  // Two gentle fern islands in the middle to loop around.
  { world: "w2", chicks: 9, step: [242, 224], hedges: cells([...run(5, 5, 2, true), ...run(5, 10, 2, true)]), snake: { row: 1, span: 4 } },
  // Staggered fern pockets in the twilight grove.
  {
    world: "w3",
    chicks: 12,
    step: [221, 203],
    hedges: cells([...run(3, 4, 2, false), ...run(8, 6, 2, false), ...run(3, 8, 2, false), ...run(8, 10, 2, false)]),
    snake: { row: 2, span: 5 },
  },
  // Two parallel bamboo rows with wide turns at both ends.
  { world: "w4", chicks: 15, step: [200, 186], hedges: cells([...run(4, 5, 5, false), ...run(7, 5, 5, false)]), snake: { row: 2, span: 5 } },
  // Four matching grove blocks that make figure-eight loops.
  {
    world: "w5",
    chicks: 18,
    step: [184, 177],
    hedges: cells([...run(2, 5, 3, true), ...run(7, 5, 3, true), ...run(2, 10, 3, true), ...run(7, 10, 3, true)]),
    snake: { row: 2, span: 6 },
  },
  // Stepped sunrise terraces, two high and two low, that curl the parade through two turns.
  {
    world: "w6",
    chicks: 21,
    step: [176, 172],
    hedges: cells([
      [2, 4], [3, 4], [3, 5], [4, 5],
      [9, 4], [8, 4], [8, 5], [7, 5],
      [3, 9], [4, 9], [4, 10],
      [8, 9], [7, 9], [7, 10],
    ]),
    snake: { row: 2, span: 6 },
  },
];

function paradeLevelOf(w: ParadeWorld, index: number): ParadeLevel {
  const id = `${w.world}-${index}` as LevelId,
    target = w.chicks + Math.floor((index - 1) / 2),
    first = w.world === "w1";
  return {
    id,
    world: w.world,
    index,
    name: NAMES[index - 1],
    goals: [`Bring ${target} chicks to the nest`, "At most 1 bump", "No bumps"],
    cols: ARCADE_COLS,
    rows: ARCADE_ROWS,
    hedges: w.hedges,
    snake: first && index < W1_SNAKE_FROM ? null : w.snake,
    start: ARCADE_START,
    firstPickup: first && index === 1 ? TEACHING_MANGO : null,
    target,
    stepMs: worldStepMs(w.step, index),
    seeds: proved.levels[id] ?? [],
    rulesVersion: 3,
  };
}

export const paradeLevels: readonly ParadeLevel[] = PARADE_WORLDS.flatMap((w) => Array.from({ length: 8 }, (_, i) => paradeLevelOf(w, i + 1)));

/** A Clever Chicks level: the tiles to gather in order, and the pictured word when spelling. */
export type LearnLevel = ParadeLevel & { readonly learn: { readonly sequence: readonly string[]; readonly word: string | null } };
/** Where Clever Chicks starts: three in a line on row 7, facing right, waiting for a swipe. */
export const LEARN_START: ParadeGarden["start"] = {
  body: [
    { col: 2, row: 7 },
    { col: 1, row: 7 },
    { col: 0, row: 7 },
  ],
  direction: "right" as Direction,
};
/**
 * The tiles of a Clever Chicks level, exactly as the 2D board has them: levels 1 to 4 count on by
 * ones (1 and 2), twos (3) and fives (4), four or five numbers long; levels 5 to 8 spell the shell
 * song's pictured three-letter words, one letter a tile.
 */
export function learnSequence(index: number): { sequence: string[]; word: string | null } {
  const word = index > 4 ? songWords[index - 5] : null;
  if (word) return { sequence: [...wordEntry(word)!.tiles], word };
  const by = index === 3 ? 2 : index === 4 ? 5 : 1;
  return { sequence: Array.from({ length: 4 + Math.floor(index / 3) }, (_, n) => String((n + 1) * by)), word: null };
}
function learnLevelOf(index: number): LearnLevel {
  const id = `learn-${index}` as LevelId,
    { sequence, word } = learnSequence(index);
  return {
    id,
    world: "learn",
    index,
    name: word ? `Spell ${word}` : index === 3 ? "Two by two" : index === 4 ? "Fives in the garden" : "Counting chicks",
    goals: [`Collect ${sequence.join(" → ")} · no timer`, "At most one wrong tile", "No wrong tiles"],
    cols: LEARN_COLS,
    rows: LEARN_ROWS,
    hedges: [],
    snake: null,
    start: LEARN_START,
    firstPickup: null,
    target: sequence.length,
    stepMs: LEARN_STEP_MS,
    seeds: proved.levels[id] ?? [],
    rulesVersion: 3,
    learn: { sequence, word },
  };
}
/** Clever Chicks' eight levels in the 3D garden: no timer, no snake, no hedges, no hearts. */
export const learnLevels: readonly LearnLevel[] = Array.from({ length: 8 }, (_, i) => learnLevelOf(i + 1));
export const paradeLevel = (id: LevelId): ParadeLevel | undefined => paradeLevels.find((l) => l.id === id) ?? learnLevels.find((l) => l.id === id);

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
