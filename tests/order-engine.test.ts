/**
 * order p1.02 (issue #498): Tall Order's pure engine. The arcade's usual seam; results that don't depend on how time
 * is cut; dragging with reach, glide and 1:1 following inside the tray's range; one steering finger; a constant
 * fall; the calm start; both catch zones; orders, ribbons and points; the 90 s round; and validation.
 */
import { describe, expect, it } from 'vitest';
import { catchLine, spawnBottom } from '../src/arcade/games/tall-order/order/camera';
import { createOrder, orderEngine, orderReduce, orderResult, orderStep, validateOrder, type OrderInput, type OrderState } from '../src/arcade/games/tall-order/order/engine';
import { orderLevel, orderLevels } from '../src/arcade/games/tall-order/order/levels';
import { bottomAt } from '../src/arcade/games/tall-order/order/plan';
import { DT, FALL_SPEED, FIRST_DROP_TICKS, FRUIT_SIZE, GLIDE_SPEED, ROUND_TICKS, STEP_HEIGHT, TRAY_WIDTH } from '../src/arcade/games/tall-order/order/tuning';
import { CUTS, lowest, play, settled } from './helpers/order-driver';

const W1_1 = orderLevel('w1-1')!;
const fresh = () => createOrder(W1_1, 7, false);
const send = (s: OrderState, ...inputs: OrderInput[]) => inputs.reduce((state, input) => orderStep(state, input, 0), s);
const ticks = (s: OrderState, n: number) => { for (let i = 0; i < n; i++) s = orderStep(s, { type: 'tick' }, DT); return s; };
/** Steps tick by tick until the first fruit is judged, with the tray kept where `place` puts it before each tick. */
function firstLanding(place: (s: OrderState) => number) {
  let s = send(fresh(), { type: 'down', id: 1, x: 0 });
  while (s.outcomes.length === 0) {
    const f = lowest(s);
    if (f) s = send(s, { type: 'move', id: 1, x: place(s) });
    s = ticks(s, 1);
  }
  return s;
}

describe('the seam', () => {
  it('has create, step, reduce, result and validate, and a new round validates', () => {
    expect(Object.keys(orderEngine).sort()).toEqual(['create', 'reduce', 'result', 'step', 'validate']);
    const s = orderEngine.create(W1_1, 3, false);
    expect(orderEngine.validate(s)).toBe(true);
    expect(orderEngine.validate(JSON.parse(JSON.stringify(s)))).toBe(true);
    expect(orderEngine.result(s)).toBeNull();
    expect(orderLevels.map(l => l.id)).toEqual(['w1-1', 'w1-2', 'w1-3', 'w1-4', 'w1-5', 'w1-6', 'w1-7', 'w1-8']);
  });

  it('ends the same however time is cut into steps', () => {
    const runs = Object.entries(CUTS).map(([name, cuts]) => [name, settled(play('w1-3', 11, f => f.n % 4 !== 2, { cuts }).state)] as const);
    for (const [name, state] of runs) expect(state, name).toEqual(runs[0][1]);
    expect(runs[0][1].phase).toBe('end');
    // Planted fault, step-splitting: a step that runs ceil(dt × 240) ticks and drops the remainder ends differently.
    const naive = (s: OrderState, dt: number) => { let out = s; for (let i = 0; i < Math.ceil(dt * 240 - 1e-9); i++) out = orderStep(out, { type: 'tick' }, DT); return out; };
    let a = fresh(), b = fresh();
    for (let i = 0; i < 600; i++) { a = orderStep(a, { type: 'tick' }, 1 / 97); b = naive(b, 1 / 97); }
    expect(b.tick).not.toBe(a.tick);
  });

  it('refuses states a round never reaches, and accepts every state a round passes through', () => {
    const { states } = play('w1-2', 5, f => f.n % 3 !== 1, { keep: 30 });
    expect(states.length).toBeGreaterThan(100);
    for (const s of states) expect(validateOrder(JSON.parse(JSON.stringify(s)))).toBe(true);
    const mid = states[Math.floor(states.length / 2)];
    const bad: unknown[] = [
      { ...mid, score: mid.score + 1 },
      { ...mid, tray: { ...mid.tray, x: 0.2 } },
      { ...mid, tower: [...mid.tower, 'mango'] },
      { ...mid, outcomes: [...mid.outcomes, 1] },
      { ...mid, phase: 'finished' },
      { ...mid, helper: true, helped: false },
      { ...mid, level: 'w2-1' },
      { ...mid, fruit: mid.fruit.map(f => ({ ...f, kind: 'coconut' })) },
      { ...mid, fruit: mid.fruit.map(f => ({ ...f, x: 0.13 })) },
      { ...mid, extra: 1 },
      { ...mid, plan: { ...mid.plan, drops: mid.plan.drops + 2 } },
    ];
    expect(mid.fruit.length).toBeGreaterThan(0);
    for (const v of bad) expect(validateOrder(v)).toBe(false);
  });
});

