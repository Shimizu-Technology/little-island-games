/**
 * order p1.02 (issue #498), design note order p1.01 section 1: World 1's drop plan. With Helper off, a round's drops,
 * their ticks, kinds, orders and landing places, are exactly the plan's for the same catches and misses, on every World 1
 * level, for no miss, single misses, two in a row (an order's last fruit included) and a miss of every fruit dropped
 * again for one order to the end of the round. Fruit are judged in drop order.
 */
import { describe, expect, it } from 'vitest';
import type { OrderFruit } from '../src/arcade/games/tall-order/order/engine';
import { orderLevels } from '../src/arcade/games/tall-order/order/levels';
import { planWorld1 } from '../src/arcade/games/tall-order/order/plan';
import { ROUND_TICKS } from '../src/arcade/games/tall-order/order/tuning';
import { play } from './helpers/order-driver';

type Pattern = (f: OrderFruit) => boolean;
const patterns = (length: number): Record<string, Pattern> => ({
  none: () => true,
  'first missed': f => f.n !== 0,
  'second missed': f => f.n !== 1,
  'an order\'s last missed': f => f.n !== length - 1,
  'two in a row, an order\'s last and the next one': f => f.n !== length - 1 && f.n !== length,
  'two in a row, mid-round': f => f.n !== 12 && f.n !== 13,
  'every fruit dropped again missed': f => !(f.n >= length && f.order === 1),
});

describe('World 1\'s plan, Helper off', () => {
  for (const level of orderLevels) it(`${level.id}: the round drops exactly the plan's fruit, on the plan's ticks`, () => {
    const rules = { paceTicks: level.paceTicks, orderLength: level.orderLength, windowTicks: ROUND_TICKS };
    for (const seed of [1, 2]) for (const [name, catches] of Object.entries(patterns(level.orderLength))) {
      const run = play(level.id, seed, catches);
      expect(run.state.phase, name).toBe('end');
      const planned = planWorld1(rules, seed, run.state.outcomes);
      expect(run.drops, `${level.id} seed ${seed}: ${name}`).toEqual(planned.drops);
      expect(planned.plan.closed).toBe(true);
      expect(run.judged, name).toEqual(run.drops.map(d => d.n));
      // One kind at a time: no fruit of another kind falls while a card is on screen.
      for (const d of run.drops) expect(d.kind, name).toBe(planned.drops.find(p => p.order === d.order)!.kind);
      if (name === 'every fruit dropped again missed') expect(run.state.orders, name).toBe(1);
    }
  });
});
