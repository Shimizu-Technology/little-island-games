/**
 * order p2.02 (issue #513): World 2, fruit the order doesn't need (spec-tall-order, row W2, L126-L138, L159, L174-L180,
 * L217; design note order p2.01, sections 1 and 5).
 *
 * - **The issue's numbers**, as literals: one drop every 1.5 s down to every 1.1 s; unneeded fruit 10% of the fruit at
 *   level 1 rising to 25% at level 8; orders of 3 to 6 fruit, two kinds each; W2-1's rest beat, order length the most
 *   eased at 40%, each measure at most 40%, each with its reason.
 * - **Helper** replaces every unneeded fruit with a needed one, on the same slot.
 * - **Landing**: an unneeded fruit caught bounces off for −2 (none with Helper on); a needed one never costs points.
 * - **Show me** shows an unneeded fruit bouncing from World 2 on.
 * - **Nothing reachable**: with the Phase 2 switch off, the play entry's list, map and W1-8's result are World 1's.
 * - **Nothing else changed**: World 1's served plans and bot runs, and Free Play's drops, hash exactly as they did
 *   before this change (the hashes below were taken on `origin/program/4.0` at 23c261bb; World 1's plans and bot runs re-taken at 8c36f063,
 *   after Phase 1's p1.18-p1.24 changed World 1's fruit there).
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { boundaryIssues, easedBy, easings, type GameTable } from '../src/arcade/boundaries';
import { lookRow, orderWorld2Beats, phase2Table } from '../src/arcade/games/tall-order/order/difficulty2';
import { createOrder, orderReduce, orderStep, validateOrder, type OrderFruit, type OrderInput, type OrderState } from '../src/arcade/games/tall-order/order/engine';
import { orderLevel, orderLevels, playOrderLevels, ruleLevel } from '../src/arcade/games/tall-order/order/levels';
import { cardNeed, cardParts } from '../src/arcade/games/tall-order/order/orders';
import { bottomAt, planWorld1 } from '../src/arcade/games/tall-order/order/plan';
import { runBot } from '../src/arcade/games/tall-order/order/prove';
import { slotTimeline } from '../src/arcade/games/tall-order/order/slots';
import { DT, ROUND_TICKS, TICKS_PER_SECOND } from '../src/arcade/games/tall-order/order/tuning';
import { ORDER_PHASE_2, shareOf, WORLD_2, world2Levels } from '../src/arcade/games/tall-order/order/world2';
import { FREE_PLAY_LESSON, lessonFor, lessonInputs, OrderLessonRound, WORLD_1_LESSON, WORLD_2_LESSON } from '../src/arcade/games/tall-order/play/lesson';
import { nextLevelId } from '../src/arcade/presentation';

const TPS = 240;
/** The issue's numbers. */
const ISSUE = { firstPace: 1.5, lastPace: 1.1, firstUnneeded: 0.1, lastUnneeded: 0.25, shortest: 3, longest: 6, kinds: 2, restMost: 40, restLength: 40, cost: 2 };

/** A World 2 round one frame at a time, the finger under the lowest needed fruit (or every fruit when `greedy`). */
function play(level = world2Levels[0], seed = world2Levels[0].seeds[0], opts: { helper?: boolean; greedy?: boolean; switches?: readonly { tick: number; on: boolean }[] } = {}) {
  let s = createOrder(level, seed, opts.helper ?? false);
  s = orderStep(s, { type: 'down', id: 1, x: 0 }, 0);
  const drops: (OrderFruit & { helper: boolean })[] = [], bounces: { before: number; cost: number; helper: boolean; points: number; tag: string }[] = [], shown = [s.card];
  while (s.phase === 'play') {
    for (const sw of opts.switches ?? []) if (s.tick <= sw.tick && sw.tick < s.tick + 4) s = orderStep(s, { type: 'helper', on: sw.on }, 0);
    const order = [...s.fruit].sort((a, b) => bottomAt(a.from, a.at, s.tick, a.fall) - bottomAt(b.from, b.at, s.tick, b.fall)), aim = opts.greedy ? order[0] : order.find(f => f.tag === 'needed');
    if (aim) s = orderStep(s, { type: 'move', id: 1, x: aim.x }, 0); else if (order[0]) s = orderStep(s, { type: 'move', id: 1, x: order[0].x > 0 ? -0.12 : 0.12 }, 0);
    const before = s;
    s = orderStep(s, { type: 'tick' }, 1 / 60);
    for (const f of s.fruit) if (f.n >= before.drops) drops.push({ ...f, helper: s.helper });
    if (s.card.index !== before.card.index) shown.push(s.card);
    if (s.bounced > before.bounced) bounces.push({ before: before.score, cost: s.bounce!.cost, helper: s.helper, points: s.score - before.score, tag: before.fruit.find(f => !s.fruit.some(g => g.n === f.n))!.tag });
  }
  expect(validateOrder(s)).toBe(true);
  return { s, drops, bounces, shown };
}