describe('dragging', () => {
  it('a finger that touches down within 0.10 H of the tray, sideways, takes it at once and follows 1:1', () => {
    let s = send(fresh(), { type: 'down', id: 1, x: 0.1 });
    expect(s.tray).toEqual({ x: 0.1, finger: { id: 1, x: 0.1 }, glide: false });
    s = send(s, { type: 'move', id: 1, x: -0.034 });
    expect(s.tray.x).toBe(-0.034);
    // Planted fault, drag reach: a reach of 0.09 H makes this touch glide instead.
  });

  it('farther away, the tray glides to the finger at 3 H/s, then follows it 1:1, stopping at the edge of its range', () => {
    let s = send(fresh(), { type: 'down', id: 1, x: 0.11 });
    expect(s.tray.x).toBe(0);
    expect(s.tray.glide).toBe(true);
    s = ticks(s, 4);
    // Planted fault, glide: a glide at any other speed, or a jump, fails here.
    expect(s.tray.x).toBeCloseTo(4 * GLIDE_SPEED * DT, 12);
    s = ticks(s, 6);
    expect(s.tray).toEqual({ x: 0.11, finger: { id: 1, x: 0.11 }, glide: false });
    s = send(s, { type: 'move', id: 1, x: 0.5 });
    expect(s.tray.x).toBe(0.12);
    s = send(s, { type: 'up', id: 1 }, { type: 'down', id: 2, x: -0.4 });
    s = ticks(s, 40);
    expect(s.tray.x).toBe(-0.12);
    expect(s.tray.glide).toBe(false);
  });

  it('the first finger down steers, and other fingers do nothing until it lifts', () => {
    let s = send(fresh(), { type: 'down', id: 1, x: 0.05 }, { type: 'down', id: 2, x: -0.05 }, { type: 'move', id: 2, x: -0.1 });
    expect(s.tray).toEqual({ x: 0.05, finger: { id: 1, x: 0.05 }, glide: false });
    s = send(s, { type: 'up', id: 2 });
    expect(s.tray.finger?.id).toBe(1);
    s = send(s, { type: 'up', id: 1 }, { type: 'move', id: 2, x: -0.1 });
    expect(s.tray.x).toBe(0.05);
    s = send(s, { type: 'down', id: 2, x: -0.02 });
    expect(s.tray).toEqual({ x: -0.02, finger: { id: 2, x: -0.02 }, glide: false });
    // A touch the system takes away lets the tray go where it is.
    expect(send(s, { type: 'cancel' }).tray).toEqual({ x: -0.02, finger: null, glide: false });
  });

  it('keeps the tray within 0.12 H of the middle, and lands every fruit within 0.12 H of it', () => {
    for (const level of orderLevels) for (const seed of [1, 2, 3]) {
      let worst = 0;
      const { drops } = play(level.id, seed, (_f, s) => { worst = Math.max(worst, Math.abs(s.tray.x)); return s.tick % 2 ? 0.9 : -0.9; }, { seconds: 30 });
      expect(worst, level.id).toBeLessThanOrEqual(0.12);
      expect(Math.max(...drops.map(d => Math.abs(d.x))), level.id).toBeLessThanOrEqual(0.12);
    }
  });
});

describe('falling', () => {
  it('fruit fall straight down at a constant 0.32 H/s; fruit are 0.11 H across and the tray 0.18 H wide', () => {
    expect([FALL_SPEED, FRUIT_SIZE, TRAY_WIDTH]).toEqual([0.32, 0.11, 0.18]);
    let s = ticks(fresh(), FIRST_DROP_TICKS);
    const f = s.fruit[0];
    expect(f.from).toBe(spawnBottom(0));
    for (const k of [1, 60, 240, 400]) {
      s = ticks(s, k);
      const g = s.fruit.find(item => item.n === f.n)!;
      expect(g.x).toBe(f.x);
      expect(bottomAt(g.from, g.at, s.tick, FALL_SPEED)).toBeCloseTo(f.from - FALL_SPEED * (s.tick - f.at) * DT, 12);
    }
  });

  it('a calm start: the first card shows at once, and the first fruit drops 1.5 s after it', () => {
    const s = fresh();
    expect(s.card).toMatchObject({ index: 0, got: 0 });
    expect(ticks(s, FIRST_DROP_TICKS - 1).fruit).toEqual([]);
    expect(ticks(s, FIRST_DROP_TICKS).fruit).toHaveLength(1);
    expect(FIRST_DROP_TICKS * DT).toBe(1.5);
  });
});

