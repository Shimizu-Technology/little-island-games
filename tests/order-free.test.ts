/**
 * order p1.07 (issue #503): Free Play, the tower that keeps climbing, on the pure engine (spec-tall-order L161-L164,
 * L126-L138, L106-L108, L117, L176-L180; design note order p1.01, sections 3 and 5). The shared difficulty table has no
 * Free Play rows, so the ramp is checked here.
 *
 * Every number is the issue's, written as a literal. Rounds are driven the way a child plays: one finger, under the next
 * fruit to land (`needed`: only fruit dropped as needed; `greedy`: every fruit), with Helper switched where a test says.
 * `LITTLE_ISLAND_SLOW_QA=1` runs every sweep on 24 seeds instead of 3.
 */
import { describe, expect, it } from 'vitest';
import { cameraBottom, followBottom } from '../src/arcade/games/tall-order/order/camera';
import { createOrder, MOST_FALLING, orderReduce, orderResult, orderStep, validateOrder, type OrderFruit, type OrderInput, type OrderState } from '../src/arcade/games/tall-order/order/engine';
import {
  BOUNCE_COST, FREE_FIRST_PACE_TICKS, FREE_KINDS_LEFT, FREE_LAST_PACE_SECONDS, FREE_LONGEST, FREE_PAIRS_FROM_SECONDS, FREE_PAIRS_MOST, FREE_STEP_SECONDS, FREE_STEPS, FREE_UNNEEDED_FROM_SECONDS,
  FREE_UNNEEDED_MOST, bounceShown, freeLanding, freePaceTicks, HELPER_SPLIT_TICKS, MOST_KINDS, PAIR_GAP_SECONDS, PAIR_SIDE, validFreeCard,
} from '../src/arcade/games/tall-order/order/free';
import { FRUIT_KINDS, orderLevels, type FruitKind } from '../src/arcade/games/tall-order/order/levels';
import { cardParts, type Card } from '../src/arcade/games/tall-order/order/orders';
import { bottomAt } from '../src/arcade/games/tall-order/order/plan';

const SLOW = process.env.LITTLE_ISLAND_SLOW_QA === '1';
const TPS = 240, DT = 1 / TPS, FRAME = 1 / 60;
const sec = (s: number) => Math.round(s * TPS);
/** The issue's numbers. */
const ISSUE = {
  steps: 6, every: 20, firstPace: 1.6, lastPace: 1.0, lastAt: 120, firstDrop: 1.5,
  firstLength: 3, twoKindsAt: 20, growEvery: 40, longest: 6,
  unneededFrom: 20, unneededMost: 1 / 4, cost: 2,
  kindsMost: 3, kindsFree: 2, kinds: 6,
  pairsFrom: 60, pairsMost: 1 / 3, pairGap: [0.4, 0.6] as const, pairSide: 0.2, afterPair: 0.8, helperApart: 0.8,
  floor: 1.5, helperFloor: 1.9, easeOverlap: 0.1, fall: 0.32, feelFall: 0.33, helperFall: 0.26, ease: 0.5, feelEase: 0.6,
};
const SEEDS = SLOW ? Array.from({ length: 24 }, (_, i) => 101 + i * 7919) : [3, 17, 4242];
/** Long enough to pass the last step (120 s) and the longest orders (from 120 s), with pairs. */
const LONG = 200;

/** A drop as it happened: the fruit, and whether it was a pair's second fruit (set when its first dropped). */
type Drop = OrderFruit & { second: boolean; helper: boolean };
/** A card when it was planned (as the next card) or shown. */
type CardAt = { tick: number; card: Card };
type Landing = { n: number; tick: number; verdict: 'tick' | 'stack' | 'bounce' | 'miss'; tag: OrderFruit['tag']; order: number; kind: FruitKind; helper: boolean; points: number; after: number; shown: Card };
type Run = { s: OrderState; drops: Drop[]; planned: CardAt[]; shown: CardAt[]; landed: Landing[]; inView: number[]; lag: number; least: number; states: number };

