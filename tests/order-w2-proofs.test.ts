/**
 * order p2.02 (issue #513): every World 2 seed proved, and the star targets set from the proofs (spec-tall-order:
 * Fairness, L231-L238; "Orders, points and stars", L141).
 *
 * - **Proofs.** Every seed a World 2 level serves is proved, Helper off and on: the planning bot (order/bot.ts) reaches
 *   the 3rd-star target without catching an unneeded fruit. With a shaky hand (ten fixed patterns per seed) every seed
 *   reaches the 2nd-star target and at least eight of ten reach the 3rd, still catching no unneeded fruit. With Helper
 *   switched at the start, middle and end, the bot still reaches the 3rd star, the envelope holds, and the round counts
 *   as helped.
 * - **Misses** (order/lookProve.ts). On every seed, Helper off and on, a miss at each needed fruit in turn, two misses
 *   in a row, and a miss of every fruit dropped again for that place: no needed fruit ever costs points, and the round
 *   still reaches its end with every order finished or open only at the end.
 * - **Targets.** ⌊0.5⌋ and ⌊0.7⌋ of the lowest of the bot's best scores across a level's seeds, as World 1's.
 *
 * The proofs are stored in order/proved2.ts. In CI this file checks the stored data and re-proves a fixed sample: the
 * bot on W2-1 and W2-8's first seeds (steady, two shaky patterns and the three switches, Helper off and on) and a sample
 * of miss rounds on W2-1, W2-4 and W2-8. `LITTLE_ISLAND_SLOW_QA=1` re-proves every stored seed and checks it gives
 * exactly the stored data. `LITTLE_ISLAND_WRITE_ORDER_PROOFS=1` proves from scratch and writes proved2.ts;
 * `LITTLE_ISLAND_ORDER_PROVE_LEVELS=w2-1,w2-2` limits either to those levels (the rest of the file is kept).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { lookAllCaught, lookMisses, proveLookMiss, type LookMissKind } from '../src/arcade/games/tall-order/order/lookProve';
import { candidateSeed, proveSeed, SERVED_SEEDS, seedBest, starTargets, type BotRun } from '../src/arcade/games/tall-order/order/prove';
import type { ProvedLevel, ProvedSeed } from '../src/arcade/games/tall-order/order/proved';
import { provedWorld2, provedWorld2Seeds } from '../src/arcade/games/tall-order/order/proved2';
import { world2Levels, type LookLevel } from '../src/arcade/games/tall-order/order/world2';

const ISSUE = { patterns: 10, ofTen: 8, envelope: 0.52, speed: 1.0, seeds: 8 };
const WRITE = process.env.LITTLE_ISLAND_WRITE_ORDER_PROOFS === '1', SLOW = process.env.LITTLE_ISLAND_SLOW_QA === '1';
const ONLY = process.env.LITTLE_ISLAND_ORDER_PROVE_LEVELS?.split(',').map(s => s.trim()).filter(Boolean);
const chosen = (level: LookLevel) => !ONLY || ONLY.includes(level.id);
const LONG = 3_600_000;
/** World 2's candidate seeds: their own run of numbers, apart from World 1's (levels 1-8). */
const candidate = (level: LookLevel, i: number) => candidateSeed(20 + level.index, i);

/** A bot run's broken rules: no unneeded fruit caught, the envelope, the bot's speed, the helped flag and the target. */
function botIssues(where: string, run: BotRun, targets: readonly [number, number], must: 2 | 3, helped: boolean): string[] {
  const issues: string[] = [];
  if (run.unneeded) issues.push(`${where}: caught ${run.unneeded} unneeded fruit`);
  if (run.edge > ISSUE.envelope / 2 + 1e-9) issues.push(`${where}: reached ${run.edge.toFixed(4)} H from the middle`);
  if (run.speed > ISSUE.speed + 1e-9) issues.push(`${where}: moved the tray at ${run.speed.toFixed(3)} H/s`);
  if (run.helped !== helped) issues.push(`${where}: helped is ${run.helped}`);
  if (run.score < targets[must - 2]) issues.push(`${where}: ${run.score} points, short of the ${must === 3 ? '3rd' : '2nd'}-star ${targets[must - 2]}`);
  return issues;
}

