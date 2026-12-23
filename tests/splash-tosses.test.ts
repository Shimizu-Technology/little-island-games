/**
 * splash p1.09 (issue #477): World 1's tosses (spec-fruit-splash: "Tosses", "What makes each world different",
 * "Points and stars"; design note §4, "Tosses"). Covers each level's pace and objects per toss, harder levels never
 * flying faster, and, over every served seed: the band, the spacing, the clusters, no bumps (at the real sizes and
 * at Helper's 10% bigger ones), the objects-a-minute cap, the round's puffer rules, the engine tossing exactly the
 * plan, and one straight 0.8 H/s swipe taking every multi-fruit toss as one big splash on the real engine. Then the
 * same planner at Free Play's top pace, 1.8 s, and unit cases for each check.
 */
import { describe, expect, it } from 'vitest';
import { type SplashObject } from '../src/arcade/games/fruit-splash/splash/arc';
import { LEAD_TICKS, reachWitness, roundPufferProblems, strokeAt, tossProblems, type ReachWitness, type TossList, type Tossed } from '../src/arcade/games/fruit-splash/splash/checks';
import { createSplash, type SplashEvent } from '../src/arcade/games/fruit-splash/splash/engine';
import { roundTosses, SEEDS_PER_LEVEL, servedSeed, splashLevel, splashLevels, WORLD_ONE, type SplashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { mostPairs, roundPlan } from '../src/arcade/games/fruit-splash/splash/tosses';
import { BAND_HALF, CHAIN_TICKS, PULL, TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { down, fixed, move, play, runTo, up, type Cue } from './fixtures/splash';

const apex = (o: Pick<SplashObject, 'vy' | 'pull'>) => (o.vy * o.vy) / (2 * o.pull);
const perToss = (l: (typeof splashLevels)[number]) => (roundTosses(l.recipe.tossTicks) + l.recipe.pairs) / roundTosses(l.recipe.tossTicks);
const plans = splashLevels.flatMap(l => l.seeds.map(seed => ({ level: l, seed, plan: roundPlan(l, seed) })));
/** A round's rhythm, a 1 for each single toss and a 2 for each pair, and how many times a pair follows a pair. */
const rhythm = (plan: readonly { objects: readonly unknown[] }[]) => plan.map(t => t.objects.length).join('');
const inARow = (r: string) => [...r].filter((c, i) => c === '2' && r[i - 1] === '2').length;
/** Measured on the served seeds: W1-8's pairs in a row, seed by seed, and each level's total from W1-3 on. */
const W8_IN_A_ROW = [3, 0, 2, 2, 3, 1, 2, 1];
const IN_A_ROW = [3, 11, 10, 22, 29, 14];
/** A test level: World 1's planner with another recipe. */
const recipeLevel = (id: string, tossTicks: number, pairs: number) => ({ ...splashLevel('w1-8'), id, recipe: { tossTicks, pairs } }) as unknown as SplashLevel;

describe("World 1's pace", () => {
  it('runs from 1 toss every 2.6 s at level 1 to 1–2 fruit (1.5 on average) every 2.0 s at level 8, two-fruit tosses from level 3', () => {
    expect(splashLevels.map(l => l.recipe.tossTicks / TICKS_PER_SECOND)).toEqual([2.6, 2.5125, 2.4291666666666667, 2.3416666666666668, 2.2583333333333333, 2.1708333333333334, 2.0875, 2]);
    expect(splashLevels.map(l => Number(perToss(l).toFixed(2)))).toEqual([1, 1, 1.12, 1.2, 1.27, 1.33, 1.41, 1.5]);
    for (const { level, plan } of plans) {
      const counts = plan.map(t => t.objects.length);
      expect(counts.every(c => c === 1 || c === 2), level.id).toBe(true);
      expect(counts.filter(c => c === 2).length, level.id).toBe(level.recipe.pairs);
      if (level.index < 3) expect(Math.max(...counts)).toBe(1);
      // Fruit only: no puffer fish, coconut or starfruit, and no wind (sideways speed stays inside the plain 0.05 H/s).
      for (const o of plan.flatMap(t => t.objects)) {
        expect(o.kind).toBe('fruit');
        expect(Math.abs(o.vx)).toBeLessThanOrEqual(0.05);
      }
    }
    expect(SEEDS_PER_LEVEL).toBe(8);
    for (const l of splashLevels) expect(new Set(l.seeds).size).toBe(8);
  });

  it('brings more fruit and closer tosses at harder levels, and never a faster pull or arc', () => {
    for (let i = 1; i < WORLD_ONE.length; i++) {
      expect(WORLD_ONE[i].tossTicks).toBeLessThan(WORLD_ONE[i - 1].tossTicks);
      expect(perToss(splashLevels[i])).toBeGreaterThanOrEqual(perToss(splashLevels[i - 1]));
    }
    // Every level draws from the same pull and the same highest points, so every fruit hangs at least 2.0 s.
    for (const { level, plan } of plans) for (const o of plan.flatMap(t => t.objects)) {
      expect(o.pull, level.id).toBe(PULL);
      expect(apex(o)).toBeGreaterThanOrEqual(0.65 - 1e-12);
      expect(apex(o)).toBeLessThanOrEqual(0.8 + 1e-12);
      expect((o.land - o.launch) / TICKS_PER_SECOND).toBeGreaterThanOrEqual(2);
    }
  });

  it('serves only its own seeds, whatever the screen draws', () => {
    const l = splashLevel('w1-5');
    for (const entropy of [0, 1, 7, 2 ** 31, 2 ** 32 - 1]) expect(l.seeds).toContain(servedSeed(l, entropy));
  });

  it("spreads exactly the recipe's pairs, a pair behind a pair only where both find room, so harder levels keep their variety", () => {
    // W1-8's eight served rounds: eight different rhythms, with pairs in a row where the room check let them.
    const w8 = splashLevel('w1-8').seeds.map(seed => rhythm(roundPlan(splashLevel('w1-8'), seed)));
    expect(new Set(w8).size).toBe(8);
    expect(w8.map(inARow)).toEqual(W8_IN_A_ROW);
    // Pairs in a row over each level's served seeds, W1-3 to W1-8.
    expect(splashLevels.slice(2).map(l => l.seeds.map(seed => inARow(rhythm(roundPlan(l, seed)))).reduce((a, b) => a + b, 0))).toEqual(IN_A_ROW);
    // The pairs are drawn so a round never needs two in a row: a recipe that would is refused before any toss.
    expect(mostPairs(30, false)).toBe(15);
    expect(mostPairs(29, true)).toBe(14);
    expect(() => roundPlan(recipeLevel('w1-8 sixteen', 480, 16), 1)).toThrow('16 pairs in 30 tosses need two in a row');
  });
});

describe('every served seed', () => {
  it('passes the toss checks and the round puffer checks: band, spacing, clusters, reach, no bumps, 50 a minute, also at Helper\'s sizes', () => {
    for (const { level, seed, plan } of plans) {
      expect(tossProblems(plan), `${level.id} seed ${seed}`).toEqual([]);
      // Helper's fruit are 10% bigger on the same launch points: the band and the room hold at that size too.
      expect(tossProblems(plan, { size: 1.1 }), `${level.id} seed ${seed} at Helper's size`).toEqual([]);
      expect(roundPufferProblems(plan), `${level.id} seed ${seed}`).toEqual([]);
    }
  });

  it('keeps the numbers the checks promise, measured directly', () => {
    let pairs = 0, widest = 0, highest = 0, latest = 0, gap = Infinity, objectsAMinute = 0;
    for (const { level, plan } of plans) {
      for (let i = 0; i < plan.length; i++) {
        const t = plan[i], launches = t.objects.map(o => o.launch);
        expect(Math.min(...launches)).toBe(t.tick);
        latest = Math.max(latest, Math.max(...launches) - t.tick);
        // The time between tosses, toss to toss.
        if (i) gap = Math.min(gap, t.tick - plan[i - 1].tick);
        if (t.objects.length === 2) {
          pairs++;
          widest = Math.max(widest, Math.abs(t.objects[0].x0 - t.objects[1].x0));
          highest = Math.max(highest, Math.abs(apex(t.objects[0]) - apex(t.objects[1])));
        }
      }
      objectsAMinute = Math.max(objectsAMinute, (plan.flatMap(t => t.objects).length / plan.length / (level.recipe.tossTicks / TICKS_PER_SECOND)) * 60);
    }
    expect(pairs).toBe(51 * 8);
    expect(latest).toBeLessThanOrEqual(0.15 * TICKS_PER_SECOND);
    expect(widest).toBeLessThanOrEqual(0.3);
    expect(highest).toBeLessThanOrEqual(0.1);
    expect(gap).toBeGreaterThanOrEqual(1.8 * TICKS_PER_SECOND);
    expect(gap).toBe(480);
    expect(objectsAMinute).toBeLessThanOrEqual(50);
    expect(objectsAMinute).toBe(45);
  });

  it('is exactly what the engine tosses, whatever is cut', () => {
    for (const { level, seed, plan } of plans) {
      const seen = new Map<number, SplashObject>();
      let s = createSplash(level, seed, false);
      s = runTo(s, 2 ** 30, fixed(0.1), x => { for (const o of x.objects) if (!seen.has(o.id)) seen.set(o.id, o); });
      expect(s.phase).toBe('done');
      expect([...seen.values()], `${level.id} seed ${seed}`).toEqual(plan.flatMap(t => t.objects));
    }
  });

  it('lets one straight 0.8 H/s swipe take both fruit of every two-fruit toss as one big splash, on the real engine', () => {
    let proved = 0;
    for (const { level, seed, plan } of plans) {
      const pairs = plan.filter(t => t.objects.length === 2);
      if (!pairs.length) continue;
      const cues: Cue[] = [], wanted: [number, number][] = [], w2t = new Map<number, [number, number]>();
      pairs.forEach((t, k) => {
        const w = reachWitness(t.objects[0], t.objects[1]);
        expect(w, `${level.id} seed ${seed} toss at ${t.tick}`).not.toBeNull();
        cues.push(...straightSwipe(w!, 500 + k));
        wanted.push([w!.first.id, w!.second.id]);
        // The engine cuts each fruit on the very tick the check worked out.
        w2t.set(w!.first.id, w!.cuts);
      });
      const splits = new Map<number, Extract<SplashEvent, { kind: 'split' }>>(), bigs: Extract<SplashEvent, { kind: 'bigSplash' }>[] = [];
      const seenEvents = new Set<string>();
      play(createSplash(level, seed, false), cues, fixed(1 / 60), Infinity, s => {
        for (const e of s.events) {
          const key = JSON.stringify(e);
          if (seenEvents.has(key)) continue;
          seenEvents.add(key);
          if (e.kind === 'split') splits.set(e.id, e);
          if (e.kind === 'bigSplash') bigs.push(e);
        }
      });
      for (const [a, b] of wanted) {
        const sa = splits.get(a), sb = splits.get(b);
        expect(sa && sb, `${level.id} seed ${seed}: fruit ${a} and ${b} both split`).toBeTruthy();
        expect(sa!.swipe).toBe(sb!.swipe);
        expect(Math.abs(sb!.tick - sa!.tick)).toBeLessThanOrEqual(CHAIN_TICKS);
        expect([sa!.tick, sb!.tick]).toEqual(w2t.get(a));
        expect(bigs.some(e => e.swipe === sa!.swipe && e.fruit >= 2)).toBe(true);
        proved++;
      }
    }
    expect(proved).toBe(51 * 8);
  });
});

describe('other seeds', () => {
  const check = (id: string, seed: number) => {
    const l = splashLevel(id as never), plan = roundPlan(l, seed);
    expect(plan.filter(t => t.objects.length === 2).length).toBe(l.recipe.pairs);
    expect(tossProblems(plan), `${id} seed ${seed}`).toEqual([]);
    expect(tossProblems(plan, { size: 1.1 }), `${id} seed ${seed} at Helper's size`).toEqual([]);
  };
  it('plan as cleanly, including seeds where a pair is drawn again to keep its launch points within 0.3 H, and one where a toss is drawn again', () => {
    // w1-3 42 and w1-5 6 first draw a pair 0.3 H wide; w1-8 51 finds toss 7 with nowhere to go until toss 6 is drawn again.
    for (const [id, seed] of [['w1-3', 42], ['w1-5', 6], ['w1-8', 51]] as const) check(id, seed);
  });
  it.runIf(process.env.LITTLE_ISLAND_SLOW_QA === '1')('plan 100 more seeds of every level cleanly (slow QA)', () => {
    for (const l of splashLevels) for (let seed = 1000; seed < 1100; seed++) check(l.id, seed);
  }, 600000);
});

describe("Free Play's top pace, a toss every 1.8 s", () => {
  it("plans whole rounds at Helper's sizes with a pair at every other toss, the most that pace carries, and refuses more", () => {
    const top = recipeLevel('free 1.8 s', 432, 17);
    for (const seed of [1, 2, 3]) {
      const plan = roundPlan(top, seed);
      expect(plan.length).toBe(33);
      expect(plan.filter(t => t.objects.length === 2).length).toBe(17);
      expect(tossProblems(plan, { perMinute: 60 }), `seed ${seed}`).toEqual([]);
      expect(tossProblems(plan, { perMinute: 60, size: 1.1 }), `seed ${seed} at Helper's size`).toEqual([]);
      // Every fruit is still in the air when the next toss leaves, so a pair behind a pair would need four lanes.
      expect(inARow(rhythm(plan))).toBe(0);
    }
    // W4-8's 1.7 a toss would need pairs in a row (or three-fruit tosses) at this pace.
    expect(() => roundPlan(recipeLevel('free 1.7', 432, 23), 1)).toThrow('23 pairs in 33 tosses need two in a row');
  });
});

/** The witness's stroke on the engine: one finger in a straight line at 0.8 H/s, a sample every tick, lifting just after its second cut. */
function straightSwipe(w: ReachWitness, id: number): Cue[] {
  const start = w.t0 - LEAD_TICKS, end = Math.max(...w.cuts) + 2, at = (t: number) => strokeAt(w, t);
  expect(Math.hypot(w.step.x, w.step.y) * TICKS_PER_SECOND).toBeCloseTo(0.8, 12);
  const cues: Cue[] = [{ tick: start, input: down(id, at(start).x, at(start).y) }];
  for (let t = start + 1; t <= end; t++) cues.push({ tick: t, input: move(id, at(t).x, at(t).y) });
  cues.push({ tick: end, input: up(id) });
  return cues;
}

// ---- Unit cases: each check finds the problem it names. ----

/** A plain fruit leaving at `launch` from `x0`, with its highest point `top`. */
const fruit = (id: number, launch: number, x0: number, top = 0.7, r = 0.11, vx = 0, kind = 'fruit'): Tossed => {
  const vy = Math.sqrt(2 * PULL * top);
  return { id, kind, launch, land: launch + Math.ceil(((2 * vy) / PULL) * TICKS_PER_SECOND), x0, vx, vy, pull: PULL, r };
};
const toss = (...objects: Tossed[]) => ({ tick: Math.min(...objects.map(o => o.launch)), objects });
/** Two fine single tosses 2.6 s apart: the baseline every case changes one thing in. */
const fine: TossList = [toss(fruit(0, 360, -0.2)), toss(fruit(1, 984, 0.2))];
const problems = (t: TossList) => tossProblems(t);

describe('the toss checks', () => {
  it('pass a plain round and a reachable pair', () => {
    expect(problems(fine)).toEqual([]);
    expect(problems([toss(fruit(0, 360, -0.13), fruit(1, 370, 0.12, 0.72)), toss(fruit(2, 984, 0))])).toEqual([]);
  });

  it('find a body leaving the band', () => {
    expect(problems([toss(fruit(0, 360, BAND_HALF - 0.1)), fine[1]])).toEqual([expect.stringContaining('leaves the band')]);
    expect(problems([toss(fruit(0, 360, 0.25, 0.7, 0.11, 0.05)), fine[1]])).toEqual([expect.stringContaining('leaves the band')]);
  });

  it('find tosses too close, objects leaving too far apart, and too many objects', () => {
    expect(problems([fine[0], toss(fruit(1, 360 + 431, 0.2))])).toContain('toss 1 leaves under 1.8 s after the one before');
    expect(problems([toss(fruit(0, 360, -0.3), fruit(1, 360 + 73, 0.3)), toss(fruit(2, 1100, 0))])).toContain("toss 0's objects leave more than 0.3 s apart");
    expect(problems([toss(fruit(0, 360, -0.3), fruit(1, 360, -0.05), fruit(2, 360, 0.2), fruit(3, 360, 0.3)), fine[1]])).toContain('toss 0 has 4 objects');
    // The time between tosses runs from toss to toss: a pair whose second fruit leaves late still lets the next
    // toss leave exactly 1.8 s after it.
    expect(problems([toss(fruit(0, 360, -0.3), fruit(1, 396, -0.07, 0.72)), toss(fruit(2, 360 + 432, 0.18))])).toEqual([]);
  });

  it('find a cluster leaving too far apart in time, place or height, and one no straight 0.8 H/s stroke takes', () => {
    expect(problems([toss(fruit(0, 360, -0.13), fruit(1, 360 + 37, 0.12)), toss(fruit(2, 1100, 0))])).toContain("toss 0's fruit leave more than 0.15 s apart");
    expect(problems([toss(fruit(0, 360, -0.16), fruit(1, 360, 0.15)), toss(fruit(2, 984, 0))])).toContain("toss 0's fruit leave from points more than 0.3 H apart");
    expect(problems([toss(fruit(0, 360, -0.13, 0.66), fruit(1, 360, 0.12, 0.77)), toss(fruit(2, 984, 0))])).toContain("toss 0's highest points are more than 0.1 H apart");
    // Far apart, the second leaving as late as a toss allows: no straight 0.8 H/s stroke takes both inside 0.3 s.
    expect(problems([toss(fruit(0, 360, -0.3, 0.65, 0.105), fruit(1, 396, 0.3, 0.65, 0.105)), toss(fruit(2, 1100, 0))]))
      .toContain('toss 0: no straight 0.8 H/s stroke takes both fruit within 0.3 s');
  });

  it("find a body leaving the band, and two that bump, at Helper's 10% bigger sizes", () => {
    const pair = [toss(fruit(0, 360, -0.115), fruit(1, 360, 0.115)), toss(fruit(2, 984, 0))];
    expect(tossProblems(pair).filter(p => p.includes('bump'))).toEqual([]);
    expect(tossProblems(pair, { size: 1.1 })).toContain('objects 0 and 1 bump');
    const edge = [toss(fruit(0, 360, 0.3)), fine[1]];
    expect(tossProblems(edge)).toEqual([]);
    expect(tossProblems(edge, { size: 1.1 })).toEqual([expect.stringContaining('object 0 leaves the band')]);
  });

  it('find two bodies that bump, in one toss or across two', () => {
    expect(problems([toss(fruit(0, 360, -0.05), fruit(1, 360, 0.15)), toss(fruit(2, 984, 0))])).toContain('objects 0 and 1 bump');
    // A fruit still falling when the next toss's fruit rises under it.
    expect(problems([toss(fruit(0, 360, 0.1, 0.8)), toss(fruit(1, 360 + 480, 0.12))])).toContain('objects 0 and 1 bump');
  });

  it('find the per-toss puffer rules: alone, two in one toss, and under 0.08 H from a fruit', () => {
    const p = (id: number, launch: number, x0: number) => fruit(id, launch, x0, 0.7, 0.08, 0, 'puffer');
    expect(problems([toss(p(0, 360, 0)), fine[1]])).toContain('toss 0 has a puffer fish alone');
    expect(problems([toss(fruit(0, 360, -0.3), p(1, 360, 0), p(2, 360, 0.3)), fine[1]])).toContain('toss 0 has more than one puffer fish');
    expect(problems([toss(fruit(0, 360, -0.2), p(1, 360, 0.1)), fine[1]])).toContain('puffer fish 1 passes under 0.08 H from fruit 0');
    expect(problems([toss(fruit(0, 360, -0.28), p(1, 360, 0.2)), toss(fruit(2, 984, 0))])).toEqual([]);
  });

  it('find more than 50 objects a minute', () => {
    const busy: TossList = Array.from({ length: 10 }, (_, i) => toss(fruit(2 * i, 360 + i * 432, -0.15), fruit(2 * i + 1, 360 + i * 432, 0.12)));
    expect(problems(busy).filter(p => !p.includes('bump') && !p.includes('stroke'))).toContain('66.67 objects a minute, over 50');
    expect(tossProblems(busy, { perMinute: 70 }).some(p => p.includes('a minute'))).toBe(false);
  });

  it('keep the round puffer rules apart: one puffer in nine objects passes the toss checks and fails the round checks', () => {
    // A Free Play step-1 stretch: nine objects in 20 s with one puffer fish, from 20 s on.
    const p = (id: number, launch: number, x0: number) => fruit(id, launch, x0, 0.7, 0.08, 0, 'puffer');
    const stretch: TossList = [
      toss(fruit(0, 4800, -0.13), fruit(1, 4800, 0.12)), toss(fruit(2, 5340, 0)), toss(fruit(3, 5880, -0.28), p(4, 5880, 0.2)),
      toss(fruit(5, 6420, 0)), toss(fruit(6, 6960, -0.13), fruit(7, 6960, 0.12)), toss(fruit(8, 7500, 0)),
    ];
    expect(tossProblems(stretch)).toEqual([]);
    expect(roundPufferProblems(stretch)).toEqual(['1 puffer fish in 9 objects']);
    expect(roundPufferProblems([toss(fruit(0, 360, -0.28), p(1, 360, 0.2))])).toContain("puffer fish 1 in the round's first 10 s");
  });
});
