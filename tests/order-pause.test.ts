/**
 * order p1.05 (issue #501): pausing and the keyboard, on the engine. Pausing (the Pause sheet, a turned iPad or leaving
 * the app) freezes the round exactly where it is, held in memory only. Coming back, nothing moves until a tap, which
 * starts a 3, 2, 1 count of 1.5 s; then the round carries on exactly, and the tray answers only a touch that starts after
 * the count. A round paused and resumed at any moment ends exactly like one never paused. On the web the arrow keys
 * (and A and D) move the tray at 1 H/s.
 */
import { describe, expect, it } from 'vitest';
import { createOrder, orderStep, validateOrder, type OrderInput, type OrderState } from '../src/arcade/games/tall-order/order/engine';
import { orderLevel } from '../src/arcade/games/tall-order/order/levels';
import * as tuning from '../src/arcade/games/tall-order/order/tuning';
import { CUTS, FRAME, play, settled, type PlayOptions } from './helpers/order-driver';

const ISSUE = { count: 1.5, key: 1, range: 0.12 };
const TPS = 240, DT = 1 / TPS;
const send = (s: OrderState, ...inputs: OrderInput[]) => inputs.reduce((state, input) => orderStep(state, input, 0), s);
const ticks = (s: OrderState, n: number) => { for (let i = 0; i < n; i++) s = orderStep(s, { type: 'tick' }, DT); return s; };
/** A W1-3 round some seconds in, a finger steering and a fruit falling. */
function midRound(seconds = 6) {
  let s = send(createOrder(orderLevel('w1-3')!, 4, false), { type: 'down', id: 1, x: 0 });
  for (let i = 0; i < seconds * 60; i++) s = orderStep(send(s, { type: 'move', id: 1, x: s.fruit[0]?.x ?? 0 }), { type: 'tick' }, FRAME);
  expect(s.fruit.length).toBeGreaterThan(0);
  return s;
}
/** The round's own state, without who steers with which finger. */
const round = (s: OrderState) => ({ ...settled(s), tray: { ...s.tray, finger: s.tray.finger && { ...s.tray.finger, id: 0 } } });

