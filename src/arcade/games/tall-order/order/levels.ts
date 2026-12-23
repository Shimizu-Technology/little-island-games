/**
 * World 1's eight levels (spec-tall-order, "What makes each world different", row W1). Each order is one kind of fruit,
 * and only that kind falls. The drop pace is the time between drops within an order, from 1.6 s at W1-1 to 1.2 s at
 * W1-8; orders grow from 2 to 5 fruit.
 *
 * Provisional for the tracer: the paces, the order lengths and the star targets are tuned and proved later
 * (`order p1.04`, `order p1.06`). Free Play plays W1-1's pace without a clock until it gets its own rules.
 */
import type { ArcadeLevel, LevelId } from '../../../types';
import { ticks } from './tuning';

/** The island fruit, each its own colour and shape. */
export const FRUIT_KINDS = ['mango', 'banana', 'papaya', 'starfruit', 'breadfruit', 'lime'] as const;
export type FruitKind = typeof FRUIT_KINDS[number];

export type OrderLevel = ArcadeLevel & {
  /** Ticks between drops within an order. */
  paceTicks: number;
  /** Fruit in every order. */
  orderLength: number;
  /** Points for the 2nd and 3rd stars. */
  targets: readonly [number, number];
};

const LENGTHS = [2, 2, 3, 3, 4, 4, 5, 5] as const;
/** Provisional targets, about half and seven tenths of the score with every fruit caught (tests/order-engine.test.ts). */
const TARGETS: readonly (readonly [number, number])[] = [[34, 48], [36, 50], [40, 56], [42, 59], [44, 62], [46, 64], [48, 67], [50, 70]];

export const orderLevels: readonly OrderLevel[] = LENGTHS.map((orderLength, i) => {
  const index = i + 1, pace = 1.6 - (0.4 * i) / 7, targets = TARGETS[i];
  return {
    id: `w1-${index}` as LevelId,
    world: 'w1',
    index,
    name: `Fruit Stand ${index}`,
    goals: ['Finish the round', `Reach ${targets[0]} points`, `Reach ${targets[1]} points`],
    paceTicks: ticks(pace),
    orderLength,
    targets,
  };
});

/** World 1's level for an id, or undefined for any level this game doesn't ship yet. */
export const orderLevel = (id: LevelId): OrderLevel | undefined => orderLevels.find(level => level.id === id);

/** The rules a round plays by: its level's, or W1-1's in Free Play. */
export const roundRules = (level: LevelId | 'endless'): OrderLevel => (level === 'endless' ? orderLevels[0] : orderLevel(level)!) ;
