/**
 * order p1.06 (issue #502): every World 1 seed proved, and the star targets set from the proofs (spec-tall-order:
 * Fairness, "Orders, points and stars").
 *
 * - **Proofs.** Every seed a World 1 level serves is proved, Helper off and on: the planning bot (order/bot.ts) reaches
 *   the 3rd-star target without catching an unneeded fruit. With a shaky hand (each tray stop 0.03 H to either side,
 *   ten fixed patterns per seed) every seed reaches the 2nd-star target and at least eight of ten reach the 3rd. With
 *   Helper switched at the start, middle and end, the bot still reaches the 3rd star, the envelope holds, and the round
 *   counts as helped.
 * - **Misses.** On every seed, Helper off and on, the engine is tried with a miss at each fruit in turn, two misses in a
 *   row (an order's last fruit included), and a miss of every fruit dropped again after a miss
 *   (tests/helpers/order-misses.ts, on the plan's outcome-forcing driver).
 * - **Targets.** One pair per level: ⌊0.5 × the lowest best⌋ and ⌊0.7 × the lowest best⌋ across its seeds. Rounding down
 *   never puts a target above its share of any seed's best.
 *
 * The proofs are stored in order/proved.ts. In CI this file checks the stored data against the rules and re-proves a
 * fixed sample: the bot on W1-1 and W1-8's first seeds (steady, two shaky patterns and the three switches, Helper off
 * and on) and a sample of miss rounds on W1-1, W1-4 and W1-8. `LITTLE_ISLAND_SLOW_QA=1` re-proves every stored seed and
 * checks it gives exactly the stored data. `LITTLE_ISLAND_WRITE_ORDER_PROOFS=1` proves from scratch and writes proved.ts;
 * `LITTLE_ISLAND_ORDER_PROVE_LEVELS=w1-1,w1-2` limits either to those levels (the rest of the file is kept).
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { orderLevels, type OrderLevel } from '../src/arcade/games/tall-order/order/levels';
import { candidateSeed, proveSeed, SECOND_TENTHS, SERVED_SEEDS, seedBest, starTargets, THIRD_TENTHS, type BotRun } from '../src/arcade/games/tall-order/order/prove';
import { provedLevels, provedSeeds, type ProvedLevel, type ProvedSeed } from '../src/arcade/games/tall-order/order/proved';
import { allCaught, missPatterns, proveMiss, type MissKind } from './helpers/order-misses';

const ISSUE = { shake: 0.03, patterns: 10, ofTen: 8, second: 0.5, third: 0.7, envelope: 0.52, speed: 1.0, seeds: 8 };
const WRITE = process.env.LITTLE_ISLAND_WRITE_ORDER_PROOFS === '1', SLOW = process.env.LITTLE_ISLAND_SLOW_QA === '1';
const ONLY = process.env.LITTLE_ISLAND_ORDER_PROVE_LEVELS?.split(',').map(s => s.trim()).filter(Boolean);
const chosen = (level: OrderLevel) => !ONLY || ONLY.includes(level.id);
const LONG = 3_600_000;

/** A bot run's broken rules against a level's targets: `third` when it must reach the 3rd star, else the 2nd. */
function botIssues(where: string, run: BotRun, targets: readonly [number, number], must: 2 | 3, helped: boolean): string[] {
  const issues: string[] = [];
  if (run.offCard) issues.push(`${where}: caught ${run.offCard} fruit the card didn't ask for`);
  if (run.edge > ISSUE.envelope / 2 + 1e-9) issues.push(`${where}: reached ${run.edge.toFixed(4)} H from the middle`);
  if (run.speed > ISSUE.speed + 1e-9) issues.push(`${where}: moved the tray at ${run.speed.toFixed(3)} H/s`);
  if (run.helped !== helped) issues.push(`${where}: helped is ${run.helped}`);
  if (run.score < targets[must - 2]) issues.push(`${where}: ${run.score} points, short of the ${must === 3 ? '3rd' : '2nd'}-star ${targets[must - 2]}`);
  return issues;
}

