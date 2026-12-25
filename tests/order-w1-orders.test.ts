/**
 * order p1.04 (issue #500), design note order p1.01 sections 1 and 5: World 1's orders. Real paces and order lengths;
 * no unneeded fruit, pairs, breeze or patterns; one kind at a time; re-planning after every landing and miss; the
 * landing rules; the last-10-s cap on the plan clock and an open order's points at the end; the supply; and World 1's
 * difficulty rows, checked by the shared check while the game is switched off.
 */
import { describe, expect, it } from 'vitest';
import { boundaryIssues, type GameTable } from '../src/arcade/boundaries';
import { orderWorldTable } from '../src/arcade/games/tall-order/order/difficulty';
import { validateOrder, type OrderFruit, type OrderState } from '../src/arcade/games/tall-order/order/engine';
import { orderLevel, orderLevels, type FruitKind, type OrderLevel } from '../src/arcade/games/tall-order/order/levels';
import { landing, longestDropGap, orderNeed } from '../src/arcade/games/tall-order/order/orders';
import { advancePlan, createPlan, takeDrop, type PlanCard, type PlanDrop } from '../src/arcade/games/tall-order/order/plan';
import { arcadeOffIds } from '../src/arcade/types';
import { play } from './helpers/order-driver';

/** The issue's numbers, written out. */
const ISSUE = {
  pace: { 'w1-1': 1.6, 'w1-8': 1.2 },
  paceTicks: [384, 370, 357, 343, 329, 315, 302, 288],
  lengths: [2, 2, 3, 3, 4, 4, 5, 5],
  round: 90,
  capSeconds: 10,
  capLength: 2,
  supply: 0.6,
};
const TPS = 240;
const SEEDS = [1, 2];

type Pattern = (f: OrderFruit, s: OrderState) => boolean;
const patterns = (length: number): Record<string, Pattern> => ({
  none: () => true,
  'first missed': f => f.n !== 0,
  'an order\'s last missed': f => f.n !== length - 1,
  'two in a row, an order\'s last and the next one': f => f.n !== length - 1 && f.n !== length,
  'every third missed': f => f.n % 3 !== 2,
  'misses in the last 20 s': (f, s) => !(s.tick > (ISSUE.round - 20) * TPS && f.n % 2 === 1),
  'every fruit dropped again missed': f => !(f.n >= length && f.order === 1),
});

type Start = PlanCard & { tick: number };
/** The plan run tick by tick on a round's outcomes: each card with the plan tick it showed on, and every drop. */
function trace(level: OrderLevel, seed: number, outcomes: readonly (0 | 1)[]) {
  const rules = { paceTicks: level.paceTicks, orderLength: level.orderLength, windowTicks: ISSUE.round * TPS, fall: 0.32 };
  let plan = createPlan(seed, level.orderLength);
  const cards: Start[] = [{ ...plan.card, tick: 0 }], drops: (PlanDrop & { card: PlanCard; air: number })[] = [], landed = new Map<number, number>();
  while (!plan.closed) {
    const before = plan.tick, air = plan.air;
    plan = advancePlan(plan, rules, seed, outcomes, plan.tick + 1);
    for (const f of air) if (!plan.air.some(g => g.n === f.n)) landed.set(f.n, plan.tick);
    if (plan.card.index !== cards.at(-1)!.index) cards.push({ ...plan.card, tick: plan.tick });
    if (plan.pending) {
      drops.push({ ...plan.pending, card: { ...plan.card }, air: plan.air.filter(f => f.order === plan.card.index).length });
      plan = takeDrop(plan);
    } else if (plan.tick === before) break;
  }
  return { cards, drops, landed, plan };
}

/** Every World 1 round below, played through the engine with Helper off, with its plan trace. */
const rounds = orderLevels.flatMap(level => SEEDS.flatMap(seed => Object.entries(patterns(level.orderLength)).map(([name, catches]) => {
  const run = play(level.id, seed, catches, { keep: 1 });
  return { level, seed, name, run, ...trace(level, seed, run.state.outcomes) };
})));
const label = (r: (typeof rounds)[number]) => `${r.level.id} seed ${r.seed}: ${r.name}`;

