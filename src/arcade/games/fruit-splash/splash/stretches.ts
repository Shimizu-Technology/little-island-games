/**
 * Free Play's proved stretches (spec-fruit-splash: "Free Play", "The sleepy puffer fish"; design note §4, "Free
 * Play"). Free Play has no clock. It is built only from 20 s stretches, each planned from a seed like a level seed and
 * proved before it is served:
 *
 * - **The ramp.** Steps 0 to 6. Step k paces at W1-1 + (k/6) × (W4-8 − W1-1), both in the time between tosses (2.6 s
 *   down to 1.8 s, 0.1333 s a step) and in objects per toss (1 up to 1.7). The step is min(6, ⌊play time / 20 s⌋), so
 *   Free Play reaches W4-8's pace at 120 s and stays there.
 * - **The schedule.** Tosses leave on one fixed schedule, whatever is drawn: the first at 1.5 s, then each toss's step
 *   sets the time to the next, so a join from step k − 1 to step k keeps step k − 1's pace. Step 6 repeats: its
 *   eleven tosses leave 1.8 s apart from 0.5 s into each stretch, and 2.0 s pass across a join from one step-6 stretch
 *   to the next.
 * - **Libraries.** Each step serves six stretches (the build lead's call). Free Play draws the next stretch from its
 *   step's library with a seeded pick. A stretch at step k follows one at step k − 1, and one at step 6 can also
 *   follow step 6.
 * - **Puffer fish.** None at step 0, and exactly one in every stretch from step 1 on (the construction rule), never in
 *   a stretch's first or last toss, 5 to 15 s in, beside one fruit at least 0.08 H clear of every cut circle in the
 *   air. So puffer fish come from 20 s, at least one in every 30 s (Helper off), and no more than one in ten objects in
 *   any minute. Helper's toss brings none (arc.ts).
 * - **No coconuts, wind or starfruit.** Free Play's objects are fruit and puffer fish only.
 *
 * `stretchProblems`, `joinProblems` and `runProblems` are the proofs. Each stretch, and every join between two that can
 * follow each other, passes the same `tossProblems` a level seed passes (checks.ts), laid end to end for a join with
 * every object still in the air across it, Helper off, on and switched (each toss is wholly one variant, so the
 * variant pairs cover any switch moment). Every run of three stretches that can follow each other keeps the share; the
 * fixed minutes from the start (0–60 s, 60–120 s, …) are such runs: steps (0, 1, 2), (3, 4, 5), then (6, 6, 6).
 */
import { nextRandom } from '../../../types';
import { flown, type PlannedObject } from './arc';
import { PUFFER_ROOM, PUFFER_SHARE, tossProblems, type TossList } from './checks';
import { provedFree } from './provedFree';
import { drawStretchToss } from './tosses';
import { BAND_HALF, CLUSTER_TICKS, CUT_MARGIN, FIRST_TOSS_TICKS, PUFFER_SIZE, STRETCH_TICKS, THREE_FRUIT_SIZE, TICKS_PER_SECOND } from './tuning';

/** Steps 0 to 6: the ramp's six steps after its start. */
export const FREE_STEPS = 6;
/** W1-1's pace and W4-8's, in seconds between tosses and objects per toss. */
export const RAMP_FROM = { gap: 2.6, perToss: 1 } as const;
export const RAMP_TO = { gap: 1.8, perToss: 1.7 } as const;
/** Stretches each step's library serves (the build lead's call: 6). */
export const STRETCHES_PER_STEP = 6;
/** Free Play's objects-a-minute cap: steps 5 and 6 pace up to W4-8's, about 57.6 a minute. */
export const FREE_PER_MINUTE = 60;
/** Puffer fish come from 20 s, at least one in every 30 s with Helper off. */
export const PUFFER_FROM_TICKS = 20 * TICKS_PER_SECOND;
export const PUFFER_GAP_TICKS = 30 * TICKS_PER_SECOND;
/** The planner puts each stretch's puffer fish between 5 and 15 s in, so no 30 s window from 20 s on lacks one. */
const PUFFER_WINDOW: readonly [number, number] = [5 * TICKS_PER_SECOND, 15 * TICKS_PER_SECOND];
/** Step 6 tosses from 0.5 s into each of its stretches. */
const STEADY_FIRST = 120;

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** A stretch's step from its place in Free Play: the 0th stretch is step 0, and from the 6th on every one is step 6. */
export const stepOf = (stretch: number) => Math.min(FREE_STEPS, stretch);
/** The step of the ramp at play time `tick`. */
export const stepAt = (tick: number) => stepOf(Math.floor(tick / STRETCH_TICKS));
/** Step k's time between tosses, in ticks: 624 at step 0 (2.6 s) down to 432 at step 6 (1.8 s). */
export const stepGapTicks = (step: number) => Math.round(lerp(RAMP_FROM.gap, RAMP_TO.gap, step / FREE_STEPS) * TICKS_PER_SECOND);
/** Step k's objects per toss: 1 at step 0 up to 1.7 at step 6. */
export const stepPerToss = (step: number) => lerp(RAMP_FROM.perToss, RAMP_TO.perToss, step / FREE_STEPS);