describe('World 2\'s levels: the issue\'s numbers', () => {
  it('drops one fruit every 1.5 s at W2-1 down to every 1.1 s at W2-8, in even steps', () => {
    expect(world2Levels.map(l => l.id)).toEqual(['w2-1', 'w2-2', 'w2-3', 'w2-4', 'w2-5', 'w2-6', 'w2-7', 'w2-8']);
    expect(world2Levels[0].paceTicks).toBe(ISSUE.firstPace * TPS);
    expect(world2Levels[7].paceTicks).toBe(Math.round(ISSUE.lastPace * TPS));
    for (let i = 1; i < 8; i++) expect(world2Levels[i].paceTicks).toBe(Math.round((ISSUE.firstPace - ((ISSUE.firstPace - ISSUE.lastPace) * i) / 7) * TPS));
    // Read from the drops: every two drops of a served seed are the level's pace apart.
    for (const level of world2Levels) expect(lookRow(level).values.pace).toBe(Number((level.paceTicks / TPS).toFixed(4)));
    expect(lookRow(world2Levels[0]).values.pace).toBe(ISSUE.firstPace);
    expect(lookRow(world2Levels[7]).values.pace).toBe(ISSUE.lastPace);
  });

  it('drops unneeded fruit at 10% of the fruit at W2-1, rising to 25% at W2-8, each round holding exactly its share of whole fruit', () => {
    expect(shareOf(world2Levels[0].unneeded)).toBe(ISSUE.firstUnneeded);
    expect(shareOf(world2Levels[7].unneeded)).toBe(ISSUE.lastUnneeded);
    for (let i = 1; i < 8; i++) expect(shareOf(world2Levels[i].unneeded)).toBeGreaterThan(shareOf(world2Levels[i - 1].unneeded));
    for (const level of world2Levels) for (const seed of level.seeds) {
      const slots = slotTimeline(level, seed), unneeded = slots.filter(s => s.tag === 'unneeded').length;
      expect(unneeded, `${level.id} ${seed}`).toBe(Math.floor(slots.length * shareOf(level.unneeded) + 1e-9));
      expect(Math.abs(unneeded - slots.length * shareOf(level.unneeded))).toBeLessThan(1);
    }
    // W2-1 drops 60 fruit, 6 of them unneeded: exactly 10%.
    expect(slotTimeline(world2Levels[0], world2Levels[0].seeds[0]).filter(s => s.tag === 'unneeded')).toHaveLength(6);
    expect(lookRow(world2Levels[0]).values.unneeded).toBe(ISSUE.firstUnneeded * 100);
  });

  it('plans orders of 3 fruit at W2-1 growing to 6 at W2-8, every one two kinds', () => {
    expect(world2Levels.map(l => l.orderLength)).toEqual([...WORLD_2.lengths]);
    expect(world2Levels[0].orderLength).toBe(ISSUE.shortest);
    expect(world2Levels[7].orderLength).toBe(ISSUE.longest);
    for (const level of [world2Levels[0], world2Levels[3], world2Levels[7]]) {
      const run = play(level, level.seeds[0]);
      for (const card of run.shown) {
        expect(cardParts(card)).toHaveLength(ISSUE.kinds);
        expect([level.orderLength, 2]).toContain(cardNeed(card));
      }
      expect(Math.max(...run.shown.map(cardNeed))).toBe(level.orderLength);
    }
  });

  it('eases into W2-1 from W1-8 with order length the most, at 40%, each measure at most 40%, each recorded with its reason', () => {
    const table = phase2Table();
    expect(table.rows.map(r => r.level)).toEqual([...orderLevels.map(l => l.id), ...world2Levels.map(l => l.id)]);
    expect(boundaryIssues(orderWorld2Beats, [table])).toEqual([]);
    const eased = easings([table]);
    expect(eased.map(e => `${e.from}→${e.level} ${e.metric} ${Number(easedBy(e).toFixed(1))}%`)).toEqual(['w1-8→w2-1 pace 25%', 'w1-8→w2-1 length 40%']);
    expect(Math.max(...eased.map(easedBy))).toBe(ISSUE.restLength);
    expect(eased.find(e => easedBy(e) === ISSUE.restLength)!.metric).toBe('length');
    for (const e of eased) expect(easedBy(e)).toBeLessThanOrEqual(ISSUE.restMost);
    for (const n of orderWorld2Beats) expect('restBeat' in n && n.restBeat.reason.length).toBeGreaterThan(20);
    // Unneeded fruit start at W2-1, harder than W1-8's none, and Helper drops none: never harder.
    expect(table.rows.find(r => r.level === 'w2-1')!.values.unneeded).toBe(10);
    expect(table.helper.filter(h => h.metric === 'unneeded').every(h => h.on === 0 && h.off > 0)).toBe(true);
    // Planted faults: a 2-fruit W2-1 eases 60%, past the reviewed 40%; a W2-2 easier than W2-1 is unexplained; and a
    // Helper dropping unneeded fruit is harder.
    const edit = (level: string, metric: string, value: number): GameTable[] => [{ ...table, rows: table.rows.map(r => (r.level !== level ? r : { ...r, values: { ...r.values, [metric]: value } })) }];
    expect(boundaryIssues(orderWorld2Beats, edit('w2-1', 'length', 2))).toContain('Easing larger than reviewed: tall-order w1-8 → w2-1 length 5 → 2 eases 60%, reviewed up to 40%');
    expect(boundaryIssues(orderWorld2Beats, edit('w2-2', 'unneeded', 5)).some(i => i.startsWith('Unexplained easing: tall-order w2-1 → w2-2 unneeded'))).toBe(true);
    expect(boundaryIssues(orderWorld2Beats, [{ ...table, helper: table.helper.map(h => (h.metric === 'unneeded' && h.level === 'w2-8' ? { ...h, on: h.off + 1 } : h)) }])).toContain(`Helper makes tall-order w2-8 unneeded harder: ${table.helper.find(h => h.metric === 'unneeded' && h.level === 'w2-8')!.off} → ${table.helper.find(h => h.metric === 'unneeded' && h.level === 'w2-8')!.off + 1}`);
  });
});

