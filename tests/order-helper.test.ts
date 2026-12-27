/**
 * order p1.05 (issue #501), design note order p1.01 section 1, tests 2, 3 and 4: Helper. Fruit fall at 0.26 H/s, the
 * tray is 0.22 H wide and the tower catch reaches 0.10 H, with the same stars and targets. World 1 with Helper drops
 * exactly the fruit, in the same order, as without Helper for the same catches and misses, at every fall speed the
 * Feel limits allow, and the round lasts as long as that takes. Switching Helper mid-round changes the next drop and the
 * next catch, never the fruit in the air; the round counts as helped from the first moment Helper was on. The
 * visibility floor holds on the engine with Helper on: 1.9 s at 0.26 H/s, with every camera ease the limits allow.
 *
 * Every number is the issue's or the spec's, written out. Rounds are aimed 15 times a second (the engine still ticks
 * 240 times a second; cutting steps is order-engine's and order-pause's to test). On one seed, CI runs every level at
 * the tuned 0.32 H/s with six of the eight miss patterns, and at the 0.33 limit with every fruit caught and with an
 * order that never finishes; and 0.27 and 0.30 on W1-1, W1-4 and W1-8, which between them run every pattern. `LITTLE_ISLAND_ORDER_REPORT=1` runs
 * every level and pattern at all four speeds, 0.32 and 0.33 on two seeds, and prints the extension table.
 * `LITTLE_ISLAND_SLOW_QA=1` sweeps every fall speed from 0.27 to 0.33 H/s in steps of 0.005 on four seeds; both run
 * test 3 with every pattern and switch.
 */
import { describe, expect, it } from 'vitest';
import { cameraBottom, catchLine } from '../src/arcade/games/tall-order/order/camera';
import { createOrder, orderResult, orderStep, validateOrder, type OrderFruit, type OrderState } from '../src/arcade/games/tall-order/order/engine';
import { orderLevel, orderLevels, type OrderLevel } from '../src/arcade/games/tall-order/order/levels';
import { bottomAt } from '../src/arcade/games/tall-order/order/plan';
import * as tuning from '../src/arcade/games/tall-order/order/tuning';
import { lowest, play, type PlayOptions } from './helpers/order-driver';

const ISSUE = { helperFall: 0.26, helperTray: 0.22, helperReach: 0.1, fall: 0.32, feelFall: 0.33, feelEase: 0.6, ease: 0.5, floor: 1.5, helperFloor: 1.9, round: 90 };
const TPS = 240, DT = 1 / TPS;
const SLOW = process.env.LITTLE_ISLAND_SLOW_QA === '1', REPORT = !!process.env.LITTLE_ISLAND_ORDER_REPORT;
/** The driver's frame: the tray is aimed, and the round stepped, 15 times a second. */
const AIM: PlayOptions = { cuts: [1 / 15] };
const frames = (s: number) => Math.round(s * 15);
const EDGES = [orderLevel('w1-1')!, orderLevel('w1-4')!, orderLevel('w1-8')!];
const FULL = SLOW || REPORT;
const CAUGHT = 'every fruit caught', FIRST = 'the first missed', SECOND = 'the second missed', LAST = 'an order\'s last missed', PAIR = 'two in a row, an order\'s last and the next', MID = 'two in a row, mid-round';
const CHAIN = 'the first missed, then every fruit dropped again for it', CHAIN2 = 'the second order\'s first missed, then every fruit dropped again for it';
type Sweep = { fall: number; seeds: readonly number[]; levels: readonly OrderLevel[]; only?: readonly string[] };
/** Every fall speed the Feel limits allow, Helper's 0.26 H/s excluded. */
const FALLS: readonly Sweep[] = SLOW
  ? Array.from({ length: 13 }, (_, i) => ({ fall: Number((0.27 + i * 0.005).toFixed(3)), seeds: [1, 2, 3, 4], levels: orderLevels }))
  : REPORT
    ? [0.27, 0.3, 0.32, 0.33].map(fall => ({ fall, seeds: fall >= 0.32 ? [1, 2] : [1], levels: orderLevels }))
    : [
      { fall: 0.27, seeds: [1], levels: EDGES, only: [CAUGHT, FIRST, SECOND, PAIR, CHAIN] },
      { fall: 0.3, seeds: [1], levels: EDGES, only: [CAUGHT, MID, LAST, CHAIN2] },
      { fall: 0.32, seeds: [1], levels: orderLevels, only: [CAUGHT, FIRST, LAST, PAIR, CHAIN, CHAIN2] },
      { fall: 0.33, seeds: [1], levels: orderLevels, only: [CAUGHT, CHAIN2] },
    ];