/** Every bot rule for one seed, from its stored or freshly proved scores. */
function seedIssues(level: OrderLevel, p: Pick<ProvedSeed, 'seed' | 'off' | 'on' | 'shaky' | 'shakyOn' | 'switched'>, targets: readonly [number, number]): string[] {
  const where = `${level.id} seed ${p.seed}`, issues: string[] = [];
  if (p.off < targets[1] || p.on < targets[1]) issues.push(`${where}: steady ${p.off} / ${p.on} short of ${targets[1]}`);
  for (const [mode, shaky] of [['off', p.shaky], ['on', p.shakyOn]] as const) {
    if (shaky.length !== ISSUE.patterns) issues.push(`${where}: ${shaky.length} shaky patterns, Helper ${mode}`);
    if (shaky.some(score => score < targets[0])) issues.push(`${where}: a shaky hand missed the 2nd star, Helper ${mode}`);
    if (shaky.filter(score => score >= targets[1]).length < ISSUE.ofTen) issues.push(`${where}: fewer than eight of ten shaky hands reached the 3rd star, Helper ${mode}`);
  }
  if (p.switched.length !== 6 || p.switched.some(score => score < targets[1])) issues.push(`${where}: Helper switched mid-round short of the 3rd star`);
  return issues;
}

/** Proves every miss round of one seed, Helper off or on: their count, and any broken rule. */
function proveMisses(level: OrderLevel, seed: number, helper: boolean, kinds?: readonly MissKind[], pick?: (at: number, count: number) => boolean) {
  const base = allCaught(level, seed, helper), issues: string[] = [];
  let count = 0;
  for (const p of missPatterns(base, kinds)) {
    if (pick && !pick(p.at, base.drops.length)) continue;
    issues.push(...proveMiss(level, seed, helper, p).issues);
    count++;
  }
  // The all-caught round every miss round starts from: three miss rounds a fruit, and its score.
  return { count, issues, all: base.drops.length * 3, score: base.state.score };
}

/** Whether a target is within its share of a best, compared in whole tenths, never in floating point (0.7 × 90 < 63). */
const withinShare = (target: number, tenths: number, best: number) => 10 * target <= tenths * best;

/** Proves a level from scratch: the first SERVED_SEEDS candidate seeds every proof holds on, and their targets. */
function proveLevel(level: OrderLevel): { level: ProvedLevel; seeds: ProvedSeed[] } {
  const seeds: ProvedSeed[] = [];
  for (let i = 0; seeds.length < SERVED_SEEDS; i++) {
    if (i > 4 * SERVED_SEEDS) throw new Error(`${level.id}: too few seeds prove`);
    const seed = candidateSeed(level.index, i), { proof, runs } = proveSeed(level, seed, ISSUE.patterns);
    // Each bot run alone, against targets this seed alone would set; the level's targets are checked once all are in.
    const own = starTargets([seedBest(proof)]);
    const bad = runs.flatMap(({ name, run }) => botIssues(`${level.id} seed ${seed}: ${name}`, run, own, 2, name.includes('Helper on') || name.includes('at the')));
    const off = proveMisses(level, seed, false), on = proveMisses(level, seed, true);
    if (bad.length || off.issues.length || on.issues.length) { process.stdout.write(`${level.id} seed ${seed} not proved:\n${[...bad, ...off.issues, ...on.issues].slice(0, 5).join('\n')}\n`); continue; }
    seeds.push({ ...proof, misses: { off: off.count, on: on.count } });
  }
  const targets = starTargets(seeds.map(seedBest));
  const issues = seeds.flatMap(p => seedIssues(level, p, targets));
  if (issues.length) throw new Error(issues.join('\n'));
  return { level: { seeds: seeds.map(p => p.seed), targets }, seeds };
}

function write(levels: Record<string, ProvedLevel>, seeds: Record<string, readonly ProvedSeed[]>) {
  const ids = orderLevels.map(l => l.id).filter(id => levels[id]);
  const body = (o: Record<string, unknown>) => `{\n${ids.map(id => `  ${JSON.stringify(id)}: ${JSON.stringify(o[id])},`).join('\n')}\n}`;
  const text = `/** Generated by \`LITTLE_ISLAND_WRITE_ORDER_PROOFS=1 npx vitest run tests/order-proofs.test.ts\`. Do not edit by hand. */
export type ProvedLevel = { seeds: readonly number[]; targets: readonly [number, number] };
export type ProvedSeed = { seed: number; off: number; on: number; shaky: readonly number[]; shakyOn: readonly number[]; switched: readonly number[]; misses: { off: number; on: number } };
/** Each World 1 level's served seeds and its two star targets, in points. */
export const provedLevels: Readonly<Record<string, ProvedLevel>> = ${body(levels)};
let records: Readonly<Record<string, readonly ProvedSeed[]>> | undefined;
/** Every bot score and miss proof behind them: built on the first call and kept, so nothing reads it until a proof asks. */
export const provedSeeds = (): Readonly<Record<string, readonly ProvedSeed[]>> => (records ??= ${body(seeds)});
`;
  writeFileSync(join(__dirname, '../src/arcade/games/tall-order/order/proved.ts'), text);
}

