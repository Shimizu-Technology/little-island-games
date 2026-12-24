/**
 * splash p1.11 (issue #479): every World 1 seed proved, and the star targets on the level card (spec-fruit-splash:
 * "Points and stars", "Fairness"; design note §4, "Level seeds", "Targets", "Storage and CI").
 *
 * The proved data is stored (splash/proved.ts and tests/fixtures/splash-proofs.json, both written by
 * tests/splash-proofs-write.test.ts). Normal CI:
 *
 * - checks every stored seed's checks against its level's targets and against what a real run gives (whole points
 *   up to the level's most, the band kept, the helped flag its Helper says), and the targets against the best scores;
 * - replays every stored clean run, Helper off and on, through the real engine, its strokes held to the bot's limits
 *   (60 Hz samples, at most 3 H/s, a 0.15 s lift between);
 * - re-proves a fixed sample in full, one served seed of every level (every bot run: clean both ways, the ten shaky
 *   patterns both ways and the six Helper switches), and checks the stored data against that fresh proof.
 *
 * LITTLE_ISLAND_SLOW_QA=1 re-proves every served seed in full, and searches the seeds again from the first candidate.
 */
import { describe, expect, it } from 'vitest';
import type { SplashObject } from '../src/arcade/games/fruit-splash/splash/arc';
import { bandHolds, decodeStrokes, encodeStrokes, replay, strokeProblems } from '../src/arcade/games/fruit-splash/splash/bot';
import { splashResult } from '../src/arcade/games/fruit-splash/splash/engine';
import { candidateSeed, SEEDS_PER_LEVEL, splashLevel, splashLevels, type SplashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import {
  cardProblems, checksOf, mostPoints, proveLevel, proveRun, proveSeed, SECOND_SHARE, seedProblems, SHAKY_THIRD, switches, targetProblems, targetsFrom, THIRD_SHARE,
  type ProofChecks,
} from '../src/arcade/games/fruit-splash/splash/prove';
import { provedSplash } from '../src/arcade/games/fruit-splash/splash/proved';
import { PULL, HELPER_PULL } from '../src/arcade/games/fruit-splash/splash/tuning';
import { storedProofs, type StoredSeed } from './fixtures/splash-proofs';

const SLOW_QA = process.env.LITTLE_ISLAND_SLOW_QA === '1';
const stored = storedProofs();
const entry = (level: SplashLevel) => stored.levels[level.id];
/** The fixed sample: one served seed of every level, a different place in each level's list. */
const sample = splashLevels.map((level, i) => ({ level, seed: level.seeds[(i * 5 + 2) % SEEDS_PER_LEVEL] }));

/**
 * The targets each level gets, with the lowest best score each comes from. The bot's clean best takes every fruit and
 * every pair as one big splash: fruit + 2 × pairs.
 */
const TARGETS: Record<string, { lowest: number; targets: [number, number] }> = {
  'w1-1': { lowest: 23, targets: [11, 16] },
  'w1-2': { lowest: 24, targets: [12, 16] },
  'w1-3': { lowest: 34, targets: [17, 23] },
  'w1-4': { lowest: 40, targets: [20, 28] },
  'w1-5': { lowest: 47, targets: [23, 32] },
  'w1-6': { lowest: 54, targets: [27, 37] },
  'w1-7': { lowest: 65, targets: [32, 45] },
  'w1-8': { lowest: 75, targets: [37, 52] },
};

/** Why a stored clean run no longer gives its stored score, or no longer reaches its level's 3rd-star target. */
function replayProblems(level: SplashLevel, s: StoredSeed): string[] {
  const out: string[] = [];
  for (const [helper, text, want] of [[false, s.offStrokes, s.off.score], [true, s.onStrokes, s.on.score]] as const) {
    const end = replay(level, s.seed, helper, decodeStrokes(text)), result = splashResult(end);
    const name = `${level.id} seed ${s.seed} Helper ${helper ? 'on' : 'off'}`;
    const strokes = decodeStrokes(text);
    for (const p of strokeProblems(strokes)) out.push(`${name}: ${p}`);
    if (end.phase !== 'done' || !result) { out.push(`${name}: the round never ends`); continue; }
    if (end.score !== want) out.push(`${name}: replays to ${end.score} points, stored ${want}`);
    if (end.score < level.targets[1]) out.push(`${name}: ${end.score} points, under the 3rd-star target ${level.targets[1]}`);
    if (result.stars !== 3) out.push(`${name}: ${result.stars} stars`);
    if (result.helped !== helper) out.push(`${name}: helped is ${result.helped}`);
  }
  return out;
}

/** A fresh, full proof of one seed, checked against what is stored. */
function reprove(level: SplashLevel, seed: number) {
  const s = entry(level).seeds.find(x => x.seed === seed)!;
  const p = proveSeed(level, seed);
  const { seed: _seed, offStrokes, onStrokes, ...checks } = s;
  expect(checksOf(p), `${level.id} seed ${seed}`).toEqual(checks);
  expect(encodeStrokes(p.off.run.strokes.map(r => r.stroke))).toBe(offStrokes);
  expect(encodeStrokes(p.on.run.strokes.map(r => r.stroke))).toBe(onStrokes);
  expect(seedProblems(p, level.targets)).toEqual([]);
  return p;
}

describe('World 1 proofs', () => {
  it('sets each level\'s targets at ⌊0.5⌋ and ⌊0.7⌋ of the lowest best score across its seeds, and stores them', () => {
    expect([SECOND_SHARE, THIRD_SHARE, SHAKY_THIRD, SEEDS_PER_LEVEL]).toEqual([0.5, 0.7, 8, 8]);
    // From the lowest of differing bests, rounded down: 0.5 × 61 is 30.5 and 0.7 × 61 is 42.7.
    expect(targetsFrom([75, 61, 70])).toEqual([30, 42]);
    // In whole numbers, where floating point gives 0.7 × 90 = 62.99999999999999 (and the same at 170 and 180).
    expect(targetsFrom([90])).toEqual([45, 63]);
    expect(targetsFrom([170])).toEqual([85, 119]);
    expect(targetsFrom([180])).toEqual([90, 126]);
    for (const [lowest, t] of [[90, [45, 63]], [170, [85, 119]], [180, [90, 126]]] as const) expect(targetProblems(t, [lowest])).toEqual([]);
    expect(targetProblems([45, 64], [90]).some(p => /above its share/.test(p))).toBe(true);
    for (const level of splashLevels) {
      const e = entry(level), bests = e.seeds.map(s => s.off.score);
      expect({ lowest: e.lowest, targets: e.targets }, level.id).toEqual(TARGETS[level.id]);
      expect(Math.min(...bests)).toBe(e.lowest);
      expect(targetsFrom(bests)).toEqual(e.targets);
      expect(targetProblems(level.targets, bests)).toEqual([]);
      // The level serves exactly the stored seeds, with the stored targets.
      expect(level.seeds).toEqual(e.seeds.map(s => s.seed));
      expect(provedSplash[level.id]).toEqual({ seeds: level.seeds, lowest: e.lowest, targets: e.targets });
      expect(level.targets).toEqual(e.targets);
      expect(new Set(level.seeds).size).toBe(SEEDS_PER_LEVEL);
    }
  });

  it('proves every served seed: clean Helper off and on at the 3rd star with no puffer fish, every shaky pattern at the 2nd and eight of ten at the 3rd, Helper off and on, and Helper switched at the 3rd, in the band, helped', () => {
    for (const level of splashLevels) for (const s of entry(level).seeds) {
      // Every stored check held to what a real round of this level gives, so a wrong stored score off the sample fails here too.
      expect(seedProblems(s, level.targets, mostPoints(level)), `${level.id} seed ${s.seed}`).toEqual([]);
      expect(s.shaky).toHaveLength(10);
      expect(s.shakyOn).toHaveLength(10);
      expect(s.switched).toHaveLength(6);
      expect(s.tosses).toEqual([]);
    }
  });

  it('replays every stored clean run through the real engine to its stored score, with 3 stars', () => {
    for (const level of splashLevels) for (const s of entry(level).seeds) expect(replayProblems(level, s)).toEqual([]);
  }, 120000);

  it('re-proves a fixed sample in full, one served seed of every level, and matches what is stored', () => {
    for (const { level, seed } of sample) reprove(level, seed);
  }, 120000);

  it.runIf(SLOW_QA)('re-proves every served seed in full (slow QA)', () => {
    for (const level of splashLevels) for (const seed of level.seeds) reprove(level, seed);
  }, 600000);

  it.runIf(SLOW_QA)('finds the same served seeds and targets searching again from the first candidate (slow QA)', () => {
    for (const level of splashLevels) {
      const found = proveLevel(level, Array.from({ length: 64 }, (_, k) => candidateSeed(level.index, k + 1)), SEEDS_PER_LEVEL);
      expect(found.proofs.map(p => p.seed), level.id).toEqual([...level.seeds]);
      expect(found.targets).toEqual(level.targets);
    }
  }, 600000);

  it('switches Helper at the start, middle and end, both ways: each switched round tosses fruit both ways, and keeps them in the band', () => {
    const level = splashLevels[7], seed = level.seeds[1];
    const moments = switches(level);
    expect(moments.map(m => `${m.moment} ${m.from ? 'on' : 'off'}`)).toEqual(['start off', 'start on', 'middle off', 'middle on', 'end off', 'end on']);
    for (const w of moments) {
      const both = new Set<string>();
      const { run, check } = proveRun(level, seed, w.from, {
        switchAt: { tick: w.tick, on: !w.from },
        watch: s => { for (const o of s.objects) both.add(String(o.pull)); },
      });
      expect(both.has(String(PULL)) && both.has(String(HELPER_PULL)), `${w.moment} ${w.from}`).toBe(true);
      expect(check.helped).toBe(true);
      expect(check.band).toBe(true);
      expect(run.state.score).toBeGreaterThanOrEqual(level.targets[1]);
    }
  });

  it('shows the two targets in points on every level card, before a seed is drawn', () => {
    for (const level of splashLevels) {
      expect(cardProblems(level), level.id).toEqual([]);
      expect(level.goals).toEqual(['Finish the round', `Reach ${TARGETS[level.id].targets[0]} points`, `Reach ${TARGETS[level.id].targets[1]} points`]);
    }
    expect(splashLevel('w1-8').goals).toEqual(['Finish the round', 'Reach 37 points', 'Reach 52 points']);
  });

  describe('planted faults', () => {
    const level = splashLevels[7], s = entry(level).seeds[0];
    const checks = (): ProofChecks => JSON.parse(JSON.stringify({ tosses: s.tosses, off: s.off, on: s.on, shaky: s.shaky, shakyOn: s.shakyOn, switched: s.switched }));

    it('a stored seed that no longer proves fails its replay', () => {
      // Every other stroke of the stored run dropped, as a round changed under its stored strokes would leave it.
      const strokes = decodeStrokes(s.offStrokes).filter((_, i) => i % 2 === 0);
      const broken = { ...s, offStrokes: encodeStrokes(strokes) };
      expect(replayProblems(level, broken).some(p => /under the 3rd-star target/.test(p))).toBe(true);
      expect(replayProblems(level, broken).some(p => /stored 75/.test(p))).toBe(true);
    });

    it('a stored check that a fresh proof does not give is caught', () => {
      const fresh = checksOf(proveSeed(level, s.seed));
      const stale = checks();
      stale.shaky[4].score -= 2;
      expect(fresh).not.toEqual(stale);
      expect(fresh).toEqual(checks());
    });

    it('a target above the lowest best score\'s share fails, and so does rounding up', () => {
      const bests = entry(level).seeds.map(x => x.off.score);
      expect(targetProblems([level.targets[0], level.targets[1] + 1], bests).length).toBeGreaterThan(0);
      expect(targetProblems([Math.min(...bests), level.targets[1]], bests).length).toBeGreaterThan(0);
      // W1-3: 0.7 × 34 is 23.8. Rounded, 24 would ask more than seven tenths.
      const w13 = splashLevels[2], b13 = entry(w13).seeds.map(x => x.off.score);
      expect(targetProblems([Math.round(0.5 * 34), Math.round(0.7 * 34)], b13).some(p => /above its share/.test(p))).toBe(true);
      // Targets from the highest best, not the lowest, fail once one seed is lower.
      expect(targetProblems(targetsFrom([75, 75]), [75, 60]).length).toBeGreaterThan(0);
    });

    it('a level card without its targets fails, and so does one with the provisional fruit-count targets', () => {
      expect(cardProblems({ ...level, goals: ['Finish the round', 'Reach the 2nd star', 'Reach the 3rd star'] }).length).toBe(2);
      expect(cardProblems({ ...level, goals: ['Finish the round', 'Reach 22 points', 'Reach 31 points'] }).length).toBe(2);
    });

    it('seven shaky patterns of ten at the 3rd star, one under the 2nd, or a clean Helper-on run under the 3rd, fail', () => {
      const t = level.targets;
      const seven = checks();
      for (const k of [0, 1, 2]) seven.shaky[k].score = t[1] - 1;
      expect(seedProblems(seven, t).some(p => /7 of 10/.test(p))).toBe(true);
      const eight = checks();
      for (const k of [0, 1]) eight.shaky[k].score = t[1] - 1;
      expect(seedProblems(eight, t)).toEqual([]);
      const low = checks();
      low.shaky[9].score = t[0] - 1;
      expect(seedProblems(low, t).some(p => /under the 2nd-star target/.test(p))).toBe(true);
      const on = checks();
      on.on.score = t[1] - 1;
      expect(seedProblems(on, t).some(p => /Helper on/.test(p))).toBe(true);
      // The same bar with Helper on.
      const sevenOn = checks();
      for (const k of [0, 1, 2]) sevenOn.shakyOn[k].score = t[1] - 1;
      expect(seedProblems(sevenOn, t).some(p => /shaky, Helper on: 7 of 10/.test(p))).toBe(true);
      const lowOn = checks();
      lowOn.shakyOn[5].score = t[0] - 1;
      expect(seedProblems(lowOn, t).some(p => /Helper on pattern 5: .* under the 2nd-star target/.test(p))).toBe(true);
      const nine = checks();
      nine.shakyOn.pop();
      expect(seedProblems(nine, t).some(p => /9 patterns/.test(p))).toBe(true);
    });

    it('a stored check no real run gives fails in normal CI, on any seed: a score past the level\'s most or not whole, a shaky fruit out of the band, the wrong helped flag', () => {
      const t = level.targets, most = mostPoints(level);
      expect(most).toBe(90);
      const bad: [string, (c: ProofChecks) => void, RegExp][] = [
        ['score past the most', c => { c.switched[1].score = most + 1; }, /not a score/],
        ['score not whole', c => { c.shaky[3].score = 60.5; }, /not a score/],
        ['shaky out of the band', c => { c.shaky[0].band = false; }, /band/],
        ['shaky on out of the band', c => { c.shakyOn[0].band = false; }, /band/],
        ['Helper off counted as helped', c => { c.off.helped = true; }, /counts as helped/],
        ['Helper off shaky counted as helped', c => { c.shaky[2].helped = true; }, /counts as helped/],
        ['Helper on not helped', c => { c.on.helped = false; }, /does not count/],
        ['Helper on shaky not helped', c => { c.shakyOn[2].helped = false; }, /does not count/],
      ];
      for (const [name, plant, why] of bad) {
        const c = checks();
        plant(c);
        expect(seedProblems(c, t, most).some(p => why.test(p)), name).toBe(true);
      }
    });

    it('a stored clean run whose strokes break the bot\'s limits fails its replay', () => {
      const strokes = decodeStrokes(s.offStrokes);
      const fast = strokes.map(k => ({ ...k, step: [k.step[0] * 2, k.step[1] * 2] as const }));
      expect(replayProblems(level, { ...s, offStrokes: encodeStrokes(fast) }).some(p => /faster than 3 H\/s/.test(p))).toBe(true);
      // Stroke 5 moved to touch down 0.133 s after the lift before.
      const gap = strokes[5].down - (strokes[4].down + (strokes[4].samples - 1) * 4);
      const crowded = strokes.map((k, i) => (i === 5 ? { ...k, down: k.down - gap + 32 } : k));
      expect(replayProblems(level, { ...s, offStrokes: encodeStrokes(crowded) }).some(p => /0\.15 s/.test(p))).toBe(true);
      const offGrid = strokes.map((k, i) => (i === 3 ? { ...k, down: k.down + 1 } : k));
      expect(replayProblems(level, { ...s, offStrokes: encodeStrokes(offGrid) }).some(p => /60 Hz/.test(p))).toBe(true);
    });

    it('a switched round that does not count as helped, leaves the band or falls short fails; so does a puffer fish sliced', () => {
      const t = level.targets;
      for (const [field, value, why] of [['helped', false, /helped/], ['band', false, /band/], ['score', t[1] - 1, /3rd-star/], ['puffers', 1, /puffer/]] as const) {
        const c = checks();
        (c.switched[3] as Record<string, unknown>)[field] = value;
        expect(seedProblems(c, t).some(p => why.test(p)), field).toBe(true);
      }
      const puffed = checks();
      puffed.off.puffers = 1;
      expect(seedProblems(puffed, t).some(p => /puffer/.test(p))).toBe(true);
    });

    it('a fruit whose body leaves the band is caught by the band check', () => {
      const o: SplashObject = { id: 0, kind: 'fruit', look: 0, toss: 0, launch: 0, land: 480, x0: 0.33, vx: 0.05, vy: 1.3, pull: 1.3, r: 0.11 };
      expect(bandHolds([o])).toBe(false);
      expect(bandHolds([{ ...o, x0: 0.2 }])).toBe(true);
    });
  });
});
