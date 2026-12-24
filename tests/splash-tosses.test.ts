/**
 * splash p1.09 (issue #477): World 1's tosses (spec-fruit-splash: "Tosses", "What makes each world different",
 * "Points and stars"; design note §4, "Tosses"). Covers each level's pace and objects per toss, harder levels never
 * flying faster, and, over every served seed: the band, the spacing, the clusters, no bumps (at the real sizes and
 * at Helper's 10% bigger ones), the objects-a-minute cap, the round's puffer rules, the engine tossing exactly the
 * plan, and one straight 0.8 H/s swipe taking every multi-fruit toss as one big splash on the real engine. Then the
 * same planner at Free Play's top pace, 1.8 s, and unit cases for each check.
 *
 * splash p1.10 (issue #478): the checks take variant-neutral tosses and build Helper's arcs themselves (design note §4,
 * amended after spec change 1). Every served seed passes them with Helper off and on: the band and same-toss no-bump
 * on bodies at Helper's sizes and times, and the cluster reach with Helper's arcs. Fruit from back-to-back tosses may
 * cross. Unit cases cover each amended rule, each with a witness the planted fault lets through.
 */
import { describe, expect, it } from 'vitest';
import { objectAt, tossFlown, type PlannedObject, type SplashObject } from '../src/arcade/games/fruit-splash/splash/arc';
import { LEAD_TICKS, reachWitness, roundPufferProblems, strokeAt, tossProblems, type ReachWitness, type TossList } from '../src/arcade/games/fruit-splash/splash/checks';
import { segmentHits } from '../src/arcade/games/fruit-splash/splash/cut';
import { createSplash, type SplashEvent } from '../src/arcade/games/fruit-splash/splash/engine';
import { roundTosses, SEEDS_PER_LEVEL, servedSeed, splashLevel, splashLevels, WORLD_ONE, type SplashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { mostPairs, roundPlan } from '../src/arcade/games/fruit-splash/splash/tosses';
import { BAND_HALF, CHAIN_TICKS, TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { down, fixed, move, play, runTo, up, type Cue } from './fixtures/splash';

const apex = (o: Pick<SplashObject, 'vy' | 'pull'>) => (o.vy * o.vy) / (2 * o.pull);
const perToss = (l: (typeof splashLevels)[number]) => (roundTosses(l.recipe.tossTicks) + l.recipe.pairs) / roundTosses(l.recipe.tossTicks);
const plans = splashLevels.flatMap(l => l.seeds.map(seed => ({ level: l, seed, plan: roundPlan(l, seed) })));
/** A plan as it flies in one variant. */
const flights = (plan: ReturnType<typeof roundPlan>, helper: boolean) => plan.map((t, i) => tossFlown(t.objects, helper, i));
/** A round's rhythm, a 1 for each single toss and a 2 for each pair, and how many times a pair follows a pair. */
const rhythm = (plan: readonly { objects: readonly unknown[] }[]) => plan.map(t => t.objects.length).join('');
const inARow = (r: string) => [...r].filter((c, i) => c === '2' && r[i - 1] === '2').length;
/** Measured on the served seeds: W1-8's pairs in a row, seed by seed, and each level's total from W1-3 on. */
const W8_IN_A_ROW = [3, 2, 3, 2, 2, 3, 2, 1];
const IN_A_ROW = [3, 11, 10, 21, 29, 18];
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
        expect(o.u).toBeGreaterThanOrEqual(0);
        expect(o.u).toBeLessThanOrEqual(1);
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
    // Every level draws from the same pull and the same highest points, so every fruit hangs at least 2.0 s; with
    // Helper, 10% bigger, under 1.05 H/s², 0.78–0.84 H high, at least 2.4 s.
    for (const { level, plan } of plans) {
      const off = flights(plan, false).flat(), on = flights(plan, true).flat();
      off.forEach((o, k) => {
        expect(o.pull, level.id).toBe(1.3);
        expect(apex(o)).toBeGreaterThanOrEqual(0.65 - 1e-12);
        expect(apex(o)).toBeLessThanOrEqual(0.8 + 1e-12);
        expect((o.land - o.launch) / TICKS_PER_SECOND).toBeGreaterThanOrEqual(2);
        const h = on[k];
        expect(h.pull, level.id).toBe(1.05);
        expect(apex(h)).toBeGreaterThanOrEqual(0.78 - 1e-12);
        expect(apex(h)).toBeLessThanOrEqual(0.84 + 1e-12);
        expect((h.land - h.launch) / TICKS_PER_SECOND).toBeGreaterThanOrEqual(2.4);
        expect(h.r / o.r).toBeCloseTo(1.1, 12);
        expect([h.launch, h.x0, h.vx]).toEqual([o.launch, o.x0, o.vx]);
      });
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
    expect(mostPairs(30)).toBe(15);
    expect(mostPairs(29)).toBe(15);
    expect(() => roundPlan(recipeLevel('w1-8 sixteen', 480, 16), 1)).toThrow('16 pairs in 30 tosses need two in a row');
  });
});