type Policy = 'needed' | 'greedy' | ((f: OrderFruit, s: OrderState) => boolean);
type RunOptions = { seconds?: number; helper?: boolean; policy?: Policy; switches?: readonly { tick: number; on: boolean }[] | ((s: OrderState, drops: Drop[]) => boolean | null); fall?: number; ease?: number; check?: boolean };

/** Free Play played one tick at a time, recording everything a test reads. */
function freeRun(seed: number, opts: RunOptions = {}): Run {
  let s = createOrder('endless', seed, opts.helper ?? false, { ...(opts.fall ? { fall: opts.fall } : {}), ...(opts.ease ? { easeTicks: sec(opts.ease) } : {}) });
  const send = (input: OrderInput) => { s = orderStep(s, input, 0); };
  send({ type: 'down', id: 1, x: 0 });
  const policy = opts.policy ?? 'needed';
  const wants = (f: OrderFruit) => (policy === 'greedy' ? true : policy === 'needed' ? f.tag === 'needed' : policy(f, s));
  const drops: Drop[] = [], planned: CardAt[] = [{ tick: 0, card: s.free!.next }], shown: CardAt[] = [{ tick: 0, card: s.card }], landed: Landing[] = [], inView: number[] = [];
  const entered = new Map<number, number>();
  let lag = 0, least = Infinity, states = 0;
  const end = sec(opts.seconds ?? LONG);
  while (s.tick < end) {
    if (typeof opts.switches === 'function') { const on = opts.switches(s, drops); if (on !== null && on !== s.helper) send({ type: 'helper', on }); }
    else for (const sw of opts.switches ?? []) if (sw.tick === s.tick) send({ type: 'helper', on: sw.on });
    // The finger goes under the lowest fruit it wants, or far from the lowest it doesn't.
    const order = [...s.fruit].sort((a, b) => bottomAt(a.from, a.at, s.tick, a.fall) - bottomAt(b.from, b.at, s.tick, b.fall));
    const aim = order.find(wants);
    if (aim) send({ type: 'move', id: 1, x: aim.x });
    else if (order[0]) send({ type: 'move', id: 1, x: order[0].x > 0 ? -0.12 : 0.12 });
    const before = s, queued = s.free!.queued;
    s = orderStep(s, { type: 'tick' }, DT);
    states++;
    if (opts.check && states % 97 === 0) expect(validateOrder(JSON.parse(JSON.stringify(s))), `tick ${s.tick}`).toBe(true);
    for (const f of s.fruit) if (f.n >= before.drops) drops.push({ ...f, second: !!queued, helper: s.helper });
    if (s.free!.next.index !== before.free!.next.index) planned.push({ tick: s.tick, card: s.free!.next });
    if (s.card.index !== before.card.index) shown.push({ tick: s.tick, card: s.card });
    // Each fruit judged this tick: caught (ticking the card or stacking), missed, or bounced.
    const gone = before.fruit.filter(f => !s.fruit.some(g => g.n === f.n));
    for (const f of gone) {
      const verdict = s.missed > before.missed && gone.length === 1 ? 'miss' : s.free!.bounced > before.free!.bounced && gone.length === 1 ? 'bounce' : s.height > before.height && gone.length === 1 ? (cardGotOf(s, before) > 0 || s.card.index !== before.card.index ? 'tick' : 'stack') : null;
      if (verdict) landed.push({ n: f.n, tick: s.tick, verdict, tag: f.tag, order: f.order, kind: f.kind, helper: s.helper, points: s.score - before.score, after: s.score, shown: before.card });
      if (entered.has(f.n)) inView.push((s.tick - entered.get(f.n)!) / TPS);
    }
    const top = cameraBottom(s.camera, s.height, s.tick, s.tune.easeTicks) + 1;
    for (const g of s.fruit) if (!entered.has(g.n) && bottomAt(g.from, g.at, s.tick, g.fall) <= top) entered.set(g.n, s.tick);
    lag = Math.max(lag, followBottom(s.height) - cameraBottom(s.camera, s.height, s.tick, s.tune.easeTicks));
    least = Math.min(least, s.score);
  }
  return { s, drops, planned, shown, landed, inView, lag, least, states };
}
/** How many more fruit the card on screen has after a tick than before it, on the same card. */
const cardGotOf = (s: OrderState, before: OrderState) => (s.card.index === before.card.index ? cardParts(s.card).reduce((a, p) => a + p.got, 0) - cardParts(before.card).reduce((a, p) => a + p.got, 0) : 0);
const kindsOf = (c: Card) => cardParts(c).map(p => p.kind);
const lengthOf = (c: Card) => cardParts(c).reduce((a, p) => a + p.need, 0);
/** The issue's pace at round time t, in seconds: 1.6 s, then 0.1 s shorter at each 20 s step, 1.0 s from 120 s. */
const issuePace = (t: number) => ISSUE.firstPace - ((ISSUE.firstPace - ISSUE.lastPace) / ISSUE.steps) * Math.min(ISSUE.steps, Math.floor(t / ISSUE.every + 1e-9));

