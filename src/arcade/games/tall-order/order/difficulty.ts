/**
 * World 1's rows of the shared difficulty table (spec-tall-order, "What makes each world different"), kept beside the
 * game while it is switched off: the shared table in boundaries.ts lists only playable games. Every number is read from
 * the drops World 1's plan makes, with every fruit caught, on a sample of seeds, never retyped from the level list:
 *
 * - the drop pace, the shortest time between two drops within an order;
 * - the pair share, of drops (World 1 drops none);
 * - the longest order;
 * - the unneeded share and the out-of-turn share, of fruit (World 1 drops neither).
 *
 * Helper's rows compare each level's round with Helper off and on, read from the engine's first drop: the fall speed
 * (slower with Helper) and the tray's width (wider). World 1 with Helper drops the same fruit as without it, so every
 * other measure is the same.
 */
import type { GameTable, HelperRow, LevelRow, MetricSpec } from '../../../boundaries';
import { createOrder, orderStep, type OrderState } from './engine';
import { orderLevels, type OrderLevel } from './levels';
import { planWorld1, type PlanDrop } from './plan';
import { HELPER_TRAY_WIDTH, LEAST_GAP_TICKS, ROUND_TICKS, TICKS_PER_SECOND, TRAY_WIDTH } from './tuning';

/** The seeds each level's row is read from, until each level serves its own proved seeds (`order p1.06`). */
export const TABLE_SEEDS = [1, 2, 3, 4] as const;

export const ORDER_METRICS: readonly MetricSpec[] = [
  { id: 'pace', label: 'Drop pace', harder: 'down', kind: 'reaction', unit: 's' },
  { id: 'pairs', label: 'Pair share of drops', harder: 'up', kind: 'workload', unit: '%' },
  { id: 'length', label: 'Order length', harder: 'up', kind: 'memory', unit: 'fruit' },
  { id: 'unneeded', label: 'Unneeded share of fruit', harder: 'up', kind: 'hazard', unit: '%' },
  { id: 'outOfTurn', label: 'Out-of-turn share of fruit', harder: 'up', kind: 'hazard', unit: '%' },
];

const round = (n: number) => Number(n.toFixed(4));
/** Enough outcomes, all caught, for any World 1 round. */
const ALL_CAUGHT: readonly 1[] = Array.from({ length: 400 }, () => 1 as const);

/** One seed's round, every fruit caught: its drops, and the length of every order it shows. */
export function levelRound(level: OrderLevel, seed: number): { drops: PlanDrop[]; lengths: number[] } {
  const rules = { paceTicks: level.paceTicks, orderLength: level.orderLength, windowTicks: ROUND_TICKS };
  const { drops } = planWorld1(rules, seed, ALL_CAUGHT), lengths: number[] = [];
  for (const d of drops) lengths[d.order] = (lengths[d.order] ?? 0) + 1;
  return { drops, lengths };
}

/** A level's row: the hardest each served seed asks. */
export function levelRow(level: OrderLevel, seeds: readonly number[] = TABLE_SEEDS): LevelRow {
  let pace = Infinity, length = 0, pairs = 0, unneeded = 0;
  for (const seed of seeds) {
    const { drops, lengths } = levelRound(level, seed), kinds = new Map<number, string>();
    for (const d of drops) if (!kinds.has(d.order)) kinds.set(d.order, d.kind);
    let seconds = 0;
    for (let i = 1; i < drops.length; i++) {
      const gap = drops[i].tick - drops[i - 1].tick;
      if (drops[i].order === drops[i - 1].order) pace = Math.min(pace, gap / TICKS_PER_SECOND);
      // A pair's second fruit falls under the least gap after its first.
      if (gap < LEAST_GAP_TICKS) seconds++;
    }
    pairs = Math.max(pairs, seconds / (drops.length - seconds));
    // A fruit of a kind its order doesn't ask for would be unneeded.
    unneeded = Math.max(unneeded, drops.filter(d => d.kind !== kinds.get(d.order)).length / drops.length);
    length = Math.max(length, ...lengths);
  }
  // World 1 has no pattern orders, so no fruit can fall out of turn.
  return { level: level.id, values: { pace: round(pace), pairs: round(pairs * 100), length, unneeded: round(unneeded * 100), outOfTurn: 0 } };
}

/** A level's first drop, Helper off or on. */
function firstDrop(level: OrderLevel, helper: boolean): OrderState['fruit'][number] {
  let s = createOrder(level, TABLE_SEEDS[0], helper);
  while (!s.fruit.length) s = orderStep(s, { type: 'tick' }, 1 / TICKS_PER_SECOND);
  return s.fruit[0];
}

/** Helper's rows: never harder than the level's. */
export function helperRows(level: OrderLevel): HelperRow[] {
  return [
    { level: level.id, metric: 'fall', off: firstDrop(level, false).fall, on: firstDrop(level, true).fall, harder: 'up' },
    { level: level.id, metric: 'tray', off: TRAY_WIDTH, on: HELPER_TRAY_WIDTH, harder: 'down' },
  ];
}

export const orderWorldTable = (): GameTable => ({ game: 'tall-order', metrics: ORDER_METRICS, rows: orderLevels.map(level => levelRow(level)), helper: orderLevels.flatMap(helperRows) });