describe('freezing', () => {
  it('a paused round takes no time and changes nothing, however long it is held', () => {
    const s = send(midRound(), { type: 'pause' });
    expect(s.hold).toBe('paused');
    expect(s.tray.finger).toBeNull();
    for (const dt of [DT, FRAME, 1, 60]) expect(orderStep(s, { type: 'tick' }, dt)).toBe(s);
    // Waiting for the tap, the same.
    const waiting = send(s, { type: 'resume' });
    expect(waiting.hold).toBe('tap');
    expect(orderStep(waiting, { type: 'tick' }, 5)).toBe(waiting);
    // A drag while held never steers.
    expect(send(s, { type: 'down', id: 2, x: 0.1 }).tray.x).toBe(s.tray.x);
    expect(validateOrder(JSON.parse(JSON.stringify(s)))).toBe(true);
    expect(validateOrder(JSON.parse(JSON.stringify(waiting)))).toBe(true);
  });

  it('resuming waits for a tap: only then the 3, 2, 1 count of 1.5 s runs, the round standing still, and the round carries on', () => {
    expect(tuning.COUNT_SECONDS).toBe(ISSUE.count);
    const before = midRound();
    const waiting = send(before, { type: 'pause' }, { type: 'resume' });
    expect(waiting.hold).toBe('tap');
    expect(orderStep(waiting, { type: 'tick' }, ISSUE.count)).toBe(waiting);
    let s = send(waiting, { type: 'down', id: 2, x: 0.05 });
    expect(s).toMatchObject({ hold: 'count', count: ISSUE.count * TPS });
    // The tap never steers.
    expect(s.tray).toEqual({ x: before.tray.x, finger: null, glide: false });
    s = ticks(s, ISSUE.count * TPS - 1);
    expect(s.hold).toBe('count');
    expect(validateOrder(JSON.parse(JSON.stringify(s)))).toBe(true);
    // Nothing moved during the count.
    expect(round({ ...s, hold: 'none', count: 0 })).toEqual(round({ ...before, tray: { ...before.tray, finger: null } }));
    s = ticks(s, 1);
    expect(s).toMatchObject({ hold: 'none', count: 0, tick: before.tick });
    s = ticks(s, 1);
    expect(s.tick).toBe(before.tick + 1);
    // A tap from the keyboard or a screen reader starts the count the same way; nothing else does.
    const held = send(before, { type: 'pause' }, { type: 'resume' });
    expect(send(held, { type: 'tap' }).hold).toBe('count');
    expect(send(before, { type: 'pause' }, { type: 'tap' }).hold).toBe('paused');
    // Planted fault, count: a 1.2 s count, or one that runs before the tap, fails here.
  });

  it('the tray answers only a touch that starts after the count: never the tap, a touch during the count, or a finger kept down', () => {
    let s = send(midRound(), { type: 'pause' }, { type: 'resume' }, { type: 'down', id: 2, x: 0 });
    const x = s.tray.x;
    s = send(s, { type: 'down', id: 3, x: 0.1 }, { type: 'move', id: 2, x: -0.1 });
    s = ticks(s, ISSUE.count * TPS);
    expect(s.hold).toBe('none');
    s = send(s, { type: 'move', id: 2, x: -0.1 }, { type: 'move', id: 3, x: 0.1 }, { type: 'move', id: 1, x: 0.1 }, { type: 'up', id: 2 });
    expect(s.tray).toEqual({ x, finger: null, glide: false });
    // A step toward the middle, so the tray's range never clips it (World 1's fruit land near its edges, order p1.19).
    const to = x - Math.sign(x || 1) * 0.02;
    s = send(s, { type: 'down', id: 4, x: to });
    expect(s.tray).toEqual({ x: to, finger: { id: 4, x: to }, glide: false });
    // Planted fault, stale finger: a touch during the count that steers fails here.
  });

  it('a round paused and resumed at any moment ends exactly like one never paused, Helper off or on, under any cut', () => {
    const misses = (f: { n: number }) => f.n % 4 !== 2;
    const pauses: Record<string, PlayOptions['pauses']> = {
      'at the first card': [{ frame: 0 }],
      'as the first fruit drops': [{ frame: 90 }],
      'mid-fall, mid-frame and many times': [{ frame: 200, after: 1 }, { frame: 1201, after: 2 }, { frame: 2399 }, { frame: 3000, after: 1 }, { frame: 4444, after: 2 }],
      'in the last seconds': [{ frame: 5300 }, { frame: 5390, after: 1 }],
      'again mid-count, the count in odd steps': [{ frame: 700, after: 1, count: [0.01, 0.005] }, { frame: 2000, after: 2, count: [0.0037, 1 / 97, 0.02] }, { frame: 4000, count: [0.003] }],
    };
    for (const cutName of ['frame', 'mixed', 'tick'] as const) for (const helper of [false, true]) {
      const cuts = CUTS[cutName], never = play('w1-3', 11, misses, { cuts, helper, keep: 30 });
      expect(never.state.phase).toBe('end');
      for (const [when, at] of Object.entries(pauses)) {
        const paused = play('w1-3', 11, misses, { cuts, helper, pauses: at, keep: 30 });
        expect(round(paused.state), `${cutName}, Helper ${helper}: paused ${when}`).toEqual(round(never.state));
        // Not only the end: every half second of the round, the same state, the carried part of a tick included.
        expect(paused.states.length, when).toBe(never.states.length);
        paused.states.forEach((p, i) => expect(round(p), `${cutName}, Helper ${helper}: paused ${when}, frame ${i * 30}`).toEqual(round(never.states[i])));
        expect(paused.drops, when).toEqual(never.drops);
        expect(paused.paused, when).toBe(at!.length);
      }
    }
    // Planted fault, carry: a pause that throws away the carried part of a tick ends differently under the mixed cut.
    // Planted fault, shared carry: a count that steps on the round's carry fails here.
  });

  it('the count keeps its own carry: paused again mid-count after an odd step, the round carries on as if never paused', () => {
    // A round with part of a tick carried (a 0.005 s step leaves 0.2 of one).
    const before = orderStep(midRound(), { type: 'tick' }, 0.005);
    expect(before.carry).toBeGreaterThan(1e-4);
    let s = send(before, { type: 'pause' }, { type: 'resume' }, { type: 'tap' });
    s = orderStep(s, { type: 'tick' }, 0.01);
    expect(s).toMatchObject({ hold: 'count', count: ISSUE.count * TPS - 2, carry: before.carry, tick: before.tick });
    expect(validateOrder(JSON.parse(JSON.stringify(s)))).toBe(true);
    s = send(s, { type: 'pause' }, { type: 'resume' }, { type: 'tap' });
    expect(s).toMatchObject({ count: ISSUE.count * TPS, countCarry: 0 });
    for (let i = 0; s.hold === 'count'; i++) s = orderStep(s, { type: 'tick' }, i % 2 ? 0.007 : 0.0031);
    expect(s).toMatchObject({ hold: 'none', countCarry: 0, carry: before.carry, tick: before.tick });
    // The next odd step lands on the same tick as the round never paused.
    const never = orderStep(send(before, { type: 'cancel' }), { type: 'tick' }, 0.003);
    expect(orderStep(s, { type: 'tick' }, 0.003).tick).toBe(never.tick);
    expect(round(orderStep(s, { type: 'tick' }, 0.003))).toEqual(round(never));
  });
});