function seedIssues(level: LookLevel, p: Pick<ProvedSeed, 'seed' | 'off' | 'on' | 'shaky' | 'shakyOn' | 'switched'>, targets: readonly [number, number]): string[] {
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

/** Every miss round of one seed, Helper off or on: their count, any broken rule, and the all-caught round's fruit and score. */
function proveMisses(level: LookLevel, seed: number, helper: boolean, kinds?: readonly LookMissKind[], pick?: (at: number, count: number) => boolean) {
  const base = lookAllCaught(level, seed, helper), issues: string[] = [], needed = base.drops.filter(d => d.tag === 'needed').length;
  let count = 0;
  for (const p of lookMisses(base, kinds)) {
    if (pick && !pick(p.at, base.drops.length)) continue;
    issues.push(...proveLookMiss(level, seed, helper, p).issues);
    count++;
  }
  return { count, issues, all: needed * 3, score: base.state.score, bounced: base.state.bounced };
}

/**
 * Each candidate seed's proof, kept between runs when `LITTLE_ISLAND_ORDER_PROVE_CACHE` names a file, so a slow machine
 * can prove a level over several shorter runs (`LITTLE_ISLAND_ORDER_PROVE_BUDGET` seconds each). Null: not proved.
 */
const CACHE = process.env.LITTLE_ISLAND_ORDER_PROVE_CACHE, BUDGET = Number(process.env.LITTLE_ISLAND_ORDER_PROVE_BUDGET ?? Infinity) * 1000, started = performance.now();
const cached: Record<string, ProvedSeed | null> = CACHE && existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};

/** Proves a level from scratch: the first SERVED_SEEDS candidate seeds every proof holds on, and their targets; null when out of time. */
function proveLevel(level: LookLevel): { level: ProvedLevel; seeds: ProvedSeed[] } | null {
  const seeds: ProvedSeed[] = [];
  for (let i = 0; seeds.length < SERVED_SEEDS; i++) {
    if (i > 4 * SERVED_SEEDS) throw new Error(`${level.id}: too few seeds prove`);
    const seed = candidate(level, i), key = `${level.id} ${seed}`;
    if (!(key in cached)) {
      if (performance.now() - started > BUDGET) return null;
      const { proof, runs } = proveSeed(level, seed, ISSUE.patterns), own = starTargets([seedBest(proof)]);
      const bad = runs.flatMap(({ name, run }) => botIssues(`${level.id} seed ${seed}: ${name}`, run, own, 2, name.includes('Helper on') || name.includes('at the')));
      const off = proveMisses(level, seed, false), on = proveMisses(level, seed, true);
      if (bad.length || off.issues.length || on.issues.length) process.stdout.write(`${level.id} seed ${seed} not proved:\n${[...bad, ...off.issues, ...on.issues].slice(0, 5).join('\n')}\n`);
      cached[key] = bad.length || off.issues.length || on.issues.length ? null : { ...proof, misses: { off: off.count, on: on.count } };
      if (CACHE) writeFileSync(CACHE, JSON.stringify(cached));
    }
    const proved = cached[key];
    if (proved) seeds.push(proved);
  }
  const targets = starTargets(seeds.map(seedBest)), issues = seeds.flatMap(p => seedIssues(level, p, targets));
  if (issues.length) throw new Error(issues.join('\n'));
  return { level: { seeds: seeds.map(p => p.seed), targets }, seeds };
}

