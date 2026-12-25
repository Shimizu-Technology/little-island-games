/**
 * splash p2.01 (issue #488): World 2, the sleepy puffer fish (spec-fruit-splash: "The sleepy puffer fish", "What makes
 * each world different", "Helper"). World 2 is built and proved beside World 1 but stays off the map until Phase 2
 * opens (levels.ts `PHASE_TWO_OPEN`), so this test reaches its levels through `worldTwoLevels`.
 *
 * - **Pace.** 1–2 objects (1.4 on average) every 2.2 s at level 1, to 1–2 (1.5) every 1.8 s at level 8, read from the
 *   tosses every served seed makes. Whole objects: 38 in W2-1's 27 tosses, 49 in W2-8's 33.
 * - **The puffer rules, over every toss of every served seed:** at most one a toss, never alone, no more than one in
 *   ten objects, its cut circle at least 0.08 H from every other object's (either toss flown either way), none in a
 *   round's first 10 s; with Helper off at least 3 in every round, and with Helper on none.
 * - **No level averages more than 50 objects a minute.**
 * - **The rest beat.** W2-1 eases as the puffer fish arrives, 10% slower tosses and 6.7% fewer objects, recorded with
 *   that reason, and World 2's difficulty rows pass the shared difficulty check.
 * - **The family build is unchanged** until Phase 2 opens: the shipped list, the map's worlds and W1-8's next level.
 *
 * Each rule has a planted fault that fails it. Helper letting a puffer fish through is planted in
 * tests/splash-world2-helper-fault.test.ts, the bot slicing one in tests/splash-world2-puffer-fault.test.ts, and Show me
 * slicing one in tests/splash-lesson.test.ts. A stored Helper-off round missing a puffer fish is refused, and drawing a
 * round's shapes stops at its stated limit.
 */