/** Each step's toss ticks within its stretch. */
const SCHEDULE: readonly (readonly number[])[] = (() => {
  const out: number[][] = Array.from({ length: FREE_STEPS + 1 }, () => []);
  for (let t = FIRST_TOSS_TICKS; t < FREE_STEPS * STRETCH_TICKS; t += stepGapTicks(stepAt(t))) out[stepAt(t)].push(t % STRETCH_TICKS);
  for (let t = STEADY_FIRST; t < STRETCH_TICKS; t += stepGapTicks(FREE_STEPS)) out[FREE_STEPS].push(t);
  return out;
})();
/** The ticks a step's tosses leave, from its stretch's start. */
export const stretchTicks = (step: number): readonly number[] => SCHEDULE[step];
/** Tosses before Free Play's toss `next` of stretch `stretch`: every earlier stretch's, then `next` of its own. */
export function freeTossed(stretch: number, next: number): number {
  let n = next + Math.max(0, stretch - FREE_STEPS) * SCHEDULE[FREE_STEPS].length;
  for (let k = 0; k < Math.min(stretch, FREE_STEPS); k++) n += SCHEDULE[k].length;
  return n;
}
/** Objects in each of a step's stretches, Helper off: its tosses × its objects per toss, rounded. */
export const stepObjects = (step: number) => Math.round(stepPerToss(step) * SCHEDULE[step].length);
/** Puffer fish in each of a step's stretches: none at step 0, one from step 1 on. */
export const stepPuffers = (step: number) => (step ? 1 : 0);
/** Two-fruit tosses in each of a step's stretches: the rest are one fruit, or one fruit and the puffer fish. */
export const stepPairs = (step: number) => stepObjects(step) - stepPuffers(step) - SCHEDULE[step].length;

/**
 * How each toss of a stretch was drawn: one fruit, two, or one fruit and the puffer fish, and the generator's value
 * the draw started from. Stored with the proved stretches, they rebuild a stretch exactly without planning it again.
 */
export type Draw = { readonly shape: 1 | 2 | 'puffer'; readonly rng: number };
/** A stretch: its step, the seed it was planned from, its tosses (ticks from the stretch's start) and their draws. */
export type Stretch = { readonly step: number; readonly seed: number; readonly tosses: TossList; readonly draws: readonly Draw[] };
type Planned = { tick: number; objects: PlannedObject[] };

const isPuffer = (o: { kind: string }) => o.kind === 'puffer';
/** The extra room between a puffer fish and its toss's fruit, past the 0.08 H, so the arcs' rounding never matters. */
const PUFFER_SPARE = 0.005;

/**
 * A toss of one fruit and a puffer fish: the fruit no more than 0.235 H across, the puffer fish leaving within 0.15 s
 * after it with the same sideways speed, so their places stay the same distance apart sideways, at least 0.08 H
 * between their cut circles. The puffer fish takes whichever side of the fruit has room, inside the band.
 */
