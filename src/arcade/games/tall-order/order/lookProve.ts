/**
 * World 2's miss proofs (spec-tall-order: Fairness, L233; issue #513), on an outcome-forcing driver like World 1's
 * (tests/helpers/order-driver.ts): one finger that puts the tray under the lowest falling fruit, or far from it, as the
 * pattern says. A fruit dropped as unneeded is always stepped away from, so it lands in the sand: the proofs are about
 * the fruit the engine meant to be caught.
 *
 * On a seed, Helper off or on, the engine is tried with a miss at each needed fruit in turn; two misses in a row from
 * each fruit in turn (an order's last fruit among them); and a miss followed by a miss of every fruit dropped again for
 * that place: a fruit for the same order and kind beyond the drops the all-caught round made for it. Each round must
 * reach its end with every order finished or open only at the end, the catches and misses must be exactly the ones
 * forced, and no fruit ever costs points: a miss changes nothing, a catch is +1, and a finished order adds its length.
 */
import { clampTray, createOrder, orderResult, orderStep, validateOrder, type OrderFruit, type OrderState } from './engine';
import { cardNeed } from './orders';
import { bottomAt } from './plan';
import type { LookLevel } from './world2';

/** The driver aims 4 times a second: World 2's landings are at least 1.1 s apart, so each fruit gets its own aim. */
export const LOOK_AIM_SECONDS = 1 / 4;

export type LookRun = { state: OrderState; drops: OrderFruit[]; outcomes: Map<number, 'caught' | 'missed' | 'bounced'> };

/** The lowest fruit still falling, the next one to land. */
const lowest = (s: OrderState) => [...s.fruit].sort((a, b) => bottomAt(a.from, a.at, s.tick, a.fall) - bottomAt(b.from, b.at, s.tick, b.fall))[0];

/**
 * Plays a World 2 round, the tray under each needed fruit `catches` says yes to and far from every other. `watch` sees
 * the state before every aim. The round's last state is checked against `validateOrder`.
 */
export function lookPlay(level: LookLevel, seed: number, helper: boolean, catches: (f: OrderFruit) => boolean, watch?: (s: OrderState) => void): LookRun {
  let s = createOrder(level, seed, helper);
  s = orderStep(s, { type: 'down', id: 1, x: 0 }, 0);
  const drops: OrderFruit[] = [], outcomes = new Map<number, 'caught' | 'missed' | 'bounced'>();
  for (let step = 0; s.phase === 'play'; step++) {
    if (step > 400 * 4) throw new Error(`${level.id} seed ${seed}: the round never ended`);
    watch?.(s);
    const f = lowest(s);
    if (f) s = orderStep(s, { type: 'move', id: 1, x: f.tag === 'needed' && catches(f) ? f.x : clampTray(f.x > 0 ? -0.12 : 0.12) }, 0);
    const before = s;
    s = orderStep(s, { type: 'tick' }, LOOK_AIM_SECONDS);
    for (const g of s.fruit) if (g.n >= before.drops) drops.push(g);
    for (const g of before.fruit) {
      if (s.fruit.some(h => h.n === g.n)) continue;
      // Each fruit lands on its own step (landings are 1.1 s apart), so the counts say what happened to it.
      outcomes.set(g.n, s.height > before.height ? 'caught' : s.bounced > before.bounced ? 'bounced' : 'missed');
    }
  }
  if (!validateOrder(s)) throw new Error(`${level.id} seed ${seed}: the round reached a state validate refuses`);
  return { state: s, drops, outcomes };
}

export type LookMissKind = 'single' | 'pair' | 'chain';
export type LookMiss = { kind: LookMissKind; at: number; name: string; catches: (f: OrderFruit, dropped: readonly OrderFruit[]) => boolean };

/** Every fruit caught: the round each pattern starts from. */
export const lookAllCaught = (level: LookLevel, seed: number, helper: boolean) => lookPlay(level, seed, helper, () => true);