/** Rounds already played, by level, seed, tuning and pattern, so test 3 reuses test 2's rounds with Helper off. */
const played = new Map<string, ReturnType<typeof play>>();
const once = (level: OrderLevel, seed: number, name: string, p: Pattern, fall: number = tuning.FALL_SPEED) => {
  const k = `${level.id} ${seed} ${fall} ${name}`;
  if (!played.has(k)) played.set(k, play(level.id, seed, p.catches, { ...AIM, tune: { fall } }));
  return played.get(k)!;
};

type Pattern = { ends: boolean; catches: (f: OrderFruit) => boolean };
/**
 * The miss patterns of the spec's Fairness section and order p1.06: none; single misses; two in a row, an order's last
 * included; and a miss followed by a miss of every fruit dropped again for it, to the end of the round, so that order
 * never finishes. The first order's fruit are drops 0 to L − 1 and the second's start at L.
 */
const patterns = (L: number): Record<string, Pattern> => ({
  'every fruit caught': { ends: true, catches: () => true },
  'the first missed': { ends: true, catches: f => f.n !== 0 },
  'the second missed': { ends: true, catches: f => f.n !== 1 },
  'an order\'s last missed': { ends: true, catches: f => f.n !== L - 1 },
  'two in a row, an order\'s last and the next': { ends: true, catches: f => f.n !== L - 1 && f.n !== L },
  'two in a row, mid-round': { ends: true, catches: f => f.n !== 12 && f.n !== 13 },
  'the first missed, then every fruit dropped again for it': { ends: false, catches: f => !(f.order === 0 && (f.n === 0 || f.n >= L)) },
  'the second order\'s first missed, then every fruit dropped again for it': { ends: false, catches: f => !(f.order === 1 && (f.n === L || f.n >= 2 * L)) },
});

/** A round's drop list as Helper must keep it: each drop's number, order, kind and landing place. */
const list = (r: ReturnType<typeof play>) => r.drops.map(d => ({ n: d.n, order: d.order, kind: d.kind, x: d.x }));
const seconds = (r: ReturnType<typeof play>) => r.state.tick / TPS;