function pufferToss(rng: number, firstId: number, tick: number): { rng: number; objects: PlannedObject[] | null } {
  const d = drawStretchToss(rng, firstId, tick, 1);
  rng = d.rng;
  const fruit = d.objects?.[0];
  if (!fruit || 2 * fruit.r > THREE_FRUIT_SIZE) return { rng, objects: null };
  let u: number, at: number, side: number, late: number;
  [rng, u] = nextRandom(rng);
  [rng, at] = nextRandom(rng);
  [rng, side] = nextRandom(rng);
  [rng, late] = nextRandom(rng);
  const r = PUFFER_SIZE / 2, offset = Math.round(late * CLUSTER_TICKS), launch = tick + offset;
  const air = (flown({ id: 0, kind: 'puffer', look: 0, launch, x0: 0, vx: fruit.vx, u, r }, false, 0).land - launch) / TICKS_PER_SECOND;
  const drift = fruit.vx * air, shift = (fruit.vx * offset) / TICKS_PER_SECOND;
  // Where the puffer fish may leave from, inside the band over its whole arc.
  const lo = -BAND_HALF + r - Math.min(0, drift), hi = BAND_HALF - r - Math.max(0, drift);
  const apart = fruit.r + r + 2 * CUT_MARGIN + PUFFER_ROOM + PUFFER_SPARE;
  // Its place across from the fruit's, the fruit's drift for its later launch allowed for.
  const left: [number, number] = [lo, fruit.x0 + shift - apart], right: [number, number] = [fruit.x0 + shift + apart, hi];
  const sides = [left, right].filter(([a, b]) => b >= a);
  if (!sides.length) return { rng, objects: null };
  const [a, b] = sides[side < 0.5 || sides.length === 1 ? 0 : 1];
  return { rng, objects: [fruit, { id: firstId + 1, kind: 'puffer', look: 0, launch, x0: lerp(a, b, at), vx: fruit.vx, u, r }] };
}

const drawOf = (shape: Draw['shape'], rng: number, firstId: number, tick: number) => (shape === 'puffer' ? pufferToss(rng, firstId, tick) : drawStretchToss(rng, firstId, tick, shape));

/** A stretch rebuilt from its stored draws, with no checks: the same tosses its planning gave. */
export function rebuildStretch(step: number, seed: number, draws: readonly Draw[]): Stretch {
  const ticks = SCHEDULE[step];
  if (draws.length !== ticks.length) throw new Error(`Free Play step ${step} seed ${seed}: ${draws.length} draws for ${ticks.length} tosses`);
  let id = 0;
  const tosses = draws.map((d, i) => {
    const objects = drawOf(d.shape, d.rng, id, ticks[i]).objects;
    if (!objects) throw new Error(`Free Play step ${step} seed ${seed}: toss ${i} does not rebuild`);
    id += objects.length;
    return { tick: ticks[i], objects };
  });
  return { step, seed: seed >>> 0, tosses, draws };
}

/** Draws as stored: each toss's shape (1, 2 or p) and its generator value, comma separated. */
export const encodeDraws = (draws: readonly Draw[]) => draws.map(d => `${d.shape === 'puffer' ? 'p' : d.shape}${d.rng}`).join(',');
export const decodeDraws = (text: string): Draw[] => text.split(',').map(part => ({ shape: part[0] === 'p' ? 'puffer' : (Number(part[0]) as 1 | 2), rng: Number(part.slice(1)) }));