describe.runIf(WRITE)('writing the proofs', () => {
  it('proves every chosen level from scratch and writes order/proved.ts', () => {
    const levels: Record<string, ProvedLevel> = { ...provedLevels }, seeds: Record<string, readonly ProvedSeed[]> = { ...provedSeeds() };
    for (const level of orderLevels.filter(chosen)) {
      const t = performance.now(), proved = proveLevel(level);
      levels[level.id] = proved.level;
      seeds[level.id] = proved.seeds;
      process.stdout.write(`${level.id}: seeds ${proved.level.seeds.join(', ')}; targets ${proved.level.targets.join(' and ')}; ${((performance.now() - t) / 1000).toFixed(0)} s\n`);
      write(levels, seeds);
    }
  }, LONG);
});

describe.skipIf(WRITE)('the stored proofs', () => {
  it('every World 1 level serves eight proved seeds, each with its bot runs and its miss rounds, Helper off and on', () => {
    expect(SERVED_SEEDS).toBe(ISSUE.seeds);
    for (const level of orderLevels) {
      const records = provedSeeds()[level.id];
      expect(level.seeds, level.id).toHaveLength(ISSUE.seeds);
      expect(new Set(level.seeds).size, level.id).toBe(ISSUE.seeds);
      expect(records.map(r => r.seed), level.id).toEqual(level.seeds);
      for (const r of records) {
        expect(r.shaky, level.id).toHaveLength(ISSUE.patterns);
        expect(r.shakyOn, level.id).toHaveLength(ISSUE.patterns);
        // Helper on at the start, middle and end, and off at each from a round begun with it.
        expect(r.switched, level.id).toHaveLength(6);
        // Every fruit of the all-caught round, singly, two in a row and as the start of a chain: three rounds a fruit.
        expect(r.misses.off % 3, level.id).toBe(0);
        expect(r.misses.on, level.id).toBe(r.misses.off);
        expect(r.misses.off / 3, level.id).toBeGreaterThan(40);
      }
    }
  });

  it('each level has one pair of targets in points: ⌊0.5⌋ and ⌊0.7⌋ of the lowest of the bot\'s best scores across its seeds', () => {
    for (const level of orderLevels) {
      const bests = provedSeeds()[level.id].map(r => Math.min(r.off, r.on)), lowest = Math.min(...bests);
      expect(level.targets, level.id).toEqual([Math.floor((ISSUE.second * 10 * lowest) / 10), Math.floor((ISSUE.third * 10 * lowest) / 10)]);
      // Rounded down, a target is never above its share of any seed's best.
      for (const best of bests) { expect(withinShare(level.targets[0], SECOND_TENTHS, best), level.id).toBe(true); expect(withinShare(level.targets[1], THIRD_TENTHS, best), level.id).toBe(true); }
      expect(level.goals, level.id).toEqual(['Finish the round', `Reach ${level.targets[0]} points`, `Reach ${level.targets[1]} points`]);
    }
    // The targets never get easier from W1-1 to W1-8.
    for (let i = 1; i < orderLevels.length; i++) expect(orderLevels[i].targets[1]).toBeGreaterThanOrEqual(orderLevels[i - 1].targets[1]);
  });

  it('the rule is the lowest best, not the mean or the highest', () => {
    expect([SECOND_TENTHS / 10, THIRD_TENTHS / 10]).toEqual([ISSUE.second, ISSUE.third]);
    // A level whose seeds the bot scores 100, 90 and 120 on: half and seven tenths of 90, rounded down.
    expect(starTargets([100, 90, 120])).toEqual([45, 63]);
    // Rounded down, never up: 0.7 × 91 = 63.7.
    expect(starTargets([91, 95])).toEqual([45, 63]);
    // Exactly, where floating point would fall a hair short: 0.7 × 110 and 0.5 × 7.
    expect(starTargets([110])).toEqual([55, 77]);
    expect(starTargets([7])).toEqual([3, 4]);
    // 63 is exactly seven tenths of 90, where 0.7 × 90 in floating point is 62.99999999999999: the share check says yes.
    expect(starTargets([90])).toEqual([45, 63]);
    expect(withinShare(63, THIRD_TENTHS, 90)).toBe(true);
    expect(withinShare(64, THIRD_TENTHS, 90)).toBe(false);
    expect(withinShare(45, SECOND_TENTHS, 90)).toBe(true);
    // Planted fault: targets from the mean (103.3) give [51, 72], and the line above fails.
  });

  it('every stored seed reaches the 3rd star steady and with Helper switched, the 2nd always with a shaky hand, and the 3rd on at least eight of ten', () => {
    const issues = orderLevels.flatMap(level => provedSeeds()[level.id].flatMap(p => seedIssues(level, p, level.targets)));
    expect(issues).toEqual([]);
  });
});