import { describe, expect, it, vi } from 'vitest';
import { boundaryIssues, easedBy, easings, type GameTable } from '../src/arcade/boundaries';
import { flown, objectAt, type PlannedObject } from '../src/arcade/games/fruit-splash/splash/arc';
import { PUFFER_FREE_TICKS, PUFFER_ROOM, PUFFER_SHARE, room, roundPufferProblems, tossProblems, type TossList } from '../src/arcade/games/fruit-splash/splash/checks';
import { createSplash, splashStep, validSplash, type SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashPhaseTwoBeats, splashPhaseTwoTable, splashWorldOneTable } from '../src/arcade/games/fruit-splash/splash/difficulty';
import { PHASE_TWO_OPEN, roundTosses, shippedLevels, splashLevel, splashLevels, worldTwoLevels, type SplashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { PUFFER_FLOOR, recipeProblems } from '../src/arcade/games/fruit-splash/splash/prove';
import { roundPlan, roundShapes, SHAPE_DRAWS, type Toss } from '../src/arcade/games/fruit-splash/splash/tosses';
import { CUT_MARGIN, TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { nextLevelId, shownWorlds } from '../src/arcade/presentation';
import { splashPlay } from '../src/arcade/games/fruit-splash/play/entry';
import { SPLASH_FREE_TEACHING, SPLASH_TEACHING } from '../src/arcade/games/fruit-splash/play/words';

// The play entry loads in Node, as tests/splash-entry.test.ts loads it.
vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios', isPad: false }, Dimensions: { get: () => ({ width: 393, height: 852 }) } }));

/** The issue's numbers, as literals. */
const ISSUE = {
  first: { objects: [1, 2], perToss: 1.4, every: 2.2 },
  last: { objects: [1, 2], perToss: 1.5, every: 1.8 },
  rest: { slower: 10, fewer: 6.7 },
  room: 0.08,
  freeSeconds: 10,
  share: 1 / 10,
  floor: 3,
  perMinute: 50,
} as const;

const isPuffer = (o: { readonly kind: string }) => o.kind === 'puffer';
const served = worldTwoLevels.flatMap(level => level.seeds.map(seed => ({ level, seed, plan: roundPlan(level, seed) })));

/** A level's pace read from one plan: objects in each toss, objects per toss, seconds between tosses, objects a minute. */
function paceOf(plan: readonly Toss[]) {
  const counts = plan.map(t => t.objects.length), gaps = plan.slice(1).map((t, i) => (t.tick - plan[i].tick) / TICKS_PER_SECOND);
  const perToss = counts.reduce((a, b) => a + b, 0) / plan.length, every = Math.min(...gaps);
  return { least: Math.min(...counts), most: Math.max(...counts), perToss, every, longest: Math.max(...gaps), perMinute: (perToss / every) * 60 };
}
/** Why a plan is not the issue's pace for that end of the world; empty when it is. */
function paceIssues(plan: readonly Toss[], want: (typeof ISSUE)['first' | 'last']): string[] {
  const p = paceOf(plan), out: string[] = [];
  if (p.least < want.objects[0] || p.most > want.objects[1]) out.push(`${p.least}–${p.most} objects a toss`);
  if (Number(p.perToss.toFixed(1)) !== want.perToss) out.push(`${p.perToss} objects a toss on average`);
  if (Math.abs(p.every - want.every) > 1e-9 || Math.abs(p.longest - want.every) > 1e-9) out.push(`a toss every ${p.every}–${p.longest} s`);
  return out;
}

/** Every object flown each way a toss can fly: a fruit with Helper and without, a puffer fish only without. */
const ways = (o: PlannedObject<string>, toss: number) => (isPuffer(o) ? [flown(o, false, toss)] : [flown(o, false, toss), flown(o, true, toss)]);

/**
 * The closest any puffer fish's cut circle comes to another object's in the air with it, from any toss, either way
 * (one toss is wholly one variant, so the same toss's objects are paired only flown the same way).
 */
function closestToPuffer(plan: TossList): number {
  let least = Infinity;
  const all = plan.flatMap((t, i) => t.objects.map(o => ({ o, i })));
  for (const a of all) for (const b of all) {
    if (a.o === b.o || !isPuffer(a.o)) continue;
    for (const x of ways(a.o, a.i)) for (const y of ways(b.o, b.i)) if (a.i !== b.i || x.pull === y.pull) least = Math.min(least, room(x, y, CUT_MARGIN));
  }
  return least;
}

/** A whole round run on the real engine with no swipes: the objects it ever had in the air, and its states every second. */
function watch(level: SplashLevel, seed: number, helper: boolean) {
  let s: SplashState = createSplash(level, seed, helper);
  const seen = new Map<number, SplashState['objects'][number]>(), states: SplashState[] = [];
  while (s.phase === 'play') {
    s = splashStep(s, { type: 'tick' }, 1 / 4);
    for (const o of s.objects) seen.set(o.id, o);
    if (s.tick % TICKS_PER_SECOND === 0) states.push(s);
  }
  return { objects: [...seen.values()], states, end: s };
}

/** A copy of a plan with one toss's objects changed. */
const editToss = (plan: readonly Toss[], i: number, objects: (o: readonly PlannedObject[]) => PlannedObject[]): Toss[] => plan.map((t, k) => (k === i ? { ...t, objects: objects(t.objects) } : t));

describe('World 2: its pace', () => {
  it('runs from 1–2 objects (1.4 on average) every 2.2 s at level 1 to 1–2 (1.5) every 1.8 s at level 8, on every served seed', () => {
    const [w21, w28] = [worldTwoLevels[0], worldTwoLevels[7]];
    for (const seed of w21.seeds) expect(paceIssues(roundPlan(w21, seed), ISSUE.first), `w2-1 seed ${seed}`).toEqual([]);
    for (const seed of w28.seeds) expect(paceIssues(roundPlan(w28, seed), ISSUE.last), `w2-8 seed ${seed}`).toEqual([]);
    // Whole objects: 38 in 27 tosses, and 49 in 33.
    expect([roundTosses(w21.recipe.tossTicks), roundTosses(w28.recipe.tossTicks)]).toEqual([27, 33]);
    expect(roundPlan(w21, w21.seeds[0]).flatMap(t => t.objects)).toHaveLength(38);
    expect(roundPlan(w28, w28.seeds[0]).flatMap(t => t.objects)).toHaveLength(49);
  });

  it('gets busier level by level in between: never a longer time between tosses, never fewer objects a toss, always 1 or 2', () => {
    const paces = worldTwoLevels.map(l => paceOf(roundPlan(l, l.seeds[0])));
    paces.forEach((p, i) => {
      expect([p.least, p.most], worldTwoLevels[i].id).toEqual([1, 2]);
      expect(p.every).toBeGreaterThanOrEqual(ISSUE.last.every);
      expect(p.every).toBeLessThanOrEqual(ISSUE.first.every);
      if (i) expect(p.every, worldTwoLevels[i].id).toBeLessThan(paces[i - 1].every);
      if (i) expect(p.perToss, worldTwoLevels[i].id).toBeGreaterThanOrEqual(paces[i - 1].perToss);
    });
    // Every seed of a level has the same objects: the recipe fixes them.
    for (const { level, plan } of served) expect(plan.flatMap(t => t.objects).length, level.id).toBe(roundTosses(level.recipe.tossTicks) + level.recipe.pairs + (level.recipe.puffers ?? 0));
  });

  it('planted faults: W2-1 at World 1\'s last pace, W2-8 with a toss of three, and W2-8 one pair lighter each fail the pace check', () => {
    const fast: SplashLevel = { ...worldTwoLevels[0], id: 'w2-1' as SplashLevel['id'], recipe: { tossTicks: 480, pairs: 11, puffers: 3 } };
    // Its own key, so the plan isn't the served level's kept one.
    const plan = roundPlan({ ...fast, id: 'w6-1' as SplashLevel['id'] }, worldTwoLevels[0].seeds[0]);
    expect(paceIssues(plan, ISSUE.first).some(p => /every 2/.test(p))).toBe(true);
    const w28 = roundPlan(worldTwoLevels[7], worldTwoLevels[7].seeds[0]);
    const pair = w28.findIndex(t => t.objects.length === 2 && !t.objects.some(isPuffer));
    const three = editToss(w28, pair, o => [...o, { ...o[1], id: 999 }]);
    expect(paceIssues(three, ISSUE.last)).toContain('1–3 objects a toss');
    const lighter = editToss(w28, pair, o => [o[0]]);
    expect(paceIssues(editToss(lighter, w28.findIndex((t, i) => i > pair && t.objects.length === 2 && !t.objects.some(isPuffer)), o => [o[0]]), ISSUE.last).some(p => /on average/.test(p))).toBe(true);
  });
});

describe('World 2: no level averages more than 50 objects a minute', () => {
  it('holds on every served seed, W2-8 the busiest at 49.5', () => {
    for (const { level, seed, plan } of served) expect(paceOf(plan).perMinute, `${level.id} seed ${seed}`).toBeLessThanOrEqual(ISSUE.perMinute);
    expect(Number(paceOf(roundPlan(worldTwoLevels[7], worldTwoLevels[7].seeds[0])).perMinute.toFixed(1))).toBe(49.5);
  });

  it('planted fault: W2-8 with one more fruit (50 objects, 50.5 a minute) fails the shared cap', () => {
    const w28 = roundPlan(worldTwoLevels[7], worldTwoLevels[7].seeds[0]);
    expect(tossProblems(w28)).toEqual([]);
    const single = w28.findIndex(t => t.objects.length === 1);
    const more = editToss(w28, single, o => [o[0], { ...o[0], id: 998, launch: o[0].launch + 1, x0: o[0].x0 > 0 ? o[0].x0 - 0.25 : o[0].x0 + 0.25 }]);
    expect(tossProblems(more).some(p => /50\.51 objects a minute, over 50/.test(p))).toBe(true);
  });
});

describe('World 2: the puffer rules, over every toss of every served seed', () => {
  it('uses the issue\'s numbers', () => {
    expect([PUFFER_ROOM, PUFFER_FREE_TICKS / TICKS_PER_SECOND, PUFFER_SHARE, PUFFER_FLOOR]).toEqual([ISSUE.room, ISSUE.freeSeconds, ISSUE.share, ISSUE.floor]);
  });

  it('at most one a toss and never alone, no more than one in ten, 0.08 H from every cut circle, none in the first 10 s, at least 3 a round', () => {
    for (const { level, seed, plan } of served) {
      const name = `${level.id} seed ${seed}`;
      expect([...tossProblems(plan), ...roundPufferProblems(plan), ...recipeProblems(level, plan)], name).toEqual([]);
      const puffers = plan.flatMap(t => t.objects).filter(isPuffer), objects = plan.flatMap(t => t.objects);
      for (const t of plan) {
        expect(t.objects.filter(isPuffer).length, name).toBeLessThanOrEqual(1);
        if (t.objects.some(isPuffer)) expect(t.objects.some(o => !isPuffer(o)), name).toBe(true);
      }
      expect(puffers.length, name).toBeGreaterThanOrEqual(ISSUE.floor);
      expect(puffers.length / objects.length, name).toBeLessThanOrEqual(ISSUE.share);
      for (const p of puffers) expect(p.launch / TICKS_PER_SECOND, name).toBeGreaterThanOrEqual(ISSUE.freeSeconds);
      // Measured here too, every pair of variants, against every fruit and puffer fish in the air.
      expect(closestToPuffer(plan), name).toBeGreaterThanOrEqual(ISSUE.room);
    }
  });

  it('with Helper off every round has its 3 puffer fish in the air; with Helper on, none, on the real engine', () => {
    for (const { level, seed } of served) {
      const off = watch(level, seed, false), on = watch(level, seed, true);
      expect(off.objects.filter(isPuffer).length, `${level.id} seed ${seed} off`).toBe(ISSUE.floor);
      expect(on.objects.filter(isPuffer), `${level.id} seed ${seed} on`).toEqual([]);
      // Helper's toss brings the fruit beside the puffer fish alone: 3 objects fewer.
      expect(on.objects.length).toBe(off.objects.length - ISSUE.floor);
      for (const s of [...off.states.filter((_, i) => i % 15 === 0), off.end, on.end]) expect(validSplash(s), `${level.id} seed ${seed} tick ${s.tick}`).toBe(true);
    }
  }, 120000);

  describe('planted faults, each failing its rule', () => {
    const { level, plan } = served[0];
    const at = plan.findIndex(t => t.objects.some(isPuffer));
    const puffer = plan[at].objects.find(isPuffer)!, fruit = plan[at].objects.find(o => !isPuffer(o))!;

    it('two puffer fish in one toss', () => {
      expect(tossProblems(editToss(plan, at, o => [...o, { ...puffer, id: 997, x0: -puffer.x0 }])).some(p => /more than one puffer fish/.test(p))).toBe(true);
    });
    it('a puffer fish alone', () => {
      expect(tossProblems(editToss(plan, at, () => [puffer])).some(p => /puffer fish alone/.test(p))).toBe(true);
    });
    it('more than one in ten objects', () => {
      // Two more puffer fish in place of the second fruit of two pairs: 5 of 38.
      const pairs = plan.map((t, i) => (t.objects.length === 2 && !t.objects.some(isPuffer) ? i : -1)).filter(i => i >= 0 && plan[i].tick >= PUFFER_FREE_TICKS);
      const more = pairs.slice(0, 2).reduce<Toss[]>((p, i) => editToss(p, i, o => [o[0], { ...o[1], kind: 'puffer' }]), [...plan]);
      expect(roundPufferProblems(more)).toContain('5 puffer fish in 38 objects');
    });
    it('a cut circle under 0.08 H from a fruit\'s', () => {
      // The puffer fish moved 0.05 H toward the fruit beside it.
      const toward = Math.sign(fruit.x0 - puffer.x0) * 0.05;
      const near = editToss(plan, at, o => o.map(x => (isPuffer(x) ? { ...x, x0: x.x0 + toward } : x)));
      expect(tossProblems(near).some(p => new RegExp(`puffer fish ${puffer.id} passes under 0.08 H from fruit ${fruit.id}`).test(p))).toBe(true);
      expect(closestToPuffer(near)).toBeLessThan(ISSUE.room);
    });
    it('a puffer fish in the round\'s first 10 s', () => {
      const early = editToss(plan, at, o => o.map(x => (isPuffer(x) ? { ...x, launch: PUFFER_FREE_TICKS - 1 } : x)));
      expect(roundPufferProblems(early)).toContain(`puffer fish ${puffer.id} in the round's first 10 s`);
    });
    it('fewer than 3 puffer fish in a round', () => {
      expect(recipeProblems(level, editToss(plan, at, () => [fruit]))).toContain('2 puffer fish in the round, under 3');
    });
  });
});

describe('World 2: its difficulty rows and the rest beat at W2-1', () => {
  const table = splashPhaseTwoTable();
  const edit = (lvl: string, metric: string, value: number): GameTable[] => [{ ...table, rows: table.rows.map(r => (r.level !== lvl ? r : { ...r, values: { ...r.values, [metric]: value } })) }];

  it('read World 1\'s rows, then World 2\'s, from the served seeds', () => {
    expect(table.rows.map(r => r.level)).toEqual([...splashLevels.filter(l => l.world === 'w1'), ...worldTwoLevels].map(l => l.id));
    expect(table.rows.slice(0, 8)).toEqual(splashWorldOneTable().rows);
    const w21 = table.rows[8].values, w28 = table.rows[15].values;
    expect([w21.pace, Number(w21.perToss!.toFixed(1)), w21.pull]).toEqual([ISSUE.first.every, ISSUE.first.perToss, 1.3]);
    expect([w28.pace, Number(w28.perToss!.toFixed(1)), w28.pull]).toEqual([ISSUE.last.every, ISSUE.last.perToss, 1.3]);
    for (const r of table.rows.slice(8)) expect(r.values.puffers!).toBeGreaterThan(0);
  });

  it('pass the shared difficulty check, with W2-1\'s rest beat the only easings, and Helper never harder', () => {
    expect(boundaryIssues(splashPhaseTwoBeats, [table])).toEqual([]);
    const found = easings([table]);
    expect(found.map(e => `${e.from}→${e.level} ${e.metric}`)).toEqual(['w1-8→w2-1 pace', 'w1-8→w2-1 perToss']);
    const [pace, perToss] = found;
    // 10% slower tosses, exactly; the spec's 6.7% fewer objects (1.5 to 1.4), 6.2% in whole objects.
    expect(easedBy(pace)).toBeCloseTo(ISSUE.rest.slower, 9);
    expect(Number(((1 - ISSUE.first.perToss / ISSUE.last.perToss) * 100).toFixed(1))).toBe(ISSUE.rest.fewer);
    expect(easedBy(perToss)).toBeLessThanOrEqual(ISSUE.rest.fewer);
    expect(easedBy(perToss)).toBeGreaterThan(6);
  });

  it('record the rest beat with its reason: it teaches the puffer fish, the objects note beside the pace note', () => {
    expect(splashPhaseTwoBeats).toHaveLength(2);
    const [pace, perToss] = splashPhaseTwoBeats;
    expect([pace.level, pace.metric, pace.upTo, perToss.level, perToss.metric, perToss.upTo]).toEqual(['w2-1', 'pace', 10.1, 'w2-1', 'perToss', ISSUE.rest.fewer]);
    for (const n of splashPhaseTwoBeats) {
      if (!('restBeat' in n)) throw new Error('not a rest beat');
      expect(n.restBeat.teaches).toBe('the sleepy puffer fish');
      expect(n.restBeat.reason).toMatch(/puffer fish/);
    }
    expect('restBeat' in perToss && perToss.restBeat.with).toBe('pace');
  });

  it('planted faults: no notes, a slower W2-1 than reviewed, an easing inside World 2, a note with no easing, a harder Helper', () => {
    expect(boundaryIssues([], [table])).toContain('Unexplained easing: fruit-splash w1-8 → w2-1 pace 2 → 2.2');
    expect(boundaryIssues(splashPhaseTwoBeats, edit('w2-1', 'pace', 2.4))).toContain('Easing larger than reviewed: fruit-splash w1-8 → w2-1 pace 2 → 2.4 eases 20%, reviewed up to 10.1%');
    expect(boundaryIssues(splashPhaseTwoBeats, edit('w2-1', 'perToss', 1.37)).some(i => /Easing larger than reviewed: fruit-splash w1-8 → w2-1 perToss/.test(i))).toBe(true);
    expect(boundaryIssues(splashPhaseTwoBeats, edit('w2-5', 'pace', 2.1)).some(i => i.startsWith('Unexplained easing: fruit-splash w2-4 → w2-5 pace'))).toBe(true);
    expect(boundaryIssues(splashPhaseTwoBeats, edit('w2-1', 'pace', 2))).toContain('Stale note, no easing here any more: fruit-splash w2-1 pace');
    // World 2's hardest puffer share below World 1's would ease too.
    const none: GameTable[] = [{ ...table, rows: table.rows.map(r => (r.level.startsWith('w2-') ? { ...r, values: { ...r.values, puffers: 0 } } : r)) }];
    expect(boundaryIssues(splashPhaseTwoBeats, [{ ...none[0], rows: none[0].rows.map(r => (r.level.startsWith('w1-') ? { ...r, values: { ...r.values, puffers: 0.05 } } : r)) }]).some(i => /Unexplained easing: fruit-splash w1-8 → w2-1 puffers/.test(i))).toBe(true);
    const harder: GameTable = { ...table, helper: table.helper.map(h => (h.level === 'w2-3' && h.metric === 'perToss' ? { ...h, on: h.off + 0.1 } : h)) };
    expect(boundaryIssues(splashPhaseTwoBeats, [harder]).some(i => i.startsWith('Helper makes fruit-splash w2-3 perToss harder'))).toBe(true);
  });
});

describe('World 2 stays off the map until Phase 2 opens', () => {
  const worlds = { worlds: ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn'].map(id => ({ id })) } as unknown as Parameters<typeof shownWorlds>[0];

  it('the shipped list is World 1\'s eight: the map shows World 1, W1-8 has no next level, and no World 2 level can be chosen', () => {
    expect(PHASE_TWO_OPEN).toBe(false);
    const play = splashPlay();
    expect(play.levels).toBe(splashLevels);
    expect(play.levels.map(l => l.id)).toEqual(['w1-1', 'w1-2', 'w1-3', 'w1-4', 'w1-5', 'w1-6', 'w1-7', 'w1-8']);
    expect(shownWorlds(worlds, play.levels).map(w => w.id)).toEqual(['w1']);
    expect(nextLevelId(play.levels, 'w1-8')).toBeUndefined();
    expect(() => splashLevel('w2-1')).toThrow();
    expect(() => play.level('w2-1')).toThrow();
    // World 1's "Show me" words are as before; from World 2 on they say to leave the puffer fish alone, as the lesson does.
    for (const level of play.levels) expect(play.teachingDetail!(false, false, level)).toBe(SPLASH_TEACHING);
    for (const level of worldTwoLevels) expect(play.teachingDetail!(false, false, level)).toBe(SPLASH_FREE_TEACHING);
  });

  it('planted fault: Phase 2 opened would put World 2 on the map and after W1-8', () => {
    const open = shippedLevels(true);
    expect(shownWorlds(worlds, open).map(w => w.id)).toEqual(['w1', 'w2']);
    expect(nextLevelId(open, 'w1-8')).toBe('w2-1');
    expect(shippedLevels(false)).toEqual(splashLevels);
  });
});

describe('World 2 on the real engine', () => {
  it('tosses each seed\'s plan, the puffer fish beside its fruit, the same distance apart sideways all the way', () => {
    const { level, seed, plan } = served[3];
    const run = watch(level, seed, false);
    for (const t of plan.filter(t => t.objects.some(isPuffer))) {
      const [f, p] = t.objects;
      const fo = flown(f, false, 0), po = flown(p, false, 0);
      for (let tick = po.launch; tick < Math.min(fo.land, po.land); tick += 24) expect(Math.abs(objectAt(fo, tick).x - objectAt(po, tick).x)).toBeGreaterThan(fo.r + po.r + 2 * CUT_MARGIN + ISSUE.room);
    }
    expect(run.end.missed).toBe(run.objects.length);
  });
  it('refuses a stored Helper-off round that is missing one of its puffer fish, though every count adds up', () => {
    const { level, seed } = served[0];
    const end = watch(level, seed, false).end;
    expect(validSplash(end)).toBe(true);
    // One object fewer tossed and one fewer missed, the latest toss's ids one lower to match: every count still adds
    // up, as it would had Helper left a puffer fish out, but with Helper off every one comes.
    const short = { ...end, nextId: end.nextId - 1, missed: end.missed - 1, toss: end.toss.map(o => ({ ...o, id: o.id - 1 })) };
    expect(validSplash(short)).toBe(false);
  });
});

describe('World 2: drawing a round\'s shapes gives up past its limit', () => {
  it(`throws after ${SHAPE_DRAWS} draws when no draw can put the puffer fish after the first 10 s`, () => {
    // Tosses a tick apart: every toss leaves in the first 10 s, so no draw ever has room for one.
    expect(() => roundShapes(1, 10, 1, 0, 3)).toThrow(`${SHAPE_DRAWS} draws put fewer than 3 two-object tosses after the first ${PUFFER_FREE_TICKS} ticks`);
  });
  it('draws each World 2 level\'s shapes with its three puffer fish', () => {
    for (const level of worldTwoLevels) expect(roundShapes(level.seeds[0], roundTosses(level.recipe.tossTicks), level.recipe.tossTicks, level.recipe.pairs, level.recipe.puffers!).shapes.filter(x => x === 'puffer')).toHaveLength(3);
  });
});