const RUNS = new Map<string, Run>();
/** Runs are shared between tests that read the same round. */
const cached = (key: string, make: () => Run) => { if (!RUNS.has(key)) RUNS.set(key, make()); return RUNS.get(key)!; };
const offRun = (seed: number) => cached(`off ${seed}`, () => freeRun(seed, { check: seed === SEEDS[0] }));
const onRun = (seed: number) => cached(`on ${seed}`, () => freeRun(seed, { helper: true }));

describe('the ramp', () => {
  it('starts at W1-1\'s pace and gets busier in six even steps, one every 20 s, until W4-8\'s drop pace at 120 s, then stays there', () => {
    expect([FREE_STEPS, FREE_STEP_SECONDS, FREE_FIRST_PACE_TICKS / TPS, FREE_LAST_PACE_SECONDS]).toEqual([ISSUE.steps, ISSUE.every, ISSUE.firstPace, ISSUE.lastPace]);
    expect(FREE_FIRST_PACE_TICKS).toBe(orderLevels[0].paceTicks);
    const paces = Array.from({ length: 8 }, (_, k) => freePaceTicks(sec(k * ISSUE.every)) / TPS);
    expect(paces.map(p => Number(p.toFixed(6)))).toEqual([1.6, 1.5, 1.4, 1.3, 1.2, 1.1, 1.0, 1.0]);
    expect(freePaceTicks(sec(ISSUE.lastAt) - 1) / TPS).toBeCloseTo(1.1, 9);
    expect(freePaceTicks(sec(3600)) / TPS).toBe(ISSUE.lastPace);
    // On the engine: the first drop 1.5 s after the card, then each drop the pace at the drop before it (a pair's
    // second fruit aside), never waiting on a card.
    for (const seed of SEEDS) {
      const { drops } = offRun(seed);
      expect(drops[0].at, `${seed}`).toBe(sec(ISSUE.firstDrop));
      const gaps = new Set<number>();
      for (let i = 1; i < drops.length; i++) {
        if (drops[i].second) continue;
        const gap = (drops[i].at - drops[i - 1].at) / TPS;
        expect(gap, `${seed} drop ${i} at ${drops[i - 1].at / TPS} s`).toBeCloseTo(issuePace(drops[i - 1].at / TPS), 9);
        gaps.add(Number(gap.toFixed(6)));
      }
      expect([...gaps].sort(), `${seed}`).toEqual([1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6]);
      expect(drops.at(-1)!.at, `${seed}`).toBeGreaterThan(sec(ISSUE.lastAt + 60));
    }
    // Planted fault: a pace that never ramps (W1-1's throughout) fails the paces above.
  });
});