describe('World 2\'s unneeded fruit', () => {
  it('with Helper on, every unneeded fruit is replaced by a needed one, on the same slot and tick', () => {
    for (const level of [world2Levels[0], world2Levels[7]]) for (const seed of level.seeds.slice(0, 2)) {
      const slots = slotTimeline(level, seed), off = play(level, seed), on = play(level, seed, { helper: true });
      expect(off.drops.map(d => d.tag)).toEqual(slots.map(s => s.tag));
      expect(on.drops.map(d => d.at)).toEqual(slots.map(s => s.ref));
      expect(on.drops.every(d => d.tag === 'needed')).toBe(true);
      expect(on.s.bounced).toBe(0);
      // Switched on and off mid-round: each slot takes Helper's state on the tick it drops.
      const sw = play(level, seed, { switches: [{ tick: 30 * TPS, on: true }, { tick: 60 * TPS, on: false }] });
      for (const d of sw.drops) expect(d.tag, `${level.id} fruit ${d.n}`).toBe(d.helper ? 'needed' : slots[d.n].tag);
      expect(sw.drops.filter(d => d.helper).length).toBeGreaterThan(10);
      expect(sw.s.helped).toBe(true);
    }
  });

  it('an unneeded fruit caught bounces off for −2 with Helper off and at no cost with Helper on, never below 0; no needed fruit costs points', () => {
    const level = world2Levels[7], seed = level.seeds[0];
    const greedy = play(level, seed, { greedy: true });
    expect(greedy.bounces.length).toBeGreaterThan(5);
    for (const b of greedy.bounces) {
      expect(b.tag).toBe('unneeded');
      expect(b.cost).toBe(ISSUE.cost);
      // −2, or what's left when the score is lower: it never goes below 0.
      expect(b.points).toBe(-Math.min(ISSUE.cost, b.before));
    }
    expect(greedy.bounces.filter(b => b.points === -ISSUE.cost).length).toBeGreaterThan(5);
    // Switched on while an unneeded fruit falls: those landing while Helper is on bounce for nothing.
    const falling = slotTimeline(level, seed).find(sl => sl.tag === 'unneeded' && sl.ref > 20 * TPS)!;
    const free = play(level, seed, { greedy: true, switches: [{ tick: falling.ref + 8, on: true }] });
    expect(free.bounces.some(b => b.helper && b.cost === 0 && b.points === 0)).toBe(true);
    expect(free.bounces.filter(b => b.helper).every(b => b.cost === 0)).toBe(true);
    // The score never goes below 0: a bounce on an empty score costs nothing more.
    expect(greedy.s.score).toBeGreaterThanOrEqual(0);
  });
});

