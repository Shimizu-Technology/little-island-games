/**
 * Tall Order's miss proofs (spec-tall-order: Fairness; issue #502), on the outcome-forcing driver the plan's tests use
 * (tests/helpers/order-driver.ts, design note order p1.01 section 1). On a seed, Helper off or on, the engine is tried
 * with a miss at each fruit in turn; two misses in a row, at each fruit in turn (so an order's last fruit and the one
 * after it among them); and a miss followed by a miss of every fruit dropped again for that order, from each fruit in
 * turn. Each round must reach its end with every order finished or open only at the end, the driver's catches and
 * misses must be exactly the ones it forced, and no fruit ever costs points: a miss changes nothing, a catch is +1, and
 * a finished order adds its length.
 */
import type { OrderFruit, OrderState } from '../../src/arcade/games/tall-order/order/engine';
import { orderResult } from '../../src/arcade/games/tall-order/order/engine';
import type { OrderLevel } from '../../src/arcade/games/tall-order/order/levels';
import { play, type Run } from './order-driver';

/** The driver aims 4 times a second: World 1's landings are at least 1 s apart, so each fruit gets its own aim. */
export const MISS_AIM = { cuts: [1 / 4] } as const;

export type MissKind = 'single' | 'pair' | 'chain';
export type MissPattern = { kind: MissKind; at: number; name: string; catches: (f: OrderFruit) => boolean };

/** Every fruit caught: the round each pattern starts from. */
export const allCaught = (level: OrderLevel, seed: number, helper: boolean) => play(level.id, seed, () => true, { ...MISS_AIM, helper });

/**
 * Every miss pattern of a round, from its all-caught twin. A fruit is "dropped again" for an order when the order has
 * already had as many drops as its all-caught twin had: orders drop one after another, so their drops are numbered in
 * a row, and only a miss adds drops.
 */
export function missPatterns(base: Run, kinds: readonly MissKind[] = ['single', 'pair', 'chain']): MissPattern[] {
  const first = new Map<number, number>(), count = new Map<number, number>(), orderOf = new Map<number, number>();
  for (const d of base.drops) {
    if (!first.has(d.order)) first.set(d.order, d.n);
    count.set(d.order, (count.get(d.order) ?? 0) + 1);
    orderOf.set(d.n, d.order);
  }
  const out: MissPattern[] = [];
  for (let i = 0; i < base.drops.length; i++) {
    if (kinds.includes('single')) out.push({ kind: 'single', at: i, name: `fruit ${i} missed`, catches: f => f.n !== i });
    if (kinds.includes('pair')) out.push({ kind: 'pair', at: i, name: `fruits ${i} and ${i + 1} missed`, catches: f => f.n !== i && f.n !== i + 1 });
    if (kinds.includes('chain')) {
      const o = orderOf.get(i)!, from = first.get(o)!, had = count.get(o)!;
      out.push({ kind: 'chain', at: i, name: `fruit ${i} missed, then every fruit dropped again for its order`, catches: f => !(f.n === i || (f.order === o && f.n > i && f.n - from >= had)) });
    }
  }
  return out;
}

/** One miss round's broken rules; none when it is proved. */
export function proveMiss(level: OrderLevel, seed: number, helper: boolean, p: MissPattern): { issues: string[]; run: Run } {
  const issues: string[] = [], forced = new Map<number, boolean>();
  let prev: Pick<OrderState, 'score' | 'height' | 'orders' | 'card' | 'missed'> | null = null;
  const where = `${level.id} seed ${seed}, Helper ${helper ? 'on' : 'off'}: ${p.name}`;
  /** No fruit costs points: a miss changes nothing, a catch is +1, and a finished order adds its length. */
  const points = (s: OrderState) => {
    if (prev) {
      const dScore = s.score - prev.score, dHeight = s.height - prev.height, finished = s.orders - prev.orders;
      if (dHeight < 0 || dScore < 0) issues.push(`${where}: the score went from ${prev.score} to ${s.score}`);
      else if (dScore !== dHeight + (finished === 1 ? prev.card.need : 0) || finished > 1) issues.push(`${where}: ${dHeight} catches and ${finished} finished orders gave ${dScore} points`);
    }
    prev = { score: s.score, height: s.height, orders: s.orders, card: { ...s.card }, missed: s.missed };
  };
  const run = play(level.id, seed, (f, s) => { points(s); const c = p.catches(f); forced.set(f.n, c); return c; }, { ...MISS_AIM, helper });
  const s = run.state;
  points(s);
  if (s.phase !== 'end') issues.push(`${where}: the round never reached its end`);
  for (const [n, c] of forced) if (s.outcomes[n] !== (c ? 1 : 0)) { issues.push(`${where}: fruit ${n} was ${s.outcomes[n] ? 'caught' : 'missed'}, not as forced`); break; }
  if (s.missed === 0) issues.push(`${where}: nothing was missed`);
  // Every order finished, or open only at the end: the card on screen is the only one not tied off.
  if (s.orders !== s.card.index || s.ribbons.length !== s.orders || s.card.got >= s.card.need) issues.push(`${where}: ${s.orders} orders finished, card ${s.card.index} open`);
  if (run.drops.some(d => d.order > s.card.index)) issues.push(`${where}: a fruit fell for an order after the open card`);
  if (orderResult(s)!.helped !== helper) issues.push(`${where}: helped is ${orderResult(s)!.helped}`);
  return { issues, run };
}
