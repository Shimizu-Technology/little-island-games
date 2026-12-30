/**
 * World 1's eight levels (spec-tall-order, "What makes each world different", row W1). Each order is one kind of fruit,
 * and only that kind falls. The drop pace is the time between drops within an order, from 1.6 s at W1-1 to 1.2 s at
 * W1-8; orders grow from 2 to 5 fruit.
 *
 * The pace falls in seven even steps (384, 370, 357, 343, 329, 315, 302 and 288 ticks), and orders are 2, 2, 3, 3, 4,
 * 4, 5 and 5 fruit, so each takes about 3 to 8 s. Each level serves only the seeds the planning bot proved, and its two
 * star targets come from those proofs (prove.ts, proved.ts): about half and seven tenths of the lowest of the bot's best
 * scores across its seeds. Free Play has its own rules and clock (free.ts).
 */
import type { ArcadeLevel, LevelId } from '../../../types';
import { provedLevels } from './proved';
import { ticks } from './tuning';
import { ORDER_PHASE_2, world2Level, world2Levels } from './world2';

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
  /** The seeds the bot proved, Helper off and on. Nothing else is served. */
  seeds: readonly number[];
};

const LENGTHS = [2, 2, 3, 3, 4, 4, 5, 5] as const;

export const orderLevels: readonly OrderLevel[] = LENGTHS.map((orderLength, i) => {
  const index = i + 1, pace = 1.6 - (0.4 * i) / 7, proved = provedLevels[`w1-${index}`];
  // Before a level is first proved it serves nothing, and its targets are 0 (tests/order-proofs.test.ts refuses that).
  const targets: readonly [number, number] = proved?.targets ?? [0, 0];
  return {
    id: `w1-${index}` as LevelId,
    world: 'w1',
    index,
    name: `Fruit Stand ${index}`,
    goals: ['Finish the round', `Reach ${targets[0]} points`, `Reach ${targets[1]} points`],
    paceTicks: ticks(pace),
    orderLength,
    targets,
    seeds: proved?.seeds ?? [],
  };
});

/** The levels the play entry lists: World 1's, and World 2's only once Phase 2 opens on the map (world2.ts). */
export const playOrderLevels: readonly OrderLevel[] = ORDER_PHASE_2 ? [...orderLevels, ...world2Levels] : orderLevels;

/** A level the play entry lists, for an id, or undefined for any level the shipped game doesn't show. */
export const orderLevel = (id: LevelId): OrderLevel | undefined => playOrderLevels.find(level => level.id === id);

/**
 * The rules for any level the engine knows, World 1's and World 2's: the engine, its tests and the proofs read this,
 * never the play entry, so a level behind the Phase 2 switch can be played and proved but never reached from the game.
 */
export const ruleLevel = (id: LevelId): OrderLevel | undefined => orderLevels.find(level => level.id === id) ?? world2Level(id);

/** The seed a level's round plays, from any number the screen draws: always one the bot proved. */
export function servedSeed(level: OrderLevel, entropy: number): number {
  if (!level.seeds.length) throw new Error(`Tall Order ${level.id} has no proved seeds`);
  return level.seeds[(entropy >>> 0) % level.seeds.length];
}

/** The rules a round plays by: its level's, or W1-1's in Free Play, whose own ramp starts at W1-1's pace (free.ts). */
export const roundRules = (level: LevelId | 'endless'): OrderLevel => (level === 'endless' ? orderLevels[0] : ruleLevel(level)!);