function write(levels: Record<string, ProvedLevel>, seeds: Record<string, readonly ProvedSeed[]>) {
  const ids = world2Levels.map(l => l.id).filter(id => levels[id]);
  const body = (o: Record<string, unknown>) => `{\n${ids.map(id => `  ${JSON.stringify(id)}: ${JSON.stringify(o[id])},`).join('\n')}\n}`;
  const text = `/** Generated by \`LITTLE_ISLAND_WRITE_ORDER_PROOFS=1 npx vitest run tests/order-w2-proofs.test.ts\`. Do not edit by hand. */
import type { ProvedLevel, ProvedSeed } from './proved';
/** Each World 2 level's served seeds and its two star targets, in points. */
export const provedWorld2: Readonly<Record<string, ProvedLevel>> = ${body(levels)};
let records: Readonly<Record<string, readonly ProvedSeed[]>> | undefined;
/** Every bot score and miss proof behind them: built on the first call and kept, so nothing reads it until a proof asks. */
export const provedWorld2Seeds = (): Readonly<Record<string, readonly ProvedSeed[]>> => (records ??= ${body(seeds)});
`;
  writeFileSync(join(__dirname, '../src/arcade/games/tall-order/order/proved2.ts'), text);
}

describe.runIf(WRITE)('writing the World 2 proofs', () => {
  it('proves every chosen level from scratch and writes order/proved2.ts', () => {
    const levels: Record<string, ProvedLevel> = { ...provedWorld2 }, seeds: Record<string, readonly ProvedSeed[]> = { ...provedWorld2Seeds() };
    for (const level of world2Levels.filter(chosen)) {
      const t = performance.now(), proved = proveLevel(level);
      if (!proved) { process.stdout.write(`${level.id}: out of time, kept for the next run\n`); break; }
      levels[level.id] = proved.level;
      seeds[level.id] = proved.seeds;
      process.stdout.write(`${level.id}: seeds ${proved.level.seeds.join(', ')}; targets ${proved.level.targets.join(' and ')}; ${((performance.now() - t) / 1000).toFixed(0)} s\n`);
      write(levels, seeds);
    }
  }, LONG);
});

describe.skipIf(WRITE)('the stored World 2 proofs', () => {
  it('every World 2 level serves eight proved seeds, each with its bot runs and its miss rounds, Helper off and on', () => {
    for (const level of world2Levels) {
      const records = provedWorld2Seeds()[level.id];
      expect(level.seeds, level.id).toHaveLength(ISSUE.seeds);
      expect(new Set(level.seeds).size, level.id).toBe(ISSUE.seeds);
      expect(records.map(r => r.seed), level.id).toEqual(level.seeds);
      for (const r of records) {
        expect(r.shaky, level.id).toHaveLength(ISSUE.patterns);
        expect(r.shakyOn, level.id).toHaveLength(ISSUE.patterns);
        expect(r.switched, level.id).toHaveLength(6);
        // Every needed fruit of the all-caught round, singly, two in a row and as the start of a chain.
        expect(r.misses.off % 3, level.id).toBe(0);
        expect(r.misses.on % 3, level.id).toBe(0);
        expect(r.misses.off / 3, level.id).toBeGreaterThan(40);
        // With Helper on every slot drops a needed fruit, so there are more fruit to miss.
        expect(r.misses.on, level.id).toBeGreaterThan(r.misses.off);
      }
    }
  });

  it('each level has one pair of targets: ⌊0.5⌋ and ⌊0.7⌋ of the lowest of the bot\'s best scores, and they never get easier', () => {
    for (const level of world2Levels) {
      const lowest = Math.min(...provedWorld2Seeds()[level.id].map(r => Math.min(r.off, r.on)));
      expect(level.targets, level.id).toEqual([Math.floor((5 * lowest) / 10), Math.floor((7 * lowest) / 10)]);
      expect(level.goals, level.id).toEqual(['Finish the round', `Reach ${level.targets[0]} points`, `Reach ${level.targets[1]} points`]);
    }
    for (let i = 1; i < world2Levels.length; i++) expect(world2Levels[i].targets[1]).toBeGreaterThanOrEqual(world2Levels[i - 1].targets[1]);
  });

  it('every stored seed reaches the 3rd star steady and with Helper switched, the 2nd always with a shaky hand, and the 3rd on at least eight of ten', () => {
    expect(world2Levels.flatMap(level => provedWorld2Seeds()[level.id].flatMap(p => seedIssues(level, p, level.targets)))).toEqual([]);
  });
});

