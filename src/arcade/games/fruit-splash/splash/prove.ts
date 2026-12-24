/**
 * World 1's proofs and star targets (spec-fruit-splash: "Points and stars", "Fairness"; design note §4, "Level
 * seeds", "Targets", "Storage and CI"). Each served seed must pass all of these, with the planning bot (bot.ts) on the
 * real engine:
 *
 * - the toss checks (checks.ts) find nothing;
 * - clean, Helper off and on, it reaches the 3rd-star target without slicing a puffer fish;
 * - with a shaky hand (Helper off, ten fixed patterns), every pattern reaches the 2nd-star target and at least eight
 *   reach the 3rd;
 * - with Helper switched at the start, the middle and the end, both ways, it reaches the 3rd-star target, every
 *   fruit stays inside the band over the mixed variants, and the round counts as helped.
 *
 * A level's targets come from the lowest of its seeds' best scores (the bot's clean Helper-off score):
 * ⌊0.5 × lowest⌋ points for the 2nd star and ⌊0.7 × lowest⌋ for the 3rd. Rounding down never raises a target above its
 * share. The pause proof is tests/splash-pause.test.ts.
 */
import type { SplashObject } from './arc';
import { bandHolds, playRound, SAMPLE_TICKS, SHAKY_PATTERNS, type Run } from './bot';
import { roundPufferProblems, tossProblems } from './checks';
import { splashResult } from './engine';
import { roundTosses, type SplashLevel } from './levels';
import { roundPlan } from './tosses';
import { FIRST_TOSS_TICKS, ROUND_TICKS } from './tuning';

/** The 2nd- and 3rd-star shares of the lowest best score. */
export const SECOND_SHARE = 0.5;
export const THIRD_SHARE = 0.7;
/** Of the ten shaky patterns, at least this many reach the 3rd star. */
export const SHAKY_THIRD = 8;

/** A level's two targets from its seeds' best scores. */
export function targetsFrom(bests: readonly number[]): readonly [number, number] {
  const lowest = Math.min(...bests);
  return [Math.floor(SECOND_SHARE * lowest), Math.floor(THIRD_SHARE * lowest)];
}

/** Where Helper is switched: just after the first toss leaves, at 30 s, and just before the last toss leaves. */
export function switchTicks(level: SplashLevel): { start: number; middle: number; end: number } {
  const last = FIRST_TOSS_TICKS + (roundTosses(level.recipe.tossTicks) - 1) * level.recipe.tossTicks;
  const grid = (t: number) => Math.floor(t / SAMPLE_TICKS) * SAMPLE_TICKS;
  return { start: grid(FIRST_TOSS_TICKS) + SAMPLE_TICKS, middle: grid(ROUND_TICKS / 2), end: grid(last - 1) };
}
export const SWITCH_MOMENTS = ['start', 'middle', 'end'] as const;
/** The six switched runs, in a fixed order: each moment, off to on and then on to off. */
export const switches = (level: SplashLevel) => SWITCH_MOMENTS.flatMap(m => [false, true].map(from => ({ moment: m, from, tick: switchTicks(level)[m] })));

/** What one bot run shows: its score, whether every object kept the band, puffer fish sliced, and the helped flag. */
export type RunCheck = { score: number; band: boolean; puffers: number; helped: boolean };
export function checkRun(run: Run, objects: readonly SplashObject[]): RunCheck {
  const kinds = new Map(objects.map(o => [o.id, o.kind as string]));
  const puffers = run.state.events.filter(e => e.kind === 'split' && kinds.get(e.id) === 'puffer').length;
  return { score: run.state.score, band: bandHolds(objects), puffers, helped: !!splashResult(run.state)?.helped };
}

/** A run of the bot that keeps every object it saw, for the band and puffer checks. */
export function proveRun(level: SplashLevel, seed: number, helper: boolean, opts: Parameters<typeof playRound>[3] = {}) {
  const seen = new Map<number, SplashObject>();
  const run = playRound(level, seed, helper, { ...opts, watch: s => { for (const o of s.objects) if (!seen.has(o.id)) seen.set(o.id, o); opts.watch?.(s); } });
  return { run, check: checkRun(run, [...seen.values()]) };
}

/** What every bot run of one seed shows: the shape stored in tests/fixtures/splash-proofs.json. */
export type ProofChecks = {
  /** The toss checks' problems. */
  tosses: string[];
  off: RunCheck;
  on: RunCheck;
  /** Helper off, patterns 0 to 9. */
  shaky: RunCheck[];
  /** In `switches` order. */
  switched: RunCheck[];
};
/** Every bot run of one seed, with its two clean runs. */
export type SeedProof = ProofChecks & { seed: number; off: RunCheck & { run: Run }; on: RunCheck & { run: Run } };

export function proveSeed(level: SplashLevel, seed: number): SeedProof {
  let tosses: string[];
  try {
    const plan = roundPlan(level, seed);
    tosses = [...tossProblems(plan), ...roundPufferProblems(plan)];
  } catch (e) {
    tosses = [String((e as Error).message)];
  }
  const clean = (helper: boolean) => { const { run, check } = proveRun(level, seed, helper); return { ...check, run }; };
  return {
    seed,
    tosses,
    off: clean(false),
    on: clean(true),
    shaky: Array.from({ length: SHAKY_PATTERNS }, (_, p) => proveRun(level, seed, false, { shaky: p }).check),
    switched: switches(level).map(w => proveRun(level, seed, w.from, { switchAt: { tick: w.tick, on: !w.from } }).check),
  };
}

