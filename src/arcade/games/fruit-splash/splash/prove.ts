/**
 * World 1's proofs and star targets (spec-fruit-splash: "Points and stars", "Fairness"; design note §4, "Level
 * seeds", "Targets", "Storage and CI"). Each served seed must pass all of these, with the planning bot (bot.ts) on the
 * real engine:
 *
 * - the toss checks (checks.ts) find nothing;
 * - clean, Helper off and on, it reaches the 3rd-star target without slicing a puffer fish;
 * - with a shaky hand (Helper off and on, ten fixed patterns each), every pattern reaches the 2nd-star target and at
 *   least eight of each ten reach the 3rd;
 * - with Helper switched at the start, the middle and the end, both ways, it reaches the 3rd-star target, every
 *   fruit stays inside the band over the mixed variants, and the round counts as helped.
 *
 * A level's targets come from the lowest of its seeds' best scores (the bot's clean Helper-off score):
 * ⌊0.5 × lowest⌋ points for the 2nd star and ⌊0.7 × lowest⌋ for the 3rd. Rounding down never raises a target above its
 * share. The pause proof is tests/splash-pause.test.ts.
 *
 * splash p2.01: from World 2 on, a round's plan is also held to its recipe (`recipeProblems`): every toss one or two
 * objects, exactly the recipe's pairs and puffer fish, and with Helper off at least 3 puffer fish in every round.
 */
import type { SplashObject } from './arc';
import { bandHolds, playRound, SAMPLE_TICKS, SHAKY_PATTERNS, type Run } from './bot';
import { roundPufferProblems, tossProblems, type TossList } from './checks';
import { splashResult } from './engine';
import { roundTosses, type SplashLevel } from './levels';
import { roundPlan } from './tosses';
import { FIRST_TOSS_TICKS, ROUND_TICKS } from './tuning';

/** The 2nd- and 3rd-star shares of the lowest best score; `targetsFrom` works them in whole numbers. */
export const SECOND_SHARE = 0.5;
export const THIRD_SHARE = 0.7;
/** Of the ten shaky patterns, at least this many reach the 3rd star. */
export const SHAKY_THIRD = 8;

/** A level's two targets from its seeds' best scores. */
export function targetsFrom(bests: readonly number[]): readonly [number, number] {
  const lowest = Math.min(...bests);
  // In whole numbers: 0.7 × 90 is 62.99999999999999 in floating point.
  return [Math.floor(lowest / 2), Math.floor((7 * lowest) / 10)];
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
  /** Helper on, patterns 0 to 9. */
  shakyOn: RunCheck[];
  /** In `switches` order. */
  switched: RunCheck[];
};
/** Every bot run of one seed, with its two clean runs. */
export type SeedProof = ProofChecks & { seed: number; off: RunCheck & { run: Run }; on: RunCheck & { run: Run } };

/** From World 2 on, every round with Helper off has at least 3 puffer fish (spec, W2's row of the worlds table). */
export const PUFFER_FLOOR = 3;

const isPuffer = (o: { readonly kind: string }) => o.kind === 'puffer';

/**
 * Why a round's plan is not its level's recipe; empty when it is: its tosses one or two objects each (World 1 and 2's
 * "1–2"), exactly the recipe's two-fruit tosses and puffer fish (one beside one fruit), and from World 2 on at least
 * 3 puffer fish.
 */
export function recipeProblems(level: Pick<SplashLevel, 'world' | 'recipe'>, plan: TossList): string[] {
  const out: string[] = [], r = level.recipe;
  if (plan.length !== roundTosses(r.tossTicks)) out.push(`${plan.length} tosses, not ${roundTosses(r.tossTicks)}`);
  plan.forEach((t, i) => { if (t.objects.length < 1 || t.objects.length > 2) out.push(`toss ${i} has ${t.objects.length} objects, not 1 or 2`); });
  const puffers = plan.filter(t => t.objects.some(isPuffer)).length, pairs = plan.filter(t => t.objects.length === 2 && !t.objects.some(isPuffer)).length;
  if (pairs !== r.pairs) out.push(`${pairs} tosses of two fruit, not ${r.pairs}`);
  if (puffers !== (r.puffers ?? 0)) out.push(`${puffers} puffer fish, not ${r.puffers ?? 0}`);
  if (level.world !== 'w1' && puffers < PUFFER_FLOOR) out.push(`${puffers} puffer fish in the round, under ${PUFFER_FLOOR}`);
  return out;
}