const SAMPLE = [world2Levels[0], world2Levels[7]];
const MISS_SAMPLE = [world2Levels[0], world2Levels[3], world2Levels[7]];
/** In CI, miss rounds starting at the first fruit, an order's last, the middle and the round's last fruit. */
const missPick = (level: LookLevel) => (at: number, count: number) => at === 0 || at === level.orderLength - 1 || at === level.orderLength || at === Math.floor(count / 2) || at === count - 1;

describe.skipIf(WRITE)('re-proving World 2', () => {
  it.runIf(!SLOW)('the bot gives exactly the stored scores on W2-1 and W2-8\'s first seeds, catching no unneeded fruit', () => {
    for (const level of SAMPLE) {
      const stored = provedWorld2Seeds()[level.id][0], { proof, runs } = proveSeed(level, stored.seed, 2);
      expect({ off: proof.off, on: proof.on, switched: proof.switched }, level.id).toEqual({ off: stored.off, on: stored.on, switched: stored.switched });
      expect(proof.shaky, level.id).toEqual(stored.shaky.slice(0, 2));
      expect(proof.shakyOn, level.id).toEqual(stored.shakyOn.slice(0, 2));
      const issues = runs.flatMap(({ name, run }) => botIssues(`${level.id}: ${name}`, run, level.targets, name.startsWith('shaky') ? 2 : 3, name.includes('Helper on') || name.includes('at the')));
      expect(issues).toEqual([]);
      // The bot stepped away from every unneeded fruit, Helper off: each one missed the tower and none cost points.
      const steady = runs.find(r => r.name === 'steady, Helper off')!.run;
      expect(steady.unneeded).toBe(0);
      expect(steady.missed).toBeGreaterThan(0);
    }
  }, 300_000);

  it.runIf(!SLOW)('miss rounds on W2-1, W2-4 and W2-8 reach their end, as forced, and no needed fruit costs points, Helper off and on', () => {
    const issues: string[] = [];
    let rounds = 0;
    for (const level of MISS_SAMPLE) for (const helper of [false, true]) {
      const r = proveMisses(level, level.seeds[0], helper, undefined, missPick(level)), stored = provedWorld2Seeds()[level.id][0];
      issues.push(...r.issues);
      rounds += r.count;
      expect(r.all, `${level.id} Helper ${helper ? 'on' : 'off'}`).toBe(stored.misses[helper ? 'on' : 'off']);
      expect(r.bounced).toBe(0);
    }
    expect(issues).toEqual([]);
    expect(rounds).toBeGreaterThanOrEqual(3 * 2 * 3 * 4);
  }, 300_000);

  it.runIf(SLOW)('every stored seed gives exactly its stored data, and every rule holds', () => {
    for (const level of world2Levels.filter(chosen)) for (const stored of provedWorld2Seeds()[level.id]) {
      const { proof, runs } = proveSeed(level, stored.seed, ISSUE.patterns);
      const off = proveMisses(level, stored.seed, false), on = proveMisses(level, stored.seed, true);
      expect({ ...proof, misses: { off: off.count, on: on.count } }, `${level.id} seed ${stored.seed}`).toEqual(stored);
      const issues = [...off.issues, ...on.issues, ...runs.flatMap(({ name, run }) => botIssues(`${level.id} seed ${stored.seed}: ${name}`, run, level.targets, name.startsWith('shaky') ? 2 : 3, name.includes('Helper on') || name.includes('at the')))];
      expect(issues).toEqual([]);
    }
  }, LONG);
});