describe('orders', () => {
  it('start at 3 fruit of one kind, become two kinds from 20 s, and grow by one fruit every 40 s up to 6', () => {
    expect(FREE_LONGEST).toBe(ISSUE.longest);
    for (const seed of SEEDS) {
      const { planned, shown } = offRun(seed);
      expect(lengthOf(shown[0].card)).toBe(ISSUE.firstLength);
      expect(kindsOf(shown[0].card)).toHaveLength(1);
      for (const { tick, card } of planned) {
        const t = tick / TPS, tag = `${seed} order ${card.index} planned at ${t} s`;
        expect(kindsOf(card).length, tag).toBe(t < ISSUE.twoKindsAt ? 1 : 2);
        expect(lengthOf(card), tag).toBe(Math.min(ISSUE.longest, ISSUE.firstLength + Math.floor(t / ISSUE.growEvery)));
        // Two kinds share the order, the first kind taking any odd fruit.
        if (kindsOf(card).length === 2) expect(card.need - card.more[0].need, tag).toBe(lengthOf(card) % 2);
      }
      // Every length from 3 to 6 is shown, the 6s from 120 s.
      expect([...new Set(shown.map(c => lengthOf(c.card)))].sort(), `${seed}`).toEqual([3, 4, 5, 6]);
    }
    // Planted fault: two kinds from the start fails the first card's one kind.
  });

  it('look ahead from the start: once the card has all it still needs falling, the next card\'s kind falls before it is done', () => {
    for (const seed of SEEDS) {
      const { drops, shown } = offRun(seed);
      const ahead = drops.filter(d => d.tag === 'needed' && shown.some(c => c.card.index === d.order - 1 && c.tick <= d.at && (shown.find(n => n.card.index === d.order)?.tick ?? Infinity) > d.at));
      expect(ahead.filter(d => d.at < sec(ISSUE.twoKindsAt)).length, `${seed}`).toBeGreaterThan(0);
    }
  });

  it('an order uses at most three kinds, and the card on screen and the next leave at least two of the six kinds free', () => {
    expect([MOST_KINDS, FREE_KINDS_LEFT, FRUIT_KINDS.length]).toEqual([ISSUE.kindsMost, ISSUE.kindsFree, ISSUE.kinds]);
    for (const seed of SEEDS) for (const run of [offRun(seed), onRun(seed)]) {
      for (const { card } of run.planned) expect(kindsOf(card).length).toBeLessThanOrEqual(ISSUE.kindsMost);
      // Each next card is planned beside the card shown then: together they leave two kinds or more.
      for (const { tick, card } of run.planned) {
        const now = [...run.shown].reverse().find(c => c.tick <= tick)!.card;
        expect(FRUIT_KINDS.filter(k => !kindsOf(now).includes(k) && !kindsOf(card).includes(k)).length, `${tick}`).toBeGreaterThanOrEqual(ISSUE.kindsFree);
      }
    }
    // A card no Free Play round shows is refused: three kinds of one each, or two kinds unevenly split.
    expect(validFreeCard({ index: 0, kind: 'mango', need: 2, got: 0, more: [{ kind: 'lime', need: 1, got: 0 }] }, 0)).toBe(true);
    expect(validFreeCard({ index: 0, kind: 'mango', need: 1, got: 0, more: [{ kind: 'lime', need: 1, got: 0 }, { kind: 'papaya', need: 1, got: 0 }] }, 0)).toBe(false);
    expect(validFreeCard({ index: 0, kind: 'mango', need: 1, got: 0, more: [{ kind: 'lime', need: 3, got: 0 }] }, 0)).toBe(false);
    expect(validFreeCard({ index: 0, kind: 'mango', need: 2, got: 0, more: [{ kind: 'mango', need: 2, got: 0 }] }, 0)).toBe(false);
    // Planted fault: a next card free to share the shown card's kinds leaves only one kind free on some seed.
  });
});

