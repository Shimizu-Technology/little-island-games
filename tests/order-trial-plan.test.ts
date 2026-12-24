/**
 * order p1.15 (issue #511), design note order p1.01 section 1: CI re-proves World 1's one plan for both modes on a
 * fixed sample, at the trial gate. The sample is W1-1, W1-4 and W1-8 (the shortest orders, the middle and the last
 * level), seed 1, and every miss pattern of the spec's Fairness section and order p1.06:
 * 1. Helper off: the round drops exactly the plan's fruit, on the plan's ticks.
 * 2. Helper on, at 0.32 and 0.33 H/s with 0.5 and 0.6 s eases: the same drops, in the same order, as its Helper-off
 *    twin. It ends no earlier than the twin and no later than v ÷ 0.26 times the twin's end, and a pattern that ends
 *    ends at most 20 s later.
 * 3. Helper switched at the start, the middle and near the end: still the same list.
 * 4. Fruit are judged in drop order in every run.
 * The full sets stay in tests/order-w1-plan.test.ts and tests/order-helper.test.ts; this sample is fixed so the gate's
 * proof doesn't move when those grow. It reads no switch, so it runs the same with Tall Order on or off.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { OrderFruit } from '../src/arcade/games/tall-order/order/engine';
import { orderLevel, type OrderLevel } from '../src/arcade/games/tall-order/order/levels';
import { planWorld1 } from '../src/arcade/games/tall-order/order/plan';
import { HELPER_FALL_SPEED } from '../src/arcade/games/tall-order/order/tuning';
import { play, type PlayOptions } from './helpers/order-driver';

/** The design note's numbers. */
const NOTE = { tps: 240, window: 90, helperFall: 0.26, falls: [0.32, 0.33], eases: [0.5, 0.6], longer: 20, seed: 1, levels: ['w1-1', 'w1-4', 'w1-8'] } as const;
/** The tray is aimed, and the round stepped, 15 times a second (the engine still ticks 240 times a second). */
const AIM: PlayOptions = { cuts: [1 / 15] };
const SAMPLE = NOTE.levels.map(id => orderLevel(id)!);

type Pattern = { ends: boolean; catches: (f: OrderFruit) => boolean };
/** Every miss pattern: none, single misses, two in a row (an order's last included), and an order that never finishes. */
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
const list = (r: ReturnType<typeof play>) => r.drops.map(d => ({ n: d.n, order: d.order, kind: d.kind, x: d.x }));
const seconds = (r: ReturnType<typeof play>) => r.state.tick / NOTE.tps;

describe('design note section 1, re-proved on a fixed sample', () => {
  it('samples W1-1, W1-4 and W1-8 on seed 1, with eight miss patterns each', () => {
    expect(SAMPLE.map(l => l.id)).toEqual([...NOTE.levels]);
    for (const level of SAMPLE) expect(Object.keys(patterns(level.orderLength))).toHaveLength(8);
    expect(HELPER_FALL_SPEED).toBe(NOTE.helperFall);
  });

  for (const level of SAMPLE) it(`${level.id}: Helper off drops the plan's fruit on its ticks, Helper on and switched drop the same list, and fruit are judged in drop order`, () => {
    const rules = { paceTicks: level.paceTicks, orderLength: level.orderLength, windowTicks: NOTE.window * NOTE.tps };
    for (const [name, p] of Object.entries(patterns(level.orderLength))) {
      // 1. Helper off, as tuned: the plan exactly.
      const off = play(level.id, NOTE.seed, p.catches);
      expect(off.state.phase, name).toBe('end');
      const planned = planWorld1(rules, NOTE.seed, off.state.outcomes);
      expect(off.drops, `${level.id} ${name}`).toEqual(planned.drops);
      expect(off.judged, name).toEqual(off.drops.map(d => d.n));
      // 2. Helper on at each fall speed and ease the Feel limits allow, against its Helper-off twin.
      for (const fall of NOTE.falls) for (const ease of NOTE.eases) {
        const tune = { fall, easeTicks: Math.round(ease * NOTE.tps) };
        const twin = play(level.id, NOTE.seed, p.catches, { ...AIM, tune });
        const on = play(level.id, NOTE.seed, p.catches, { ...AIM, tune, helper: true });
        const where = `${level.id} ${name} at ${fall} H/s, ${ease} s ease`;
        expect(on.state.phase, where).toBe('end');
        expect(list(on), where).toEqual(list(twin));
        expect(on.judged, where).toEqual(on.drops.map(d => d.n));
        expect(seconds(on), where).toBeGreaterThanOrEqual(seconds(twin));
        expect(seconds(on), where).toBeLessThanOrEqual(seconds(twin) * (fall / NOTE.helperFall) + 1e-9);
        if (p.ends) expect(seconds(on) - seconds(twin), where).toBeLessThanOrEqual(NOTE.longer);
      }
      // 3. Helper switched on at the start, in the middle, and on near the end: still the plan's list.
      const twin = play(level.id, NOTE.seed, p.catches, AIM), end = Math.round(seconds(twin) * 15);
      for (const switches of [[{ frame: 0, on: true }], [{ frame: Math.round(end / 2), on: true }, { frame: Math.round(end / 2) + 150, on: false }], [{ frame: end - 30, on: true }]]) {
        const run = play(level.id, NOTE.seed, p.catches, { ...AIM, switches });
        const where = `${level.id} ${name}, Helper switched at frame ${switches[0].frame}`;
        expect(list(run), where).toEqual(list(twin));
        expect(run.judged, where).toEqual(run.drops.map(d => d.n));
      }
    }
  });
});

describe('the switch as this build ships it', () => {
  it('is untouched by this file: the real module matches types.ts\'s source', async () => {
    const real = await vi.importActual<typeof import('../src/arcade/types')>('../src/arcade/types');
    const listed = JSON.parse(/export const arcadeOffIds = (\[[^\]]*\])/.exec(readFileSync('src/arcade/types.ts', 'utf8'))![1]) as string[];
    expect([...real.arcadeOffIds]).toEqual(listed);
    expect(real.playableArcade('tall-order')).toBe(!listed.includes('tall-order'));
  });
});