describe('Helper\'s numbers', () => {
  it('are the issue\'s: fruit fall at 0.26 H/s, the tray is 0.22 H wide and the tower catch reaches 0.10 H; the Feel limits are 0.33 H/s and 0.6 s', () => {
    expect({ fall: tuning.HELPER_FALL_SPEED, tray: tuning.HELPER_TRAY_WIDTH, reach: tuning.HELPER_TOWER_REACH }).toEqual({ fall: ISSUE.helperFall, tray: ISSUE.helperTray, reach: ISSUE.helperReach });
    expect({ fall: tuning.FEEL_FALL_SPEED, ease: tuning.FEEL_EASE_SECONDS }).toEqual({ fall: ISSUE.feelFall, ease: ISSUE.feelEase });
    expect({ floor: tuning.VISIBLE_SECONDS, helper: tuning.HELPER_VISIBLE_SECONDS }).toEqual({ floor: ISSUE.floor, helper: ISSUE.helperFloor });
  });

  it('a fruit dropped with Helper on falls at 0.26 H/s, straight down', () => {
    let s = createOrder(orderLevel('w1-1')!, 7, true);
    for (let i = 0; i < 1.5 * TPS; i++) s = orderStep(s, { type: 'tick' }, DT);
    const f = s.fruit[0];
    expect(f.fall).toBe(ISSUE.helperFall);
    for (let i = 0; i < 240; i++) s = orderStep(s, { type: 'tick' }, DT);
    expect(bottomAt(f.from, f.at, s.tick, f.fall)).toBeCloseTo(f.from - ISSUE.helperFall * 1, 12);
  });

  /** The first landing with the tray kept `d` from the fruit's middle, toward the middle, Helper on. */
  const landing = (d: number, stacked: boolean) => {
    // Seed 8: its first two fruit land on opposite sides (World 1's landing gap, order p1.19), so the tray's step to
    // the edge of the zone leaves the tower straight when the second lands.
    let s = orderStep(createOrder(orderLevel('w1-1')!, 8, true), { type: 'down', id: 1, x: 0 }, 0);
    const judged = stacked ? 2 : 1;
    while (s.outcomes.length < judged) {
      const f = lowest(s);
      if (f) s = orderStep(s, { type: 'move', id: 1, x: s.outcomes.length + 1 < judged ? f.x : f.x - Math.sign(f.x || 1) * d }, 0);
      s = orderStep(s, { type: 'tick' }, DT);
    }
    return s.outcomes[judged - 1];
  };
  it('catches on the empty tray within half of 0.22 H plus 0.02 H, and on the tower within 0.10 H', () => {
    expect(landing(0.13 - 1e-9, false)).toBe(1);
    expect(landing(0.13 + 1e-6, false)).toBe(0);
    expect(landing(0.1 - 1e-9, true)).toBe(1);
    expect(landing(0.1 + 1e-6, true)).toBe(0);
  });

  it('keeps the stars and the targets: the same points earn the same stars, Helper on or off', () => {
    for (const level of orderLevels) for (const score of [0, level.targets[0] - 1, level.targets[0], level.targets[1], 200]) {
      const on = { ...createOrder(level, 1, true), score, phase: 'end' as const }, off = { ...createOrder(level, 1, false), score, phase: 'end' as const };
      expect(orderResult(on)!.stars).toBe(orderResult(off)!.stars);
      expect(orderResult(on)!.stars).toBe(score >= level.targets[1] ? 3 : score >= level.targets[0] ? 2 : 1);
    }
  });
});

describe('World 1 with Helper drops exactly the same fruit, in the same order (design note section 1, test 2)', () => {
  const extensions: string[] = [];
  for (const { fall, seeds, levels, only } of FALLS) it(`at ${fall} H/s: the same list for the same catches and misses, and the round lasts as long as that takes`, () => {
    for (const level of levels) for (const [name, p] of Object.entries(patterns(level.orderLength)).filter(([n]) => !only || only.includes(n))) {
      let longest = 0;
      for (const seed of seeds) {
        const where = `${level.id} seed ${seed} at ${fall}: ${name}`;
        const off = once(level, seed, name, p, fall), on = play(level.id, seed, p.catches, { ...AIM, tune: { fall }, helper: true });
        expect(off.state.phase, where).toBe('end');
        expect(on.state.phase, where).toBe('end');
        // The same catches and misses, so the same list.
        expect(on.state.outcomes, where).toEqual(off.state.outcomes);
        expect(list(on), where).toEqual(list(off));
        // Judging order is drop order (test 4).
        expect(on.judged, where).toEqual(on.drops.map(d => d.n));
        expect(off.judged, where).toEqual(off.drops.map(d => d.n));
        // It ends no earlier than its twin, and no later than v ÷ 0.26 times its twin's end.
        const extra = seconds(on) - seconds(off);
        expect(extra, where).toBeGreaterThanOrEqual(0);
        expect(seconds(on), where).toBeLessThanOrEqual((seconds(off) * fall) / ISSUE.helperFall + DT);
        // At the tuned 0.32 H/s and the 0.33 limit, about 6–14 s longer, by level, when every fruit is caught; at every
        // speed, up to 20 s for the misses that end, and about 25 s when every fruit dropped again is missed.
        expect(extra, where).toBeLessThanOrEqual(p.ends ? 20 : 25);
        if (name === 'every fruit caught' && fall >= ISSUE.fall) { expect(extra, where).toBeGreaterThanOrEqual(6); expect(extra, where).toBeLessThanOrEqual(14); }
        expect(on.state.score, where).toBe(off.state.score);
        expect(orderResult(on.state)!.helped).toBe(true);
        longest = Math.max(longest, extra);
      }
      extensions.push(`${fall}\t${level.id}\t${name}\t${longest.toFixed(1)}`);
    }
  });
  it.runIf(process.env.LITTLE_ISLAND_ORDER_REPORT)('reports each level\'s Helper extension per miss pattern', () => {
    process.stdout.write(`${extensions.join('\n')}\n`);
  });
});

