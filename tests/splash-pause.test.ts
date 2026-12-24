/**
 * splash p1.10 (issue #478): pausing changes nothing (spec-fruit-splash: "Pausing", "Fairness"; design note §4, level
 * seeds, "pause"). A round is played by a scripted hand, one stroke per toss: a straight 0.8 H/s stroke through both
 * fruit of a pair (the cluster-reach witness), and a quick sweep through a single fruit at its highest point, sampled
 * at 60 Hz. The same round is then paused, waited on, tapped and counted back in at every lift and every 0.5 s, stepped
 * in uneven random cuts, and must end deep-equal to the round never paused, fed the same engine-time script.
 *
 * A pause inside a stroke lifts its finger (the engine's own pause lifts every finger) and the stroke touches down
 * again when play goes on, which is what a paused child's finger does; the never-paused script lifts and touches down
 * again at that same tick. The resuming tap is the reader's tap here: a finger's tap is stale and cuts nothing
 * (tests/splash-run.test.ts), but it takes a swipe id, which would make the two states differ in ids alone.
 *
 * Normal CI proves one served seed of every level for each Helper mode (off, on, and switched mid-round); every served
 * seed runs in full only under LITTLE_ISLAND_SLOW_QA=1.
 */
import { describe, expect, it } from 'vitest';
import { objectAt, type SplashObject } from '../src/arcade/games/fruit-splash/splash/arc';
import { LEAD_TICKS, reachWitness, strokeAt } from '../src/arcade/games/fruit-splash/splash/checks';
import { createSplash, splashReduce, splashResult, splashStep, type SplashInput, type SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevels, type SplashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { fixed, nextRandom, play, randomCuts, runTo, TICK, type Cue, type Cutter } from './fixtures/splash';

/** Every 0.5 s, and the 60 Hz the hand samples at. */
const HALF_SECOND = 0.5 * TICKS_PER_SECOND, SAMPLE = 4;
type Stroke = { id: number; points: { tick: number; x: number; y: number }[] };
type Helper = 'off' | 'on' | 'switched';
const switches = (h: Helper): Cue[] => (h === 'switched' ? [{ tick: 7000, input: { type: 'helper', on: true } }, { tick: 11000, input: { type: 'helper', on: false } }] : []);

/** The fruit a round tosses with no swipes, Helper as scheduled: a fruit's arc never depends on the swipes. */
function tossed(level: SplashLevel, seed: number, helper: Helper) {
  const seen = new Map<number, SplashObject>();
  const end = play(createSplash(level, seed, helper === 'on'), switches(helper), fixed(0.1), Infinity, s => { for (const o of s.objects) if (!seen.has(o.id)) seen.set(o.id, o); });
  return { objects: [...seen.values()], end: end.tick };
}

/** One stroke per toss: a pair's reach witness, or a sweep through a single fruit's highest point. */
function strokes(objects: readonly SplashObject[]): Stroke[] {
  const out: Stroke[] = [];
  const tosses = [...new Set(objects.map(o => o.toss))];
  for (const t of tosses) {
    const fruit = objects.filter(o => o.toss === t), id = 100 + t;
    if (fruit.length > 1) {
      const w = reachWitness(fruit);
      expect(w, `toss ${t}`).not.toBeNull();
      const start = w!.t0 - LEAD_TICKS, end = Math.max(...w!.cuts) + 2, points = [];
      for (let k = start; k < end; k += SAMPLE) points.push({ tick: k, ...strokeAt(w!, k) });
      points.push({ tick: end, ...strokeAt(w!, end) });
      out.push({ id, points });
    } else {
      const o = fruit[0], top = o.launch + Math.round((o.vy / o.pull) * TICKS_PER_SECOND), at = (k: number) => objectAt(o, k);
      out.push({ id, points: [-8, -4, 0, 4, 8].map((d, i) => ({ tick: top + d, x: at(top + d).x + [-0.3, -0.15, 0.05, 0.3, 0.35][i], y: at(top + d).y })) });
    }
  }
  return out;
}

/**
 * The never-paused script, its strokes lifted and touched down again at each moment in `at`, in the order both runs
 * take it: by tick; on a tick, the strokes' own samples first, then the lifts and new touchdowns of the split (the
 * paused run holds the round between the two).
 */
function script(all: readonly Stroke[], at: readonly number[]): Cue[] {
  const cues: (Cue & { split: boolean })[] = [];
  let fresh = 10_000;
  for (const s of all) {
    let id = s.id, k = 0;
    const first = s.points[0], last = s.points[s.points.length - 1];
    const own = (tick: number, input: SplashInput) => cues.push({ tick, input, split: false });
    own(first.tick, { type: 'down', id, x: first.x, y: first.y });
    const moments = at.filter(m => m >= first.tick && m < last.tick);
    for (const p of s.points.slice(1)) {
      // Split at every moment the stroke is down through: lift, and touch down again where the finger is.
      while (k < moments.length && moments[k] < p.tick) {
        const m = moments[k++], here = [...s.points].reverse().find(q => q.tick <= m)!;
        cues.push({ tick: m, input: { type: 'up', id }, split: true });
        id = fresh++;
        cues.push({ tick: m, input: { type: 'down', id, x: here.x, y: here.y }, split: true });
      }
      own(p.tick, { type: 'move', id, x: p.x, y: p.y });
    }
    own(last.tick, { type: 'up', id });
  }
  return cues.map((c, i) => ({ c, i })).sort((a, b) => a.c.tick - b.c.tick || Number(a.c.split) - Number(b.c.split) || a.i - b.i).map(({ c }) => ({ tick: c.tick, input: c.input, split: c.split }));
}

/** Plays the ordered `cues` in uneven cuts, holding the round (pause, wait, tap, count) at each moment in `pauses`. */
function playPaused(s: SplashState, cues: readonly (Cue & { split?: boolean })[], pauses: readonly number[], cut: Cutter, seed: number): { end: SplashState; held: number } {
  let rng = seed, held = 0;
  const due = [...new Set(pauses)].sort((a, b) => a - b);
  const hold = () => {
    for (const input of [{ type: 'pause' }, { type: 'resume' }, { type: 'tap' }] as SplashInput[]) s = splashReduce(s, input);
    if (s.hold !== 'count') return;
    held++;
    while (s.hold === 'count') {
      let u: number;
      [rng, u] = nextRandom(rng);
      s = splashStep(s, TICK, Math.max(1, Math.round(u * s.count)) / TICKS_PER_SECOND);
    }
  };
  // Each moment holds after its tick's own samples and before its split.
  const events = [
    ...cues.map((c, i) => ({ tick: c.tick, rank: c.split ? 2 : 0, i, run: () => { s = splashReduce(s, c.input); } })),
    ...due.map((tick, i) => ({ tick, rank: 1, i, run: hold })),
  ].sort((a, b) => a.tick - b.tick || a.rank - b.rank || a.i - b.i);
  for (const e of events) {
    s = runTo(s, e.tick, cut);
    e.run();
  }
  return { end: runTo(s, 2 ** 30, cut), held };
}

function prove(level: SplashLevel, seed: number, helper: Helper) {
  const { objects, end } = tossed(level, seed, helper), hand = strokes(objects);
  const lifts = hand.map(s => s.points[s.points.length - 1].tick);
  const halves = Array.from({ length: Math.floor(end / HALF_SECOND) }, (_, i) => (i + 1) * HALF_SECOND);
  const moments = [...new Set([...lifts, ...halves])].sort((a, b) => a - b);
  const all = [...script(hand, moments), ...switches(helper)].sort((a, b) => a.tick - b.tick);
  const never = play(createSplash(level, seed, helper === 'on'), all, fixed(1 / 60));
  const paused = playPaused(createSplash(level, seed, helper === 'on'), all, moments, randomCuts(seed ^ 0x5eed), seed);
  // Moments once the round is over (its last fruit sliced early, say) hold nothing.
  return { never, paused: paused.end, held: paused.held, moments: moments.filter(m => m < never.tick).length, lifts: lifts.length };
}

const everySeed = splashLevels.flatMap(l => l.seeds.map(seed => ({ level: l, seed })));
/** One served seed of every level, a different one for each Helper mode `k`: the default suite's sample. */
const perLevel = (k: number) => splashLevels.map((level, i) => ({ level, seed: level.seeds[(i + 3 * k) % level.seeds.length] }));
const SLOW_QA = process.env.LITTLE_ISLAND_SLOW_QA === '1';

function proveAll(rounds: readonly { level: SplashLevel; seed: number }[], helper: Helper) {
  let bigSplashes = 0;
  for (const { level, seed } of rounds) {
    const r = prove(level, seed, helper);
    bigSplashes += r.never.bigSplashes;
    expect(r.never.phase).toBe('done');
    expect(r.paused, `${level.id} seed ${seed}`).toEqual(r.never);
    expect(splashResult(r.paused)).toEqual(splashResult(r.never));
    // Not vacuous: the hand slices, every lift and half second held the round, and the count ran each time.
    expect(r.never.sliced).toBeGreaterThan(r.never.missed);
    expect(r.held).toBe(r.moments);
    expect(r.moments).toBeGreaterThan(r.lifts + 100);
  }
  // Some strokes take both fruit of a pair between two moments, so big splashes are paid on both sides too.
  expect(bigSplashes).toBeGreaterThan(0);
}

describe('pausing changes nothing', () => {
  (['off', 'on', 'switched'] as const).forEach((helper, k) => {
    it(`a round paused and resumed at every lift and every 0.5 s, in uneven cuts, ends deep-equal to one never paused (a served seed of every level, Helper ${helper})`, () => {
      proveAll(perLevel(k), helper);
    }, 120000);
    it.runIf(SLOW_QA)(`the same over every served seed, Helper ${helper} (slow QA)`, () => {
      proveAll(everySeed, helper);
    }, 600000);
  });

  it('fails when a resumed round lets the count run on as play (the proof is not blind)', () => {
    const level = splashLevels[7], seed = level.seeds[0];
    const { objects } = tossed(level, seed, 'off'), hand = strokes(objects);
    const cues = script(hand, []);
    const never = play(createSplash(level, seed, false), cues, fixed(1 / 60));
    // A pause that let the count's time run on as play reaches a different round.
    let s = runTo(createSplash(level, seed, false), 3000, fixed(1 / 60));
    s = splashReduce(splashReduce(splashReduce(s, { type: 'pause' }), { type: 'resume' }), { type: 'tap' });
    s = splashStep(s, TICK, 2);
    const skipped = play(s, cues.filter(c => c.tick > s.tick), fixed(1 / 60));
    expect(skipped).not.toEqual(never);
  });
});
