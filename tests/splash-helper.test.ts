/**
 * splash p1.10 (issue #478): Helper (spec-fruit-splash: "Helper"; design note §4, "Tosses"). With Helper on, fruit are
 * 10% bigger, under a pull of 1.05 H/s², with a highest point of 0.78–0.84 H, so they hang at least 2.4 s; the tosses
 * come at the same times from the same launch points, with the same stars and targets; a toss that had a puffer fish
 * tosses the rest without it. Helper is fixed per toss as it leaves: switching it changes the next toss, never one in
 * the air, and the round counts as helped from the first moment Helper was on. Validation takes both variants and
 * refuses a mix no round makes.
 */
import { describe, expect, it } from 'vitest';
import { objectAt, tossFlown, type PlannedObject, type SplashObject } from '../src/arcade/games/fruit-splash/splash/arc';
import { createSplash, splashReduce, splashResult, validSplash, type SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel, splashLevels, type SplashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { roundPlan, type Toss } from '../src/arcade/games/fruit-splash/splash/tosses';
import { BAND_HALF, ROUND_TICKS, TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { SplashRun } from '../src/arcade/games/fruit-splash/play/run';
import { fixed, play, runTo, sweepScript, type Cue } from './fixtures/splash';

const apex = (o: Pick<SplashObject, 'vy' | 'pull'>) => (o.vy * o.vy) / (2 * o.pull);

/** Every fruit a round tosses with no input but Helper's switches, as it left the water. */
function flown(level: SplashLevel, seed: number, helper: boolean, switches: readonly Cue[] = []): { objects: SplashObject[]; end: SplashState } {
  const seen = new Map<number, SplashObject>();
  const end = play(createSplash(level, seed, helper), switches, fixed(0.1), Infinity, s => { for (const o of s.objects) if (!seen.has(o.id)) seen.set(o.id, o); });
  return { objects: [...seen.values()], end };
}
const helperAt = (tick: number, on: boolean): Cue => ({ tick, input: { type: 'helper', on } });

describe("Helper's fruit", () => {
  it('are 10% bigger, under 1.05 H/s², 0.78–0.84 H high and at least 2.4 s in the air, at the same times from the same launch points', () => {
    for (const level of splashLevels) {
      const off = flown(level, level.seeds[0], false).objects, on = flown(level, level.seeds[0], true).objects;
      expect(on.length, level.id).toBe(off.length);
      on.forEach((h, i) => {
        const o = off[i];
        expect([h.id, h.toss, h.launch, h.x0, h.vx, h.look]).toEqual([o.id, o.toss, o.launch, o.x0, o.vx, o.look]);
        expect(h.r).toBeCloseTo(o.r * 1.1, 12);
        expect(h.pull).toBe(1.05);
        expect(apex(h)).toBeGreaterThanOrEqual(0.78 - 1e-12);
        expect(apex(h)).toBeLessThanOrEqual(0.84 + 1e-12);
        expect((h.land - h.launch) / TICKS_PER_SECOND).toBeGreaterThanOrEqual(2.4);
        expect(o.pull).toBe(1.3);
        expect((o.land - o.launch) / TICKS_PER_SECOND).toBeGreaterThanOrEqual(2.0);
        for (let t = h.launch; t <= h.land; t++) expect(Math.abs(objectAt(h, t).x) + h.r).toBeLessThanOrEqual(BAND_HALF + 1e-12);
      });
    }
  });

  it('keep the same stars and targets: the level card targets do not depend on Helper, and the same score earns the same stars', () => {
    for (const level of splashLevels) {
      const s0 = createSplash(level, level.seeds[1], true), cues = sweepScript(s0);
      const end = play(s0, cues, fixed(1 / 60));
      const r = splashResult(end)!;
      const [two, three] = splashLevel(level.id).targets;
      expect(r.stars, level.id).toBe(end.score >= three ? 3 : end.score >= two ? 2 : 1);
      expect(r.helped).toBe(true);
      expect(level.goals).toEqual(['Finish the round', `Reach ${two} points`, `Reach ${three} points`]);
    }
  });

  it('come without puffer fish: a toss that had one tosses the rest without it, on the same tick', () => {
    const toss: PlannedObject<string>[] = [
      { id: 4, kind: 'fruit', look: 0, launch: 3000, x0: -0.2, vx: 0, u: 0.5, r: 0.11 },
      { id: 5, kind: 'puffer', look: 0, launch: 3010, x0: 0.2, vx: 0, u: 0.5, r: 0.08 },
    ];
    expect(tossFlown(toss, false, 7).map(o => [o.id, o.kind, o.launch])).toEqual([[4, 'fruit', 3000], [5, 'puffer', 3010]]);
    expect(tossFlown(toss, true, 7).map(o => [o.id, o.kind, o.launch, o.toss])).toEqual([[4, 'fruit', 3000, 7]]);
  });
});

describe('switching Helper mid-round', () => {
  const level = splashLevel('w1-8'), seed = level.seeds[0], plan = roundPlan(level, seed);

  it('changes the next toss, never the ones in the air, and the round stays helped once Helper was on', () => {
    // Half way through toss 10's flight, with its fruit in the air.
    const at = plan[10].tick + 240;
    let s = runTo(createSplash(level, seed, false), at, fixed(1 / 60));
    const inAir = s.objects.map(o => ({ ...o })), latest = s.toss.map(o => ({ ...o }));
    expect(inAir.length).toBeGreaterThan(0);
    s = splashReduce(s, { type: 'helper', on: true });
    expect(s.helped).toBe(true);
    expect(s.objects).toEqual(inAir);
    expect(s.toss).toEqual(latest);
    s = runTo(s, plan[11].tick, fixed(1 / 60));
    for (const o of s.objects) expect(o.pull).toBe(o.toss === 11 ? 1.05 : 1.3);
    expect(s.toss).toEqual(tossFlown(plan[11].objects, true, 11));
    // Off again: the next toss flies plain, and the round still counts as helped.
    s = splashReduce(s, { type: 'helper', on: false });
    s = runTo(s, plan[12].tick, fixed(1 / 60));
    expect(s.toss).toEqual(tossFlown(plan[12].objects, false, 12));
    const end = runTo(s, 2 ** 30, fixed(0.1));
    expect(end.helped).toBe(true);
    expect(splashResult(end)!.helped).toBe(true);
  });

  const switchedRounds = (seeds: (l: SplashLevel, i: number) => readonly number[]) => {
    const moments = [1, ROUND_TICKS / 2, ROUND_TICKS - 600];
    let rounds = 0;
    for (const [li, l] of splashLevels.entries()) for (const sd of seeds(l, li)) for (const t of moments) for (const from of [false, true]) {
      const { objects, end } = flown(l, sd, from, [helperAt(t, !from)]);
      const p = roundPlan(l, sd);
      for (const [i, toss] of p.entries()) {
        // A switch on tick t reaches the engine on that tick, after anything that left on it.
        const helper = toss.tick > t ? !from : from;
        expect(objects.filter(o => o.toss === i)).toEqual(tossFlown(toss.objects, helper, i));
      }
      for (const o of objects) for (const tick of [o.launch, o.land]) expect(Math.abs(objectAt(o, tick).x) + o.r).toBeLessThanOrEqual(BAND_HALF + 1e-12);
      expect(splashResult(end)!.helped).toBe(true);
      rounds++;
    }
    return rounds;
  };
  it('keeps every toss wholly one variant, the one Helper had as it left, and every body in the band, switched at the start, middle and end, both ways (two served seeds of every level)', () => {
    expect(switchedRounds((l, i) => [l.seeds[i % l.seeds.length], l.seeds[(i + 4) % l.seeds.length]])).toBe(8 * 2 * 3 * 2);
  });
  it.runIf(process.env.LITTLE_ISLAND_SLOW_QA === '1')('the same over every served seed (slow QA)', () => {
    expect(switchedRounds(l => l.seeds)).toBe(64 * 3 * 2);
  }, 600000);

  it('fixes a helped result on the run: a round with Helper on for a moment never counts as an independent one', () => {
    const run = new SplashRun({ level: 'w1-1', seed: splashLevel('w1-1').seeds[0], helper: false });
    const ends: { helped: boolean }[] = [];
    const set = (helper: boolean) => run.configure({ active: true, helper, onHud: () => {}, onEnd: f => ends.push(f), onDone: () => {} });
    set(false);
    for (let k = 0; k < 60; k++) run.step(1 / 60);
    set(true);
    run.step(1 / 60);
    set(false);
    for (let k = 0; k < 5000 && run.state.phase === 'play'; k++) run.step(1 / 60);
    expect(ends).toEqual([{ result: expect.objectContaining({ helped: true }), helped: true }]);
  });
});

describe('validation with Helper', () => {
  const level = splashLevel('w1-6'), seed = level.seeds[2];
  const helped = runTo(createSplash(level, seed, true), 3000, fixed(1 / 60));
  const plain = runTo(createSplash(level, seed, false), 3000, fixed(1 / 60));

  it("passes every state of a helped round and of one switched mid-round", () => {
    let states = 0;
    const cues: Cue[] = [...sweepScript(createSplash(level, seed, false), 2), helperAt(2000, true), helperAt(6000, false), helperAt(9000, true)];
    play(createSplash(level, seed, false), cues, fixed(1 / 30), Infinity, s => { states++; expect(validSplash(s), `tick ${s.tick}`).toBe(true); });
    expect(states).toBeGreaterThan(500);
    expect(validSplash(helped)).toBe(true);
  });

  it('refuses what no round makes: Helper arcs in an unhelped round, a toss of mixed variants, a Helper size on a plain arc, a bonus with no big splash', () => {
    expect(helped.objects.length).toBeGreaterThan(0);
    expect(plain.objects.length).toBeGreaterThan(0);
    const bad: [string, unknown][] = [
      ['Helper arcs, never helped', { ...helped, helper: false, helped: false }],
      ['a toss flown both ways', { ...plain, toss: plain.toss.map((o, i) => (i ? o : helped.toss[0])) }],
      ['a Helper size under the plain pull', { ...plain, objects: plain.objects.map(o => ({ ...o, r: o.r * 1.1 })) }],
      ['a plain toss in place of the helped one', { ...helped, toss: plain.toss }],
      ['a toss index out of turn', { ...plain, objects: plain.objects.map(o => ({ ...o, toss: o.toss + 5 })) }],
      ['a bonus with no big splash', { ...plain, sliced: plain.sliced + 2, missed: plain.missed - 2, bonus: 2, bigSplashes: 0, score: plain.score + 4 }],
    ];
    for (const [why, s] of bad) expect(validSplash(s), why).toBe(false);
    // A plain round that was helped once still validates.
    expect(validSplash({ ...plain, helped: true })).toBe(true);
  });

  it('refuses a forged toss before the latest, still in the air: one of its fruit flown the other way, or off its plan', () => {
    // A helped round's state with a pair of the toss before the latest still in the air, where its plain arcs would
    // be too (they land sooner), so a plain one stands in as a real body would. The fastest levels have one.
    let found: SplashState | undefined, plan: readonly Toss[] = [];
    const plainOf = (o: SplashObject) => tossFlown(plan[o.toss].objects, false, o.toss).find(p => p.id === o.id)!;
    for (const l of [...splashLevels].reverse()) for (const sd of l.seeds) {
      if (found) break;
      plan = roundPlan(l, sd);
      play(createSplash(l, sd, true), [], fixed(1 / 60), Infinity, s => {
        const pair = s.objects.filter(o => o.toss === s.tossed - 2);
        if (!found && pair.length === 2 && pair.every(o => plainOf(o).land > s.tick + 1)) found = s;
      });
    }
    expect(found).toBeDefined();
    const s = found!, k = s.tossed - 2, older = s.objects.filter(o => o.toss === k);
    expect(validSplash(s)).toBe(true);
    // Both of the pair flown plainly is the plan as a round with Helper off would fly it: still a real state.
    expect(validSplash({ ...s, objects: s.objects.map(p => (p.toss === k ? plainOf(p) : p)) })).toBe(true);
    const swap = (o: SplashObject) => ({ ...s, objects: s.objects.map(p => (p.id === older[0].id ? o : p)) });
    expect(validSplash(swap(plainOf(older[0]))), 'one fruit of the toss flown the other way').toBe(false);
    expect(validSplash(swap({ ...older[0], x0: older[0].x0 + 0.01 })), 'a fruit off its plan').toBe(false);
  });
});
