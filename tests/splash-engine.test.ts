/**
 * splash p1.08 (issue #476): Fruit Splash's pure engine on the arcade's usual seam (create, step, input, result,
 * validate). Covers the tosses' table (size, pull, highest point, time on screen, sideways speed, the band, the first
 * toss), splits and misses, the round's 60 s of tosses and its end, stars, Free Play's Finish, pausing with the
 * stale resuming tap, step-splitting, and validation of every state a real round reaches.
 */
import { describe, expect, it } from 'vitest';
import { objectAt, tossFlown } from '../src/arcade/games/fruit-splash/splash/arc';
import { createSplash, splashEngine, splashReduce, splashResult, validSplash, type SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel, splashLevels } from '../src/arcade/games/fruit-splash/splash/levels';
import { roundPlan } from '../src/arcade/games/fruit-splash/splash/tosses';
import { BAND_HALF, ROUND_TICKS, TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { down, fixed, move, play, randomCuts, round, runTo, sweepScript, tossesOf, up, type Cue } from './fixtures/splash';

const SEEDS = Array.from({ length: 24 }, (_, i) => i * 7919 + 3);

describe('the seam', () => {
  it('has create, step, reduce, result and validate, and no result until the round ends', () => {
    expect(Object.keys(splashEngine).sort()).toEqual(['create', 'reduce', 'result', 'step', 'validate']);
    const s = splashEngine.create(splashLevel('w1-1'), 5, false);
    expect(splashEngine.validate(s)).toBe(true);
    expect(splashEngine.result(s)).toBeNull();
  });
});

describe('fruit fly in plain arcs inside the band', () => {
  it('keeps every toss inside the table, over many seeds', () => {
    let checked = 0;
    for (const seed of SEEDS) {
      const tosses = tossesOf(round(seed));
      expect(tosses[0].launch, `seed ${seed}`).toBe(1.5 * TICKS_PER_SECOND);
      for (const o of tosses) {
        expect(2 * o.r).toBeGreaterThanOrEqual(0.21);
        expect(2 * o.r).toBeLessThanOrEqual(0.24);
        expect(o.pull).toBe(1.3);
        const apex = (o.vy * o.vy) / (2 * o.pull);
        expect(apex).toBeGreaterThanOrEqual(0.65 - 1e-12);
        expect(apex).toBeLessThanOrEqual(0.8 + 1e-12);
        expect(Math.abs(o.vx)).toBeLessThanOrEqual(0.05);
        // Time on screen, centre to centre at the waterline.
        expect((o.land - o.launch) / TICKS_PER_SECOND).toBeGreaterThanOrEqual(2.0);
        // The whole body inside the 0.84 H band on every tick of its arc.
        for (let t = o.launch; t <= o.land; t++) {
          const at = objectAt(o, t);
          expect(Math.abs(at.x) + o.r).toBeLessThanOrEqual(BAND_HALF + 1e-12);
        }
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(SEEDS.length * 20);
  });

  it('keeps every body inside the band on every tick from launch to its landing tick, over 600 rounds', () => {
    // The same plan the engine tosses from, without playing each round through.
    let checked = 0, worst = 0;
    for (let seed = 0; seed < 600; seed++) {
      for (const [i, toss] of roundPlan(splashLevel('w1-1'), seed).entries()) for (const o of tossFlown(toss.objects, false, i)) {
        for (let t = o.launch; t <= o.land; t++) worst = Math.max(worst, Math.abs(objectAt(o, t).x) + o.r);
        if (Math.abs(objectAt(o, o.land).x) + o.r > BAND_HALF) throw new Error(`seed ${seed} toss ${i + 1} leaves the band at land`);
        checked++;
      }
    }
    expect(checked).toBe(600 * 23);
    expect(worst).toBeLessThanOrEqual(BAND_HALF);
  });

  it('tosses for 60 s, leaves time for the last fruit to land, and ends when it is down', () => {
    let s = round(11);
    const tosses = tossesOf(s);
    expect(Math.max(...tosses.map(o => o.launch))).toBeLessThanOrEqual(ROUND_TICKS);
    expect(tosses.length).toBe(23);
    s = runTo(s, 2 ** 30, fixed(1 / 60));
    expect(s.phase).toBe('done');
    expect(s.tick).toBe(Math.max(...tosses.map(o => o.land)));
    // Every fruit missed: each splashed back at no cost, and the round still ends with a celebration and 1 star.
    expect(s.missed).toBe(23);
    expect(splashResult(s)).toMatchObject({ cleared: true, outcome: 'cleared', stars: 1, score: 0 });
  });
});

describe('splits, misses and stars', () => {
  it('a missed fruit splashes back at no cost', () => {
    const s0 = round(3), first = tossesOf(s0)[0];
    const s = runTo(s0, first.land, fixed(1 / 240));
    expect(s.objects).toHaveLength(0);
    expect(s.score).toBe(0);
    expect(s.events.at(-1)).toMatchObject({ kind: 'splash', id: first.id });
  });

  it('slicing every fruit earns 3 stars, every other one 2, and five of them 1; the targets are the level card goals', () => {
    for (const [take, stars] of [['all', 3], ['every other', 2], ['five', 1]] as const) {
      const s0 = round(21);
      const cues = take === 'all' ? sweepScript(s0) : take === 'every other' ? sweepScript(s0, 2) : sweepScript(s0).slice(0, 5 * 5);
      const s = play(s0, cues, fixed(1 / 60));
      const r = splashResult(s)!;
      const [two, three] = splashLevel('w1-1').targets;
      expect(r.stars, `${s.score} points`).toBe(s.score >= three ? 3 : s.score >= two ? 2 : 1);
      expect(r.stars).toBe(stars);
    }
    expect(splashLevel('w1-1').goals).toEqual(['Finish the round', 'Reach 11 points', 'Reach 16 points']);
  });

  it('lists World 1 only, eight levels in order', () => {
    expect(splashLevels.map(l => l.id)).toEqual(['w1-1', 'w1-2', 'w1-3', 'w1-4', 'w1-5', 'w1-6', 'w1-7', 'w1-8']);
  });
});

describe('Free Play', () => {
  it('tosses past 60 s until Finish, which keeps the score and awards no level stars', () => {
    let s = createSplash('endless', 9, false);
    s = play(s, sweepScript(createSplash('endless', 9, false), 1).filter(c => c.tick < 70 * TICKS_PER_SECOND), fixed(1 / 60), 70 * TICKS_PER_SECOND);
    expect(s.phase).toBe('play');
    expect(s.nextId).toBeGreaterThan(23);
    s = splashReduce(s, { type: 'finish' });
    expect(splashResult(s)).toMatchObject({ cleared: false, outcome: 'stopped', stars: 0, score: s.score });
    expect(s.score).toBeGreaterThan(20);
  });

  it('ignores Finish in a level', () => {
    const s = round();
    expect(splashReduce(s, { type: 'finish' })).toBe(s);
  });
});

describe('pausing', () => {
  it('freezes the round, waits for a tap, counts 1.5 s, and the resuming finger never cuts until it lifts', () => {
    const s0 = round(5), first = tossesOf(s0)[0];
    const apex = first.launch + Math.round((first.vy / first.pull) * TICKS_PER_SECOND);
    let s = runTo(s0, apex - 20, fixed(1 / 60));
    s = splashReduce(s, { type: 'pause' });
    const frozen = s;
    s = runTo(s, s.tick + 100, fixed(1 / 60));
    expect(s).toBe(frozen);
    s = splashReduce(s, { type: 'resume' });
    expect(s.hold).toBe('tap');
    const y = objectAt(first, s.tick).y;
    // The resuming tap lands left of the fruit, and the same finger then drags through it.
    s = splashReduce(s, down(7, first.x0 - 0.3, y));
    expect(s.hold).toBe('count');
    // Nothing moves during the count's 1.5 s.
    for (let k = 0; k < 359; k++) s = splashEngine.step!(s, { type: 'tick' }, 1 / TICKS_PER_SECOND);
    expect(s).toMatchObject({ hold: 'count', tick: apex - 20 });
    s = splashEngine.step!(s, { type: 'tick' }, 1 / TICKS_PER_SECOND);
    expect(s).toMatchObject({ hold: 'none', tick: apex - 20 });
    s = splashReduce(s, move(7, first.x0 + 0.3, objectAt(first, s.tick).y));
    expect(s.score).toBe(0);
    s = splashReduce(splashReduce(s, up(7)), down(7, first.x0 - 0.3, objectAt(first, s.tick).y));
    s = splashReduce(s, move(7, first.x0 + 0.3, objectAt(first, s.tick).y));
    expect(s.score).toBe(1);
  });
});

describe('the same swipes give the same round however time is cut', () => {
  it('ends deep-equal at dt 1/30, 1/60 and 1/144 and in random splits', () => {
    const s0 = round(42);
    const sweep = sweepScript(s0, 2);
    const t = sweep[10].tick;
    // A pause in the middle, the resuming tap, and a still thumb held through two tosses.
    const cues: Cue[] = [...sweep, { tick: 3000, input: down(50, 0.35, 0.3) }, { tick: 3600, input: up(50) },
      { tick: t, input: { type: 'pause' } }, { tick: t, input: { type: 'resume' } }, { tick: t, input: down(60, 0, 0.5) }, { tick: t + 30, input: up(60) }];
    const ends = [fixed(1 / 30), fixed(1 / 60), fixed(1 / 144), ...[1, 2, 3, 4, 5].map(randomCuts)].map(cut => play(s0, cues, cut));
    expect(ends[0].phase).toBe('done');
    expect(ends[0].score).toBeGreaterThan(5);
    for (const end of ends.slice(1)) expect(end).toEqual(ends[0]);
  });

  it('runs exactly the time it is given, however that time is cut', () => {
    // 10 s of a round with no input, cut into frames of each size, the last frame taking what is left.
    const elapse = (seconds: number, frame: (k: number) => number) => {
      let s = round(17), left = seconds;
      for (let k = 0; left > 1e-12; k++) {
        const dt = Math.min(frame(k), left);
        s = splashEngine.step!(s, { type: 'tick' }, dt);
        left -= dt;
      }
      return s;
    };
    const ends = [1 / 30, 1 / 60, 1 / 144, 0.017].map(dt => elapse(10, () => dt));
    ends.push(elapse(10, k => 0.004 + ((k * 7919) % 97) / 2000));
    for (const end of ends) expect(end.tick).toBe(10 * TICKS_PER_SECOND);
    for (const end of ends) expect({ ...end, carry: 0 }).toEqual({ ...ends[0], carry: 0 });
  });
});

describe('validation', () => {
  it('passes every state a real round reaches', () => {
    let states = 0;
    for (const seed of SEEDS.slice(0, 6)) {
      const s0 = round(seed), sweep = sweepScript(s0, 1, seed % 3);
      const t = sweep[6].tick;
      const cues: Cue[] = [...sweep, { tick: 1000, input: down(70, -0.3, 0.2) }, ...Array.from({ length: 30 }, (_, k) => ({ tick: 1004 + 4 * k, input: move(70, -0.3 + 0.002 * k, 0.2) })),
        { tick: 1200, input: up(70) }, { tick: t, input: { type: 'pause' } }, { tick: t, input: { type: 'resume' } }, { tick: t, input: down(71, 0, 0.1) },
        { tick: t + 2, input: { type: 'helper', on: true } }, { tick: t + 4, input: up(71) }];
      for (const id of [80, 81, 82, 83, 84]) cues.push({ tick: 2000, input: down(id, 0.1 * (id - 82), 0.6) }, { tick: 2100, input: up(id) });
      play(s0, cues, randomCuts(seed), Infinity, s => { states++; expect(validSplash(s), `seed ${seed} tick ${s.tick}`).toBe(true); });
      const endless = createSplash('endless', seed, true);
      play(endless, [...sweepScript(round(seed), 2).filter(c => c.tick < 9000), { tick: 9000, input: { type: 'finish' } }], fixed(1 / 60), Infinity, s => { states++; expect(validSplash(s)).toBe(true); });
    }
    expect(states).toBeGreaterThan(10_000);
  });

  it('refuses states no round can reach', () => {
    let s = runTo(round(8), 2000, fixed(1 / 60));
    s = splashReduce(s, down(1, 0, 0.5));
    expect(validSplash(s)).toBe(true);
    const bad: ((s: SplashState) => unknown)[] = [
      x => ({ ...x, score: x.score + 1 }),
      x => ({ ...x, level: 'w2-1' }),
      x => ({ ...x, hold: 'paused' }),
      x => ({ ...x, carry: 1 }),
      x => ({ ...x, helper: true, helped: false }),
      x => ({ ...x, objects: x.objects.map(o => ({ ...o, x0: 0.42 })) }),
      x => ({ ...x, objects: x.objects.map(o => ({ ...o, vx: 0.2 })) }),
      x => ({ ...x, hands: { ...x.hands, fingers: [...x.hands.fingers, ...[2, 3, 4, 5].map(id => ({ ...x.hands.fingers[0], id, swipe: x.hands.nextSwipe + id }))] } }),
      x => ({ ...x, hands: { ...x.hands, fingers: x.hands.fingers.map(f => ({ ...f, stale: true, cutting: true })) } }),
      x => ({ ...x, nextToss: x.nextToss + 1 }),
      x => ({ ...x, tossed: x.tossed + 1 }),
      x => ({ ...x, toss: x.toss.map(o => ({ ...o, x0: o.x0 + 0.01 })) }),
      x => ({ ...x, bonus: 2, bigSplashes: 1 }),
      x => ({ ...x, score: x.score + 2, bonus: 2, bigSplashes: 1 }),
      x => ({ ...x, chains: [{ finger: 9, swipe: 0, fruit: 1, last: x.tick, x: 0, y: 0.5 }] }),
      x => ({ ...x, extra: 1 }),
      () => null,
    ];
    expect(s.objects.length).toBeGreaterThan(0);
    for (const [i, f] of bad.entries()) expect(validSplash(f(s)), `case ${i}`).toBe(false);
  });

  it("refuses a Free Play toss of two fruit: Free Play tosses one at a time", () => {
    const s = runTo(createSplash('endless', 4, false), 1000, fixed(1 / 60));
    expect(validSplash(s)).toBe(true);
    expect(s).toMatchObject({ tossed: 2, nextId: 2, missed: 1 });
    const a = s.objects[0];
    // Two fruit leaving together on the second toss's tick, the counts made to agree.
    const pair = [{ ...a, id: 0 }, { ...a, id: 1, x0: a.x0 + (a.x0 > 0 ? -0.25 : 0.25) }];
    expect(validSplash({ ...s, missed: 0, objects: pair, toss: pair })).toBe(false);
    // The same forge with one fruit and the counts kept still passes, so it is the second fruit that is refused.
    expect(validSplash({ ...s, toss: [{ ...a }] })).toBe(true);
  });
});