/** Plans one stretch of `step` from `seed`, or throws when no draw of it fits. */
export function planStretch(step: number, seed: number): Stretch {
  const ticks = SCHEDULE[step], n = ticks.length, pairs = stepPairs(step), puffers = stepPuffers(step);
  let rng = seed >>> 0;
  for (let attempt = 0; attempt < 64; attempt++) {
    // Which tosses carry two fruit, and which single carries the puffer fish.
    const order = ticks.map((_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      let v: number;
      [rng, v] = nextRandom(rng);
      const j = Math.floor(v * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const pairAt = new Set(order.slice(0, pairs));
    const singles = order.slice(pairs).filter(i => i > 0 && i < n - 1 && ticks[i] >= PUFFER_WINDOW[0] && ticks[i] <= PUFFER_WINDOW[1]);
    if (puffers && !singles.length) continue;
    const pufferAt = puffers ? singles[0] : -1;
    const out: Planned[] = [], draws: Draw[] = [];
    let id = 0, ok = true;
    for (let i = 0; i < n && ok; i++) {
      const shape: Draw['shape'] = i === pufferAt ? 'puffer' : pairAt.has(i) ? 2 : 1;
      let fitted: PlannedObject[] | null = null;
      for (let k = 0; k < 24 && !fitted; k++) {
        const from = rng, d = drawOf(shape, rng, id, ticks[i]);
        rng = d.rng;
        // Every check the stretch must pass that this toss and the one before can break together.
        if (d.objects && !tossProblems([...out.slice(-1), { tick: ticks[i], objects: d.objects }], { perMinute: Infinity }).length) {
          fitted = d.objects;
          draws.push({ shape, rng: from });
        }
      }
      if (!fitted) ok = false;
      else {
        out.push({ tick: ticks[i], objects: fitted });
        id += fitted.length;
      }
    }
    if (ok) return { step, seed: seed >>> 0, tosses: out, draws };
  }
  throw new Error(`Free Play step ${step} seed ${seed}: no stretch fits`);
}

/** The `k`th seed (from 1) the prover tries for step `step`. */
export const stretchCandidate = (step: number, k: number) => ((step + 11) * 0x2545f491 + k * 0x9e3779b1) >>> 0;

const planned = new Map<string, Stretch>();
/**
 * The stretch `step` plans from `seed`, kept. A served stretch is rebuilt from its stored draws, cheaply, as Free
 * Play reaches it; any other seed (the prover's candidates) is planned in full.
 */
export function stretchOf(step: number, seed: number): Stretch {
  const key = `${step} ${seed >>> 0}`;
  let st = planned.get(key);
  if (!st) {
    const served = provedFree[step]?.find(p => p.seed === seed >>> 0);
    st = served ? rebuildStretch(step, served.seed, decodeDraws(served.draws)) : planStretch(step, seed);
    planned.set(key, st);
  }
  return st;
}
/** The seeds `step`'s library serves. */
export const librarySeeds = (step: number): readonly number[] => (provedFree[step] ?? []).map(p => p.seed);
/** Every proved stretch of `step`. */
export const freeLibrary = (step: number): Stretch[] => librarySeeds(step).map(seed => stretchOf(step, seed));

/** The seeded pick of the next stretch from `step`'s library: its seed. */
export function pickStretch(rng: number, step: number): { rng: number; seed: number } {
  const [next, u] = nextRandom(rng), seeds = librarySeeds(step);
  if (seeds.length !== STRETCHES_PER_STEP) throw new Error(`Free Play step ${step} serves ${seeds.length} stretches`);
  return { rng: next, seed: seeds[Math.min(STRETCHES_PER_STEP - 1, Math.floor(u * STRETCHES_PER_STEP))] };
}

/** The steps a stretch at `step` can follow: step k − 1, and step 6 after step 6 as well; step 0 starts Free Play. */
export const stepsBefore = (step: number): number[] => (step === 0 ? [] : step === FREE_STEPS ? [FREE_STEPS - 1, FREE_STEPS] : [step - 1]);

/** Stretches laid end to end, each `STRETCH_TICKS` after the one before, every id unique and in order. */
export function laidEnd(stretches: readonly Stretch[]): Planned[] {
  const out: Planned[] = [];
  let id = 0;
  stretches.forEach((st, k) => {
    for (const t of st.tosses) {
      const shift = k * STRETCH_TICKS;
      out.push({ tick: t.tick + shift, objects: t.objects.map(o => ({ ...o, id: id++, launch: o.launch + shift })) as PlannedObject[] });
    }
  });
  return out;
}

const puffersOf = (tosses: TossList) => tosses.flatMap(t => t.objects).filter(isPuffer);
const fruitOf = (tosses: TossList) => tosses.flatMap(t => t.objects).filter(o => !isPuffer(o));

/**
 * Why a stretch is not one its step may serve; empty when it is: the toss checks a level seed passes (with Free Play's
 * objects-a-minute cap), the step's schedule and objects, fruit and puffer fish only, each puffer fish 0.16 H across,
 * none at step 0 and one from step 1 on, and no more than 30 s between its puffer fish.
 */
export function stretchProblems(st: Stretch): string[] {
  const out = tossProblems(st.tosses, { perMinute: FREE_PER_MINUTE }).map(p => `step ${st.step}: ${p}`);
  const ticks = st.tosses.map(t => t.tick), want = SCHEDULE[st.step];
  if (ticks.join() !== want.join()) out.push(`step ${st.step}: tosses leave at ${ticks.join(', ')}, not the step's ${want.join(', ')}`);
  const objects = st.tosses.flatMap(t => t.objects), puffers = puffersOf(st.tosses);
  if (objects.length !== stepObjects(st.step)) out.push(`step ${st.step}: ${objects.length} objects, not ${stepObjects(st.step)}`);
  for (const o of objects) if (o.kind !== 'fruit' && o.kind !== 'puffer') out.push(`step ${st.step}: a ${o.kind} in Free Play`);
  for (const p of puffers) if (Math.abs(2 * p.r - PUFFER_SIZE) > 1e-12) out.push(`step ${st.step}: puffer fish ${p.id} is ${2 * p.r} H across`);
  if (!st.step && puffers.length) out.push(`step 0: ${puffers.length} puffer fish before 20 s`);
  if (st.step && puffers.length < 1) out.push(`step ${st.step}: no puffer fish`);
  for (let i = 1; i < puffers.length; i++) if (puffers[i].launch - puffers[i - 1].launch > PUFFER_GAP_TICKS) out.push(`step ${st.step}: over 30 s between puffer fish`);
  return out;
}

/**
 * Why `b` may not follow `a`; empty when it may. The two are laid end to end, with every object still in the air
 * across the boundary, and pass one `tossProblems` call (the time across the join at least 1.8 s, puffer clearance in
 * every pair of variants against every fruit and every other puffer fish, the neighbours rule across the boundary).
 * The time across the join is never slower than the slower step's, plus 0.2 s. Where `a` is step 1 or later, its time
 * after its last puffer fish and `b`'s before its first are together no more than 30 s; after step 0, `b`'s first
 * puffer fish comes within 30 s of 20 s.
 */
export function joinProblems(a: Stretch, b: Stretch): string[] {
  const name = `join ${a.step} (${a.seed}) → ${b.step} (${b.seed})`;
  if (!stepsBefore(b.step).includes(a.step)) return [`${name}: step ${b.step} never follows step ${a.step}`];
  const out = tossProblems(laidEnd([a, b]), { perMinute: FREE_PER_MINUTE }).map(p => `${name}: ${p}`);
  const across = STRETCH_TICKS - a.tosses[a.tosses.length - 1].tick + b.tosses[0].tick;
  if (across > Math.max(stepGapTicks(a.step), stepGapTicks(b.step)) + 48) out.push(`${name}: ${across / TICKS_PER_SECOND} s across the join`);
  const pa = puffersOf(a.tosses), pb = puffersOf(b.tosses);
  if (!pb.length) out.push(`${name}: no puffer fish after the join`);
  else if (a.step ? !pa.length || STRETCH_TICKS - pa[pa.length - 1].launch + pb[0].launch > PUFFER_GAP_TICKS : pb[0].launch > PUFFER_GAP_TICKS) out.push(`${name}: over 30 s without a puffer fish`);
  return out;
}

/** Why a run of stretches that follow each other breaks the one-in-ten share; empty when it keeps it. Helper off. */
export function runProblems(run: readonly Stretch[]): string[] {
  const all = run.flatMap(st => st.tosses), puffers = puffersOf(all).length, objects = puffers + fruitOf(all).length;
  return puffers > PUFFER_SHARE * objects + 1e-9 ? [`steps ${run.map(st => st.step).join(', ')} (${run.map(st => st.seed).join(', ')}): ${puffers} puffer fish in ${objects} objects`] : [];
}

/** Every run of three steps that can follow each other; the fixed minutes from the start are (0, 1, 2), (3, 4, 5) and (6, 6, 6). */
export const STEP_RUNS: readonly (readonly [number, number, number])[] = [[0, 1, 2], [1, 2, 3], [2, 3, 4], [3, 4, 5], [4, 5, 6], [5, 6, 6], [6, 6, 6]];
export const MINUTE_RUNS: readonly (readonly [number, number, number])[] = [[0, 1, 2], [3, 4, 5], [6, 6, 6]];
/** The steps of the minute that starts at `minute` × 60 s: every minute is exactly three stretches. */
export const minuteSteps = (minute: number) => [0, 1, 2].map(i => stepOf(3 * minute + i));

/** Every proof over whole libraries: each stretch, every join between two that can follow each other, and every run of three. */
export function libraryProblems(lib: (step: number) => readonly Stretch[]): string[] {
  const out: string[] = [];
  for (let step = 0; step <= FREE_STEPS; step++) {
    const here = lib(step);
    if (here.length !== STRETCHES_PER_STEP) out.push(`step ${step}: ${here.length} stretches, not ${STRETCHES_PER_STEP}`);
    for (const st of here) out.push(...stretchProblems(st));
    for (const before of stepsBefore(step)) for (const a of lib(before)) for (const b of here) out.push(...joinProblems(a, b));
  }
  for (const [x, y, z] of STEP_RUNS) for (const a of lib(x)) for (const b of lib(y)) for (const c of lib(z)) out.push(...runProblems([a, b, c]));
  return out;
}