describe('every served seed', () => {
  it("passes the toss checks and the round puffer checks, Helper off and on: band, spacing, clusters, reach, same-toss no-bump, 50 a minute", () => {
    for (const { level, seed, plan } of plans) {
      expect(tossProblems(plan), `${level.id} seed ${seed}`).toEqual([]);
      expect(roundPufferProblems(plan), `${level.id} seed ${seed}`).toEqual([]);
    }
  });

  it("keeps every body in the band and every pair apart with Helper's 10% bigger, longer-flying fruit, measured directly", () => {
    let least = Infinity;
    for (const { plan } of plans) for (const toss of flights(plan, true)) {
      for (const o of toss) for (let t = o.launch; t <= o.land; t++) expect(Math.abs(objectAt(o, t).x) + o.r).toBeLessThanOrEqual(BAND_HALF + 1e-12);
      if (toss.length === 2) for (let t = Math.max(toss[0].launch, toss[1].launch); t < Math.min(toss[0].land, toss[1].land); t++) {
        const a = objectAt(toss[0], t), b = objectAt(toss[1], t);
        least = Math.min(least, Math.hypot(a.x - b.x, a.y - b.y) - toss[0].r - toss[1].r);
      }
    }
    expect(least).toBeGreaterThan(0);
  });

  it('keeps the numbers the checks promise, measured directly', () => {
    let pairs = 0, widest = 0, highest = 0, latest = 0, gap = Infinity, objectsAMinute = 0;
    for (const { level, plan } of plans) {
      for (let i = 0; i < plan.length; i++) {
        const t = plan[i], launches = t.objects.map(o => o.launch), f = flights(plan, false)[i];
        expect(Math.min(...launches)).toBe(t.tick);
        latest = Math.max(latest, Math.max(...launches) - t.tick);
        // The time between tosses, toss to toss.
        if (i) gap = Math.min(gap, t.tick - plan[i - 1].tick);
        if (t.objects.length === 2) {
          pairs++;
          widest = Math.max(widest, Math.abs(t.objects[0].x0 - t.objects[1].x0));
          highest = Math.max(highest, Math.abs(apex(f[0]) - apex(f[1])));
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

  it('is exactly what the engine tosses, whatever is cut, Helper off and on', () => {
    for (const { level, seed, plan } of plans) for (const helper of [false, true]) {
      const seen = new Map<number, SplashObject>();
      let s = createSplash(level, seed, helper);
      s = runTo(s, 2 ** 30, fixed(0.1), x => { for (const o of x.objects) if (!seen.has(o.id)) seen.set(o.id, o); });
      expect(s.phase).toBe('done');
      expect([...seen.values()], `${level.id} seed ${seed}`).toEqual(flights(plan, helper).flat());
    }
  });

  it('lets one straight 0.8 H/s swipe take both fruit of every two-fruit toss as one big splash, on the real engine, Helper off and on', () => {
    let proved = 0;
    for (const { level, seed, plan } of plans) for (const helper of [false, true]) {
      const pairs = flights(plan, helper).filter(t => t.length === 2);
      if (!pairs.length) continue;
      const cues: Cue[] = [], wanted: [number, number][] = [], w2t = new Map<number, number[]>();
      pairs.forEach((t, k) => {
        const w = reachWitness(t);
        expect(w, `${level.id} seed ${seed} toss ${t[0].toss}${helper ? ' with Helper' : ''}`).not.toBeNull();
        cues.push(...straightSwipe(w!, 500 + k));
        wanted.push([w!.order[0].id, w!.order[1].id]);
        // The engine cuts each fruit on the very tick the check worked out.
        w2t.set(w!.order[0].id, w!.cuts);
      });
      const splits = new Map<number, Extract<SplashEvent, { kind: 'split' }>>(), bigs: Extract<SplashEvent, { kind: 'bigSplash' }>[] = [];
      const seenEvents = new Set<string>();
      play(createSplash(level, seed, helper), cues, fixed(1 / 60), Infinity, s => {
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
    expect(proved).toBe(2 * 51 * 8);
  });
});

describe('other seeds', () => {
  const check = (id: string, seed: number) => {
    const l = splashLevel(id as never), plan = roundPlan(l, seed);
    expect(plan.filter(t => t.objects.length === 2).length).toBe(l.recipe.pairs);
    expect(tossProblems(plan), `${id} seed ${seed}`).toEqual([]);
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
  it("plans whole rounds, Helper off and on, with a pair at every other toss, the most that pace carries, and refuses more", () => {
    const top = recipeLevel('free 1.8 s', 432, 17);
    for (const seed of [1, 2, 3]) {
      const plan = roundPlan(top, seed);
      expect(plan.length).toBe(33);
      expect(plan.filter(t => t.objects.length === 2).length).toBe(17);
      expect(tossProblems(plan, { perMinute: 60 }), `seed ${seed}`).toEqual([]);
      // Every fruit is still in the air when the next toss leaves, so a pair behind a pair would need four lanes.
      expect(inARow(rhythm(plan))).toBe(0);
    }
    // W4-8's 1.7 a toss would need pairs in a row (or three-fruit tosses) at this pace.
    expect(() => roundPlan(recipeLevel('free 1.7', 432, 23), 1)).toThrow('23 pairs in 33 tosses need two in a row');
  });
});

/** The witness's stroke on the engine: one finger in a straight line at 0.8 H/s, a sample every tick, lifting just after its last cut. */
function straightSwipe(w: ReachWitness, id: number): Cue[] {
  const start = w.t0 - LEAD_TICKS, end = Math.max(...w.cuts) + 2, at = (t: number) => strokeAt(w, t);
  expect(Math.hypot(w.step.x, w.step.y) * TICKS_PER_SECOND).toBeCloseTo(0.8, 12);
  const cues: Cue[] = [{ tick: start, input: down(id, at(start).x, at(start).y) }];
  for (let t = start + 1; t <= end; t++) cues.push({ tick: t, input: move(id, at(t).x, at(t).y) });
  cues.push({ tick: end, input: up(id) });
  return cues;
}

// ---- Unit cases: each check finds the problem it names. ----

/** Apex code for a Helper-off highest point `top` (0.65–0.80 H). */
const code = (top: number) => (top - 0.65) / 0.15;
/** A planned fruit leaving at `launch` from `x0`, with its Helper-off highest point `top` and half-size `r`. */
const fruit = (id: number, launch: number, x0: number, top = 0.7, r = 0.11, vx = 0, kind = 'fruit'): PlannedObject<string> => ({ id, kind, look: 0, launch, x0, vx, u: code(top), r });
const puffer = (id: number, launch: number, x0: number, top = 0.7) => fruit(id, launch, x0, top, 0.08, 0, 'puffer');
const toss = (...objects: PlannedObject<string>[]) => ({ tick: Math.min(...objects.map(o => o.launch)), objects });
/** Two fine single tosses 2.6 s apart: the baseline every case changes one thing in. */
const fine: TossList = [toss(fruit(0, 360, -0.2)), toss(fruit(1, 984, 0.2))];
const problems = (t: TossList) => tossProblems(t);
const flownAll = (t: TossList, helper: boolean) => t.map((x, i) => tossFlown(x.objects, helper, i));

describe('the toss checks', () => {
  it('pass a plain round and a reachable pair', () => {
    expect(problems(fine)).toEqual([]);
    expect(problems([toss(fruit(0, 360, -0.13), fruit(1, 370, 0.12, 0.72)), toss(fruit(2, 984, 0))])).toEqual([]);
  });

  it('find a body leaving the band, Helper off, or only with Helper', () => {
    expect(problems([toss(fruit(0, 360, BAND_HALF - 0.1)), fine[1]])).toEqual(['object 0 leaves the band on tick 360', 'object 0 leaves the band on tick 360 with Helper']);
    expect(problems([toss(fruit(0, 360, 0.25, 0.7, 0.11, 0.05)), fine[1]])).toEqual([expect.stringContaining('leaves the band'), expect.stringContaining('leaves the band')]);
    // 0.3 + 0.11 fits the 0.42 H half-band; Helper's 0.121 does not.
    expect(problems([toss(fruit(0, 360, 0.3)), fine[1]])).toEqual([expect.stringMatching(/^object 0 leaves the band on tick \d+ with Helper$/)]);
    // Helper's fruit hang longer, so a drifting fruit that lands inside the band without Helper drifts out with it.
    const drift = [toss(fruit(0, 360, 0.2, 0.8, 0.105, 0.05)), fine[1]];
    const off = flownAll(drift, false)[0][0], on = flownAll(drift, true)[0][0];
    expect(Math.abs(objectAt(off, off.land).x) + off.r).toBeLessThanOrEqual(BAND_HALF);
    expect(Math.abs(objectAt(on, on.land).x) + on.r).toBeGreaterThan(BAND_HALF);
    expect(problems(drift)).toEqual([expect.stringContaining('with Helper')]);
  });

  it('find tosses too close, objects leaving too far apart, and too many objects, on the Helper-off schedule', () => {
    expect(problems([fine[0], toss(fruit(1, 360 + 431, 0.2))])).toContain('toss 1 leaves under 1.8 s after the one before');
    expect(problems([toss(fruit(0, 360, -0.3), fruit(1, 360 + 73, 0.3)), toss(fruit(2, 1100, 0))])).toContain("toss 0's objects leave more than 0.3 s apart");
    // A toss of four is refused for its size alone, before any cluster check: the reach search, which tries every
    // order of the fruit, never runs on it (planted fault: search it anyway, and it finds no 0.3 s stroke too).
    const four = problems([toss(fruit(0, 360, -0.3), fruit(1, 360, -0.05), fruit(2, 360, 0.2), fruit(3, 360, 0.3)), fine[1]]);
    expect(four).toContain('toss 0 has 4 objects');
    expect(four.filter(p => p.startsWith("toss 0's fruit") || p.startsWith("toss 0's highest") || p.startsWith('toss 0: no straight'))).toEqual([]);
    // The time between tosses runs from toss to toss: a pair whose second fruit leaves late still lets the next
    // toss leave exactly 1.8 s after it.
    expect(problems([toss(fruit(0, 360, -0.29), fruit(1, 396, -0.04, 0.72)), toss(fruit(2, 360 + 432, 0.18))])).toEqual([]);
    expect(0.3 * TICKS_PER_SECOND).toBe(72);
    expect(1.8 * TICKS_PER_SECOND).toBe(432);
  });

  it("keeps a toss on its tick when Helper leaves its puffer fish out: the toss's tick is Helper-off's", () => {
    // The puffer leaves first; Helper's toss is the fruit alone, 10 ticks later, and still nothing moves the toss.
    const t: TossList = [toss(puffer(0, 2400, 0.25), fruit(1, 2410, -0.25)), toss(fruit(2, 3000, 0))];
    expect(problems(t)).toEqual([]);
    expect(flownAll(t, true)[0].map(o => o.kind)).toEqual(['fruit']);
    expect(flownAll(t, false)[0].map(o => o.kind)).toEqual(['puffer', 'fruit']);
  });

  it('find a cluster leaving too far apart in time, place or height, and one no straight 0.8 H/s stroke takes', () => {
    expect(problems([toss(fruit(0, 360, -0.13), fruit(1, 360 + 37, 0.12)), toss(fruit(2, 1100, 0))])).toContain("toss 0's fruit leave more than 0.15 s apart");
    expect(problems([toss(fruit(0, 360, -0.16), fruit(1, 360, 0.15)), toss(fruit(2, 984, 0))])).toContain("toss 0's fruit leave from points more than 0.3 H apart");
    expect(problems([toss(fruit(0, 360, -0.13, 0.66), fruit(1, 360, 0.12, 0.77)), toss(fruit(2, 984, 0))])).toContain("toss 0's highest points are more than 0.1 H apart");
    expect(0.15 * TICKS_PER_SECOND).toBe(36);
  });

  it("finds two fruit whose closest cut-to-cut gap is 0.325 s (0.308 s with Helper): over 0.3 s, so no big-splash stroke takes them", () => {
    // Two 0.21 H fruit at x = ±0.18, leaving together. Planted fault: allow 0.35 s between cuts and this passes.
    const pair = [toss(fruit(0, 360, -0.18, 0.7, 0.105), fruit(1, 360, 0.18, 0.7, 0.105)), toss(fruit(2, 1100, 0))];
    expect([false, true].map(h => closestCuts(flownAll(pair, h)[0]))).toEqual([78, 74]);
    expect(0.325 * TICKS_PER_SECOND).toBe(78);
    expect(problems(pair)).toEqual(expect.arrayContaining([
      'toss 0: no straight 0.8 H/s stroke takes every fruit, each within 0.3 s of the one before',
      'toss 0: no straight 0.8 H/s stroke takes every fruit, each within 0.3 s of the one before with Helper',
    ]));
  });

  it('finds two bodies of one toss that bump, Helper off, or only with Helper; never two from back-to-back tosses that cross', () => {
    expect(problems([toss(fruit(0, 360, -0.05), fruit(1, 360, 0.15)), toss(fruit(2, 984, 0))])).toContain('objects 0 and 1 bump');
    // 0.23 H apart: clear at 2 × 0.11, touching at Helper's 2 × 0.121. Planted fault: check bodies Helper off only.
    const pair = [toss(fruit(0, 360, -0.115), fruit(1, 360, 0.115)), toss(fruit(2, 984, 0))];
    expect(problems(pair).filter(p => p.includes('bump'))).toEqual(['objects 0 and 1 bump with Helper']);
    // A fruit still falling from one toss crossing a fruit rising from the next (spec change 1): allowed.
    const crossing = [toss(fruit(0, 360, 0.1, 0.8)), toss(fruit(1, 360 + 480, 0.12))];
    expect(problems(crossing)).toEqual([]);
  });

  it('allow three fruit 0.45 H apart, two only 0.3 H, and take three fruit in one stroke', () => {
    const three = (spread: number) => [toss(fruit(0, 360, -spread / 2, 0.7, 0.105), fruit(1, 360, 0, 0.7, 0.105), fruit(2, 360, spread / 2, 0.7, 0.105)), toss(fruit(3, 1100, 0))];
    expect(problems(three(0.45)).filter(p => p.includes('apart'))).toEqual([]);
    expect(problems(three(0.46)).filter(p => p.includes('apart'))).toEqual(["toss 0's fruit leave from points more than 0.45 H apart"]);
    expect(problems([toss(fruit(0, 360, -0.155, 0.7, 0.105), fruit(1, 360, 0.155, 0.7, 0.105)), toss(fruit(2, 1100, 0))])).toContain("toss 0's fruit leave from points more than 0.3 H apart");
    // Three fruit in a row, 0.22 H apart: one straight 0.8 H/s stroke cuts all three, each within 0.3 s of the one before.
    const w = reachWitness(flownAll(three(0.44), false)[0])!;
    expect(w).not.toBeNull();
    const cuts = [...w.cuts].sort((a, b) => a - b);
    expect(cuts[1] - cuts[0]).toBeLessThanOrEqual(72);
    expect(cuts[2] - cuts[1]).toBeLessThanOrEqual(72);
    expect(problems(three(0.44)).filter(p => p.includes('stroke'))).toEqual([]);
  });

  it('keep fruit over 0.235 H out of three-fruit tosses and tosses with a puffer fish (3F, 1F + 1P, 2F + 1P)', () => {
    const big = 0.12, small = 0.1175;
    const sizes = (t: TossList) => problems(t).filter(p => p.includes('0.235'));
    expect(sizes([toss(fruit(0, 360, -0.22, 0.7, small), fruit(1, 360, 0, 0.7, small), fruit(2, 360, 0.22, 0.7, small)), toss(fruit(3, 1100, 0))])).toEqual([]);
    expect(sizes([toss(fruit(0, 360, -0.22, 0.7, small), fruit(1, 360, 0, 0.7, big), fruit(2, 360, 0.22, 0.7, small)), toss(fruit(3, 1100, 0))])).toEqual(['toss 0 has three fruit, one over 0.235 H across']);
    expect(sizes([toss(fruit(0, 2400, -0.25, 0.7, big), puffer(1, 2400, 0.25)), toss(fruit(2, 3100, 0))])).toEqual(['toss 0 has a fruit over 0.235 H across beside a puffer fish']);
    expect(sizes([toss(fruit(0, 2400, -0.3, 0.7, small), fruit(1, 2400, -0.06, 0.7, big), puffer(2, 2400, 0.3)), toss(fruit(3, 3100, 0))])).toEqual(['toss 0 has a fruit over 0.235 H across beside a puffer fish']);
    // One or two big fruit with no puffer fish is fine.
    expect(sizes([toss(fruit(0, 360, -0.13, 0.7, big), fruit(1, 360, 0.13, 0.7, big)), toss(fruit(2, 1100, 0))])).toEqual([]);
  });

  it('find the per-toss puffer rules: alone, two in one toss, and under 0.08 H from a fruit of its own toss', () => {
    expect(problems([toss(puffer(0, 2400, 0)), toss(fruit(1, 3100, 0.2))])).toContain('toss 0 has a puffer fish alone');
    expect(problems([toss(fruit(0, 2400, -0.3), puffer(1, 2400, 0), puffer(2, 2400, 0.3)), toss(fruit(3, 3100, 0.2))])).toContain('toss 0 has more than one puffer fish');
    expect(problems([toss(fruit(0, 2400, -0.2), puffer(1, 2400, 0.1)), toss(fruit(2, 3100, 0.2))])).toContain('puffer fish 1 passes under 0.08 H from fruit 0');
    expect(problems([toss(fruit(0, 2400, -0.28), puffer(1, 2400, 0.2)), toss(fruit(2, 3024, -0.2))])).toEqual([]);
  });

  it("finds a puffer fish 0.07 H from a fruit of the next toss only when that toss flies with Helper (an off-with-on pair)", () => {
    // Planted fault: check puffer clearance on same-variant pairs only, and this passes.
    const t: TossList = [toss(fruit(0, 360, -0.29), puffer(1, 360, 0.25)), toss(fruit(2, 840, 0.25 - 0.311))];
    const [a, b] = [flownAll(t, false)[0][1], flownAll(t, false)[1][0]], c = flownAll(t, true)[1][0];
    expect(gapBetween(a, b)).toBeGreaterThanOrEqual(0.08);
    expect(gapBetween(a, c)).toBeGreaterThan(0.065);
    expect(gapBetween(a, c)).toBeLessThan(0.075);
    expect(problems(t)).toEqual(['puffer fish 1 passes under 0.08 H from fruit 2 (that one with Helper)']);
  });

  it('finds two puffer fish from back-to-back tosses passing 0.05 H apart, every fruit clear of both', () => {
    // Planted fault: check puffer clearance against fruit only, and this passes.
    const t: TossList = [toss(fruit(0, 360, -0.3, 0.7, 0.105), puffer(1, 360, 0.27)), toss(fruit(2, 840, -0.3, 0.7, 0.105), puffer(3, 840, 0.02))];
    expect(gapBetween(flownAll(t, false)[0][1], flownAll(t, false)[1][1])).toBeCloseTo(0.05, 5);
    expect(tossProblems(t, { perMinute: 60 })).toEqual(['puffer fish 1 passes under 0.08 H from puffer fish 3']);
  });

  it('never puts a toss of three fruit next to a toss with a puffer fish, in either order, where the clearance alone would pass', () => {
    // Planted fault: drop the neighbours check, and both pass. 2.5 s after three fruit (Helper's are down by then), and
    // 2.1 s before them (the puffer fish, at its lowest highest point, is down by then).
    const three = (at: number, from: number) => toss(fruit(from, at, -0.22, 0.7, 0.105), fruit(from + 1, at, 0, 0.7, 0.105), fruit(from + 2, at, 0.22, 0.7, 0.105));
    const after: TossList = [three(2400, 0), toss(fruit(3, 2400 + 600, -0.29), puffer(4, 2400 + 600, 0.27))];
    const before: TossList = [toss(fruit(0, 2400, -0.29, 0.65), puffer(1, 2400, 0.27, 0.65)), three(2400 + 504, 2)];
    for (const [t, i] of [[after, 0], [before, 1]] as const) {
      const p = problems(t);
      expect(p).toContain(`toss ${i} has three fruit next to a toss with a puffer fish`);
      expect(p.filter(x => x.startsWith('puffer fish'))).toEqual([]);
    }
    expect(2.5 * TICKS_PER_SECOND).toBe(600);
    expect(2.1 * TICKS_PER_SECOND).toBe(504);
  });

  it('find a third toss leaving while the first is still in the air', () => {
    const t: TossList = [toss(fruit(0, 360, -0.25)), toss(fruit(1, 360 + 432, 0)), toss(fruit(2, 360 + 864, 0.25))];
    expect(problems(t).filter(p => p.includes('still in the air'))).toEqual([]);
    const tight: TossList = [toss(fruit(0, 360, -0.25)), toss(fruit(1, 600, 0)), toss(fruit(2, 840, 0.25))];
    expect(problems(tight)).toContain('toss 0 is still in the air when toss 2 leaves');
  });

  it('find more than 50 objects a minute', () => {
    const busy: TossList = Array.from({ length: 10 }, (_, i) => toss(fruit(2 * i, 360 + i * 432, -0.15), fruit(2 * i + 1, 360 + i * 432, 0.12)));
    expect(problems(busy)).toContain('66.67 objects a minute, over 50');
    expect(tossProblems(busy, { perMinute: 70 }).some(p => p.includes('a minute'))).toBe(false);
  });

  it('keep the round puffer rules apart: one puffer in nine objects passes the toss checks and fails the round checks', () => {
    // A Free Play step-1 stretch: nine objects in 20 s with one puffer fish, from 20 s on.
    const stretch: TossList = [
      toss(fruit(0, 4800, -0.13), fruit(1, 4800, 0.12)), toss(fruit(2, 5340, -0.2)), toss(fruit(3, 5880, -0.28), puffer(4, 5880, 0.2)),
      toss(fruit(5, 6420, 0)), toss(fruit(6, 6960, -0.13), fruit(7, 6960, 0.12)), toss(fruit(8, 7500, 0)),
    ];
    expect(tossProblems(stretch)).toEqual([]);
    expect(roundPufferProblems(stretch)).toEqual(['1 puffer fish in 9 objects']);
    expect(roundPufferProblems([toss(fruit(0, 360, -0.28), puffer(1, 360, 0.2))])).toContain("puffer fish 1 in the round's first 10 s");
  });
});

/** The least distance between two cut circles (each its circle plus 0.02 H) while both are in the air. */
function gapBetween(a: ReturnType<typeof tossFlown>[number], b: ReturnType<typeof tossFlown>[number]) {
  let least = Infinity;
  for (let t = Math.max(a.launch, b.launch); t < Math.min(a.land, b.land); t++) {
    const p = objectAt(a, t), q = objectAt(b, t);
    least = Math.min(least, Math.hypot(p.x - q.x, p.y - q.y) - a.r - b.r - 0.04);
  }
  return least;
}

/**
 * The closest cut-to-cut gap, in ticks, any straight 0.8 H/s stroke finds between two fruit, on the checks' own entry
 * grid (start ticks every 3, directions every 5° within 60° of the line between them, 13 places across the first),
 * with no 0.3 s window cutting it short.
 */
function closestCuts(pair: ReturnType<typeof tossFlown>) {
  const speed = 0.8 / TICKS_PER_SECOND;
  let best = Infinity;
  for (const [f, g] of [[pair[0], pair[1]], [pair[1], pair[0]]]) for (let t0 = f.launch; t0 < f.land; t0 += 3) for (let deg = -60; deg <= 60; deg += 5) {
    const th = (deg * Math.PI) / 180 + (f.x0 > g.x0 ? Math.PI : 0), ux = Math.cos(th), uy = Math.sin(th), ra = f.r + 0.02, p = objectAt(f, t0);
    for (const h of [-0.9, -0.75, -0.6, -0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9]) {
      const back = Math.sqrt(1 - h * h) * ra, from = { x: p.x - uy * h * ra - ux * back, y: p.y + ux * h * ra - uy * back };
      const at = (t: number) => ({ x: from.x + ux * speed * (t - t0), y: from.y + uy * speed * (t - t0) });
      let c1 = -1, c2 = -1, prev = at(t0 - 1);
      for (let t = t0; t < t0 + 200 && (c1 < 0 || c2 < 0); t++) {
        const here = at(t);
        if (c1 < 0 && t < f.land && segmentHits(prev, here, objectAt(f, t), f.r + 0.02) !== null) c1 = t;
        if (c2 < 0 && t >= g.launch && t < g.land && segmentHits(prev, here, objectAt(g, t), g.r + 0.02) !== null) c2 = t;
        prev = here;
      }
      if (c1 >= 0 && c2 >= 0) best = Math.min(best, Math.abs(c2 - c1));
    }
  }
  return best;
}