describe('unneeded fruit', () => {
  it('come from 20 s and make up at most a quarter of the fruit at every moment, a kind on neither card', () => {
    expect([FREE_UNNEEDED_FROM_SECONDS, FREE_UNNEEDED_MOST]).toEqual([ISSUE.unneededFrom, ISSUE.unneededMost]);
    for (const seed of SEEDS) {
      const { drops, shown, planned } = offRun(seed);
      let unneeded = 0;
      drops.forEach((d, i) => {
        if (d.tag !== 'unneeded') return;
        unneeded++;
        expect(d.at, `${seed} fruit ${d.n}`).toBeGreaterThanOrEqual(sec(ISSUE.unneededFrom));
        expect(unneeded, `${seed} fruit ${d.n}`).toBeLessThanOrEqual(ISSUE.unneededMost * (i + 1));
        const now = [...shown].reverse().find(c => c.tick <= d.at)!.card, next = [...planned].reverse().find(c => c.tick <= d.at)!.card;
        expect([...kindsOf(now), ...kindsOf(next)], `${seed} fruit ${d.n}`).not.toContain(d.kind);
      });
      // Once the ramp is done, unneeded fruit are a real share: more than a tenth.
      const late = drops.filter(d => d.at >= sec(ISSUE.lastAt));
      expect(late.filter(d => d.tag === 'unneeded').length / late.length, `${seed}`).toBeGreaterThan(0.1);
    }
    // Planted fault: a share of a third fails the quarter above.
  });

  it('bounce off the tower top for −2, never taking the score below 0, and never stack', () => {
    expect(BOUNCE_COST).toBe(ISSUE.cost);
    for (const seed of SEEDS) {
      const { landed, least, s } = cached(`greedy ${seed}`, () => freeRun(seed, { policy: 'greedy', seconds: 150 }));
      const bounces = landed.filter(l => l.verdict === 'bounce');
      expect(bounces.length, `${seed}`).toBeGreaterThan(3);
      for (const b of bounces) {
        expect(b.tag, `${seed} fruit ${b.n}`).toBe('unneeded');
        expect(b.points, `${seed} fruit ${b.n}`).toBe(-ISSUE.cost);
      }
      expect(least).toBeGreaterThanOrEqual(0);
      expect(s.free!.bounce).toMatchObject({ cost: ISSUE.cost });
    }
    // Going after unneeded fruit only, a bounce comes with fewer than 2 points to lose: the score stops at 0.
    for (const seed of SEEDS) {
      const only = freeRun(seed, { policy: f => f.tag === 'unneeded', seconds: 120 });
      expect(only.least, `${seed}`).toBe(0);
      expect(only.landed.some(b => b.verdict === 'bounce' && !b.helper && b.points > -ISSUE.cost && b.after === 0), `${seed}`).toBe(true);
    }
    // Planted fault: taking 2 off without the floor sends this score to −2.
  });

  it('with Helper on as one lands, it bounces at no cost; with Helper on none is dropped', () => {
    // Helper switched on while an unneeded fruit falls, then caught: it bounces, and the score stays.
    const seed = SEEDS[0];
    const run = freeRun(seed, { policy: 'greedy', seconds: 150, switches: s => (s.fruit.some(f => f.tag === 'unneeded') ? true : s.fruit.length === 0 ? false : null) });
    const free = run.landed.filter(l => l.verdict === 'bounce' && l.helper);
    expect(free.length).toBeGreaterThan(0);
    for (const b of free) expect(b.points, `fruit ${b.n}`).toBe(0);
    expect(orderResult(orderReduce(run.s, { type: 'finish' }))!.helped).toBe(true);
    // Helper on throughout: every fruit is needed, the same fruit count a drop at a time.
    for (const s of SEEDS) expect(onRun(s).drops.filter(d => d.tag === 'unneeded'), `${s}`).toEqual([]);
    // The board's "−2" shows only for a bounce that cost points, for 0.8 s.
    expect(bounceShown({ at: 100, x: 0, kind: 'mango', on: 4, cost: ISSUE.cost }, 100 + sec(0.8) - 1)).toBe(true);
    expect(bounceShown({ at: 100, x: 0, kind: 'mango', on: 4, cost: ISSUE.cost }, 100 + sec(0.8))).toBe(false);
    expect(bounceShown({ at: 100, x: 0, kind: 'mango', on: 4, cost: 0 }, 101)).toBe(false);
    // Planted faults: charging the bounce whatever Helper says fails the 0 above; a "−2" for a free bounce fails the last line.
  });
});