describe('catching, judged once when the fruit\'s bottom crosses the catch line', () => {
  /** The tray this far from the fruit's middle, on whichever side keeps it in range. */
  const off = (d: number) => (s: OrderState) => { const f = lowest(s); return f.x - Math.sign(f.x || 1) * d; };
  it('on the empty tray, counts within half the tray width plus 0.02 H of the tray\'s middle', () => {
    expect(firstLanding(off(0.11 - 1e-9)).outcomes).toEqual([1]);
    expect(firstLanding(off(0.11 + 1e-6)).outcomes).toEqual([0]);
  });

  it('on the tower, counts within 0.08 H of the top fruit\'s middle, and each catch raises the line 0.05 H', () => {
    const second = (d: number) => {
      let s = firstLanding(s0 => lowest(s0).x);
      expect(s.tower).toHaveLength(1);
      expect(catchLine(s.tower.length)).toBe(STEP_HEIGHT);
      while (s.outcomes.length < 2) { const f = lowest(s); if (f) s = send(s, { type: 'move', id: 1, x: f.x - Math.sign(f.x || 1) * d }); s = ticks(s, 1); }
      return s.outcomes[1];
    };
    expect(second(0.08 - 1e-9)).toBe(1);
    expect(second(0.08 + 1e-6)).toBe(0);
  });

  it('a missed fruit drops in the sand at no cost, and the round goes on', () => {
    const s = firstLanding(off(0.3));
    expect(s).toMatchObject({ score: 0, missed: 1, tower: [], phase: 'play' });
    expect(s.sand).toHaveLength(1);
  });
});

describe('orders', () => {
  it('each needed catch ticks the card; a finished order gets its ribbon there, the next card shows at once, and its bonus is its length', () => {
    const level = orderLevel('w1-5')!;
    let s = send(createOrder(level, 9, false), { type: 'down', id: 1, x: 0 }), first = s.card;
    while (s.orders === 0) {
      const f = lowest(s);
      if (f) s = send(s, { type: 'move', id: 1, x: f.x });
      const before = s;
      s = ticks(s, 1);
      if (s.tower.length > before.tower.length && s.orders === 0) expect(s.card.got).toBe(before.card.got + 1);
      if (s.orders) {
        expect(s.ribbons).toEqual([level.orderLength]);
        expect(s.card).toMatchObject({ index: 1, got: 0 });
        expect(s.card.kind).not.toBe(first.kind);
        expect(s.score).toBe(level.orderLength + level.orderLength);
      }
      first = s.orders ? first : s.card;
    }
  });
});

describe('the round', () => {
  it('drops fruit for 90 s, then ends with the celebration and at least 1 star, every fruit caught or none', () => {
    for (const all of [true, false]) {
      const { state, drops } = play('w1-1', 4, () => all);
      expect(Math.max(...drops.map(d => d.tick))).toBeLessThanOrEqual(ROUND_TICKS);
      expect(Math.max(...drops.map(d => d.tick))).toBeGreaterThan(ROUND_TICKS - 4 * 240);
      expect(state.phase).toBe('end');
      expect(state.fruit).toEqual([]);
      const result = orderResult(state)!;
      expect(result).toMatchObject({ cleared: true, outcome: 'cleared' });
      expect(result.stars).toBeGreaterThanOrEqual(1);
      if (!all) expect(result).toMatchObject({ stars: 1, score: 0 });
    }
  });

  it('Free Play has no clock and ends when finished, keeping its score with no level stars', () => {
    let s = createOrder('endless', 3, false);
    s = ticks(s, ROUND_TICKS + 2000);
    expect(s.phase).toBe('play');
    s = orderReduce(s, { type: 'finish' });
    expect(orderResult(s)).toMatchObject({ cleared: false, outcome: 'stopped', stars: 0 });
    expect(orderReduce(fresh(), { type: 'finish' }).phase).toBe('play');
  });

  it('a Helper switch marks the round helped, even switched off again', () => {
    const s = send(fresh(), { type: 'helper', on: true }, { type: 'helper', on: false });
    expect(s).toMatchObject({ helper: false, helped: true });
  });

  it('provisional star targets sit at about half and seven tenths of the lowest all-caught score', () => {
    for (const level of orderLevels) {
      const best = Math.min(...[1, 2, 3].map(seed => play(level.id, seed).state.score));
      const [second, third] = level.targets;
      expect(second / best, level.id).toBeGreaterThan(0.4);
      expect(second / best, level.id).toBeLessThan(0.6);
      expect(third / best, level.id).toBeGreaterThan(0.6);
      expect(third / best, level.id).toBeLessThanOrEqual(0.75);
      expect(level.goals).toEqual(['Finish the round', `Reach ${second} points`, `Reach ${third} points`]);
    }
  });
});
