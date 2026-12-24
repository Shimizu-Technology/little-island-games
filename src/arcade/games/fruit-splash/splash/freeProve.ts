/**
 * Free Play's bot proofs (spec-fruit-splash: "Free Play", "Fairness"; design note §4, "Free Play", "The bot"). The
 * planning bot (bot.ts) plays each stretch after each stretch that can come before it, on the real engine, Helper off
 * and on. In every such run it slices no puffer fish, and it slices at least seven tenths of the stretch's fruit, the
 * 3rd star's share, so a bot that never swipes fails. A step-0 stretch starts Free Play and is played alone.
 *
 * A run starts the engine's own Free Play at the earlier stretch's start, with the stretches it plays set in place of
 * its seeded picks (bot.ts, `stretches`), and Finish goes in once the later stretch's last object is down. The stretch
 * after it, if it starts tossing first, is a fixed one of its step (`fillerSeed`): its first toss never carries a
 * puffer fish, and the checks count only the later stretch's fruit.
 */
import { flown, type SplashObject } from './arc';
import { bandHolds, playFrom, SAMPLE_TICKS, type Run, type Stroke } from './bot';
import { createSplash, splashResult, type SplashState } from './engine';
import { FREE_STEPS, librarySeeds, planStretch, stepOf, stepsBefore, stretchCandidate, stretchOf, stretchTicks } from './stretches';
import { STRETCH_TICKS } from './tuning';

/** The bot slices at least this share of a stretch's fruit: seven tenths, the 3rd star's share. */
export const FREE_SLICED_TENTHS = 7;

/** One stretch after the one before it: steps and seeds (`before` null for a step-0 stretch, which starts Free Play). */
export type FreePair = { readonly step: number; readonly seed: number; readonly before: { readonly step: number; readonly seed: number } | null };
/** What one bot run of a pair shows. */
export type FreeCheck = { fruit: number; sliced: number; puffers: number; band: boolean; helped: boolean; score: number };

/** The first candidate that plans for `step`: the stretch after a proved pair when it starts before Finish. */
const fillers = new Map<number, number>();
export function fillerSeed(step: number): number {
  const known = fillers.get(step);
  if (known !== undefined) return known;
  for (let k = 1; k < 64; k++) {
    try {
      planStretch(step, stretchCandidate(step, k));
      fillers.set(step, stretchCandidate(step, k));
      return stretchCandidate(step, k);
    } catch { /* the next candidate */ }
  }
  throw new Error(`Free Play step ${step}: no filler stretch plans`);
}

/** Where a pair is played: the stretch index the earlier one takes in Free Play. */
const firstStretch = (p: FreePair) => (p.before ? p.before.step : 0);

/** The run's start: Free Play at the earlier stretch's start, its stretches set, and the tick Finish goes in. */
export function pairStart(p: FreePair, helper: boolean): { start: SplashState; stretches: number[]; until: number; from: number } {
  const first = firstStretch(p), later = p.before ? first + 1 : first;
  const s0 = createSplash('endless', 1, helper);
  const at = first * STRETCH_TICKS;
  const start: SplashState = { ...s0, tick: at, free: { stretch: first, seed: -1, before: -1, next: 0 }, nextToss: at + stretchTicks(stepOf(first))[0] };
  const st = stretchOf(p.step, p.seed);
  // The later stretch's last object down, in either variant.
  const down = Math.max(...st.tosses.flatMap(t => t.objects.flatMap(o => [false, true].map(h => flown(o, h, 0).land))));
  const until = Math.ceil((later * STRETCH_TICKS + down + 1) / SAMPLE_TICKS) * SAMPLE_TICKS;
  const stretches = [...(p.before ? [p.before.seed] : []), p.seed, fillerSeed(stepOf(later + 1))];
  return { start, stretches, until, from: later * STRETCH_TICKS };
}

/** The checks one run gives: the later stretch's fruit and how many were sliced, puffer fish sliced, the band, helped. */
function checkOf(run: Run, seen: ReadonlyMap<number, SplashObject>, sliced: ReadonlySet<number>, from: number): FreeCheck {
  const later = [...seen.values()].filter(o => o.launch >= from && o.launch < from + STRETCH_TICKS);
  const fruit = later.filter(o => o.kind === 'fruit');
  const puffers = [...sliced].filter(id => seen.get(id)?.kind === 'puffer').length;
  return { fruit: fruit.length, sliced: fruit.filter(o => sliced.has(o.id)).length, puffers, band: bandHolds([...seen.values()]), helped: !!splashResult(run.state)?.helped, score: run.state.score };
}