describe('landing rules', () => {
  const card: Card = { index: 4, kind: 'mango', need: 2, got: 1, more: [{ kind: 'lime', need: 2, got: 2 }] };
  it('judge each fruit on landing in the spec\'s order: the card first, whatever the tag; then a needed fruit stacks; then an unneeded one bounces', () => {
    expect(freeLanding(card, 'mango', 'needed')).toBe('tick');
    expect(freeLanding(card, 'mango', 'unneeded')).toBe('tick');
    // The card already has its limes, and a fruit meant for the next card: each stacks for +1.
    expect(freeLanding(card, 'lime', 'needed')).toBe('stack');
    expect(freeLanding(card, 'papaya', 'needed')).toBe('stack');
    expect(freeLanding(card, 'lime', 'unneeded')).toBe('bounce');
    expect(freeLanding(card, 'papaya', 'unneeded')).toBe('bounce');
  });

  it('on the engine, a fruit for the next card or one the card already has stacks for +1, and only an unneeded fruit with Helper off costs points', () => {
    let stacked = 0;
    for (const seed of SEEDS) for (const run of [offRun(seed), onRun(seed), cached(`greedy ${seed}`, () => freeRun(seed, { policy: 'greedy', seconds: 150 })), cached(`misses ${seed}`, () => freeRun(seed, { policy: f => f.n % 5 !== 2 && f.tag === 'needed', seconds: 150 }))]) {
      for (const l of run.landed) {
        const tag = `${seed} fruit ${l.n} (${l.verdict})`;
        if (l.points < 0) expect([l.verdict, l.tag, l.helper], tag).toEqual(['bounce', 'unneeded', false]);
        if (l.verdict === 'stack') { stacked++; expect(l.points, tag).toBe(1); expect(l.tag, tag).toBe('needed'); expect(cardParts(l.shown).some(p => p.kind === l.kind && p.got < p.need), tag).toBe(false); }
        if (l.verdict === 'miss') expect(l.points, tag).toBe(0);
      }
    }
    expect(stacked).toBeGreaterThan(0);
  });
});

describe('pairs', () => {
  it('come from 60 s, at most a third of drops at every moment; the second falls 0.4-0.6 s after the first, at most 0.20 H aside, and the next drop at least 0.8 s after it', () => {
    expect([FREE_PAIRS_FROM_SECONDS, FREE_PAIRS_MOST, PAIR_GAP_SECONDS, PAIR_SIDE]).toEqual([ISSUE.pairsFrom, ISSUE.pairsMost, ISSUE.pairGap, ISSUE.pairSide]);
    for (const seed of SEEDS) {
      const { drops } = offRun(seed);
      let pairs = 0, made = 0;
      drops.forEach((d, i) => {
        if (!d.second) { made++; return; }
        pairs++;
        const first = drops[i - 1], tag = `${seed} pair at ${first.at / TPS} s`;
        expect(first.at, tag).toBeGreaterThanOrEqual(sec(ISSUE.pairsFrom));
        expect(pairs, tag).toBeLessThanOrEqual(ISSUE.pairsMost * made);
        expect(d.at - first.at, tag).toBeGreaterThanOrEqual(sec(ISSUE.pairGap[0]));
        expect(d.at - first.at, tag).toBeLessThanOrEqual(sec(ISSUE.pairGap[1]));
        expect(Math.abs(d.x - first.x), tag).toBeLessThanOrEqual(ISSUE.pairSide + 1e-12);
        expect(d.fall, tag).toBe(first.fall);
        if (drops[i + 1]) expect(drops[i + 1].at - d.at, tag).toBeGreaterThanOrEqual(sec(ISSUE.afterPair));
      });
      expect(pairs, `${seed}`).toBeGreaterThan(5);
    }
    // Planted faults: a 0.3 s second fruit fails the 0.4 s bound; the next drop timed from the pair's first fails the 0.8 s.
  });

  it('with Helper, a pair becomes two singles at least 0.8 s apart, and later drops move back', () => {
    expect(HELPER_SPLIT_TICKS / TPS).toBe(ISSUE.helperApart);
    for (const seed of SEEDS) {
      const { drops } = onRun(seed);
      expect(drops.some(d => d.second), `${seed}`).toBe(true);
      for (let i = 1; i < drops.length; i++) expect(drops[i].at - drops[i - 1].at, `${seed} drop ${i}`).toBeGreaterThanOrEqual(sec(ISSUE.helperApart));
      // After a split pair, the next drop comes at the pace after its second single.
      drops.forEach((d, i) => { if (d.second && drops[i + 1]) expect((drops[i + 1].at - d.at) / TPS).toBeCloseTo(issuePace(d.at / TPS), 9); });
    }
    // Planted fault: splitting a pair 0.5 s apart fails the 0.8 s above.
  });

  it('a pair whose first fruit has dropped counts as in the air: switching Helper on or off then still drops its second on time', () => {
    for (const seed of SEEDS) for (const helper of [false, true]) {
      const base = helper ? onRun(seed) : offRun(seed);
      const pair = base.drops.findIndex(d => d.second);
      const first = base.drops[pair - 1], second = base.drops[pair];
      // Switched the tick after the first drops, and back only once the second has dropped.
      const run = freeRun(seed, { helper, seconds: second.at / TPS + 0.1, switches: [{ tick: first.at + 1, on: !helper }] });
      const twin = run.drops.find(d => d.n === second.n)!;
      expect({ at: twin.at, x: twin.x, kind: twin.kind, fall: twin.fall, second: twin.second }, `${seed} Helper ${helper}`).toEqual({ at: second.at, x: second.x, kind: second.kind, fall: second.fall, second: true });
    }
    // Planted fault: deciding the second fruit's split as it drops (Helper at that moment) moves it on every switch.
  });
});

