/**
 * splash p1.12 (issue #480): Free Play with the sleepy puffer fish (spec-fruit-splash: "Free Play", "The sleepy puffer
 * fish", "Points and stars"; design note §4, "Free Play"). The issue's numbers are written here as literals, never read
 * from the game's constants:
 *
 * - the ramp: W1-1's pace (1 object every 2.6 s) to W4-8's (1.7 every 1.8 s) in six even 20 s steps, in both the time
 *   between tosses and the objects per toss, reached at 120 s and kept;
 * - fruit and puffer fish only: no coconuts, wind or starfruit;
 * - puffer fish from 20 s, at least one in every 30 s with Helper off, none with Helper on, 0.16 H across, at most one a
 *   toss, never alone, no more than one in ten objects in each fixed minute from the start, and 0.08 H clear of every
 *   cut circle for their whole arcs;
 * - a sliced puffer fish costs 3 points, never below 0, and neither breaks a big-splash chain nor counts in it;
 * - every stretch and every join between two that can follow each other proved like a level seed, Helper off, on and
 *   switched mid-stretch, and the one-in-ten share proved over every run of three stretches;
 * - the bot plays every stretch after every stretch that can come before it, Helper off and on, slicing no puffer fish
 *   and at least seven tenths of the stretch's fruit.
 *
 * Normal CI runs every structural check in full, checks the bounds and strokes of every stored run, replays both stored
 * runs of every pair through the real engine, and re-proves one stretch of every step with all its joins.
 * LITTLE_ISLAND_SLOW_QA=1 re-proves every pair with Helper off and on.
 */