/** The CI sample: the bot on two levels' first seeds, and miss rounds on three levels. */
const SAMPLE = [orderLevels[0], orderLevels[7]];
const MISS_SAMPLE = [orderLevels[0], orderLevels[3], orderLevels[7]];
/** In CI, miss rounds starting at the first fruit, an order's last, the middle and the round's last fruit. */
const missPick = (level: OrderLevel) => (at: number, count: number) => at === 0 || at === level.orderLength - 1 || at === level.orderLength || at === Math.floor(count / 2) || at === count - 1;

describe.skipIf(WRITE)('re-proving', () => {
  it.runIf(!SLOW)('the bot gives exactly the stored scores on W1-1 and W1-8\'s first seeds, and every rule holds', () => {
    for (const level of SAMPLE) {
      const stored = provedSeeds()[level.id][0], { proof, runs } = proveSeed(level, stored.seed, 2);
      expect({ off: proof.off, on: proof.on, switched: proof.switched }, level.id).toEqual({ off: stored.off, on: stored.on, switched: stored.switched });
      expect(proof.shaky, level.id).toEqual(stored.shaky.slice(0, 2));
      expect(proof.shakyOn, level.id).toEqual(stored.shakyOn.slice(0, 2));
      const issues = runs.flatMap(({ name, run }) => botIssues(`${level.id}: ${name}`, run, level.targets, name.startsWith('shaky') ? 2 : 3, name.includes('Helper on') || name.includes('at the')));
      expect(issues).toEqual([]);
    }
  }, 120_000);

  it.runIf(!SLOW)('miss rounds on W1-1, W1-4 and W1-8 reach their end, as forced, and no fruit costs points, Helper off and on', () => {
    const issues: string[] = [];
    let rounds = 0;
    for (const level of MISS_SAMPLE) for (const helper of [false, true]) {
      const r = proveMisses(level, level.seeds[0], helper, undefined, missPick(level)), stored = provedSeeds()[level.id][0];
      issues.push(...r.issues);
      rounds += r.count;
      // The rounds the misses start from match the stored proof: as many miss rounds, and the same score as the bot's.
      expect(r.all, `${level.id} Helper ${helper ? 'on' : 'off'}`).toBe(stored.misses[helper ? 'on' : 'off']);
      expect(r.score, `${level.id} Helper ${helper ? 'on' : 'off'}`).toBe(stored[helper ? 'on' : 'off']);
    }
    expect(issues).toEqual([]);
    expect(rounds).toBeGreaterThanOrEqual(3 * 2 * 3 * 4);
  }, 120_000);

  it.runIf(SLOW)('every stored seed gives exactly its stored data, and every rule holds', () => {
    for (const level of orderLevels.filter(chosen)) for (const stored of provedSeeds()[level.id]) {
      const { proof, runs } = proveSeed(level, stored.seed, ISSUE.patterns);
      const off = proveMisses(level, stored.seed, false), on = proveMisses(level, stored.seed, true);
      expect({ ...proof, misses: { off: off.count, on: on.count } }, `${level.id} seed ${stored.seed}`).toEqual(stored);
      const issues = [...off.issues, ...on.issues, ...runs.flatMap(({ name, run }) => botIssues(`${level.id} seed ${stored.seed}: ${name}`, run, level.targets, name.startsWith('shaky') ? 2 : 3, name.includes('Helper on') || name.includes('at the')))];
      expect(issues).toEqual([]);
    }
  }, LONG);
});