/** Plays one pair with the bot, Helper on or off, or switched to `switchAt.on` on `switchAt.tick`. */
export function proveFreePair(p: FreePair, helper: boolean, switchAt?: { tick: number; on: boolean }): { check: FreeCheck; strokes: Stroke[]; run: Run } {
  const { start, stretches, until, from } = pairStart(p, helper);
  const seen = new Map<number, SplashObject>(), sliced = new Set<number>();
  const run = playFrom(start, {
    until, stretches, switchAt,
    watch: s => {
      for (const o of s.objects) if (!seen.has(o.id)) seen.set(o.id, o);
      for (const e of s.events) if (e.kind === 'split' || e.kind === 'puff') sliced.add(e.id);
    },
  });
  // The last tick's cuts, after the last watch.
  for (const e of run.state.events) if (e.kind === 'split' || e.kind === 'puff') sliced.add(e.id);
  return { check: checkOf(run, seen, sliced, from), strokes: run.strokes.map(r => r.stroke), run };
}

/**
 * The most points a pair's run can score: 2 points (the fruit and its share of a big splash) for every fruit the run
 * tosses before Finish. That is every fruit of the earlier and the later stretch, and of the stretch after them only
 * the fruit that leave before Finish goes in, so the bound holds no fruit that never flies.
 */
export function pairMost(p: FreePair): number {
  const fruitOf = (step: number, seed: number) => stretchOf(step, seed).tosses.flatMap(t => t.objects).filter(o => o.kind === 'fruit');
  const later = p.before ? firstStretch(p) + 1 : firstStretch(p), { until } = pairStart(p, false);
  const after = stepOf(later + 1), at = (later + 1) * STRETCH_TICKS;
  const filler = fruitOf(after, fillerSeed(after)).filter(o => at + o.launch < until).length;
  return 2 * ((p.before ? fruitOf(p.before.step, p.before.seed).length : 0) + fruitOf(p.step, p.seed).length + filler);
}

/** Why a run does not prove its stretch; empty when it does. `most` bounds its score (pairMost). */
export function freeCheckProblems(name: string, c: FreeCheck, helped: boolean, most = Infinity): string[] {
  const out: string[] = [];
  if (c.puffers !== 0) out.push(`${name}: sliced ${c.puffers} puffer fish`);
  if (!Number.isInteger(c.fruit) || c.fruit <= 0) out.push(`${name}: ${c.fruit} fruit in the stretch`);
  if (!Number.isInteger(c.sliced) || c.sliced < 0 || c.sliced > c.fruit) out.push(`${name}: sliced ${c.sliced} of ${c.fruit} fruit`);
  else if (10 * c.sliced < FREE_SLICED_TENTHS * c.fruit) out.push(`${name}: sliced ${c.sliced} of ${c.fruit} fruit, under seven tenths`);
  if (!c.band) out.push(`${name}: an object leaves the band`);
  if (c.helped !== helped) out.push(`${name}: the round ${helped ? 'does not count' : 'counts'} as helped`);
  if (!Number.isInteger(c.score) || c.score < 0) out.push(`${name}: ${c.score} points, not a whole number from 0`);
  else if (c.score > most) out.push(`${name}: ${c.score} points, over the most, ${most}`);
  return out;
}

/** Every pair the libraries `seeds` can make: each stretch after each one that can come before it. */
export function freePairs(seeds: (step: number) => readonly number[] = librarySeeds): FreePair[] {
  const out: FreePair[] = [];
  for (let step = 0; step <= FREE_STEPS; step++) {
    for (const seed of seeds(step)) {
      if (!step) out.push({ step, seed, before: null });
      for (const b of stepsBefore(step)) for (const before of seeds(b)) out.push({ step, seed, before: { step: b, seed: before } });
    }
  }
  return out;
}
export const pairName = (p: FreePair) => `step ${p.step} (${p.seed})${p.before ? ` after step ${p.before.step} (${p.before.seed})` : ''}`;