describe('Helper switched mid-round (design note section 1, test 3)', () => {
  const at = frames;
  const switched: Record<string, PlayOptions['switches']> = {
    'on at the start': [{ frame: 0, on: true }],
    'on in the middle': [{ frame: at(45), on: true }],
    'on near the end': [{ frame: at(85), on: true }],
    'on, then off in the middle': [{ frame: at(20), on: true }, { frame: at(50), on: false }],
    'on and off again and again': [{ frame: at(10), on: true }, { frame: at(30), on: false }, { frame: at(31), on: true }, { frame: at(70), on: false }],
  };
  it('drops the same list as with Helper off, judges in drop order, and counts as helped', () => {
    for (const level of EDGES) for (const [name, p] of Object.entries(patterns(level.orderLength)).filter(([n]) => FULL || [CAUGHT, PAIR, CHAIN].includes(n))) {
      const off = once(level, 1, name, p);
      // In CI: switched on mid-round, near the end, on then off, and on and off again and again; every schedule in the full sweeps.
      for (const [when, switches] of Object.entries(switched).filter(([w]) => FULL || !w.startsWith('on at'))) {
        const where = `${level.id}: ${name}, ${when}`, on = play(level.id, 1, p.catches, { ...AIM, switches });
        expect(on.state.outcomes, where).toEqual(off.state.outcomes);
        expect(list(on), where).toEqual(list(off));
        expect(on.judged, where).toEqual(on.drops.map(d => d.n));
        expect(seconds(on), where).toBeGreaterThanOrEqual(seconds(off));
        expect(orderResult(on.state)!.helped, where).toBe(true);
      }
    }
  });

  it('changes the next drop and the next catch, not the fruit in the air', () => {
    // W1-1, Helper off, the first fruit caught; then switched on while the second falls.
    let s = orderStep(createOrder(orderLevel('w1-1')!, 7, false), { type: 'down', id: 1, x: 0 }, 0);
    while (!(s.height === 1 && s.fruit.length === 1)) {
      const f = lowest(s);
      if (f) s = orderStep(s, { type: 'move', id: 1, x: f.x }, 0);
      s = orderStep(s, { type: 'tick' }, DT);
    }
    const falling = s.fruit[0];
    expect(falling.fall).toBe(ISSUE.fall);
    s = orderStep(s, { type: 'helper', on: true }, 0);
    // The fruit in the air keeps its fall; the catch it meets is Helper's, 0.10 H on the tower.
    // It lands on the tick a 0.32 H/s fall from its spawn reaches the catch line.
    let lands = falling.at;
    while (bottomAt(falling.from, falling.at, lands, ISSUE.fall) > catchLine(1)) lands++;
    let next: OrderFruit | undefined;
    while (s.outcomes.length < 2) {
      s = orderStep(s, { type: 'move', id: 1, x: falling.x - Math.sign(falling.x || 1) * 0.09 }, 0);
      s = orderStep(s, { type: 'tick' }, DT);
      const g = s.fruit.find(f => f.n === falling.n);
      if (g) expect(g.fall).toBe(ISSUE.fall);
      next ??= s.fruit.find(f => f.n > falling.n);
    }
    expect(s.outcomes[1]).toBe(1);
    expect(s.tick).toBe(lands);
    // The next drop falls at Helper's 0.26 H/s.
    while (!next) { s = orderStep(s, { type: 'tick' }, DT); next = s.fruit.find(f => f.n > falling.n); }
    expect(next.fall).toBe(ISSUE.helperFall);
    // Switched off again: a fruit already falling keeps 0.26 H/s, and the round stays helped.
    s = orderStep(s, { type: 'helper', on: false }, 0);
    s = orderStep(s, { type: 'tick' }, DT);
    expect(s.fruit.find(f => f.n === next!.n)!.fall).toBe(ISSUE.helperFall);
    expect(s).toMatchObject({ helper: false, helped: true });
    expect(validateOrder(JSON.parse(JSON.stringify(s)))).toBe(true);
  });

  it('a round with Helper never on is independent; a round with Helper on at any moment never is', () => {
    expect(orderResult(play('w1-2', 3, () => true, AIM).state)!.helped).toBe(false);
    expect(orderResult(play('w1-2', 3, () => true, { ...AIM, switches: [{ frame: frames(10), on: true }, { frame: frames(10) + 1, on: false }] }).state)!.helped).toBe(true);
  });
});