describe('no breeze and no patterns', () => {
  it('fruit fall straight down, and the state has no breeze or pattern; any kind a card asks for ticks it, in any order', () => {
    const { s, drops } = offRun(SEEDS[0]);
    expect(Object.keys(s).filter(k => /breeze|wind|pattern|turn/i.test(k))).toEqual([]);
    expect(Object.keys(s.free!).filter(k => /breeze|wind|pattern|turn/i.test(k))).toEqual([]);
    // A fruit lands where it dropped: no drift (the drop list's x is read once, at the drop).
    const landedAt = new Map(drops.map(d => [d.n, d.x]));
    let step = createOrder('endless', SEEDS[0], false);
    for (let i = 0; i < sec(130); i++) { step = orderStep(step, { type: 'tick' }, DT); for (const f of step.fruit) expect(f.x).toBe(landedAt.get(f.n)); }
    const two: Card = { index: 0, kind: 'mango', need: 2, got: 0, more: [{ kind: 'lime', need: 2, got: 0 }] };
    expect([freeLanding(two, 'lime', 'needed'), freeLanding(two, 'mango', 'needed')]).toEqual(['tick', 'tick']);
  });
});

describe('in view, with pairs', () => {
  it('every fruit is in view at least 1.5 s with Helper off and 1.9 s with Helper on, at every fall speed and ease the Feel limits allow', () => {
    const cases = [
      ...[ISSUE.fall, ISSUE.feelFall].flatMap(fall => [ISSUE.ease, ISSUE.feelEase].map(ease => ({ helper: false, fall, ease, floor: ISSUE.floor }))),
      ...[ISSUE.ease, ISSUE.feelEase].map(ease => ({ helper: true, fall: ISSUE.fall, ease, floor: ISSUE.helperFloor })),
    ];
    for (const c of cases) for (const seed of SLOW ? SEEDS : SEEDS.slice(0, 2)) {
      const run = c.fall === ISSUE.fall && c.ease === ISSUE.ease ? (c.helper ? onRun(seed) : offRun(seed)) : freeRun(seed, { helper: c.helper, fall: c.fall, ease: c.ease });
      expect(run.drops.filter(d => d.second).length, `${seed}`).toBeGreaterThan(5);
      expect(Math.min(...run.inView) + DT, `${seed} Helper ${c.helper} at ${c.fall} H/s, ease ${c.ease} s`).toBeGreaterThanOrEqual(c.floor);
    }
  });

  it('two camera eases overlap by at most 0.10 H, with pairs', () => {
    for (const seed of SLOW ? SEEDS : SEEDS.slice(0, 2)) for (const ease of [ISSUE.ease, ISSUE.feelEase]) for (const helper of [false, true]) {
      const run = ease === ISSUE.ease ? (helper ? onRun(seed) : offRun(seed)) : freeRun(seed, { helper, ease });
      expect(run.lag, `${seed} ease ${ease} Helper ${helper}`).toBeLessThanOrEqual(ISSUE.easeOverlap + 1e-9);
      // A pair's catches do overlap their eases: the camera falls behind by more than one catch's ease.
      if (!helper) expect(run.lag, `${seed} ease ${ease}`).toBeGreaterThan(0.05);
    }
    // Planted fault: the next drop 0.25 s after a pair's second fruit puts three catches inside one ease: past 0.10 H.
  });
});

