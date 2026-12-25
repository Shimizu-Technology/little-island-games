import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { createOrder, orderStep, type OrderState } from '../src/arcade/games/tall-order/order/engine';
import { orderLevels } from '../src/arcade/games/tall-order/order/levels';
import { planWorld1 } from '../src/arcade/games/tall-order/order/plan';
import { bottomAt } from '../src/arcade/games/tall-order/order/plan';
import { runBot } from '../src/arcade/games/tall-order/order/prove';
import { ROUND_TICKS } from '../src/arcade/games/tall-order/order/tuning';
const h = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
function free(seed: number, helper: boolean, switchAt: number | null) {
  let s: OrderState = createOrder('endless', seed, helper);
  s = orderStep(s, { type: 'down', id: 1, x: 0 }, 0);
  const drops: unknown[] = [];
  while (s.tick < 200 * 240) {
    if (switchAt !== null && s.tick === switchAt) s = orderStep(s, { type: 'helper', on: !s.helper }, 0);
    const order = [...s.fruit].sort((a, b) => bottomAt(a.from, a.at, s.tick, a.fall) - bottomAt(b.from, b.at, s.tick, b.fall));
    const aim = order.find(f => f.tag === 'needed');
    if (aim) s = orderStep(s, { type: 'move', id: 1, x: aim.x }, 0); else if (order[0]) s = orderStep(s, { type: 'move', id: 1, x: order[0].x > 0 ? -0.12 : 0.12 }, 0);
    const seen = s.drops;
    s = orderStep(s, { type: 'tick' }, 1 / 240);
    for (const f of s.fruit) if (f.n >= seen) drops.push(f);
  }
  return { drops, score: s.score, height: s.height, missed: s.missed, orders: s.orders };
}
it('digest', () => {
  const out: Record<string, string> = {};
  const fr: unknown[] = [];
  for (const seed of [1, 3, 17, 4242]) for (const helper of [false, true]) for (const sw of [null, 70 * 240]) fr.push(free(seed, helper, sw));
  out.free = h(fr);
  const plans: unknown[] = [];
  for (const level of orderLevels) for (const seed of level.seeds) {
    plans.push(planWorld1({ paceTicks: level.paceTicks, orderLength: level.orderLength, windowTicks: ROUND_TICKS }, seed, Array.from({ length: 400 }, () => 1)).drops);
    plans.push(planWorld1({ paceTicks: level.paceTicks, orderLength: level.orderLength, windowTicks: ROUND_TICKS }, seed, Array.from({ length: 400 }, (_, i) => (i % 5 === 2 ? 0 : 1))).drops);
  }
  out.plans = h(plans);
  const bots: unknown[] = [];
  for (const level of orderLevels) for (const seed of level.seeds.slice(0, 2)) for (const helper of [false, true]) { const r = runBot(level, seed, { helper, record: true }); bots.push({ ...r, sights: undefined }); }
  out.bots = h(bots);
  writeFileSync(process.env.DIGEST_OUT!, JSON.stringify(out, null, 1));
}, 3_600_000);