export function proveSeed(level: SplashLevel, seed: number): SeedProof {
  let tosses: string[];
  try {
    const plan = roundPlan(level, seed);
    tosses = [...tossProblems(plan), ...roundPufferProblems(plan), ...recipeProblems(level, plan)];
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
    shakyOn: Array.from({ length: SHAKY_PATTERNS }, (_, p) => proveRun(level, seed, true, { shaky: p }).check),
    switched: switches(level).map(w => proveRun(level, seed, w.from, { switchAt: { tick: w.tick, on: !w.from } }).check),
  };
}

/** The best score a seed gives: the bot's clean Helper-off score. */
export const bestOf = (p: Pick<ProofChecks, 'off'>) => p.off.score;

/** The most points a level's round can give: every fruit in a big splash pays itself twice. */
export const mostPoints = (level: Pick<SplashLevel, 'recipe'>) => 2 * (roundTosses(level.recipe.tossTicks) + level.recipe.pairs);

/**
 * Why a seed does not prove against a level's targets; empty when it does. Every run's check is also held to what a
 * real run gives: whole points from 0 to the level's most (when given), the band kept, and the helped flag its Helper
 * says (off for Helper-off runs, on for Helper-on and switched ones).
 */
export function seedProblems(p: ProofChecks, [second, third]: readonly [number, number], most = Infinity): string[] {
  const out = p.tosses.map(t => `tosses: ${t}`);
  const run = (name: string, r: RunCheck, helped: boolean) => {
    if (!Number.isInteger(r.score) || r.score < 0 || r.score > most) out.push(`${name}: ${r.score} points is not a score this level gives`);
    if (r.puffers) out.push(`${name}: sliced ${r.puffers} puffer fish`);
    if (!r.band) out.push(`${name}: a fruit leaves the band`);
    if (r.helped !== helped) out.push(`${name}: the round ${helped ? 'does not count' : 'counts'} as helped`);
  };
  for (const [name, r, helped] of [['clean, Helper off', p.off, false], ['clean, Helper on', p.on, true]] as const) {
    run(name, r, helped);
    if (r.score < third) out.push(`${name}: ${r.score} points, under the 3rd-star target ${third}`);
  }
  for (const [name, runs, helped] of [['shaky, Helper off', p.shaky, false], ['shaky, Helper on', p.shakyOn, true]] as const) {
    if (runs.length !== SHAKY_PATTERNS) out.push(`${name}: ${runs.length} patterns, not ${SHAKY_PATTERNS}`);
    runs.forEach((r, i) => {
      run(`${name} pattern ${i}`, r, helped);
      if (r.score < second) out.push(`${name} pattern ${i}: ${r.score} points, under the 2nd-star target ${second}`);
    });
    const thirds = runs.filter(r => r.score >= third).length;
    if (thirds < SHAKY_THIRD) out.push(`${name}: ${thirds} of ${runs.length} patterns reach the 3rd-star target, under ${SHAKY_THIRD}`);
  }
  if (p.switched.length !== 6) out.push(`Helper switched: ${p.switched.length} runs, not 6`);
  p.switched.forEach((r, i) => {
    const name = `Helper switched (run ${i})`;
    run(name, r, true);
    if (r.score < third) out.push(`${name}: ${r.score} points, under the 3rd-star target ${third}`);
  });
  return out;
}

/** Why a level's targets are not the ones its seeds' best scores give; empty when they are. */
export function targetProblems(targets: readonly [number, number], bests: readonly number[]): string[] {
  const lowest = Math.min(...bests), want = targetsFrom(bests), out: string[] = [];
  if (targets[0] !== want[0] || targets[1] !== want[1]) out.push(`targets ${targets.join(', ')} are not ⌊0.5⌋ and ⌊0.7⌋ of the lowest best ${lowest} (${want.join(', ')})`);
  if (2 * targets[0] > lowest || 10 * targets[1] > 7 * lowest) out.push(`a target is above its share of the lowest best ${lowest}`);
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
  return { tosses: [...p.tosses], off: only(p.off), on: only(p.on), shaky: p.shaky.map(only), shakyOn: p.shakyOn.map(only), switched: p.switched.map(only) };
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
    if (proofs.length === count) {
      // Dropping one seed leaves the set short, so the next candidate refills it and everything is checked again.
      const targets = targetsFrom(proofs.map(bestOf));
      const bad = proofs.findIndex(q => seedProblems(q, targets, mostPoints(level)).length);
      if (bad >= 0) {
        refused.push({ seed: proofs[bad].seed, problems: seedProblems(proofs[bad], targets, mostPoints(level)) });
        proofs.splice(bad, 1);
      }
    }
  }
  if (proofs.length < count) throw new Error(`${level.id}: only ${proofs.length} of ${count} seeds prove`);
  return { proofs, targets: targetsFrom(proofs.map(bestOf)), refused };
}