describe('Show me from World 2 on', () => {
  const moments = () => {
    const round = new OrderLessonRound(WORLD_2_LESSON), out: { tick: number; s: OrderState; caught: boolean; bounce: boolean; ribbon: boolean }[] = [];
    while (round.tick < WORLD_2_LESSON.clips.at(-1)![1]) {
      const before = round.state;
      round.seek(round.tick + 1);
      out.push({ tick: round.tick, s: round.state, caught: round.state.height > before.height, bounce: round.state.bounced > before.bounced, ribbon: round.state.ribbons.length > before.ribbons.length });
    }
    return out;
  };

  it('World 2 on shows its own lesson; World 1 and Free Play keep theirs', () => {
    expect(lessonFor(world2Levels[0])).toBe(WORLD_2_LESSON);
    expect(lessonFor({ world: 'w3' })).toBe(WORLD_2_LESSON);
    expect(lessonFor(orderLevels[0])).toBe(WORLD_1_LESSON);
    expect(lessonFor(undefined)).toBe(WORLD_1_LESSON);
    expect(lessonFor('endless')).toBe(FREE_PLAY_LESSON);
    expect(WORLD_2_LESSON.seed).toBe(world2Levels[0].seeds[0]);
  });

  it('is a real W2-1 round: a drag catches a fruit, an order gets its ribbon, and an unneeded fruit bounces off for −2 inside what it shows', () => {
    const run = moments(), shown = (t: number) => WORLD_2_LESSON.clips.some(([from, to]) => t >= from && t < to);
    // The same touches by hand give the same round.
    const inputs = lessonInputs(WORLD_2_LESSON);
    let s = createOrder({ id: 'w2-1' }, WORLD_2_LESSON.seed, false), next = 0;
    for (const m of run) {
      while (next < inputs.length && inputs[next][0] <= s.tick) s = orderReduce(s, inputs[next++][1] as OrderInput);
      s = orderStep(s, { type: 'tick' }, DT);
      expect(m.s).toEqual(s);
    }
    const first = run.find(m => m.caught)!, ribbon = run.find(m => m.ribbon)!, bounce = run.find(m => m.bounce)!;
    expect(shown(first.tick) && shown(ribbon.tick) && shown(bounce.tick)).toBe(true);
    expect(first.tick).toBeLessThan(WORLD_2_LESSON.drags[1].down);
    expect(bounce.s.bounce!.cost).toBe(ISSUE.cost);
    expect(bounce.s.look).not.toBeNull();
    // The still frame is inside the bounce's "−2".
    expect(WORLD_2_LESSON.still - bounce.s.bounce!.at).toBeGreaterThan(0);
    expect(WORLD_2_LESSON.still - bounce.s.bounce!.at).toBeLessThan(0.8 * TICKS_PER_SECOND);
    for (const m of run.filter((_, i) => i % 120 === 0)) expect(validateOrder(m.s)).toBe(true);
  });
});