describe('a very tall Free Play tower', () => {
  it('600 fruit keep a small state: no outcome list, the top 120 pieces bending, and a step with no catch copies no tower', () => {
    let s = orderStep(createOrder('endless', SEEDS[0], false), { type: 'down', id: 1, x: 0 }, 0);
    let copiedOnQuiet = 0, quiet = 0;
    while (s.height < 600) {
      const f = [...s.fruit].filter(g => g.tag === 'needed').sort((a, b) => bottomAt(a.from, a.at, s.tick, a.fall) - bottomAt(b.from, b.at, s.tick, b.fall))[0];
      if (f) s = orderStep(s, { type: 'move', id: 1, x: f.x }, 0);
      const before = s;
      s = orderStep(s, { type: 'tick' }, FRAME);
      if (s.height === before.height) { quiet++; if (s.tower !== before.tower) copiedOnQuiet++; }
      expect(s.fruit.length).toBeLessThanOrEqual(MOST_FALLING);
    }
    expect(quiet).toBeGreaterThan(1000);
    expect(copiedOnQuiet).toBe(0);
    expect(s.outcomes).toEqual([]);
    expect(s.bend.lean).toHaveLength(120);
    const bytes = JSON.stringify(s).length;
    // About 600 kinds and 120 bending pieces: the figure the PR reports.
    process.stdout.write(`Free Play state at ${s.height} fruit: ${bytes} bytes (${s.drops} fruit dropped, ${s.orders} orders, ${s.tick / TPS} s)\n`);
    expect(bytes).toBeLessThan(16_000);
    expect(validateOrder(JSON.parse(JSON.stringify(s)))).toBe(true);
    // Planted faults: appending outcomes in Free Play fails the empty list; copying the tower in every step fails the 0.
  }, 120_000);
});

describe('validation', () => {
  it('every Free Play state a round reaches validates, and states no round reaches are refused', () => {
    const { s } = offRun(SEEDS[0]);
    expect(validateOrder(s)).toBe(true);
    const bad: [string, OrderState][] = [
      ['an outcome list', { ...s, outcomes: [1] }],
      ['a plan', { ...s, plan: createOrder(orderLevels[0], 1, false).plan }],
      ['a height the drops do not explain', { ...s, height: s.height + 1, tower: [...s.tower, 'mango'] }],
      ['a miss too many', { ...s, missed: s.missed + 1 }],
      ['a bounce too many', { ...s, free: { ...s.free!, bounced: s.free!.bounced + 1 } }],
      ['too many unneeded', { ...s, free: { ...s.free!, unneeded: Math.ceil(s.drops / 4) + 1 } }],
      ['too many pairs', { ...s, free: { ...s.free!, pairs: s.free!.drops, drops: s.free!.drops } }],
      ['a next card sharing a kind', { ...s, free: { ...s.free!, next: { ...s.free!.next, kind: s.card.kind } } }],
      ['a card done but still shown', { ...s, card: { ...s.card, got: s.card.need, more: s.card.more.map(p => ({ ...p, got: p.need })) } }],
      ['an order of 7', { ...s, card: { ...s.card, need: s.card.need + (7 - lengthOf(s.card)) } }],
      ['a score past every catch and order', { ...s, score: s.height + s.orders * 6 + 1 }],
    ];
    // A level drops only needed fruit.
    let w = createOrder(orderLevels[0], 1, false);
    while (!w.fruit.length) w = orderStep(w, { type: 'tick' }, DT);
    expect(validateOrder(w)).toBe(true);
    bad.push(['a level fruit tagged unneeded', { ...w, fruit: [{ ...w.fruit[0], tag: 'unneeded' }] }], ['a level with a Free Play schedule', { ...w, free: s.free }]);
    for (const [name, v] of bad) expect(validateOrder(v), name).toBe(false);
  });
});
