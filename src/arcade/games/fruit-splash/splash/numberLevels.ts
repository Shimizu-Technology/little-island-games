/**
 * Number Splash, the learning world (spec-fruit-splash: "Number Splash (learning world, 8 levels)"). Its levels stay
 * beside the game until splash p2.09: the play entry does not list them, and `NUMBER_SPLASH_SHIPS` is off, so nothing
 * in the shipped game can reach them.
 *
 * Three bands, each with set ranges for its targets and for the numbers its fruit carry. In every band the largest
 * fruit number is smaller than the smallest target, so no single bubble ever makes a whole target: every target takes
 * at least two fruit.
 *
 * - Levels 1–2, counting out (`num.count-out`, "Counting out an amount"): plain fruit, each worth 1; targets 2 to 10.
 * - Levels 3–5, adding within 10 (`num.add-within-10`, "Adding two small amounts"): fruit carry 1 to 5, shown as
 *   dots; targets 6 to 10, so two fruit of 5 or less can always make one.
 * - Levels 6–8, adding within 20 (`num.add-within-20`, "Adding within twenty"): fruit carry 1 to 9; targets 10 to 20.
 *
 * Each level narrows its band's target range and sets its own number of targets (5 to 8). A level's targets come from
 * its seed; each target differs from the one before.
 */
import type { ArcadeLevel, LevelId } from '../../../types';
import { nextRandom } from '../../../types';
import { NUMBER_SEEDS_PER_LEVEL } from './numberTuning';

/** Number Splash is built ahead of its phase: off until splash p2.09 lists its levels. */
export const NUMBER_SPLASH_SHIPS = false;

export type NumberBandId = 'count' | 'add10' | 'add20';
export type NumberBand = {
  readonly id: NumberBandId;
  /** The skill a round of this band credits, and only that one. */
  readonly skill: 'num.count-out' | 'num.add-within-10' | 'num.add-within-20';
  /** Plain fruit carry no number: each is worth 1. */
  readonly plain: boolean;
  /** The numbers fruit carry, lowest and highest. */
  readonly fruit: readonly [number, number];
  /** The targets, lowest and highest. */
  readonly targets: readonly [number, number];
};

export const NUMBER_BANDS: Readonly<Record<NumberBandId, NumberBand>> = {
  count: { id: 'count', skill: 'num.count-out', plain: true, fruit: [1, 1], targets: [2, 10] },
  add10: { id: 'add10', skill: 'num.add-within-10', plain: false, fruit: [1, 5], targets: [6, 10] },
  add20: { id: 'add20', skill: 'num.add-within-20', plain: false, fruit: [1, 9], targets: [10, 20] },
};

export type NumberLevel = ArcadeLevel & {
  readonly band: NumberBand;
  /** This level's targets, inside its band's. */
  readonly range: readonly [number, number];
  /** How many targets make the level: 5 to 8. */
  readonly count: number;
  readonly seeds: readonly number[];
};

const TABLE: readonly { band: NumberBandId; range: readonly [number, number]; count: number }[] = [
  { band: 'count', range: [2, 6], count: 5 },
  { band: 'count', range: [4, 10], count: 6 },
  { band: 'add10', range: [6, 8], count: 5 },
  { band: 'add10', range: [6, 10], count: 6 },
  { band: 'add10', range: [7, 10], count: 7 },
  { band: 'add20', range: [10, 14], count: 6 },
  { band: 'add20', range: [11, 17], count: 7 },
  { band: 'add20', range: [12, 20], count: 8 },
];

/** The `k`th seed (from 0) a Number Splash level serves. */
export const numberSeed = (index: number, k: number) => ((index + 0x40) * 0x9e3779b1 + (k + 1) * 0x85ebca6b) >>> 0;

export const numberLevels: readonly NumberLevel[] = TABLE.map((row, i) => {
  const index = i + 1;
  return {
    id: `learn-${index}` as LevelId,
    world: 'learn',
    index,
    name: `Number splash ${index}`,
    goals: ['Finish the level', 'Finish the level', 'Finish the level'],
    band: NUMBER_BANDS[row.band],
    range: row.range,
    count: row.count,
    seeds: Array.from({ length: NUMBER_SEEDS_PER_LEVEL }, (_, k) => numberSeed(index, k)),
  };
});

export function numberLevel(id: LevelId): NumberLevel {
  const found = numberLevels.find(l => l.id === id);
  if (!found) throw new Error(`Number Splash has no level ${id}`);
  return found;
}

/** The one skill a level credits. */
export const numberSkill = (level: Pick<NumberLevel, 'band'>) => level.band.skill;

/** A level's targets from its seed: `count` of them in its range, none the same as the one before. */
export function numberTargets(level: NumberLevel, seed: number): number[] {
  const [lo, hi] = level.range, out: number[] = [];
  let rng = (seed ^ 0x5bd1e995) >>> 0;
  while (out.length < level.count) {
    const [next, u] = nextRandom(rng);
    rng = next;
    const t = lo + Math.floor(u * (hi - lo + 1));
    if (t !== out[out.length - 1]) out.push(t);
  }
  return out;
}