describe('nothing new is reachable from the shipped game', () => {
  it('with the Phase 2 switch off, the play entry lists World 1 alone, W1-8 leads nowhere, and World 2 is the engine\'s only', () => {
    expect(ORDER_PHASE_2).toBe(false);
    expect(playOrderLevels.map(l => l.id)).toEqual(orderLevels.map(l => l.id));
    expect(playOrderLevels.every(l => l.world === 'w1')).toBe(true);
    expect(nextLevelId(playOrderLevels, 'w1-8')).toBeUndefined();
    for (const level of world2Levels) {
      expect(orderLevel(level.id)).toBeUndefined();
      expect(ruleLevel(level.id)).toBe(level);
    }
  });
});

/** The same hashes on the base commit: World 1's plans and bot runs, and Free Play's drops, are exactly as before. */
const BASE = {
  free: '2c56dbb845030f38fce1bb713927c95042fb6fbb7bd4167f5d2cb7885759b0cb',
  plans: '1806a94ecc6f326ee0245ec42ab273ea9fa81f19eb6b12a3608a73b9f831ae3c',
  bots: 'e161ad63101a45c437f5e83737033143b658aebef965ae02e348079fb02340bf',
};
const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');

describe('World 1 and Free Play are unchanged (design note section 1, test 9)', () => {
  it('Free Play drops exactly the fruit it dropped before the chooser was lifted, Helper off, on and switched', () => {
    const rounds: unknown[] = [];
    for (const seed of [1, 3, 17, 4242]) for (const helper of [false, true]) for (const sw of [null, 70 * TPS]) {
      let s: OrderState = orderStep(createOrder('endless', seed, helper), { type: 'down', id: 1, x: 0 }, 0);
      const drops: unknown[] = [];
      while (s.tick < 200 * TPS) {
        if (sw !== null && s.tick === sw) s = orderStep(s, { type: 'helper', on: !s.helper }, 0);
        const order = [...s.fruit].sort((a, b) => bottomAt(a.from, a.at, s.tick, a.fall) - bottomAt(b.from, b.at, s.tick, b.fall)), aim = order.find(f => f.tag === 'needed');
        if (aim) s = orderStep(s, { type: 'move', id: 1, x: aim.x }, 0); else if (order[0]) s = orderStep(s, { type: 'move', id: 1, x: order[0].x > 0 ? -0.12 : 0.12 }, 0);
        const seen = s.drops;
        s = orderStep(s, { type: 'tick' }, 1 / TPS);
        for (const f of s.fruit) if (f.n >= seen) drops.push(f);
      }
      rounds.push({ drops, score: s.score, height: s.height, missed: s.missed, orders: s.orders });
    }
    expect(hash(rounds)).toBe(BASE.free);
  }, 120_000);

  it('World 1\'s served plans, every fruit caught and with misses, and the bot\'s runs frame by frame are exactly as before', () => {
    const plans: unknown[] = [];
    for (const level of orderLevels) for (const seed of level.seeds) {
      const rules = { paceTicks: level.paceTicks, orderLength: level.orderLength, windowTicks: ROUND_TICKS };
      plans.push(planWorld1(rules, seed, Array.from({ length: 400 }, () => 1 as const)).drops);
      plans.push(planWorld1(rules, seed, Array.from({ length: 400 }, (_, i) => (i % 5 === 2 ? 0 : 1) as 0 | 1)).drops);
    }
    expect(hash(plans)).toBe(BASE.plans);
    const bots: unknown[] = [];
    for (const level of orderLevels) for (const seed of level.seeds.slice(0, 2)) for (const helper of [false, true]) {
      // The run as it was reported before World 2 added its count of unneeded fruit caught.
      const { unneeded, ...run } = runBot(level, seed, { helper, record: true });
      expect(unneeded).toBe(0);
      bots.push({ ...run, sights: undefined });
    }
    expect(hash(bots)).toBe(BASE.bots);
  }, 300_000);
});