describe('the visibility floor on the engine', () => {
  /**
   * Every fruit's time in view, from its bottom entering the top of the playfield, as the eased camera stands, to its
   * bottom reaching the catch line, counting every catch that raises the line during its fall. One tick at a time.
   */
  function inView(level: string, seed: number, helper: boolean, fall: number, ease: number) {
    let s: OrderState = orderStep(createOrder(orderLevel(level as 'w1-1')!, seed, helper, { fall, easeTicks: Math.round(ease * TPS) }), { type: 'down', id: 1, x: 0 }, 0);
    const entered = new Map<number, number>(), times: number[] = [];
    while (s.phase === 'play') {
      const f = lowest(s);
      if (f) s = orderStep(s, { type: 'move', id: 1, x: f.x }, 0);
      const before = s.outcomes.length;
      s = orderStep(s, { type: 'tick' }, DT);
      const top = cameraBottom(s.camera, s.height, s.tick, s.tune.easeTicks) + 1;
      for (const g of s.fruit) if (!entered.has(g.n) && bottomAt(g.from, g.at, s.tick, g.fall) <= top) entered.set(g.n, s.tick);
      for (let n = before; n < s.outcomes.length; n++) times.push((s.tick - entered.get(n)!) / TPS);
    }
    expect(s.height).toBeGreaterThan(20);
    expect(catchLine(s.height)).toBeGreaterThan(1);
    return Math.min(...times);
  }

  it('with Helper on, a fruit is in view at least 1.9 s at 0.26 H/s, at the 0.5 s ease and the 0.6 s limit', () => {
    for (const level of orderLevels) for (const ease of [ISSUE.ease, ISSUE.feelEase]) {
      expect(inView(level.id, 1, true, ISSUE.fall, ease) + DT, `${level.id} ease ${ease}`).toBeGreaterThanOrEqual(ISSUE.helperFloor);
    }
  });

  it('with Helper off, at least 1.5 s at every fall speed up to the 0.33 H/s limit and every ease up to 0.6 s', () => {
    // The 0.33 H/s limit is the fastest fall, so the shortest time in view; the tuned 0.32 H/s runs in the full sweeps.
    for (const level of orderLevels) for (const fall of FULL ? [ISSUE.fall, ISSUE.feelFall] : [ISSUE.feelFall]) for (const ease of [ISSUE.ease, ISSUE.feelEase]) {
      expect(inView(level.id, 1, false, fall, ease) + DT, `${level.id} at ${fall} ease ${ease}`).toBeGreaterThanOrEqual(ISSUE.floor);
    }
  });

  it('refuses a round tuned past the Feel limits', () => {
    expect(() => createOrder(orderLevel('w1-1')!, 1, false, { fall: 0.331 })).toThrow();
    expect(() => createOrder(orderLevel('w1-1')!, 1, false, { easeTicks: Math.round(0.6 * TPS) + 1 })).toThrow();
    expect(() => createOrder(orderLevel('w1-1')!, 1, false, { fall: ISSUE.helperFall })).toThrow();
    const s = createOrder(orderLevel('w1-1')!, 1, false, { fall: ISSUE.feelFall, easeTicks: Math.round(ISSUE.feelEase * TPS) });
    expect(validateOrder(s)).toBe(true);
    expect(validateOrder({ ...s, tune: { ...s.tune, fall: 0.34 } })).toBe(false);
  });
});