/** How many fruit a round dropped for each order and kind. */
const placeCounts = (drops: readonly OrderFruit[]) => {
  const out = new Map<string, number>();
  for (const d of drops) if (d.tag === 'needed') out.set(`${d.order} ${d.kind}`, (out.get(`${d.order} ${d.kind}`) ?? 0) + 1);
  return out;
};

/** Every miss pattern of a round, from its all-caught twin: one for each needed fruit and kind of pattern. */
export function lookMisses(base: LookRun, kinds: readonly LookMissKind[] = ['single', 'pair', 'chain']): LookMiss[] {
  const had = placeCounts(base.drops), out: LookMiss[] = [];
  for (const d of base.drops) {
    if (d.tag !== 'needed') continue;
    const i = d.n;
    if (kinds.includes('single')) out.push({ kind: 'single', at: i, name: `fruit ${i} missed`, catches: f => f.n !== i });
    if (kinds.includes('pair')) out.push({ kind: 'pair', at: i, name: `fruits ${i} and ${i + 1} missed`, catches: f => f.n !== i && f.n !== i + 1 });
    if (kinds.includes('chain')) {
      out.push({
        kind: 'chain', at: i, name: `fruit ${i} missed, then every fruit dropped again for its place`,
        catches: (f, dropped) => {
          if (f.n === i) return false;
          if (f.n < i || f.order !== d.order || f.kind !== d.kind) return true;
          // Dropped again: more fruit for this order and kind than the all-caught round made.
          const so = dropped.filter(g => g.tag === 'needed' && g.order === f.order && g.kind === f.kind && g.n <= f.n).length;
          return so <= (had.get(`${d.order} ${d.kind}`) ?? 0);
        },
      });
    }
  }
  return out;
}

/** One miss round's broken rules; none when it is proved. */
export function proveLookMiss(level: LookLevel, seed: number, helper: boolean, p: LookMiss): { issues: string[]; run: LookRun } {
  const issues: string[] = [], forced = new Map<number, boolean>(), where = `${level.id} seed ${seed}, Helper ${helper ? 'on' : 'off'}: ${p.name}`;
  let prev: Pick<OrderState, 'score' | 'height' | 'orders' | 'card' | 'missed'> | null = null, dropped: readonly OrderFruit[] = [];
  /** No fruit costs points: a miss changes nothing, a catch is +1, and a finished order adds its length. */
  const points = (s: OrderState) => {
    if (prev) {
      const dScore = s.score - prev.score, dHeight = s.height - prev.height, finished = s.orders - prev.orders;
      if (dHeight < 0 || dScore < 0) issues.push(`${where}: the score went from ${prev.score} to ${s.score}`);
      else if (dScore !== dHeight + (finished === 1 ? cardNeed(prev.card) : 0) || finished > 1) issues.push(`${where}: ${dHeight} catches and ${finished} finished orders gave ${dScore} points`);
    }
    prev = { score: s.score, height: s.height, orders: s.orders, card: { ...s.card, more: s.card.more.map(q => ({ ...q })) }, missed: s.missed };
    dropped = [...dropped, ...s.fruit.filter(f => !dropped.some(g => g.n === f.n))];
  };
  const run = lookPlay(level, seed, helper, f => { const c = p.catches(f, dropped); forced.set(f.n, c); return c; }, points);
  const s = run.state;
  points(s);
  if (s.phase !== 'end') issues.push(`${where}: the round never reached its end`);
  for (const [n, c] of forced) if ((run.outcomes.get(n) === 'caught') !== c) { issues.push(`${where}: fruit ${n} was ${run.outcomes.get(n)}, not as forced`); break; }
  if (s.bounced) issues.push(`${where}: ${s.bounced} fruit bounced`);
  if (s.missed === 0) issues.push(`${where}: nothing was missed`);
  // Every order finished, or open only at the end: the card on screen is the only one not tied off.
  if (s.orders !== s.card.index || s.ribbons.length !== s.orders) issues.push(`${where}: ${s.orders} orders finished, card ${s.card.index} open`);
  if (orderResult(s)!.helped !== helper) issues.push(`${where}: helped is ${orderResult(s)!.helped}`);
  return { issues, run };
}
