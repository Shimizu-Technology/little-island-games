/**
 * Fruit Splash's levels for Phase 1: World 1's eight, and Free Play (spec-fruit-splash: "Phases", Phase 1; "What
 * makes each world different"). The map shows World 1 and Free Play only, because the level list holds World 1 alone
 * (presentation.ts `shownWorlds`).
 *
 * World 1 is fruit only. Its pace runs from 1 toss every 2.6 s at level 1 to 1–2 fruit (1.5 on average) every 2.0 s
 * at level 8, with two-fruit tosses from level 3. Each level's recipe fixes how many of its tosses carry two fruit, so
 * every seed of a level has exactly the same objects per toss; the seed chooses which tosses they are.
 *
 * PROVISIONAL (splash p1.08, p1.09): the star targets are half and seven tenths of the round's fruit, rounded down,
 * and each level serves eight fixed seeds that the toss checks prove (tests/splash-tosses.test.ts). splash p1.11
 * replaces both with the planning bot's proved seeds and targets.
 */
import type { ArcadeLevel, LevelId } from '../../../types';
import { FIRST_TOSS_TICKS, ROUND_TICKS } from './tuning';

/** How a round tosses: the ticks between tosses, and how many of its tosses carry two fruit. */
export type TossRecipe = {
  /** Ticks between one toss's first launch and the next's. */
  readonly tossTicks: number;
  /** Tosses that carry two fruit; the rest carry one. */
  readonly pairs: number;
};

export type SplashLevel = ArcadeLevel & {
  readonly recipe: TossRecipe;
  /** The seeds this level serves; a round draws one of them. */
  readonly seeds: readonly number[];
  /** The 2nd- and 3rd-star targets, in points. */
  readonly targets: readonly [number, number];
};

/** Tosses in a round at this pace: from 1.5 s, one every `tossTicks`, none after 60 s. */
export const roundTosses = (tossTicks: number) => Math.floor((ROUND_TICKS - FIRST_TOSS_TICKS) / tossTicks) + 1;

/**
 * World 1, level 1 to 8. The time between tosses falls evenly from 2.6 s to 2.0 s (624 to 480 ticks), and the
 * two-fruit tosses rise from none to half of level 8's 30 tosses, so objects per toss runs 1, 1, 1.12, 1.2, 1.27,
 * 1.33, 1.41, 1.5.
 */
export const WORLD_ONE: readonly TossRecipe[] = [
  { tossTicks: 624, pairs: 0 },
  { tossTicks: 603, pairs: 0 },
  { tossTicks: 583, pairs: 3 },
  { tossTicks: 562, pairs: 5 },
  { tossTicks: 542, pairs: 7 },
  { tossTicks: 521, pairs: 9 },
  { tossTicks: 501, pairs: 12 },
  { tossTicks: 480, pairs: 15 },
];
/** Free Play keeps W1-1's pace until its proved stretches arrive (splash p1.12). */
export const FREE_PLAY_RECIPE: TossRecipe = WORLD_ONE[0];
/** Seeds each World 1 level serves (the build lead's call: 8 per level). */
export const SEEDS_PER_LEVEL = 8;

/** A level's fixed seeds: spread over the generator's range, different for every level. */
const seedsFor = (index: number) => Array.from({ length: SEEDS_PER_LEVEL }, (_, k) => (index * 0x9e3779b1 + (k + 1) * 0x85ebca6b) >>> 0);

function level(index: number): SplashLevel {
  const recipe = WORLD_ONE[index - 1];
  const fruit = roundTosses(recipe.tossTicks) + recipe.pairs;
  const targets = [Math.floor(fruit * 0.5), Math.floor(fruit * 0.7)] as const;
  return {
    id: `w1-${index}` as LevelId,
    world: 'w1',
    index,
    name: `Lagoon toss ${index}`,
    goals: ['Finish the round', `Reach ${targets[0]} points`, `Reach ${targets[1]} points`],
    recipe,
    seeds: seedsFor(index),
    targets,
  };
}

export const splashLevels: readonly SplashLevel[] = Array.from({ length: 8 }, (_, i) => level(i + 1));

export function splashLevel(id: LevelId): SplashLevel {
  const found = splashLevels.find(l => l.id === id);
  if (!found) throw new Error(`Fruit Splash has no level ${id}`);
  return found;
}

/** The seed a level's round plays, from any number the screen draws: always one of the level's served seeds. */
export const servedSeed = (level: SplashLevel, entropy: number) => level.seeds[(entropy >>> 0) % level.seeds.length];
