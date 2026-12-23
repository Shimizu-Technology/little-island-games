/**
 * An outcome-forcing driver for Tall Order's engine (design note order p1.01, section 1): one finger that puts the
 * tray under the lowest falling fruit, or far from it, as `catches` says for that fruit. Inputs land on 1/60 s frame
 * boundaries, and each frame's time is cut into steps as `cuts` says, so the same round can be played under any cut.
 */
import { clampTray, createOrder, orderStep, validateOrder, type OrderFruit, type OrderInput, type OrderState } from '../../src/arcade/games/tall-order/order/engine';
import { orderLevel, orderLevels } from '../../src/arcade/games/tall-order/order/levels';
import type { PlanDrop } from '../../src/arcade/games/tall-order/order/plan';
import { bottomAt } from '../../src/arcade/games/tall-order/order/plan';
import { FALL_SPEED } from '../../src/arcade/games/tall-order/order/tuning';
import type { LevelId } from '../../src/arcade/types';

export const FRAME = 1 / 60;
/** Each frame's time as steps: whole ticks, a frame, half frames, 1/6000 s, and an irregular mix. */
export const CUTS: Record<string, readonly number[]> = {
  tick: [1 / 240, 1 / 240, 1 / 240, 1 / 240],
  frame: [FRAME],
  half: [1 / 120, 1 / 120],
  tiny: Array.from({ length: 100 }, () => 1 / 6000),
  mixed: [0.0031, 1 / 97, FRAME - 0.0031 - 1 / 97],
};

/** Where the tray goes for a fruit: under its middle, or `offset` from it toward the middle when given. */
export type Aim = (fruit: OrderFruit, s: OrderState) => number;
export const under: Aim = f => f.x;
/** Far from the fruit: the end of the tray's range away from it. */
export const away: Aim = f => (f.x > 0 ? -0.12 : 0.12);

export type Run = { state: OrderState; drops: PlanDrop[]; judged: number[]; states: OrderState[] };

/** The lowest fruit still falling, the next one to land. */
export const lowest = (s: OrderState) => [...s.fruit].sort((a, b) => bottomAt(a.from, a.at, s.tick, FALL_SPEED) - bottomAt(b.from, b.at, s.tick, FALL_SPEED))[0];

export function play(level: LevelId, seed: number, catches: (fruit: OrderFruit, s: OrderState) => boolean | number = () => true, opts: { cuts?: readonly number[]; seconds?: number; keep?: number; helper?: boolean } = {}): Run {
  const cuts = opts.cuts ?? [FRAME];
  let s = createOrder(orderLevel(level) ?? orderLevels[0], seed, opts.helper ?? false);
  const drops: PlanDrop[] = [], judged: number[] = [], states: OrderState[] = [];
  const send = (input: OrderInput) => { s = orderStep(s, input, 0); };
  send({ type: 'down', id: 1, x: 0 });
  const frames = Math.round((opts.seconds ?? 200) * 60);
  for (let frame = 0; frame < frames && s.phase === 'play'; frame++) {
    const next = lowest(s);
    if (next) {
      const aim = catches(next, s);
      send({ type: 'move', id: 1, x: typeof aim === 'number' ? clampTray(next.x + aim) : aim ? under(next, s) : away(next, s) });
    }
    for (const dt of cuts) {
      const before = s.outcomes.length, seen = s.drops;
      s = orderStep(s, { type: 'tick' }, dt);
      for (let n = before; n < s.outcomes.length; n++) judged.push(n);
      for (const f of s.fruit) if (f.n >= seen) drops.push({ n: f.n, tick: f.at, order: f.order, kind: f.kind, x: f.x });
    }
    if (opts.keep && frame % opts.keep === 0) states.push(s);
  }
  if (!validateOrder(s)) throw new Error('the round reached a state validate refuses');
  return { state: s, drops, judged, states };
}

/** The same state with its carried remainder rounded away, for comparing rounds cut differently. */
export const settled = (s: OrderState) => ({ ...s, carry: Math.round(s.carry * 1e6) / 1e6 });
