/**
 * order p2.02 (issue #513): the slot timeline and look-ahead of a World 2 round (design note order p2.01, section 1,
 * tests 1-9 and 11; spec-tall-order L105, L108, L129-L130, L138, L140, L142, L151, L174-L177).
 *
 * Rounds are driven the way a child plays, one finger under the lowest fruit it wants, on every served seed of every
 * World 2 level (`LITTLE_ISLAND_SLOW_QA=1`), or in CI on each level's first two seeds and a sweep of extra seeds for the
 * timeline alone. Every number is the design note's or the spec's, as a literal.
 */
import { describe, expect, it } from 'vitest';
import { createOrder, orderStep, validateOrder, type OrderFruit, type OrderState } from '../src/arcade/games/tall-order/order/engine';
import { FRUIT_KINDS } from '../src/arcade/games/tall-order/order/levels';
import { createLook, cutCard, cutTick, lookCard, lookLengths, showNext, type LookFruit } from '../src/arcade/games/tall-order/order/look';
import { cardNeed, cardParts, type Card } from '../src/arcade/games/tall-order/order/orders';
import { bottomAt } from '../src/arcade/games/tall-order/order/plan';
import { cutSlot, hazardsBefore, phaseLimit, slotCount, slotTimeline } from '../src/arcade/games/tall-order/order/slots';
import { catchLine, spawnBottom } from '../src/arcade/games/tall-order/order/camera';
import { world2Levels, type LookLevel } from '../src/arcade/games/tall-order/order/world2';

const SLOW = process.env.LITTLE_ISLAND_SLOW_QA === '1';
const TPS = 240;
/** The design note's and spec's numbers. */
const NOTE = { firstDrop: 1.5, window: 90, cap: 10, capLength: 2, kindsFree: 2, kinds: 6, fall: 0.32, helperFall: 0.26 };
const seedsOf = (level: LookLevel) => (SLOW ? level.seeds : level.seeds.slice(0, 2));
/** Seeds no level serves, for the timeline's own rules. */
const EXTRA = Array.from({ length: SLOW ? 200 : 40 }, (_, i) => 7 + i * 104729);

type Drop = OrderFruit & { helper: boolean; card: Card; next: Card; afterNext: Card; height: number; air: LookFruit[]; tick: number };
type Shown = { tick: number; card: Card };
type Landing = { n: number; verdict: 'tick' | 'stack' | 'bounce' | 'miss'; shown: Card; points: number };
type Run = { s: OrderState; drops: Drop[]; shown: Shown[]; landed: Landing[] };

/**
 * A World 2 round one tick at a time: the finger under the lowest needed fruit `catches` allows, and far from every
 * other, with Helper switched where `switches` says.
 */
function lookRun(level: LookLevel, seed: number, opts: { helper?: boolean; catches?: (f: OrderFruit) => boolean; switches?: readonly { tick: number; on: boolean }[]; check?: boolean } = {}): Run {
  let s = createOrder(level, seed, opts.helper ?? false);
  s = orderStep(s, { type: 'down', id: 1, x: 0 }, 0);
  const drops: Drop[] = [], shown: Shown[] = [{ tick: 0, card: s.card }], landed: Landing[] = [], catches = opts.catches ?? (() => true);
  let ticks = 0;
  while (s.phase === 'play') {
    for (const sw of opts.switches ?? []) if (sw.tick === s.tick) s = orderStep(s, { type: 'helper', on: sw.on }, 0);
    if (s.tick % 15 === 0) {
      const f = [...s.fruit].sort((a, b) => bottomAt(a.from, a.at, s.tick, a.fall) - bottomAt(b.from, b.at, s.tick, b.fall))[0];
      if (f) s = orderStep(s, { type: 'move', id: 1, x: f.tag === 'needed' && catches(f) ? f.x : f.x > 0 ? -0.12 : 0.12 }, 0);
    }
    const before = s;
    s = orderStep(s, { type: 'tick' }, 1 / TPS);
    if (opts.check && ++ticks % 61 === 0) expect(validateOrder(JSON.parse(JSON.stringify(s))), `${level.id} tick ${s.tick}`).toBe(true);
    if (s.card.index !== before.card.index) shown.push({ tick: s.tick, card: s.card });
    for (const f of s.fruit) if (f.n >= before.drops) {
      // The drop was chosen after this tick's landings and card change: the state it saw is this tick's, less the drop.
      const look = s.look!;
      drops.push({ ...f, helper: s.helper, card: s.card, next: look.next, afterNext: look.afterNext, height: s.height, air: s.fruit.filter(g => g.n !== f.n), tick: s.tick });
    }
    const gone = before.fruit.filter(f => !s.fruit.some(g => g.n === f.n));
    for (const f of gone) {
      const verdict = s.missed > before.missed ? 'miss' : s.bounced > before.bounced ? 'bounce' : s.orders > before.orders || cardGot(s.card) > cardGot(before.card) || s.card.index !== before.card.index ? 'tick' : 'stack';
      landed.push({ n: f.n, verdict, shown: before.card, points: s.score - before.score - (s.orders > before.orders ? cardNeed(before.card) : 0) });
    }
  }
  expect(validateOrder(s)).toBe(true);
  return { s, drops, shown, landed };
}
const cardGot = (c: Card) => cardParts(c).reduce((n, p) => n + p.got, 0);
const kindsOf = (c: Card) => cardParts(c).map(p => p.kind);