/** The best score a seed gives: the bot's clean Helper-off score. */
export const bestOf = (p: Pick<ProofChecks, 'off'>) => p.off.score;

/** Why a seed does not prove against a level's targets; empty when it does. */
export function seedProblems(p: ProofChecks, [second, third]: readonly [number, number]): string[] {
  const out = p.tosses.map(t => `tosses: ${t}`);
  for (const [name, r] of [['clean, Helper off', p.off], ['clean, Helper on', p.on]] as const) {
    if (r.score < third) out.push(`${name}: ${r.score} points, under the 3rd-star target ${third}`);
    if (r.puffers) out.push(`${name}: sliced ${r.puffers} puffer fish`);
    if (!r.band) out.push(`${name}: a fruit leaves the band`);
  }
  p.shaky.forEach((r, i) => {
    if (r.score < second) out.push(`shaky pattern ${i}: ${r.score} points, under the 2nd-star target ${second}`);
    if (r.puffers) out.push(`shaky pattern ${i}: sliced ${r.puffers} puffer fish`);
  });
  const thirds = p.shaky.filter(r => r.score >= third).length;
  if (thirds < SHAKY_THIRD) out.push(`shaky: ${thirds} of ${p.shaky.length} patterns reach the 3rd-star target, under ${SHAKY_THIRD}`);
  p.switched.forEach((r, i) => {
    const name = `Helper switched (run ${i})`;
    if (r.score < third) out.push(`${name}: ${r.score} points, under the 3rd-star target ${third}`);
    if (!r.band) out.push(`${name}: a fruit leaves the band`);
    if (!r.helped) out.push(`${name}: the round does not count as helped`);
    if (r.puffers) out.push(`${name}: sliced ${r.puffers} puffer fish`);
  });
  return out;
}

/** Why a level's targets are not the ones its seeds' best scores give; empty when they are. */
export function targetProblems(targets: readonly [number, number], bests: readonly number[]): string[] {
  const lowest = Math.min(...bests), want = targetsFrom(bests), out: string[] = [];
  if (targets[0] !== want[0] || targets[1] !== want[1]) out.push(`targets ${targets.join(', ')} are not ⌊0.5⌋ and ⌊0.7⌋ of the lowest best ${lowest} (${want.join(', ')})`);
  if (targets[0] > SECOND_SHARE * lowest || targets[1] > THIRD_SHARE * lowest) out.push(`a target is above its share of the lowest best ${lowest}`);
  if (!(targets[0] > 0 && targets[0] < targets[1])) out.push(`targets ${targets.join(', ')} are not two rising positive points`);
  return out;
}

/** Why a level card does not show its two targets in points; empty when it does. */
export function cardProblems(level: Pick<SplashLevel, 'goals' | 'targets'>): string[] {
  const [second, third] = level.targets, out: string[] = [];
  if (level.goals[1] !== `Reach ${second} points`) out.push(`the 2nd-star line "${level.goals[1]}" does not show ${second} points`);
  if (level.goals[2] !== `Reach ${third} points`) out.push(`the 3rd-star line "${level.goals[2]}" does not show ${third} points`);
  return out;
}

/** A proof's checks alone, as stored. */
export const checksOf = (p: ProofChecks): ProofChecks => {
  const only = ({ score, band, puffers, helped }: RunCheck): RunCheck => ({ score, band, puffers, helped });
  return { tosses: [...p.tosses], off: only(p.off), on: only(p.on), shaky: p.shaky.map(only), switched: p.switched.map(only) };
};

/**
 * A level's served seeds: the first `count` of `candidates` that pass every toss check and prove against the targets
 * their own best scores give. A seed that fails is dropped and the next tried; whenever the set is full, the targets are
 * set again and every seed is checked against them again.
 */
export function proveLevel(level: SplashLevel, candidates: Iterable<number>, count: number): { proofs: SeedProof[]; targets: readonly [number, number]; refused: { seed: number; problems: string[] }[] } {
  const proofs: SeedProof[] = [], refused: { seed: number; problems: string[] }[] = [];
  for (const seed of candidates) {
    if (proofs.length === count) break;
    const p = proveSeed(level, seed);
    if (p.tosses.length) { refused.push({ seed, problems: p.tosses }); continue; }
    proofs.push(p);
    for (let changed = true; changed && proofs.length === count;) {
      changed = false;
      const targets = targetsFrom(proofs.map(bestOf));
      const bad = proofs.findIndex(q => seedProblems(q, targets).length);
      if (bad >= 0) {
        refused.push({ seed: proofs[bad].seed, problems: seedProblems(proofs[bad], targets) });
        proofs.splice(bad, 1);
        changed = true;
      }
    }
  }
  if (proofs.length < count) throw new Error(`${level.id}: only ${proofs.length} of ${count} seeds prove`);
  return { proofs, targets: targetsFrom(proofs.map(bestOf)), refused };
}