import { describe, expect, it } from 'vitest';
import { landTick, launchSpeed, type SplashObject } from '../src/arcade/games/fruit-splash/splash/arc';
import { bandHolds, decodeStrokes, encodeStrokes, replayFrom, strokeProblems } from '../src/arcade/games/fruit-splash/splash/bot';
import { room, tossProblems } from '../src/arcade/games/fruit-splash/splash/checks';
import { createSplash, splashReduce, splashResult, validSplash, type SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { freeCheckProblems, freePairs, pairMost, pairName, pairStart, proveFreePair, type FreeCheck, type FreePair } from '../src/arcade/games/fruit-splash/splash/freeProve';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import {
  decodeDraws, freeLibrary, joinProblems, libraryProblems, librarySeeds, MINUTE_RUNS, minuteSteps, planStretch, rebuildStretch, runProblems, stepAt,
  stepGapTicks, stepObjects, stepPerToss, STEP_RUNS, stepsBefore, stretchOf, stretchProblems, stretchTicks, type Stretch,
} from '../src/arcade/games/fruit-splash/splash/stretches';
import { provedFree } from '../src/arcade/games/fruit-splash/splash/provedFree';
import { CUT_MARGIN as MARGIN, PULL, TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { storedFree, type StoredPair } from './fixtures/splash-free-proofs';
import { down, fixed, move, play, runTo, up } from './fixtures/splash';

const SLOW_QA = process.env.LITTLE_ISLAND_SLOW_QA === '1';
const S = TICKS_PER_SECOND;
/** The issue's numbers. */
const STEP_S = 20, STEPS = 6, W1_1 = { gap: 2.6, perToss: 1 }, W4_8 = { gap: 1.8, perToss: 1.7 }, STEADY_S = 120;
const PUFFER_FROM_S = 20, PUFFER_GAP_S = 30, PUFFER_ACROSS = 0.16, PUFFER_SHARE = 1 / 10, PUFFER_CLEAR = 0.08, PUFFER_COST = 3, LIBRARY = 6;

/**
 * Every object a Free Play round with no input tosses up to `seconds`, as it left the water, and each toss's tick (its
 * first object's launch: a fruit always leaves on the toss's own tick). Helper switches every `switchEvery` seconds.
 */
function freeRound(seed: number, helper: boolean, seconds: number, switchEvery = 0) {
  let s = createSplash('endless', seed, helper), on = helper, next = switchEvery * S;
  const objects = new Map<number, SplashObject>();
  while (s.tick < seconds * S) {
    if (switchEvery && s.tick >= next) {
      on = !on;
      s = splashReduce(s, { type: 'helper', on });
      next += switchEvery * S;
    }
    s = runTo(s, Math.min(seconds * S, s.tick + 16), fixed(1 / 60));
    for (const o of [...s.objects, ...s.toss]) if (!objects.has(o.id)) objects.set(o.id, o);
  }
  const tossAt = new Map<number, number>();
  for (const o of objects.values()) tossAt.set(o.toss, Math.min(tossAt.get(o.toss) ?? Infinity, o.launch));
  return { state: s, objects: [...objects.values()], tossAt };
}
const longRuns = [3, 17, 2024].map(seed => ({ seed, off: freeRound(seed, false, 600) }));
const tossesOf = (objects: readonly SplashObject[]) => {
  const by = new Map<number, SplashObject[]>();
  for (const o of objects) by.set(o.toss, [...(by.get(o.toss) ?? []), o]);
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([, os]) => os);
};

describe('the ramp', () => {
  it('starts at W1-1\'s pace and gets busier in six even 20 s steps, in the time between tosses and the objects per toss, reaching W4-8\'s at 120 s and staying there', () => {
    const w11 = splashLevel('w1-1').recipe;
    expect([w11.tossTicks / S, w11.pairs]).toEqual([W1_1.gap, 0]);
    const gaps = Array.from({ length: STEPS + 1 }, (_, k) => stepGapTicks(k) / S), perToss = Array.from({ length: STEPS + 1 }, (_, k) => stepPerToss(k));
    expect(gaps[0]).toBe(W1_1.gap);
    expect(gaps[STEPS]).toBe(W4_8.gap);
    expect(perToss[0]).toBe(W1_1.perToss);
    expect(perToss[STEPS]).toBeCloseTo(W4_8.perToss, 12);
    // Six even steps in both.
    for (let k = 1; k <= STEPS; k++) {
      expect(gaps[k - 1] - gaps[k]).toBeCloseTo((W1_1.gap - W4_8.gap) / STEPS, 9);
      expect(perToss[k] - perToss[k - 1]).toBeCloseTo((W4_8.perToss - W1_1.perToss) / STEPS, 9);
    }
    // A step every 20 s, the last at 120 s, and then it stays.
    for (let k = 0; k <= STEPS; k++) expect([stepAt(k * STEP_S * S), stepAt((k * STEP_S + 19.99) * S)]).toEqual([k, k]);
    expect(stepAt(STEADY_S * S - 1)).toBe(5);
    expect(stepAt(STEADY_S * S)).toBe(6);
    for (const minutes of [3, 10, 60]) expect(stepAt(minutes * 60 * S)).toBe(6);
  });

  it('tosses at each step\'s pace and objects per toss in every Free Play round, never under 1.8 s apart', () => {
    for (const { off } of longRuns) {
      const ticks = [...off.tossAt.entries()].sort((a, b) => a[0] - b[0]).map(([, t]) => t);
      expect(ticks[0]).toBe(1.5 * S);
      const tosses = tossesOf(off.objects);
      for (let i = 1; i < ticks.length; i++) {
        const gap = ticks[i] - ticks[i - 1], step = stepAt(ticks[i - 1]);
        expect(gap).toBeGreaterThanOrEqual(1.8 * S);
        // Inside a stretch, the step's own pace; across a join, the earlier step's, and 2.0 s from one steady stretch to the next.
        const joins = Math.floor(ticks[i] / (STEP_S * S)) !== Math.floor(ticks[i - 1] / (STEP_S * S));
        expect(gap / S, `toss ${i}`).toBeCloseTo(joins && step === STEPS ? 2 : W1_1.gap - (step * (W1_1.gap - W4_8.gap)) / STEPS, 9);
      }
      // Objects per toss in each 20 s stretch: the step's, within half a toss.
      for (let k = 0; k < 30; k++) {
        const here = tosses.filter(t => Math.floor(t[0].launch / (STEP_S * S)) === k), objects = here.flat().length, step = Math.min(STEPS, k);
        const want = W1_1.perToss + (step * (W4_8.perToss - W1_1.perToss)) / STEPS;
        expect(Math.abs(objects / here.length - want), `stretch ${k}`).toBeLessThanOrEqual(0.5 / here.length + 1e-9);
      }
    }
  });

  it('has no coconuts, wind or starfruit: fruit and puffer fish only, with no drift but each toss\'s own', () => {
    for (const { off } of longRuns) for (const o of off.objects) expect(['fruit', 'puffer']).toContain(o.kind);
    for (let step = 0; step <= STEPS; step++) for (const st of freeLibrary(step)) for (const o of st.tosses.flatMap(t => t.objects)) expect(['fruit', 'puffer']).toContain(o.kind);
    // No wind: every object's sideways speed is its toss's own, inside the 0.05 H/s every world without wind keeps.
    for (const { off } of longRuns) for (const o of off.objects) expect(Math.abs(o.vx)).toBeLessThanOrEqual(0.05 + 1e-12);
    expect(Object.keys(createSplash('endless', 1, false))).not.toContain('wind');
  });
});

describe('the sleepy puffer fish', () => {
  it('come from 20 s, at least one in every 30 s with Helper off', () => {
    for (const { seed, off } of longRuns) {
      const launches = off.objects.filter(o => o.kind === 'puffer').map(o => o.launch / S).sort((a, b) => a - b);
      expect(launches[0], `seed ${seed}`).toBeGreaterThanOrEqual(PUFFER_FROM_S);
      // Every 30 s window from 20 s on holds one: the first by 50 s, then never 30 s apart, up to the end.
      expect(launches[0] - PUFFER_FROM_S).toBeLessThanOrEqual(PUFFER_GAP_S);
      for (let i = 1; i < launches.length; i++) expect(launches[i] - launches[i - 1]).toBeLessThanOrEqual(PUFFER_GAP_S);
      expect(600 - launches[launches.length - 1]).toBeLessThanOrEqual(PUFFER_GAP_S);
    }
  });

  it('never come with Helper on, and with Helper switched, only in a toss that left with it off', () => {
    for (const seed of [3, 17]) expect(freeRound(seed, true, 300).objects.filter(o => o.kind === 'puffer')).toEqual([]);
    const mixed = freeRound(17, false, 300, 7.3), puffers = mixed.objects.filter(o => o.kind === 'puffer');
    expect(puffers.length).toBeGreaterThan(0);
    for (const p of puffers) expect(p.pull).toBe(PULL);
    // A toss that left with Helper on and had a puffer fish tossed the rest without it: fewer puffer fish than Helper off.
    expect(puffers.length).toBeLessThan(freeRound(17, false, 300).objects.filter(o => o.kind === 'puffer').length);
  });

  it('are 0.16 H across, at most one per toss and never alone', () => {
    for (const { off } of longRuns) {
      for (const p of off.objects.filter(o => o.kind === 'puffer')) expect(2 * p.r).toBeCloseTo(PUFFER_ACROSS, 12);
      for (const t of tossesOf(off.objects)) {
        expect(t.filter(o => o.kind === 'puffer').length).toBeLessThanOrEqual(1);
        if (t.some(o => o.kind === 'puffer')) expect(t.some(o => o.kind === 'fruit')).toBe(true);
      }
    }
  });

  it('are no more than one in ten objects in every fixed minute from the start (0–60 s, 60–120 s, …)', () => {
    for (const { off } of longRuns) for (let m = 0; m < 10; m++) {
      const here = off.objects.filter(o => o.launch >= m * 60 * S && o.launch < (m + 1) * 60 * S);
      expect(here.filter(o => o.kind === 'puffer').length, `minute ${m}`).toBeLessThanOrEqual(PUFFER_SHARE * here.length);
    }
  });

  it('keep their cut circle at least 0.08 H from every fruit\'s cut circle for the whole arc, Helper off, on and switched every few seconds', () => {
    for (const run of [...longRuns.map(r => r.off.objects), freeRound(3, false, 300, 2.9).objects, freeRound(2024, true, 300, 4.1).objects]) {
      for (const p of run.filter(o => o.kind === 'puffer')) for (const q of run) {
        if (q.id === p.id || q.launch >= p.land || p.launch >= q.land) continue;
        expect(room(p, q, MARGIN), `puffer fish ${p.id} and ${q.id}`).toBeGreaterThanOrEqual(PUFFER_CLEAR);
      }
    }
  });
});

describe('slicing a puffer fish', () => {
  /** Free Play before its first toss, with a fruit and a puffer fish hanging near their highest points, and `score` points. */
  function hanging(score: number, places: { x: number; kind: 'fruit' | 'puffer' }[]): SplashState {
    const s = runTo(createSplash('endless', 4, false), 100, fixed(1 / 240));
    const vy = launchSpeed(0.78, PULL), launch = s.tick - Math.round((vy / PULL) * S);
    const objects = places.map((p, i): SplashObject => ({ id: i, kind: p.kind, look: 0, toss: 0, launch, land: landTick(launch, vy, PULL), x0: p.x, vx: 0, vy, pull: PULL, r: p.kind === 'puffer' ? 0.08 : 0.11 }));
    return { ...s, objects, nextId: objects.length, sliced: score, score };
  }
  /** One swipe across the lagoon at 0.78 H, left to right at 3 H/s, then a lift. */
  const swipe = (s: SplashState) => {
    const t = s.tick, cues = [{ tick: t, input: down(1, -0.62, 0.78) }];
    for (let i = 1; i <= 25; i++) cues.push({ tick: t + 4 * i, input: move(1, -0.62 + 0.05 * i, 0.78) });
    cues.push({ tick: t + 104, input: up(1) });
    const seen: number[] = [];
    const end = play(s, cues, fixed(1 / 240), t + 110, x => { if (seen[seen.length - 1] !== x.score) seen.push(x.score); });
    return { end, seen };
  };

  it('shows −3 where it is cut, and the score never goes below 0', () => {
    const { end, seen } = swipe(hanging(10, [{ x: 0, kind: 'puffer' }]));
    expect(seen).toEqual([10, 10 - PUFFER_COST]);
    expect(end.events.filter(e => e.kind === 'puff')).toEqual([expect.objectContaining({ kind: 'puff', id: 0, y: expect.closeTo(0.78, 1) })]);
    expect([end.puffed, end.lost, end.sliced]).toEqual([1, 3, 10]);
    for (const start of [0, 1, 2]) {
      const low = swipe(hanging(start, [{ x: 0, kind: 'puffer' }])).end;
      expect(low.score, `from ${start}`).toBe(0);
      expect(low.lost).toBe(start);
    }
    // It never ends the round.
    expect(end.phase).toBe('play');
  });

  it('neither breaks a chain nor counts in it: fruit, puffer fish, fruit in one swipe is one big splash of two', () => {
    const withPuffer = swipe(hanging(10, [{ x: -0.3, kind: 'fruit' }, { x: 0, kind: 'puffer' }, { x: 0.3, kind: 'fruit' }]));
    // From 10: a fruit (11), the puffer fish (8), a fruit (9), then the lift closes the chain of two (+2).
    expect(withPuffer.seen).toEqual([10, 11, 8, 9, 11]);
    expect(withPuffer.end.events.filter(e => e.kind === 'bigSplash')).toEqual([expect.objectContaining({ fruit: 2 })]);
    const without = swipe(hanging(10, [{ x: -0.3, kind: 'fruit' }, { x: 0.3, kind: 'fruit' }]));
    expect(without.end.score - withPuffer.end.score).toBe(PUFFER_COST);
    expect(without.end.bonus).toBe(withPuffer.end.bonus);
  });

  it('gives a Free Play result with no stars, which keeps every state valid on the way', () => {
    let states = 0;
    const end = play(createSplash('endless', 17, false), [{ tick: 70 * S, input: { type: 'finish' } }], fixed(1 / 30), Infinity, s => { states++; expect(validSplash(s)).toBe(true); });
    expect(states).toBeGreaterThan(1000);
    expect(splashResult(end)).toMatchObject({ cleared: false, outcome: 'stopped', stars: 0 });
  });

  it('refuses a state no real round reaches: a puffer fish of the wrong size, flying Helper\'s way, in a level, or points lost past its 3 each', () => {
    let s = createSplash('endless', 17, false);
    s = runTo(s, 0, fixed(1 / 60));
    while (!s.objects.some(o => o.kind === 'puffer')) s = runTo(s, s.tick + 4, fixed(1 / 60));
    expect(validSplash(s)).toBe(true);
    const at = s.objects.findIndex(o => o.kind === 'puffer');
    const change = (f: (x: SplashState) => void) => { const c = structuredClone(s); f(c); return validSplash(c); };
    // Nine fruit and one puffer fish sliced, out of the fruit that splashed back, with `lost` points taken and `score` left.
    const counted = (c: SplashState, lost: number, score: number) => Object.assign(c, { sliced: 9, puffed: 1, missed: c.missed - 10, lost, score });
    expect(s.missed).toBeGreaterThanOrEqual(10);
    expect(change(c => { counted(c, 3, 6); })).toBe(true);
    expect(change(c => { counted(c, 4, 5); })).toBe(false);
    expect(change(c => { counted(c, 3, 7); })).toBe(false);
    expect(change(c => { counted(c, 2, 7); })).toBe(true);
    expect(change(c => { c.objects[at].r = 0.1; })).toBe(false);
    expect(change(c => { c.objects[at].look = 2; })).toBe(false);
    expect(change(c => { c.objects[at].kind = 'coconut' as never; })).toBe(false);
    expect(change(c => { c.free!.seed = 12345; })).toBe(false);
    const level = createSplash(splashLevel('w1-1'), splashLevel('w1-1').seeds[0], false);
    expect(validSplash({ ...level, puffed: 1, lost: 0 })).toBe(false);
  });
});

describe('proved stretches', () => {
  it('serves six stretches per step, rebuilt exactly as their seeds plan them', () => {
    expect(provedFree).toHaveLength(STEPS + 1);
    for (let step = 0; step <= STEPS; step++) {
      expect(librarySeeds(step), `step ${step}`).toHaveLength(LIBRARY);
      for (const p of provedFree[step]) {
        const full = planStretch(step, p.seed);
        expect(rebuildStretch(step, p.seed, decodeDraws(p.draws)).tosses).toEqual(full.tosses);
        expect(stretchOf(step, p.seed).tosses).toEqual(full.tosses);
      }
    }
    expect(storedFree().steps).toEqual(provedFree.map(l => l.map(p => p.seed)));
  });

  it('proves each stretch like a level seed: band, cluster, puffer gap, puffer floor and the time between tosses, Helper off, on and switched', () => {
    let n = 0;
    for (let step = 0; step <= STEPS; step++) for (const st of freeLibrary(step)) {
      expect(stretchProblems(st)).toEqual([]);
      expect(st.tosses.map(t => t.tick)).toEqual(stretchTicks(step));
      expect(st.tosses.flatMap(t => t.objects)).toHaveLength(stepObjects(step));
      expect(st.tosses.flatMap(t => t.objects).filter(o => o.kind === 'puffer')).toHaveLength(step ? 1 : 0);
      n++;
    }
    expect(n).toBe(42);
  });

  it('proves every join between two stretches that can follow each other: 36 for each step after the first, and 72 into step 6', () => {
    const counts: number[] = [];
    for (let step = 1; step <= STEPS; step++) {
      let n = 0;
      for (const before of stepsBefore(step)) for (const a of freeLibrary(before)) for (const b of freeLibrary(step)) {
        expect(joinProblems(a, b)).toEqual([]);
        n++;
      }
      counts.push(n);
    }
    expect(counts).toEqual([36, 36, 36, 36, 36, 72]);
    expect(stepsBefore(0)).toEqual([]);
  });

  it('keeps the one-in-ten share over every run of three stretches that can follow each other, the fixed minutes among them', () => {
    expect(MINUTE_RUNS).toEqual([[0, 1, 2], [3, 4, 5], [6, 6, 6]]);
    expect([0, 1, 2, 3, 9].map(minuteSteps)).toEqual([[0, 1, 2], [3, 4, 5], [6, 6, 6], [6, 6, 6], [6, 6, 6]]);
    for (const m of MINUTE_RUNS) expect(STEP_RUNS).toContainEqual(m);
    let n = 0;
    for (const [x, y, z] of STEP_RUNS) for (const a of freeLibrary(x)) for (const b of freeLibrary(y)) for (const c of freeLibrary(z)) {
      expect(runProblems([a, b, c])).toEqual([]);
      n++;
    }
    expect(n).toBe(7 * 216);
    expect(libraryProblems(freeLibrary)).toEqual([]);
  });
});

describe('the bot on every stretch', () => {
  const stored = storedFree().pairs;
  const key = (p: FreePair) => pairName(p);
  /** The fixed sample: one stretch of every step with every join into it. */
  const sampleSeeds = Array.from({ length: STEPS + 1 }, (_, step) => librarySeeds(step)[(step * 5 + 1) % LIBRARY]);
  const sample = freePairs().filter(p => p.seed === sampleSeeds[p.step]);

  /** The stretch's fruit, Helper off. */
  const fruitOf = (p: FreePair) => stretchOf(p.step, p.seed).tosses.flatMap(t => t.objects).filter(o => o.kind === 'fruit').length;

  /**
   * The cheap checks on both stored runs of a pair, run on every pair in normal CI: the check's bounds (no puffer fish,
   * a whole number of fruit sliced, at most the stretch's fruit and at least seven tenths of it, a whole score from 0 to
   * the most the run can make, the band, helped), the stretch's own fruit count, and every stroke inside the bot's
   * limits (60 Hz samples, at least 2, at most 3 H/s, a 0.15 s lift between strokes).
   */
  function storedProblems(p: StoredPair): string[] {
    const out: string[] = [], most = pairMost(p);
    for (const [helper, r] of [[false, p.off], [true, p.on]] as const) {
      const name = `${key(p)} Helper ${helper ? 'on' : 'off'}`;
      out.push(...freeCheckProblems(name, r, helper, most));
      if (r.fruit !== fruitOf(p)) out.push(`${name}: ${r.fruit} fruit stored, the stretch has ${fruitOf(p)}`);
      if (10 * r.sliced < 7 * r.fruit) out.push(`${name}: under seven tenths sliced`);
      for (const q of strokeProblems(decodeStrokes(r.strokes))) out.push(`${name}: ${q}`);
    }
    return out;
  }

  it('stores both runs of every pair the libraries make, each slicing no puffer fish and at least seven tenths of the stretch\'s fruit', () => {
    expect(stored.map(key).sort()).toEqual(freePairs().map(key).sort());
    expect(stored).toHaveLength(6 + 36 * 5 + 72);
    for (const p of stored) expect(storedProblems(p)).toEqual([]);
  });

  it('catches a tampered run outside the sample without the replay: sliced past its fruit, a score past the most, or strokes twice as fast', () => {
    const p = stored[0];
    expect(sample.some(q => key(q) === key(p))).toBe(false);
    const tamper = (on: Partial<StoredPair['on']>): StoredPair => ({ ...p, on: { ...p.on, ...on } });
    const fast = encodeStrokes(decodeStrokes(p.on.strokes).map(k => ({ ...k, step: [2 * k.step[0], 2 * k.step[1]] as const })));
    expect(storedProblems(tamper({ sliced: 999 })).join()).toMatch(/sliced 999 of 8 fruit/);
    expect(storedProblems(tamper({ sliced: 7.5 })).join()).toMatch(/sliced 7.5 of 8 fruit/);
    expect(storedProblems(tamper({ score: 99999 })).join()).toMatch(/99999 points, over the most/);
    expect(storedProblems(tamper({ score: pairMost(p) + 1 })).join()).toMatch(/over the most/);
    expect(storedProblems(tamper({ strokes: fast })).join()).toMatch(/H\/s|fast|speed/);
    expect(storedProblems(tamper({ sliced: 999, score: 99999, strokes: fast })).length).toBeGreaterThanOrEqual(3);
  });

  /** Why a stored run no longer replays to what is stored. */
  function replayProblems(p: StoredPair, helpers: readonly boolean[]): string[] {
    const out: string[] = [];
    for (const helper of helpers) {
      const r = helper ? p.on : p.off, name = `${key(p)} Helper ${helper ? 'on' : 'off'}`;
      const { start, stretches, until, from } = pairStart(p, helper), strokes = decodeStrokes(r.strokes);
      const seen = new Map<number, SplashObject>(), sliced = new Set<number>();
      const end = replayFrom(start, strokes, {
        until, stretches,
        watch: s => { for (const o of s.objects) seen.set(o.id, o); for (const e of s.events) if (e.kind === 'split' || e.kind === 'puff') sliced.add(e.id); },
      });
      for (const e of end.events) if (e.kind === 'split' || e.kind === 'puff') sliced.add(e.id);
      const later = [...seen.values()].filter(o => o.kind === 'fruit' && o.launch >= from && o.launch < from + STEP_S * S);
      const check: Pick<FreeCheck, 'fruit' | 'sliced' | 'puffers' | 'score'> = { fruit: later.length, sliced: later.filter(o => sliced.has(o.id)).length, puffers: [...sliced].filter(id => seen.get(id)?.kind === 'puffer').length, score: end.score };
      if (end.phase !== 'done') out.push(`${name}: never finished`);
      for (const k of ['fruit', 'sliced', 'puffers', 'score'] as const) if (check[k] !== r[k]) out.push(`${name}: ${k} ${check[k]}, stored ${r[k]}`);
      if (!bandHolds([...seen.values()]) || !r.band) out.push(`${name}: an object leaves the band`);
      if (!!splashResult(end)?.helped !== helper || r.helped !== helper) out.push(`${name}: helped is wrong`);
      // The score's bound counts exactly the fruit the run tossed before Finish, 2 points each: none that never flew.
      const tossed = [...seen.values()].filter(o => o.kind === 'fruit').length;
      if (2 * tossed !== pairMost(p)) out.push(`${name}: the most is ${pairMost(p)}, the run tossed ${tossed} fruit`);
    }
    return out;
  }

  it('replays both stored runs of every pair through the real engine to what is stored', () => {
    for (const p of stored) expect(replayProblems(p, [false, true])).toEqual([]);
    expect(stored).toHaveLength(258);
  }, 120000);

  it('catches a stored run the engine no longer replays to: a score, a sliced count, the band or helped changed', () => {
    const p = stored[1];
    expect(replayProblems(p, [true])).toEqual([]);
    const bad: StoredPair = { ...p, on: { ...p.on, score: p.on.score + 1, sliced: p.on.sliced - 1, band: false, helped: false } };
    const got = replayProblems(bad, [true]).join('\n');
    for (const want of [/score \d+, stored/, /sliced \d+, stored/, /leaves the band/, /helped is wrong/]) expect(got).toMatch(want);
  });

  it('re-proves a fixed sample in full, one stretch of every step with every join into it, and matches what is stored', () => {
    expect(sample).toHaveLength(1 + 6 * 5 + 12);
    for (const p of sample) {
      const s = stored.find(q => key(q) === key(p))!;
      for (const [helper, r] of [[false, s.off], [true, s.on]] as const) {
        const fresh = proveFreePair(p, helper);
        const { strokes: _strokes, ...check } = r;
        expect(fresh.check, `${key(p)} Helper ${helper}`).toEqual(check);
      }
    }
  }, 120000);

  it('with Helper switched mid-stretch, both ways, still slices no puffer fish and seven tenths of the fruit, in the band, helped', () => {
    // One pair of every step from 1 to 6, and a step-6 stretch after another step-6 one.
    const picks = [1, 2, 3, 4, 5, 6].map(step => sample.find(q => q.step === step)!);
    picks.push(sample.find(q => q.step === 6 && q.before?.step === 6)!);
    expect(picks.map(q => `${q.step}${q.before?.step}`)).toEqual(['10', '21', '32', '43', '54', '65', '66']);
    for (const p of picks) for (const from of [false, true]) {
      const mid = pairStart(p, from).from + 10 * S;
      const { check } = proveFreePair(p, from, { tick: mid, on: !from });
      expect(freeCheckProblems(`${key(p)} switched`, check, true)).toEqual([]);
    }
  }, 120000);

  it.runIf(SLOW_QA)('re-proves every pair in full (slow QA)', () => {
    for (const s of stored) for (const [helper, r] of [[false, s.off], [true, s.on]] as const) {
      const { strokes: _strokes, ...check } = r;
      expect(proveFreePair(s, helper).check, `${key(s)} Helper ${helper}`).toEqual(check);
    }
  }, 600000);
});

describe('planted faults', () => {
  const step6 = freeLibrary(6), step1 = freeLibrary(1);
  /** A planted copy of a stretch, its tosses and objects open to change. */
  type Obj = { id: number; kind: string; look: number; launch: number; x0: number; vx: number; u: number; r: number };
  type Open = { step: number; seed: number; tosses: { tick: number; objects: Obj[] }[]; draws: Stretch['draws'] };
  const copy = (st: Stretch): Open => structuredClone(st) as unknown as Open;
  const withObjects = (st: Stretch, f: (os: Obj[][]) => void): Stretch => {
    const c = copy(st);
    f(c.tosses.map(t => t.objects));
    return c as unknown as Stretch;
  };
  const closed = (c: Open) => c as unknown as Stretch;

  it('a Free Play state whose toss count is not the one its place in the stretches implies fails', () => {
    // A fresh round moved to stretch 1's first toss: only its count, 0 where a real round has tossed 8, is wrong.
    const s = createSplash('endless', 17, false);
    const at1 = { ...s, free: { stretch: 1, seed: -1, before: librarySeeds(0)[0], next: 0 }, nextToss: STEP_S * S + stretchTicks(1)[0] };
    expect(stretchTicks(0)).toHaveLength(8);
    expect(validSplash(at1)).toBe(false);
    // A real round on its way: the count one off either way fails, the real one passes.
    let r = runTo(s, 0, fixed(1 / 60));
    while (r.tossed < 12) r = runTo(r, r.tick + 30, fixed(1 / 60));
    expect(r.free!.stretch).toBe(1);
    expect(validSplash(r)).toBe(true);
    expect(validSplash({ ...r, tossed: r.tossed + 1, nextId: r.nextId + 1, missed: r.missed + 1 })).toBe(false);
    // The count one off either way, with every object's toss shifted along with it, so only the count against the
    // stretches catches it: each object still sits in the latest toss or the one before.
    for (const delta of [-1, 1]) {
      const shift = <T extends { toss: number }>(os: readonly T[]) => os.map(o => ({ ...o, toss: o.toss + delta }));
      expect(validSplash({ ...r, tossed: r.tossed + delta, toss: shift(r.toss), objects: shift(r.objects) }), `delta ${delta}`).toBe(false);
    }
  });

  it('a stretch off its step\'s pace, or with the wrong number of objects, fails', () => {
    const slow = copy(step6[0]);
    slow.tosses.forEach((t, i) => { if (i === 5) t.tick += 8; });
    expect(stretchProblems(closed(slow)).some(p => /not the step's/.test(p))).toBe(true);
    const short = withObjects(step6[0], ts => { const pair = ts.find(t => t.length === 2 && t.every(o => o.kind === 'fruit'))!; pair.pop(); });
    expect(stretchProblems(short).some(p => /objects, not 19/.test(p))).toBe(true);
    // A toss 1.79 s after the one before.
    const close = copy(step6[0]);
    const t5 = close.tosses[5];
    const by = close.tosses[4].tick + 1.79 * S - t5.tick;
    t5.tick += by;
    for (const o of t5.objects) o.launch += by;
    expect(stretchProblems(closed(close)).some(p => /under 1.8 s/.test(p))).toBe(true);
  });

  it('a coconut, a starfruit, a puffer fish before 20 s, a step-1 stretch with none, two in a toss, one alone, or one of the wrong size, fails', () => {
    expect(stretchProblems(withObjects(step6[1], ts => { ts[3][0].kind = 'coconut' as never; })).some(p => /a coconut/.test(p))).toBe(true);
    expect(stretchProblems(withObjects(step6[1], ts => { ts[3][0].kind = 'starfruit' as never; })).some(p => /a starfruit/.test(p))).toBe(true);
    const early = withObjects(freeLibrary(0)[2], ts => { ts[4].push({ ...ts[4][0], id: 99, kind: 'puffer', r: 0.08, x0: -ts[4][0].x0 }); });
    expect(stretchProblems(early).some(p => /before 20 s/.test(p))).toBe(true);
    const none = withObjects(step1[0], ts => { for (const t of ts) for (const o of t) o.kind = 'fruit'; });
    expect(stretchProblems(none).some(p => /no puffer fish/.test(p))).toBe(true);
    const at = step1[0].tosses.findIndex(t => t.objects.some(o => o.kind === 'puffer'));
    expect(stretchProblems(withObjects(step1[0], ts => { ts[at].push({ ...ts[at][1], id: 99 }); })).some(p => /more than one puffer fish/.test(p))).toBe(true);
    expect(stretchProblems(withObjects(step1[0], ts => { ts[at].shift(); })).some(p => /puffer fish alone/.test(p))).toBe(true);
    expect(stretchProblems(withObjects(step1[0], ts => { ts[at][1].r = 0.09; })).some(p => /0.18 H across/.test(p))).toBe(true);
  });

  it('a puffer fish moved toward its fruit, or toward another puffer fish, inside 0.08 H, fails', () => {
    const at = step1[0].tosses.findIndex(t => t.objects.some(o => o.kind === 'puffer'));
    const near = withObjects(step1[0], ts => { const [f, p] = ts[at]; p.x0 = f.x0 + Math.sign(p.x0 - f.x0) * (f.r + p.r + 2 * MARGIN + 0.07); });
    expect(stretchProblems(near).some(p => /puffer fish .* passes under 0.08 H from fruit/.test(p))).toBe(true);
    // Two puffer fish from back-to-back tosses 0.05 H apart: checked against each other, not only against fruit.
    const two = [
      { tick: 0, objects: [{ id: 0, kind: 'fruit', look: 0, launch: 0, x0: 0.25, vx: 0, u: 0.5, r: 0.105 }, { id: 1, kind: 'puffer', look: 0, launch: 0, x0: -0.3, vx: 0, u: 0, r: 0.08 }] },
      { tick: 432, objects: [{ id: 2, kind: 'fruit', look: 0, launch: 432, x0: 0.25, vx: 0, u: 0.5, r: 0.105 }, { id: 3, kind: 'puffer', look: 0, launch: 432, x0: -0.3, vx: 0, u: 1, r: 0.08 }] },
    ];
    expect(tossProblems(two, { perMinute: 60 }).some(p => /puffer fish 1 passes under 0.08 H from puffer fish 3|puffer fish 3 passes under 0.08 H from puffer fish 1/.test(p))).toBe(true);
  });

  it('a three-fruit toss after a puffer fish across a join fails the join, though neither stretch alone breaks the neighbours rule', () => {
    const a = copy(step6[0]), b = copy(step6[1]);
    // A's last toss gets a puffer fish, B's first becomes three small fruit, 2.0 s apart: far enough for the clearance.
    const last = a.tosses[a.tosses.length - 1].objects;
    last.splice(0, last.length, { id: 0, kind: 'fruit', look: 0, launch: a.tosses[a.tosses.length - 1].tick, x0: 0.25, vx: 0, u: 0.5, r: 0.105 }, { id: 1, kind: 'puffer', look: 0, launch: a.tosses[a.tosses.length - 1].tick, x0: -0.3, vx: 0, u: 0, r: 0.08 });
    const first = b.tosses[0].objects, t = b.tosses[0].tick;
    first.splice(0, first.length, ...[-0.2, 0, 0.2].map((x, i) => ({ id: i, kind: 'fruit', look: 0, launch: t, x0: x, vx: 0, u: [0, 1, 0][i], r: 0.09 })));
    expect(stretchProblems(closed(b)).some(p => /three fruit next to a toss with a puffer fish/.test(p))).toBe(false);
    expect(joinProblems(closed(a), closed(b)).some(p => /three fruit next to a toss with a puffer fish/.test(p))).toBe(true);
  });

  it('a join with over 30 s between puffer fish fails, and so does a join between steps that never follow each other', () => {
    const a = withObjects(step1[0], ts => { for (const t of ts) for (const o of t) if (o.kind === 'puffer') o.launch = 1; });
    const b = withObjects(freeLibrary(2)[0], ts => { for (const t of ts) for (const o of t) if (o.kind === 'puffer') o.launch = t[0].launch + 14 * S; });
    expect(joinProblems(a, b).some(p => /over 30 s without a puffer fish/.test(p))).toBe(true);
    expect(joinProblems(freeLibrary(2)[0], step1[0]).some(p => /never follows/.test(p))).toBe(true);
  });

  it('a stretch with more puffer fish than its minutes can hold fails every run of three it is in, past the first triple', () => {
    const crowded = withObjects(freeLibrary(2)[5], ts => { for (const t of ts) if (t.length === 1) t.push({ ...t[0], id: 90 + t[0].id, kind: 'puffer', r: 0.08 }); });
    expect(runProblems([freeLibrary(0)[0], step1[0], crowded]).length).toBe(1);
    const lib = (step: number) => (step === 2 ? [...freeLibrary(2).slice(0, 5), crowded] : freeLibrary(step));
    // The first triple of each run is clean, so checking only it would miss this.
    expect(runProblems([lib(0)[0], lib(1)[0], lib(2)[0]])).toEqual([]);
    expect(libraryProblems(lib).filter(p => /puffer fish in \d+ objects/.test(p)).length).toBeGreaterThanOrEqual(3 * 36);
  });

  it('a bot that never swipes, slices a puffer fish, or is counted the wrong way for Helper, fails', () => {
    const good: FreeCheck = { fruit: 18, sliced: 18, puffers: 0, band: true, helped: false, score: 30 };
    expect(freeCheckProblems('ok', good, false)).toEqual([]);
    expect(freeCheckProblems('idle', { ...good, sliced: 0, score: 0 }, false).some(p => /seven tenths/.test(p))).toBe(true);
    expect(freeCheckProblems('twelve', { ...good, sliced: 12 }, false).some(p => /seven tenths/.test(p))).toBe(true);
    expect(freeCheckProblems('thirteen', { ...good, sliced: 13 }, false)).toEqual([]);
    expect(freeCheckProblems('puffed', { ...good, puffers: 1 }, false).some(p => /puffer/.test(p))).toBe(true);
    expect(freeCheckProblems('helped', good, true).some(p => /helped/.test(p))).toBe(true);
    // A negative or fractional score is not "over the most", whatever the most is.
    for (const most of [Infinity, 40]) for (const score of [-1, 10.5]) {
      const got = freeCheckProblems('odd', { ...good, score }, false, most);
      expect(got, `${score} with most ${most}`).toEqual([`odd: ${score} points, not a whole number from 0`]);
    }
    expect(freeCheckProblems('high', { ...good, score: 41 }, false, 40)).toEqual(['high: 41 points, over the most, 40']);
  });
});