describe('the slot timeline (design note section 1)', () => {
  it('test 1: is the same for the same level and seed whatever happens, its length fixed by the 90 s window from 1.5 s', () => {
    for (const level of world2Levels) {
      const seed = level.seeds[0], slots = slotTimeline(level, seed);
      expect(slots[0].ref).toBe(NOTE.firstDrop * TPS);
      expect(slots.at(-1)!.ref).toBeLessThanOrEqual(NOTE.window * TPS);
      expect(slots.at(-1)!.ref + level.paceTicks).toBeGreaterThan(NOTE.window * TPS);
      expect(slots).toHaveLength(slotCount(level.paceTicks));
      for (let i = 1; i < slots.length; i++) expect(slots[i].ref - slots[i - 1].ref).toBe(level.paceTicks);
      // Every fruit caught, every needed one missed, and Helper on: the same slots, ticks and fruit count.
      const all = lookRun(level, seed), none = lookRun(level, seed, { catches: () => false }), helped = lookRun(level, seed, { helper: true });
      for (const run of [all, none, helped]) {
        expect(run.drops.map(d => d.at)).toEqual(slots.map(s => s.ref));
        expect(run.s.drops).toBe(slots.length);
      }
      expect(all.drops.map(d => d.tag)).toEqual(slots.map(s => s.tag));
      expect(none.drops.map(d => d.tag)).toEqual(slots.map(s => s.tag));
    }
  });

  it('test 2: unneeded fruit total exactly ⌊share × N⌋, every prefix within one fruit, never two in a row, and the first fruit is always needed', () => {
    for (const level of world2Levels) for (const seed of [...level.seeds, ...EXTRA]) {
      const slots = slotTimeline(level, seed), n = slots.length, u = level.unneeded.num / level.unneeded.den;
      const hazards = slots.map(s => s.tag === 'unneeded');
      expect(hazards.filter(Boolean).length, `${level.id} ${seed}`).toBe(Math.floor((n * level.unneeded.num) / level.unneeded.den));
      let count = 0;
      for (let i = 0; i < n; i++) {
        count += hazards[i] ? 1 : 0;
        expect(Math.abs(count - (i + 1) * u), `${level.id} ${seed} fruit ${i}`).toBeLessThanOrEqual(1);
        if (i) expect(hazards[i] && hazards[i - 1]).toBe(false);
      }
      expect(hazards[0]).toBe(false);
    }
    // The generator over every phase it can draw, for every N a World 2 level produces (no pairs, so one N a level): the
    // total and the first fruit hold at every phase, and the phase one past the limit breaks one of them.
    for (const level of world2Levels) {
      const n = slotCount(level.paceTicks), { num, den } = level.unneeded, limit = phaseLimit(n, num, den);
      for (let p = 0; p < limit; p++) {
        expect(hazardsBefore(p, n, num, den)).toBe(Math.floor((n * num) / den));
        expect(hazardsBefore(p, 1, num, den)).toBe(0);
      }
      expect(hazardsBefore(limit, n, num, den) !== Math.floor((n * num) / den) || hazardsBefore(limit, 1, num, den) === 1).toBe(true);
    }
    // Planted faults: drawing the phase from all of [0, den) fails the total on W2-2's seeds; dropping the first-fruit
    // bound from phaseLimit makes the first fruit unneeded on some extra seed.
  });

  it('tests 3 and 4: Helper off, the round drops on the reference ticks; Helper on, on the same ticks (World 2 has no pairs to split)', () => {
    for (const level of world2Levels) for (const seed of seedsOf(level)) {
      const refs = slotTimeline(level, seed).map(s => s.ref);
      expect(lookRun(level, seed).drops.map(d => d.at)).toEqual(refs);
      expect(lookRun(level, seed, { helper: true }).drops.map(d => d.at)).toEqual(refs);
    }
  });

  it('test 5: Helper on and off drop the same number of fruit, every fruit caught and with misses', () => {
    for (const level of world2Levels) for (const seed of seedsOf(level)) {
      const n = slotTimeline(level, seed).length;
      for (const catches of [() => true, (f: OrderFruit) => f.n % 5 !== 3, (f: OrderFruit) => f.n % 7 !== 1 && f.n % 7 !== 2]) {
        expect(lookRun(level, seed, { catches }).s.drops).toBe(n);
        expect(lookRun(level, seed, { catches, helper: true }).s.drops).toBe(n);
      }
    }
  });
});

