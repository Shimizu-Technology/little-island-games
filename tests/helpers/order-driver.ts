/**
 * An outcome-forcing driver for Tall Order's engine (design note order p1.01, section 1): one finger that puts the
 * tray under the lowest falling fruit, or far from it, as `catches` says for that fruit. Inputs land on 1/60 s frame
 * boundaries, and each frame's time is cut into steps as `cuts` says, so the same round can be played under any cut.
 *
 * It can also play a round with its own tuning inside the Feel limits (`tune`), switch Helper at given frames
 * (`switches`), and pause at given frames (`pauses`): Pause, then the tap, the whole 3, 2, 1 count in the same cuts, and
 * a new finger down where the tray stands, after which the same drags go on. A pause can instead step the count in its
 * own steps (`count`): part of it, then Pause again mid-count, then the whole count again in those steps.
 */
import { clampTray, createOrder, orderStep, validateOrder, type OrderFruit, type OrderInput, type OrderState, type OrderTune } from '../../src/arcade/games/tall-order/order/engine';
import { orderLevel, orderLevels } from '../../src/arcade/games/tall-order/order/levels';
import type { PlanDrop } from '../../src/arcade/games/tall-order/order/plan';
import { bottomAt } from '../../src/arcade/games/tall-order/order/plan';
import { COUNT_SECONDS } from '../../src/arcade/games/tall-order/order/tuning';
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

export type Run = { state: OrderState; drops: PlanDrop[]; judged: number[]; states: OrderState[]; paused: number };

/** The lowest fruit still falling, the next one to land. */
export const lowest = (s: OrderState) => [...s.fruit].sort((a, b) => bottomAt(a.from, a.at, s.tick, a.fall) - bottomAt(b.from, b.at, s.tick, b.fall))[0];

export type PlayOptions = {
  cuts?: readonly number[];
  seconds?: number;
  keep?: number;
  helper?: boolean;
  tune?: Partial<OrderTune>;
  /** Helper switched on or off at the start of these frames. */
  switches?: readonly { frame: number; on: boolean }[];
  /** Paused at the start of these frames, after `after` of that frame's steps, the count stepped in `count` if given. */
  pauses?: readonly { frame: number; after?: number; count?: readonly number[] }[];
};

export function play(level: LevelId, seed: number, catches: (fruit: OrderFruit, s: OrderState) => boolean | number = () => true, opts: PlayOptions = {}): Run {
  const cuts = opts.cuts ?? [FRAME];
  let s = createOrder(orderLevel(level) ?? orderLevels[0], seed, opts.helper ?? false, opts.tune);
  const drops: PlanDrop[] = [], judged: number[] = [], states: OrderState[] = [];
  const send = (input: OrderInput) => { s = orderStep(s, input, 0); };
  let finger = 1, paused = 0;
  send({ type: 'down', id: finger, x: 0 });
  const frames = Math.round((opts.seconds ?? 200) * 60);
  /** Pause, then the tap (a touch that never steers). */
  const hold = () => {
    send({ type: 'pause' });
    send({ type: 'resume' });
    send({ type: 'down', id: ++finger, x: s.tray.x + 0.05 });
    send({ type: 'up', id: finger });
  };
  /** Pause, the tap, the whole count, then a new finger where the tray stands. */
  const pause = (count?: readonly number[]) => {
    const tick = s.tick, carry = s.carry;
    paused++;
    hold();
    if (count) {
      for (const dt of count) s = orderStep(s, { type: 'tick' }, dt);
      if (s.hold !== 'count') throw new Error('the count ended before the second pause');
      hold();
      for (let i = 0; s.hold === 'count'; i++) {
        if (i > 1e5) throw new Error('the count never ended');
        s = orderStep(s, { type: 'tick' }, count[i % count.length]);
      }
    } else for (let i = 0; i < Math.round(COUNT_SECONDS * 60); i++) for (const dt of cuts) s = orderStep(s, { type: 'tick' }, dt);
    if (s.tick !== tick || s.carry !== carry || s.hold !== 'none') throw new Error('the count moved the round');
    send({ type: 'down', id: ++finger, x: s.tray.x });
  };
  for (let frame = 0; frame < frames && s.phase === 'play'; frame++) {
    for (const sw of opts.switches ?? []) if (sw.frame === frame) send({ type: 'helper', on: sw.on });
    const here = opts.pauses?.find(p => p.frame === frame), cut = here ? Math.min(here.after ?? 0, cuts.length - 1) : -1;
    if (cut === 0) pause(here?.count);
    const next = lowest(s);
    if (next) {
      const aim = catches(next, s);
      send({ type: 'move', id: finger, x: typeof aim === 'number' ? clampTray(next.x + aim) : aim ? under(next, s) : away(next, s) });
    }
    for (let c = 0; c < cuts.length; c++) {
      if (c > 0 && c === cut) pause(here?.count);
      const dt = cuts[c], before = s.outcomes.length, seen = s.drops;
      s = orderStep(s, { type: 'tick' }, dt);
      for (let n = before; n < s.outcomes.length; n++) judged.push(n);
      for (const f of s.fruit) if (f.n >= seen) drops.push({ n: f.n, tick: f.at, order: f.order, kind: f.kind, x: f.x });
      if (s.phase !== 'play') break;
    }
    if (opts.keep && frame % opts.keep === 0) states.push(s);
  }
  if (!validateOrder(s)) throw new Error('the round reached a state validate refuses');
  return { state: s, drops, judged, states, paused };
}

/** The same state with its carried remainder rounded away, for comparing rounds cut differently. */
export const settled = (s: OrderState) => ({ ...s, carry: Math.round(s.carry * 1e6) / 1e6 });
