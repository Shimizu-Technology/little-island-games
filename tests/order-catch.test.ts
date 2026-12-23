/**
 * order p1.02 (issue #498), design note order p1.01 section 5: the catch, judged by crossing. A fruit is judged once,
 * at the moment its bottom crosses the catch line, found between two engine ticks. The zone test uses the fruit's, the
 * tray's and the top fruit's sideways positions at that moment.
 */
import { describe, expect, it } from 'vitest';
import { catchLine } from '../src/arcade/games/tall-order/order/camera';
import { crossing, crossingsInTick, judge } from '../src/arcade/games/tall-order/order/catch';
import { createOrder, orderStep, validateOrder, type OrderState } from '../src/arcade/games/tall-order/order/engine';
import { orderLevel } from '../src/arcade/games/tall-order/order/levels';
import { bottomAt } from '../src/arcade/games/tall-order/order/plan';
import { FALL_SPEED } from '../src/arcade/games/tall-order/order/tuning';
import { CUTS, lowest, play, settled } from './helpers/order-driver';

/** The issue's numbers, written out: the tray 0.18 H wide, its zone 0.02 H more each side, the tower's 0.08 H, a 3 H/s glide. */
const DT = 1 / 240, TRAY = 0.18, EMPTY_ZONE = 0.18 / 2 + 0.02, TOWER_ZONE = 0.08, GLIDE_STEP = 3 / 240, STEP = 0.05;

const tick = (s: OrderState) => orderStep(s, { type: 'tick' }, DT);
const move = (s: OrderState, x: number) => orderStep(s, { type: 'move', id: 1, x }, 0);
/** A round of W1-1 stepped tick by tick with the tray under each fruit, up to the tick before drop `n` is judged. */
function beforeLanding(seed: number, n: number) {
  let s = orderStep(createOrder(orderLevel('w1-1')!, seed, false), { type: 'down', id: 1, x: 0 }, 0);
  for (;;) {
    const f = s.fruit.find(item => item.n === n);
    if (f && bottomAt(f.from, f.at, s.tick + 1, FALL_SPEED) <= catchLine(s.height)) return { s, f };
    const next = lowest(s);
    if (next) s = move(s, next.x);
    s = tick(s);
  }
}

describe('the catch, judged by crossing', () => {
  it('1. cuts: a round with every catch at a zone\'s edge ends the same under one tick, 1/60, 1/120, 1/6000 and a mix', () => {
    // The tray 0.001 H inside the zone's edge: half the tray width plus 0.02 H on the empty tray, 0.08 H on the tower.
    const edge = (f: { x: number }, s: OrderState) => -Math.sign(f.x || 1) * ((s.height ? TOWER_ZONE : EMPTY_ZONE) - 0.001);
    const runs = Object.entries(CUTS).map(([name, cuts]) => [name, settled(play('w1-1', 21, edge, { cuts }).state)] as const);
    for (const [name, state] of runs) expect(state, name).toEqual(runs[0][1]);
    expect(runs[0][1].missed).toBe(0);
    expect(runs[0][1].height).toBeGreaterThan(30);
    // Planted fault: a step that runs one tick whatever its length (judging once per caller step) fails here.
  });

  it('2. motion inside the tick: a tray gliding at 3 H/s is judged where it stands at the crossing moment', () => {
    // Drop 1 lands on the tower (line 0.05 H) mid-tick: 1 − 0.32 k / 240 = 0.05 at k = 712.5.
    const { s, f } = beforeLanding(3, 1);
    const line = catchLine(s.height), at = crossing(bottomAt(f.from, f.at, s.tick, FALL_SPEED), bottomAt(f.from, f.at, s.tick + 1, FALL_SPEED), line)!;
    expect(s.tower).toHaveLength(1);
    expect(at).toBeGreaterThan(0.2);
    expect(at).toBeLessThan(0.8);
    const dir = f.x >= 0 ? 1 : -1;
    /** The tray gliding toward the fruit so that, at the crossing moment, the fruit's middle is `gap` from the tray's. */
    const glide = (gap: number): OrderState => {
      const x0 = f.x - dir * gap - dir * GLIDE_STEP * at;
      const set = { ...s, tray: { x: x0, finger: { id: 1, x: dir * 0.5 }, glide: true } };
      expect(validateOrder(set)).toBe(true);
      return tick(set);
    };
    expect(glide(TOWER_ZONE - 0.0005).outcomes[1]).toBe(1);
    expect(glide(TOWER_ZONE + 0.0005).outcomes[1]).toBe(0);
    // Planted fault: judging with the tick-end positions catches the second one, since the tray glides 0.0125 H a tick.
    expect(judge(f.x, 0, 0, f.x - dir * (TOWER_ZONE + 0.0005) - dir * GLIDE_STEP * at + dir * GLIDE_STEP, f.x - dir * (TOWER_ZONE + 0.0005) - dir * GLIDE_STEP * at + dir * GLIDE_STEP, 1, 1, TRAY)).toBe(true);
  });

  it('3. a crossing on a tick boundary (b1 = L) is judged in that tick, once', () => {
    // The first fruit falls 1 H onto the empty tray: 1 − 0.32 × 750 / 240 is exactly 0, the line.
    const { s, f } = beforeLanding(5, 0);
    expect(bottomAt(f.from, f.at, s.tick + 1, FALL_SPEED)).toBe(0);
    expect(s.outcomes).toEqual([]);
    const after = tick(s);
    expect(after.outcomes).toEqual([1]);
    expect(after.tower).toHaveLength(1);
    expect(tick(tick(after)).outcomes).toEqual([1]);
    expect(crossing(0.01, 0, 0)).toBe(1);
    // Planted fault: with `<` in place of `≤`, crossing(0.01, 0, 0) is null and the fruit is never judged.
  });

  it('judges several crossings in one tick in order of their moments, a catch raising the line from that moment on', () => {
    const order: number[] = [];
    const end = crossingsInTick([{ n: 0, b0: 0.12, b1: 0.04 }, { n: 1, b0: 0.06, b1: 0.02 }, { n: 2, b0: 0.2, b1: 0.14 }], 0.05, STEP, n => { order.push(n); return true; });
    // Fruit 1 crosses at 0.25 and raises the line to 0.10; fruit 0 is then judged at once, raising it to 0.15; fruit 2 then crosses it at 0.83.
    expect(order).toEqual([1, 0, 2]);
    expect(end).toBeCloseTo(0.2, 12);
  });
});