describe('the cut and the look-ahead (design note section 1)', () => {
  it('test 6: no order longer than 2 shows in the last 10 s before the round\'s own last drop, Helper off, on and switched', () => {
    for (const level of world2Levels) for (const seed of seedsOf(level)) {
      const slots = slotTimeline(level, seed), last = slots.at(-1)!.ref;
      for (const opts of [{}, { helper: true }, { switches: [{ tick: 40 * TPS, on: true }, { tick: 70 * TPS, on: false }] }]) {
        for (const catches of [() => true, (f: OrderFruit) => f.n % 4 !== 2]) {
          const run = lookRun(level, seed, { ...opts, catches });
          for (const sh of run.shown) if (sh.tick >= last - NOTE.cap * TPS) expect(cardNeed(sh.card), `${level.id} ${seed} order ${sh.card.index}`).toBeLessThanOrEqual(NOTE.capLength);
          // A cut card is the planned card's first two turns: one of each of its kinds.
          for (const sh of run.shown) if (cardNeed(sh.card) === NOTE.capLength) expect(cardParts(sh.card).map(p => [p.kind, p.need])).toEqual(kindsOf(lookCard(seed, sh.card.index, level.orderLength)).map(k => [k, 1]));
        }
      }
    }
  });

  it('test 7: a card judged settled at full length shows full, one settled at 2 shows cut, no card changes length once shown, and every look-ahead fruit ticks the card it was for', () => {
    const states = { full: 0, cut: 0, open: 0 };
    for (const level of world2Levels) for (const seed of seedsOf(level)) for (const helper of [false, true]) {
      const run = lookRun(level, seed, { helper }), jTick = cutTick(slotTimeline(level, seed));
      // What each look-ahead fruit was chosen against: the state the engine saw on its drop tick.
      const judged = new Map<number, 'full' | 'cut' | 'open'>();
      for (const d of run.drops) {
        if (d.tag !== 'needed' || d.order <= d.card.index) continue;
        const latest = d.tick + Math.ceil(((spawnBottom(d.height) - catchLine(d.height)) * TPS) / d.fall);
        const state = latest < jTick ? 'full' : jTick <= d.tick ? 'cut' : 'open';
        states[state]++;
        const look = { slot: d.n, next: d.next, afterNext: d.afterNext };
        const lengths = lookLengths(d.card, look, d.air, d.height, d.tick, d.fall, jTick);
        // The engine's own lengths agree with the three states.
        if (state !== 'open') expect(d.order === d.card.index + 1 ? lengths.next : lengths.afterNext).toBe(state);
        if (!judged.has(d.order)) judged.set(d.order, state);
      }
      for (const sh of run.shown.slice(1)) {
        const state = judged.get(sh.card.index), full = cardNeed(sh.card) === level.orderLength;
        if (state === 'full') expect(full, `${level.id} ${seed} order ${sh.card.index}`).toBe(true);
        if (state === 'cut') expect(full).toBe(false);
        // Cut exactly when it shows at or after J's drop tick.
        expect(full).toBe(sh.tick < jTick);
      }
      // Every fruit caught and Helper unchanged: every needed fruit ticks the card on screen as it lands.
      for (const l of run.landed) expect(l.verdict === 'tick' || run.drops.find(d => d.n === l.n)!.tag === 'unneeded', `${level.id} ${seed} fruit ${l.n}`).toBe(true);
    }
    // All three states happen on the served seeds.
    expect(states.full).toBeGreaterThan(0);
    expect(states.cut).toBeGreaterThan(0);
    expect(states.open + states.cut).toBeGreaterThan(0);
  });

  it('test 7, with misses: a look-ahead fruit whose card a miss delays never costs points, and a shown card never changes length', () => {
    for (const level of [world2Levels[0], world2Levels[7]]) for (const seed of level.seeds.slice(0, SLOW ? 8 : 1)) for (const helper of [false, true]) {
      const n = slotTimeline(level, seed).length;
      for (const at of [n - 12, n - 9, n - 7, n - 5]) for (const catches of [(f: OrderFruit) => f.n !== at, (f: OrderFruit) => f.n !== at && f.n !== at + 1]) {
        const run = lookRun(level, seed, { helper, catches });
        for (const l of run.landed) if (run.drops.find(d => d.n === l.n)!.tag === 'needed') expect(l.points, `${level.id} ${seed} fruit ${l.n}`).toBeGreaterThanOrEqual(0);
        for (let i = 1; i < run.shown.length; i++) expect(run.shown[i].card.index).toBe(run.shown[i - 1].card.index + 1);
      }
    }
  });

  it('test 8: the card on screen and the next one share no kind and leave at least two kinds free, at every moment', () => {
    for (const level of world2Levels) for (const seed of seedsOf(level)) {
      const run = lookRun(level, seed, { catches: f => f.n % 3 !== 1 });
      for (const d of run.drops) {
        const shown = kindsOf(d.card), next = kindsOf(d.next), after = kindsOf(d.afterNext);
        expect(shown).toHaveLength(2);
        expect(shown.some(k => next.includes(k))).toBe(false);
        expect(next.some(k => after.includes(k))).toBe(false);
        expect(FRUIT_KINDS.filter(k => !shown.includes(k) && !next.includes(k)).length).toBeGreaterThanOrEqual(NOTE.kindsFree);
        // An unneeded fruit is a kind on neither (L129).
        if (d.tag === 'unneeded') expect([...shown, ...next]).not.toContain(d.kind);
      }
    }
  });

  it('test 11: the exact 10 s boundary: a card that shows on J\'s own tick shows cut, and one tick before only if that tick is earlier than the last drop less 10 s', () => {
    // World 2's paces never put the last slot exactly 10 s after J; a 1.0 s pace does (2,400 ticks is 10 of them).
    const exact: LookLevel = { ...world2Levels[7], id: 'w2-8', paceTicks: TPS, seeds: [5] };
    const slots = slotTimeline(exact, 5), j = cutSlot(slots), last = slots.at(-1)!.ref, jTick = cutTick(slots);
    expect(last - slots[j].ref).toBe(NOTE.cap * TPS);
    const { look } = createLook(exact, 5);
    expect(cardNeed(showNext(exact, 5, look, jTick).card)).toBe(NOTE.capLength);
    expect(cardNeed(showNext(exact, 5, look, jTick - 1).card)).toBe(exact.orderLength);
    expect(jTick - 1).toBeLessThan(last - NOTE.cap * TPS);
    // The same with Helper on: World 2 never delays a slot, so J's drop tick is the same.
    expect(cutTick(slots)).toBe(slots[j].ref);
    // A cut card is the planned card's first two turns, one of each kind.
    expect(cardParts(cutCard(look.next)).map(p => p.need)).toEqual([1, 1]);
    // Planted fault: cutting only when J dropped on an earlier tick (`< t`) shows the card on J's own tick at full length.
  });
});

describe('Free Play after the lift (design note section 1, test 9)', () => {
  it('keeps drawing from the same chooser: the card on screen, then the next, then a spare of the next card\'s first kind', async () => {
    const { chooseKind } = await import('../src/arcade/games/tall-order/order/supply');
    const card = lookCard(3, 0, 3), next = lookCard(3, 1, 3);
    const full = [...cardParts(card).flatMap(p => Array.from({ length: p.need }, () => ({ order: 0, kind: p.kind, tag: 'needed' as const })))];
    expect(chooseKind([card, next], [], 3, 0).order).toBe(0);
    expect(chooseKind([card, next], full, 3, 0).order).toBe(1);
    const both = [...full, ...cardParts(next).flatMap(p => Array.from({ length: p.need }, () => ({ order: 1, kind: p.kind, tag: 'needed' as const })))];
    expect(chooseKind([card, next], both, 3, 0)).toEqual({ order: 1, kind: next.kind, spare: true });
    // Unneeded fruit falling never count as supply.
    expect(chooseKind([card, next], full.map(f => ({ ...f, tag: 'unneeded' as const })), 3, 0).order).toBe(0);
  });
});