describe('the keyboard', () => {
  it('the arrow keys (and A and D) move the tray at 1 H/s, stopping at the edge of its range, while no finger steers', () => {
    expect(tuning.KEY_SPEED).toBe(ISSUE.key);
    let s = send(createOrder(orderLevel('w1-1')!, 1, false), { type: 'keys', dir: 1 });
    s = ticks(s, 24);
    expect(s.tray.x).toBeCloseTo((ISSUE.key * 24) / TPS, 12);
    s = ticks(send(s, { type: 'keys', dir: 0 }), 24);
    expect(s.tray.x).toBeCloseTo(0.1, 12);
    s = ticks(send(s, { type: 'keys', dir: 1 }), 240);
    expect(s.tray.x).toBe(ISSUE.range);
    s = ticks(send(s, { type: 'keys', dir: -1 }), 48);
    expect(s.tray.x).toBeCloseTo(ISSUE.range - 0.2, 12);
    // A finger down takes the tray from the keys; once it lifts, the held key moves it again.
    s = ticks(send(s, { type: 'down', id: 1, x: 0 }), 24);
    expect(s.tray.x).toBe(0);
    s = ticks(send(s, { type: 'up', id: 1 }), 24);
    expect(s.tray.x).toBeCloseTo(-0.1, 12);
    expect(validateOrder(JSON.parse(JSON.stringify(s)))).toBe(true);
    // Planted fault, key speed: keys at 1.2 H/s fail here.
  });

  it('Pause lets go of the keys, and a key held through the count waits for its next press', () => {
    let s = send(createOrder(orderLevel('w1-1')!, 1, false), { type: 'keys', dir: 1 });
    s = ticks(s, 12);
    s = send(s, { type: 'pause' }, { type: 'keys', dir: 1 }, { type: 'resume' }, { type: 'tap' }, { type: 'keys', dir: -1 });
    expect(s.key).toBe(0);
    const x = s.tray.x;
    s = ticks(s, ISSUE.count * TPS + 24);
    expect(s.tray.x).toBe(x);
    s = ticks(send(s, { type: 'keys', dir: -1 }), 24);
    expect(s.tray.x).toBeCloseTo(x - 0.1, 12);
  });

  it('validation refuses a held round with a finger or a key, and a count with no time left', () => {
    const s = send(midRound(), { type: 'pause' }, { type: 'resume' }, { type: 'tap' });
    expect(validateOrder(s)).toBe(true);
    const bad: unknown[] = [
      { ...s, tray: { ...s.tray, finger: { id: 1, x: 0 } } },
      { ...s, key: 1 },
      { ...s, count: 0 },
      { ...s, count: ISSUE.count * TPS + 1 },
      { ...s, hold: 'none' },
      { ...s, hold: 'waiting' },
      { ...s, fruit: s.fruit.map(f => ({ ...f, fall: 0.3 })) },
      // Helper's fall on a round Helper never helped.
      { ...s, fruit: s.fruit.map(f => ({ ...f, fall: tuning.HELPER_FALL_SPEED })) },
      // The count's carry: past a tick, below zero, or kept outside the count.
      { ...s, countCarry: 1 / TPS },
      { ...s, countCarry: -0.001 },
      { ...send(s, { type: 'pause' }), countCarry: 0.001 },
    ];
    // Helper's fall is fine once Helper was on.
    expect(validateOrder({ ...s, helped: true, fruit: s.fruit.map(f => ({ ...f, fall: tuning.HELPER_FALL_SPEED })) })).toBe(true);
    bad.forEach((v, i) => expect(validateOrder(v), `bad state ${i}`).toBe(false));
  });
});
