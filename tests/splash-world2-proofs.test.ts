/**
 * splash p2.01 (issue #488): every World 2 seed proved, Helper off and on and with a shaky hand, and each level's
 * targets on its card (spec-fruit-splash: "Points and stars", "Fairness"), as tests/splash-proofs.test.ts proves World 1.
 *
 * The proved data is stored (splash/provedTwo.ts and tests/fixtures/splash-world2-proofs.json, both written by
 * tests/splash-world2-proofs-write.test.ts). Normal CI:
 *
 * - checks every stored seed's checks against its level's targets and what a real run gives: clean Helper off and on
 *   at the 3rd star with no puffer fish sliced, every shaky pattern at the 2nd and eight of ten at the 3rd, Helper
 *   switched at the 3rd, in the band, helped;
 * - replays every stored clean run, Helper off and on, through the real engine, to its stored score and 3 stars, with
 *   no puffer fish sliced;
 * - re-proves a fixed sample in full, one served seed of every level, and checks the stored data against it.
 *
 * LITTLE_ISLAND_SLOW_QA=1 re-proves every served seed in full, and searches the seeds again from the first candidate.
 */
import { describe, expect, it } from 'vitest';
import { decodeStrokes, encodeStrokes, replay, strokeProblems } from '../src/arcade/games/fruit-splash/splash/bot';
import { splashResult, type SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { candidateSeed, levelOrdinal, SEEDS_PER_LEVEL, worldTwoLevels, type SplashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { cardProblems, checksOf, mostPoints, proveLevel, proveSeed, seedProblems, targetProblems, targetsFrom } from '../src/arcade/games/fruit-splash/splash/prove';
import { provedWorldTwo } from '../src/arcade/games/fruit-splash/splash/provedTwo';
import type { StoredSeed } from './fixtures/splash-proofs';
import { storedWorldTwoProofs } from './fixtures/splash-world2-proofs';

const SLOW_QA = process.env.LITTLE_ISLAND_SLOW_QA === '1';
const stored = storedWorldTwoProofs();
const entry = (level: SplashLevel) => stored.levels[level.id];
/** The fixed sample: one served seed of every level, a different place in each level's list. */
const sample = worldTwoLevels.map((level, i) => ({ level, seed: level.seeds[(i * 5 + 2) % SEEDS_PER_LEVEL] }));

/** The targets each World 2 level gets, with the lowest best score each comes from. */
const TARGETS: Record<string, { lowest: number; targets: [number, number] }> = {
  'w2-1': { lowest: 51, targets: [25, 35] },
  'w2-2': { lowest: 55, targets: [27, 38] },
  'w2-3': { lowest: 59, targets: [29, 41] },
  'w2-4': { lowest: 59, targets: [29, 41] },
  'w2-5': { lowest: 63, targets: [31, 44] },
  'w2-6': { lowest: 67, targets: [33, 46] },
  'w2-7': { lowest: 72, targets: [36, 50] },
  'w2-8': { lowest: 72, targets: [36, 50] },
};

/** Puffer fish a run sliced: its puff events, over every state it passed through. */
const puffedIn = (end: SplashState) => end.puffed;

/** Why a stored clean run no longer gives its stored score, or slices a puffer fish, or falls short of the 3rd star. */
function replayProblems(level: SplashLevel, s: StoredSeed): string[] {
  const out: string[] = [];
  for (const [helper, text, want] of [[false, s.offStrokes, s.off.score], [true, s.onStrokes, s.on.score]] as const) {
    const strokes = decodeStrokes(text), end = replay(level, s.seed, helper, strokes), result = splashResult(end);
    const name = `${level.id} seed ${s.seed} Helper ${helper ? 'on' : 'off'}`;
    for (const p of strokeProblems(strokes)) out.push(`${name}: ${p}`);
    if (end.phase !== 'done' || !result) { out.push(`${name}: the round never ends`); continue; }
    if (end.score !== want) out.push(`${name}: replays to ${end.score} points, stored ${want}`);
    if (end.score < level.targets[1]) out.push(`${name}: ${end.score} points, under the 3rd-star target ${level.targets[1]}`);
    if (puffedIn(end)) out.push(`${name}: sliced ${puffedIn(end)} puffer fish`);
    if (result.stars !== 3) out.push(`${name}: ${result.stars} stars`);
    if (result.helped !== helper) out.push(`${name}: helped is ${result.helped}`);
  }
  return out;
}

function reprove(level: SplashLevel, seed: number) {
  const s = entry(level).seeds.find(x => x.seed === seed)!;
  const p = proveSeed(level, seed);
  const { seed: _seed, offStrokes, onStrokes, ...checks } = s;
  expect(checksOf(p), `${level.id} seed ${seed}`).toEqual(checks);
  expect(encodeStrokes(p.off.run.strokes.map(r => r.stroke))).toBe(offStrokes);
  expect(encodeStrokes(p.on.run.strokes.map(r => r.stroke))).toBe(onStrokes);
  expect(seedProblems(p, level.targets)).toEqual([]);
}

describe('World 2 proofs', () => {
  it('serves eight proved seeds a level, none a draft, with targets at ⌊0.5⌋ and ⌊0.7⌋ of the lowest best score', () => {
    for (const level of worldTwoLevels) {
      const e = entry(level), bests = e.seeds.map(s => s.off.score);
      expect(level.seeds, level.id).toHaveLength(SEEDS_PER_LEVEL);
      expect({ lowest: e.lowest, targets: e.targets }, level.id).toEqual(TARGETS[level.id]);
      expect(Math.min(...bests)).toBe(e.lowest);
      expect(targetsFrom(bests)).toEqual(e.targets);
      expect(targetProblems(level.targets, bests)).toEqual([]);
      expect(level.seeds).toEqual(e.seeds.map(s => s.seed));
      expect(provedWorldTwo[level.id]).toEqual({ seeds: level.seeds, lowest: e.lowest, targets: e.targets });
      expect(level.targets).toEqual(e.targets);
      expect(new Set(level.seeds).size).toBe(SEEDS_PER_LEVEL);
    }
  });

  it('proves every served seed: clean Helper off and on at the 3rd star with no puffer fish sliced, every shaky pattern at the 2nd and eight of ten at the 3rd, both ways, and Helper switched at the 3rd, in the band, helped', () => {
    for (const level of worldTwoLevels) for (const s of entry(level).seeds) {
      expect(seedProblems(s, level.targets, mostPoints(level)), `${level.id} seed ${s.seed}`).toEqual([]);
      expect([s.shaky.length, s.shakyOn.length, s.switched.length]).toEqual([10, 10, 6]);
      expect(s.tosses).toEqual([]);
      for (const r of [s.off, s.on, ...s.shaky, ...s.shakyOn, ...s.switched]) expect(r.puffers).toBe(0);
    }
  });

  it('replays every stored clean run through the real engine to its stored score, with 3 stars and no puffer fish sliced', () => {
    for (const level of worldTwoLevels) for (const s of entry(level).seeds) expect(replayProblems(level, s)).toEqual([]);
  }, 120000);

  it('re-proves a fixed sample in full, one served seed of every level, and matches what is stored', () => {
    for (const { level, seed } of sample) reprove(level, seed);
  }, 300000);

  it.runIf(SLOW_QA)('re-proves every served seed in full (slow QA)', () => {
    for (const level of worldTwoLevels) for (const seed of level.seeds) reprove(level, seed);
  }, 900000);

  it.runIf(SLOW_QA)('finds the same served seeds and targets searching again from the first candidate (slow QA)', () => {
    for (const level of worldTwoLevels) {
      const found = proveLevel(level, Array.from({ length: 64 }, (_, k) => candidateSeed(levelOrdinal(level), k + 1)), SEEDS_PER_LEVEL);
      expect(found.proofs.map(p => p.seed), level.id).toEqual([...level.seeds]);
      expect(found.targets).toEqual(level.targets);
    }
  }, 900000);

  it('shows its two targets in points on every level card, before a seed is drawn', () => {
    for (const level of worldTwoLevels) {
      expect(cardProblems(level), level.id).toEqual([]);
      expect(level.goals).toEqual(['Finish the round', `Reach ${TARGETS[level.id].targets[0]} points`, `Reach ${TARGETS[level.id].targets[1]} points`]);
    }
  });

  describe('planted faults', () => {
    const level = worldTwoLevels[0], s = entry(level).seeds[0];

    it('a clean run that slices a puffer fish fails, stored or replayed', () => {
      const c = JSON.parse(JSON.stringify(s)) as StoredSeed;
      c.on.puffers = 1;
      expect(seedProblems(c, level.targets).some(p => /clean, Helper on: sliced 1 puffer fish/.test(p))).toBe(true);
      const shaky = JSON.parse(JSON.stringify(s)) as StoredSeed;
      shaky.shaky[3].puffers = 1;
      expect(seedProblems(shaky, level.targets).some(p => /shaky, Helper off pattern 3: sliced 1 puffer fish/.test(p))).toBe(true);
    });

    it('a level card without its targets fails', () => {
      expect(cardProblems({ ...level, goals: ['Finish the round', 'Reach the 2nd star', 'Reach the 3rd star'] })).toHaveLength(2);
    });

    it('a stored run that no longer proves fails its replay', () => {
      const strokes = decodeStrokes(s.offStrokes).filter((_, i) => i % 2 === 0);
      expect(replayProblems(level, { ...s, offStrokes: encodeStrokes(strokes) }).some(p => /under the 3rd-star target/.test(p))).toBe(true);
    });
  });
});