describe('World 1\'s pace and orders', () => {
  it('drops one fruit every 1.6 s at W1-1, down to every 1.2 s at W1-8, and orders grow from 2 to 5 fruit', () => {
    expect(orderLevels.map(l => l.paceTicks)).toEqual(ISSUE.paceTicks);
    expect(orderLevel('w1-1')!.paceTicks / TPS).toBe(ISSUE.pace['w1-1']);
    expect(orderLevel('w1-8')!.paceTicks / TPS).toBe(ISSUE.pace['w1-8']);
    expect(orderLevels.map(l => l.orderLength)).toEqual(ISSUE.lengths);
    // In play, the time between drops within an order is the level's pace, at its shortest.
    for (const r of rounds.filter(r => r.name === 'none')) {
      const gaps = r.run.drops.slice(1).map((d, i) => (d.order === r.run.drops[i].order ? d.tick - r.run.drops[i].tick : Infinity));
      expect(Math.min(...gaps), label(r)).toBe(ISSUE.paceTicks[r.level.index - 1]);
    }
  });

  it('drops no unneeded fruit, no pairs, no breeze and no patterns', () => {
    for (const r of rounds) {
      // Every drop is one fruit of the card on screen's kind, for that card, at least the pace after the drop before.
      for (const d of r.drops) expect({ kind: d.kind, order: d.order }, label(r)).toEqual({ kind: d.card.kind, order: d.card.index });
      for (let i = 1; i < r.run.drops.length; i++) expect(r.run.drops[i].tick - r.run.drops[i - 1].tick, label(r)).toBeGreaterThanOrEqual(r.level.paceTicks);
      // Fruit fall straight down: each keeps the place it dropped at.
      const at = new Map(r.run.drops.map(d => [d.n, d.x]));
      for (const s of r.run.states) for (const f of s.fruit) expect(f.x).toBe(at.get(f.n));
      expect(r.run.state.score, label(r)).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('one kind at a time', () => {
  it('each order is one kind, and no fruit of another kind falls while a card is on screen', () => {
    for (const r of rounds) {
      for (const s of r.run.states) for (const f of s.fruit) expect(f.kind, label(r)).toBe(s.card.kind);
      for (const c of r.cards) expect(new Set(r.drops.filter(d => d.order === c.index).map(d => d.kind)), label(r)).toEqual(new Set(r.drops.some(d => d.order === c.index) ? [c.kind] : []));
    }
  });

  it('the next card\'s kind starts falling only once the card\'s last fruit has landed', () => {
    for (const r of rounds) for (const c of r.cards.slice(1)) {
      const first = r.drops.find(d => d.order === c.index);
      if (!first) continue;
      // The card before it is done: every fruit dropped for it had landed by the tick this card showed and its first drop.
      const before = r.drops.filter(d => d.order === c.index - 1).map(d => r.landed.get(d.n)!);
      expect(Math.max(...before), label(r)).toBe(c.tick);
      expect(first.tick, label(r)).toBeGreaterThanOrEqual(c.tick);
    }
  });

  it('the round shows the plan\'s cards: the same kinds and lengths, in order', () => {
    for (const r of rounds) {
      const shown: { index: number; kind: FruitKind; need: number }[] = [];
      for (const s of r.run.states) if (shown.at(-1)?.index !== s.card.index) shown.push({ index: s.card.index, kind: s.card.kind, need: s.card.need });
      // The plan stops once its window closes; a card the round shows after that, as the last fruit land, is cut.
      expect(shown.slice(0, r.cards.length), label(r)).toEqual(r.cards.map(({ index, kind, need }) => ({ index, kind, need })));
      for (const c of shown.slice(r.cards.length)) expect(c.need, label(r)).toBe(Math.min(ISSUE.capLength, r.level.orderLength));
    }
  });
});

describe('re-planning', () => {
  it('plans the card\'s drops as if the fruit already falling are caught, and drops a missed kind again', () => {
    for (const r of rounds) {
      // Never more falling for a card than it still needs, counting the falling as caught.
      for (const d of r.drops) expect(d.card.got + d.air, label(r)).toBeLessThanOrEqual(d.card.need);
      // Each missed fruit is dropped again for its order, unless the window closed first.
      const last = r.drops.at(-1)!.n;
      for (const d of r.drops) if (r.run.state.outcomes[d.n] === 0 && d.n < last) expect(r.drops.some(e => e.n > d.n && e.order === d.order && e.kind === d.kind), label(r)).toBe(true);
      // A finished order got exactly its length plus one drop for each miss.
      for (const c of r.cards.slice(0, -1)) {
        const its = r.drops.filter(d => d.order === c.index);
        expect(its.length, label(r)).toBe(c.need + its.filter(d => r.run.state.outcomes[d.n] === 0).length);
      }
    }
  });

  it('plans again after every landing and miss: the next drop never waits longer than one fall', () => {
    expect(longestDropGap(384)).toBe(751);
    for (const r of rounds) for (let i = 1; i < r.drops.length; i++) expect(r.drops[i].tick - r.drops[i - 1].tick, label(r)).toBeLessThanOrEqual(751);
  });
});

describe('landing', () => {
  it('a kind the card needs now ticks it for +1; a needed fruit it no longer needs stacks as a plain catch for +1; none costs points', () => {
    expect(landing({ kind: 'mango', need: 3, got: 1 }, 'mango')).toEqual({ ticks: true, points: 1 });
    expect(landing({ kind: 'mango', need: 3, got: 2 }, 'mango')).toEqual({ ticks: true, points: 1 });
    // Its place filled, or its order finished and another card on screen.
    expect(landing({ kind: 'mango', need: 3, got: 3 }, 'mango')).toEqual({ ticks: false, points: 1 });
    expect(landing({ kind: 'lime', need: 3, got: 0 }, 'mango')).toEqual({ ticks: false, points: 1 });
  });

  it('in play, each catch is +1, each finished order earns its length, and the score never goes down', () => {
    for (const r of rounds) {
      let score = 0;
      for (const s of r.run.states) { expect(s.score, label(r)).toBeGreaterThanOrEqual(score); score = s.score; }
      const finished = r.cards.slice(0, r.run.state.orders).reduce((a, c) => a + c.need, 0);
      expect(r.run.state.score, label(r)).toBe(r.run.state.height + finished);
    }
  });
});

describe('the end of the round', () => {
  it('starts no order longer than 2 in the last 10 s before the round\'s last drop, judged on the plan clock', () => {
    // The spec's rule first, over every round, so a fault reports on it before the internal formula below.
    for (const r of rounds) {
      const lastDrop = r.drops.at(-1)!.tick;
      expect(lastDrop, label(r)).toBeLessThanOrEqual(ISSUE.round * TPS);
      for (const c of r.cards) if (c.need > ISSUE.capLength) expect(c.tick, `${label(r)}: order ${c.index}`).toBeLessThan(lastDrop - ISSUE.capSeconds * TPS);
    }
  });

  it('cuts only the orders that show in the last 10 s plus one longest gap before the window ends, and Free Play none', () => {
    let cut = 0;
    for (const r of rounds) {
      cut += r.cards.filter(c => c.need < r.level.orderLength).length;
      for (const c of r.cards) expect(c.need, label(r)).toBe(c.tick < (ISSUE.round - ISSUE.capSeconds) * TPS - 751 ? r.level.orderLength : Math.min(ISSUE.capLength, r.level.orderLength));
    }
    expect(cut).toBeGreaterThan(0);
    // Free Play has no window: an order showing at any tick, past where a level would cut it, keeps its length.
    for (const start of [0, (ISSUE.round - ISSUE.capSeconds) * TPS, ISSUE.round * TPS, 25_000]) expect(orderNeed(5, start, null, 288)).toBe(5);
  });

  it('an order still open at the end keeps its catches\' points, without the bonus', () => {
    const open = rounds.filter(r => r.run.state.card.got > 0);
    expect(open.length).toBeGreaterThan(0);
    for (const r of open) {
      const s = r.run.state, finished = r.cards.slice(0, s.orders).reduce((a, c) => a + c.need, 0);
      expect(s.phase).toBe('end');
      expect(s.score, label(r)).toBe(s.height + finished);
      expect(s.ribbons, label(r)).toHaveLength(s.orders);
    }
    // A child who misses every fruit dropped again for the second order keeps every catch, and only the first bonus.
    for (const r of rounds.filter(r => r.name === 'every fruit dropped again missed')) expect(r.run.state).toMatchObject({ orders: 1, score: r.run.state.height + r.level.orderLength });
  });
});

describe('validation', () => {
  it('accepts every state a round passes through, cut orders included, and refuses lengths and points a round never reaches', () => {
    for (const r of rounds.filter(r => r.name === 'misses in the last 20 s')) for (const s of r.run.states) expect(validateOrder(JSON.parse(JSON.stringify(s))), label(r)).toBe(true);
    const r = rounds.find(r => r.level.id === 'w1-5' && r.name === 'none')!, mid = r.run.states[r.run.states.length >> 1], end = r.run.state;
    // A state with the card part done, so the last ribbon sits below the top.
    const open = r.run.states.find(s => s.tick > 30 * TPS && s.card.got > 0)!;
    expect(end.card.need).toBe(2);
    const bad: unknown[] = [
      { ...mid, card: { ...mid.card, need: 3 } },
      { ...mid, card: { ...mid.card, need: 2 } },
      { ...mid, card: { ...mid.card, got: mid.card.need } },
      { ...mid, score: mid.score + 2 },
      { ...end, score: end.score + 1 },
      { ...mid, plan: { ...mid.plan!, card: { ...mid.plan!.card, need: 0 } } },
      // One more finished order, with its ribbon and bonus, than the catches can fill.
      { ...open, orders: open.orders + 1, ribbons: [...open.ribbons, open.height], card: { ...open.card, index: open.card.index + 1 }, score: open.score + open.card.need },
    ];
    expect(validateOrder(open)).toBe(true);
    expect(open.ribbons.at(-1)).toBeLessThan(open.height);
    bad.forEach((v, i) => expect(validateOrder(v), `bad state ${i}`).toBe(false));
  });
});

describe('supply', () => {
  it('at least 60% of fruit are needed ones that will be in turn when they land', () => {
    for (const r of rounds) {
      // In turn, if the fruit before it are caught: for the card on screen, within what it still needs.
      const inTurn = r.drops.filter(d => d.order === d.card.index && d.kind === d.card.kind && d.card.got + d.air <= d.card.need).length;
      expect(inTurn / r.drops.length, label(r)).toBeGreaterThanOrEqual(ISSUE.supply);
      expect(inTurn, label(r)).toBe(r.drops.length);
    }
  });
});

describe('World 1\'s difficulty rows, while switched off', () => {
  const table = orderWorldTable();
  const edit = (level: string, metric: string, value: number): GameTable[] => [{ ...table, rows: table.rows.map(r => (r.level !== level ? r : { ...r, values: { ...r.values, [metric]: value } })) }];

  it('reads drop pace, pair share, order length, unneeded share and out-of-turn share for W1-1 to W1-8', () => {
    expect(table.game).toBe('tall-order');
    expect(table.metrics.map(m => m.id)).toEqual(['pace', 'pairs', 'length', 'unneeded', 'outOfTurn']);
    expect(table.rows.map(r => r.values)).toEqual(ISSUE.paceTicks.map((t, i) => ({ pace: Number((t / TPS).toFixed(4)), pairs: 0, length: ISSUE.lengths[i], unneeded: 0, outOfTurn: 0 })));
    expect(table.rows[0].values.pace).toBe(1.6);
    expect(table.rows[7].values.pace).toBe(1.2);
  });

  it('passes the shared difficulty check and never gets easier from W1-1 to W1-8', () => {
    expect(boundaryIssues([], [table])).toEqual([]);
    expect(boundaryIssues([], edit('w1-4', 'pace', 1.5))).toContain('Unexplained easing: tall-order w1-3 → w1-4 pace 1.4875 → 1.5');
    expect(boundaryIssues([], edit('w1-6', 'length', 3))).toContain('Unexplained easing: tall-order w1-5 → w1-6 length 4 → 3');
    expect(boundaryIssues([], edit('w1-8', 'unneeded', -1)).some(i => i.startsWith('Unexplained easing: tall-order w1-7 → w1-8 unneeded'))).toBe(true);
  });

  it('has Helper rows for every level, never harder: fruit fall at 0.26 H/s against 0.32, on a 0.22 H tray against 0.18', () => {
    expect(table.helper).toEqual(orderLevels.flatMap(l => [
      { level: l.id, metric: 'fall', off: 0.32, on: 0.26, harder: 'up' },
      { level: l.id, metric: 'tray', off: 0.18, on: 0.22, harder: 'down' },
    ]));
    const harder: GameTable[] = [{ ...table, helper: table.helper.map(h => (h.level === 'w1-2' && h.metric === 'fall' ? { ...h, on: 0.34 } : h)) }];
    expect(boundaryIssues([], harder)).toContain('Helper makes tall-order w1-2 fall harder: 0.32 → 0.34');
  });

  it('keeps the game switched off', () => {
    // Fruit Splash is on since its switch-on (splash p1.19); Tall Order stays off.
    expect([...arcadeOffIds]).toEqual(['tall-order']);
  });
});
