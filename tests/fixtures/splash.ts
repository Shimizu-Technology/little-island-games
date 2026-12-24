/**
 * Fruit Splash test helpers: drive the pure engine the way a player does, with inputs at engine ticks and time cut
 * into steps of any size. Nothing in the app imports this file.
 */
import { landTick, launchSpeed, type SplashObject } from '../../src/arcade/games/fruit-splash/splash/arc';
import { createSplash, splashReduce, splashStep, validSplash, type SplashInput, type SplashState } from '../../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel } from '../../src/arcade/games/fruit-splash/splash/levels';
import { PULL, TICKS_PER_SECOND } from '../../src/arcade/games/fruit-splash/splash/tuning';
import { nextRandom } from '../../src/arcade/types';

export const TICK: SplashInput = { type: 'tick' };
export type Cue = { readonly tick: number; readonly input: SplashInput };
/** How long the next step is, in seconds, given what is left before the next cue. */
export type Cutter = (left: number) => number;

export const fixed = (dt: number): Cutter => left => Math.min(dt, left);
/** Steps of random length up to 50 ms, from a seed. */
export function randomCuts(seed: number): Cutter {
  let rng = seed;
  return left => {
    let u: number;
    [rng, u] = nextRandom(rng);
    return Math.min(left, 0.0005 + u * 0.05);
  };
}

/**
 * Runs `s` up to engine tick `tick` in steps the cutter chooses, never past it. `seen` sees every state on the way. A
 * held round (paused or waiting for the tap) takes no time, so it stops there.
 */
export function runTo(s: SplashState, tick: number, cut: Cutter, seen?: (s: SplashState) => void): SplashState {
  let guard = 0;
  while (s.tick < tick && s.phase === 'play' && s.hold !== 'paused' && s.hold !== 'tap') {
    const left = (tick - s.tick) / TICKS_PER_SECOND - s.carry;
    s = splashStep(s, TICK, cut(left));
    seen?.(s);
    if (++guard > 1e6) throw new Error('runTo never reached its tick');
  }
  return s;
}

/** Plays a whole script: each cue at its tick, then on to `end` (or the round's end). */
export function play(s: SplashState, cues: readonly Cue[], cut: Cutter, end = Infinity, seen?: (s: SplashState) => void): SplashState {
  for (const cue of [...cues].sort((a, b) => a.tick - b.tick)) {
    s = runTo(s, cue.tick, cut, seen);
    s = splashReduce(s, cue.input);
    seen?.(s);
  }
  return runTo(s, end === Infinity ? 2 ** 30 : end, cut, seen);
}

/** A W1-1 round. */
export const round = (seed = 7, helper = false) => createSplash(splashLevel('w1-1'), seed, helper);

/**
 * A fruit whose centre is at (x, y) on the state's current tick, rising, in a plain arc with no sideways drift, as a
 * toss would make it. Tests use it to put several fruit in the air at once. Its toss count is the test's own, so the
 * state is one only the test reaches: validation tests never use it.
 */
export function withFruit(s: SplashState, places: readonly { x: number; y: number }[], r = 0.11): SplashState {
  const objects: SplashObject[] = places.map((p, i) => {
    const vy = launchSpeed(0.78, PULL);
    // Rising through y: t = (vy - sqrt(vy² - 2 g y)) / g, rounded to a whole tick.
    const t = Math.max(1, Math.round(((vy - Math.sqrt(vy * vy - 2 * PULL * p.y)) / PULL) * TICKS_PER_SECOND));
    const launch = s.tick - t;
    return { id: s.nextId + i, kind: 'fruit', look: i % 4, toss: Math.max(0, s.tossed - 1), launch, land: landTick(launch, vy, PULL), x0: p.x, vx: 0, vy, pull: PULL, r };
  });
  return { ...s, objects: [...s.objects, ...objects], nextId: s.nextId + places.length };
}

export const down = (id: number, x: number, y: number): SplashInput => ({ type: 'down', id, x, y });
export const move = (id: number, x: number, y: number): SplashInput => ({ type: 'move', id, x, y });
export const up = (id: number): SplashInput => ({ type: 'up', id });
export const valid = validSplash;

/**
 * A script that swipes straight across every `every`-th fruit of a round near its highest point, never a puffer fish, from the tosses a
 * round with no input makes (a fruit's arc never depends on the swipes). The finger touches down to the fruit's left,
 * crosses it in two 60 Hz samples, and lifts.
 */
export function sweepScript(start: SplashState, every = 1, from = 0, until = 90 * TICKS_PER_SECOND): Cue[] {
  const tosses: SplashObject[] = [];
  let s = start;
  const seenIds = new Set<number>();
  while (s.phase === 'play' && s.tick < until) {
    s = splashStep(s, TICK, 1 / 60);
    for (const o of s.objects) if (!seenIds.has(o.id)) { seenIds.add(o.id); tosses.push(o); }
  }
  const cues: Cue[] = [];
  // Puffer fish are left alone, as a child leaves them.
  tosses.filter(o => o.kind !== 'puffer').filter((o, i) => i >= from && (i - from) % every === 0).forEach((o, i) => {
    const apex = o.launch + Math.round((o.vy / o.pull) * TICKS_PER_SECOND);
    const at = (tick: number) => {
      const t = (tick - o.launch) / TICKS_PER_SECOND;
      return { x: o.x0 + o.vx * t, y: o.vy * t - (o.pull * t * t) / 2 };
    };
    const id = 100 + i, a = at(apex - 4), b = at(apex), c = at(apex + 4);
    cues.push({ tick: apex - 8, input: down(id, a.x - 0.3, a.y) }, { tick: apex - 4, input: move(id, a.x - 0.15, a.y) },
      { tick: apex, input: move(id, b.x + 0.05, b.y) }, { tick: apex + 4, input: move(id, c.x + 0.3, c.y) }, { tick: apex + 8, input: up(id) });
  });
  return cues;
}

/** Every launched fruit of a round with no input, as it left the water. */
export function tossesOf(start: SplashState, until = 90 * TICKS_PER_SECOND): SplashObject[] {
  const out: SplashObject[] = [];
  const ids = new Set<number>();
  let s = start;
  while (s.phase === 'play' && s.tick < until) {
    s = splashStep(s, TICK, 1 / TICKS_PER_SECOND);
    for (const o of s.objects) if (!ids.has(o.id)) { ids.add(o.id); out.push(o); }
  }
  return out;
}
export { splashLevel, createSplash, nextRandom };
