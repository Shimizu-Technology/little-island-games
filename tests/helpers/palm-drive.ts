/**
 * Palm Patrol's planning bot, played on the real rules, and its inputs handed to a round the way a board hands
 * them (PP1.14). `botRound` plays a served seed and keeps every input with the tick it was given on; `driveTicks`
 * feeds a round input by input, moving time in short frames that end exactly on each input's tick, so a round
 * driven this way plays exactly the bot's round.
 */
import { botPlay, STEADY_PACE, type BotInput, type BotOptions } from '../../src/arcade/games/palm-patrol/patrol/bot';
import { createPatrolIn, patrolIn, type PatrolInput, type PatrolState } from '../../src/arcade/games/palm-patrol/patrol/engine';
import { courseFor, type PatrolLevel } from '../../src/arcade/games/palm-patrol/patrol/levels';
import { RAIL_MAX, RAIL_MIN, TICKS_PER_SECOND } from '../../src/arcade/games/palm-patrol/patrol/tuning';
import type { PatrolView } from '../../src/arcade/games/palm-patrol/patrol/view';
import { patrolServedSeed } from '../../src/arcade/games/palm-patrol/play/seeds';

export type BotRound = { seed: number; inputs: readonly BotInput[]; state: PatrolState; states: PatrolState[] };

/** The bot plays the seed a board serves for `entropy`, at the steady pace unless told otherwise. */
export function botRound(level: PatrolLevel | 'endless', entropy: number, helper: boolean, opts: BotOptions & { keepStates?: boolean } = {}): BotRound {
  const seed = patrolServedSeed(level, entropy), course = courseFor(level, seed);
  const states: PatrolState[] = [];
  const { keepStates, ...rest } = opts;
  const run = botPlay(patrolIn(course), course, createPatrolIn(course, level, seed, helper), {
    pace: STEADY_PACE,
    ...rest,
    onState: (s, prev) => { if (keepStates) states.push(s); rest.onState?.(s, prev); },
  });
  return { seed, inputs: run.inputs, state: run.state, states };
}

/** How a round takes time and input: a board's frame, and its touch, Pause, Helper and Finish paths. */
export type Driver = {
  tick: () => number;
  done: () => boolean;
  /** What changes as time moves, beats included (whose time is not a play tick); the tick when absent. */
  stamp?: () => unknown;
  /** Moves time `ticks` ticks on, as one drawn frame. */
  frame: (ticks: number) => void | Promise<void>;
  input: (input: PatrolInput) => void | Promise<void>;
};

/**
 * Feeds `inputs` at their ticks, in frames of at most `chunk` ticks that always end on the next input's tick,
 * then plays on until the round ends or `until` holds. The input on tick T reaches the round before tick T is
 * played, as the bot gave it.
 */
export async function driveTicks(d: Driver, inputs: readonly BotInput[], o: { chunk?: number; until?: () => boolean; maxTicks?: number } = {}) {
  const chunk = o.chunk ?? 5, max = o.maxTicks ?? TICKS_PER_SECOND * 60 * 20;
  const from = d.tick();
  let i = 0;
  while (!d.done() && !(o.until?.() ?? false) && d.tick() - from < max) {
    while (i < inputs.length && inputs[i][0] <= d.tick()) await d.input(inputs[i++][1]);
    const next = i < inputs.length ? inputs[i][0] : Infinity;
    const stamp = d.stamp ?? d.tick, was = stamp();
    await d.frame(Math.max(1, Math.min(chunk, next - d.tick())));
    // A round that stopped moving (paused, or waiting for a tap) would loop forever.
    if (stamp() === was && !d.done()) break;
  }
}

/** Seconds for `ticks` ticks. */
export const secondsOf = (ticks: number) => ticks / TICKS_PER_SECOND;

/** What a child at the keyboard holds down on one frame. */
export type HeldKeys = { left: boolean; right: boolean; toss: boolean };

/**
 * A child playing by keyboard alone: it watches the grove each frame, picks a beetle (a diver first, else the
 * nearest low one), leads it by the time a net takes to climb to it, slides there with the arrows and holds the
 * toss key while lined up. It reads only what the board draws.
 */
export class KeyboardChild {
  private last = new Map<number, { x: number; tick: number }>();
  constructor(private readonly opts: { huskSpeed: number; huskFrom: number; lineUp: number } = { huskSpeed: 560, huskFrom: 495, lineUp: 10 }) {}
  keys(v: PatrolView, tick: number): HeldKeys {
    const at = v.islander.x;
    const live = v.beetles.filter(b => b.mode !== 'net' && b.netted === null);
    const seen = new Map<number, { x: number; tick: number }>();
    for (const b of live) seen.set(b.id, { x: b.x, tick });
    const speed = (id: number, x: number) => {
      const was = this.last.get(id);
      return was && tick > was.tick ? (x - was.x) / (tick - was.tick) : 0;
    };
    this.last = seen;
    if (!live.length || (v.stage !== 'entry' && v.stage !== 'fight') || v.phase !== 'play') return { left: false, right: false, toss: false };
    const divers = live.filter(b => b.mode === 'dive' || b.telegraph !== null);
    const pool = divers.length ? divers : live;
    let best = pool[0], cost = Infinity;
    for (const b of pool) {
      const c = divers.length ? -b.y : Math.abs(b.x - at) - 0.6 * b.y;
      if (c < cost) { cost = c; best = b; }
    }
    const ticks = Math.max(0, (this.opts.huskFrom - best.y) / this.opts.huskSpeed) * TICKS_PER_SECOND;
    const aim = Math.max(RAIL_MIN, Math.min(RAIL_MAX, best.x + speed(best.id, best.x) * ticks));
    const gap = aim - at;
    return { left: gap < -2, right: gap > 2, toss: Math.abs(gap) <= this.opts.lineUp };
  }
}
