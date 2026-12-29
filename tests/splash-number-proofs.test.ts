/**
 * splash p2.06 (issue #493): Number Splash is proved to always offer a way forward, and the planning bot finishes
 * every level.
 *
 * - The number rule (numberRules.ts `nextValue`) is checked over every case: every band, every amount left of every
 *   target, every set of numbers in view and a spread of draws. Two planted faults show the checker catches a dead end
 *   and a single-bubble target.
 * - From every total a child can reach, not only the bot's: states from every level and seed, Helper off and on, are
 *   given each total from 0 to one short of their target, and a bubble that fits always comes.
 * - In play, careless children who slice any bubble at all never wait more than the 0.5 s pause between nothing in
 *   view fitting and a bubble that fits rising.
 * - The bot finishes every level and every seed, Helper off, on, and switched at the start, middle and end.
 */
import { describe, expect, it } from 'vitest';
import { leftOf, numberResult, numberStep, validNumber, type NumberState } from '../src/arcade/games/fruit-splash/splash/number';
import { fitChooser, NUMBER_SAMPLE_TICKS, playNumber, somethingFits, swipeSamples, type Chooser } from '../src/arcade/games/fruit-splash/splash/numberBot';
import { NUMBER_BANDS, numberLevel, numberLevels, type NumberBand } from '../src/arcade/games/fruit-splash/splash/numberLevels';
import { draw, nextValue, WAY_FORWARD_TICKS } from '../src/arcade/games/fruit-splash/splash/numberRules';
import { RESURFACE_TICKS } from '../src/arcade/games/fruit-splash/splash/numberTuning';
import { TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';

type Rule = typeof nextValue;
const DRAWS = [0, 1, 7, 0x7fffffff, 0x80000000, 0xdeadbeef, 0xfffffffe, 123456789];

/** Every way the rule could break a promise, over every case of a band. */
function ruleViolations(rule: Rule, band: NumberBand): string[] {
  const out: string[] = [];
  const [lo, hi] = band.fruit, values = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  const sets: number[][] = [[]];
  for (let n = 1; n <= 3; n++) for (const set of sets.filter(s => s.length === n - 1)) for (const v of values) if (!set.length || v >= set[set.length - 1]) sets.push([...set, v]);
  for (let target = band.targets[0]; target <= band.targets[1]; target++) {
    for (let total = 0; total < target; total++) {
      const left = target - total;
      for (const shown of sets) {
        for (const rng of DRAWS) {
          const { value } = band.plain ? { value: 1 } : rule(band, left, shown, rng);
          const why = `${band.id} target ${target} total ${total} shown [${shown}] draw ${rng}: ${value}`;
          if (value < lo || value > hi) out.push(`outside the band: ${why}`);
          if (value >= target) out.push(`a whole target in one bubble: ${why}`);
          const none = !shown.some(v => v <= left);
          if (none && value > left) out.push(`a dead end: ${why}`);
          if (none && left <= hi && value !== left) out.push(`not exactly what's left: ${why}`);
        }
      }
    }
  }
  return out;
}

describe('the number rule', () => {
  it('never leaves a dead end, never makes a whole target and never leaves the band, in every case', () => {
    for (const band of Object.values(NUMBER_BANDS)) expect(ruleViolations(nextValue, band), band.id).toEqual([]);
  });
  it('catches a planted dead end: a rule that always draws', () => {
    const alwaysDraw: Rule = (band, _left, _shown, rng) => draw(rng, band.fruit[0], band.fruit[1]);
    expect(ruleViolations(alwaysDraw, NUMBER_BANDS.add10).some(v => v.startsWith('a dead end'))).toBe(true);
    expect(ruleViolations(alwaysDraw, NUMBER_BANDS.add20).some(v => v.startsWith('a dead end'))).toBe(true);
  });
  it('catches a planted single-bubble target: a band whose largest fruit reaches its smallest target', () => {
    const wide: NumberBand = { ...NUMBER_BANDS.add10, fruit: [1, 6] };
    expect(ruleViolations(nextValue, wide).some(v => v.startsWith('a whole target'))).toBe(true);
  });
});

/** The same state with this total, and the fruit sliced to match (plain fruit are 1 each; a total above 0 took one or more). */
function withTotal(s: NumberState, total: number): NumberState {
  const l = numberLevel(s.level), made = s.targets.slice(0, s.made).reduce((a, b) => a + b, 0);
  const sliced = l.band.plain ? made + total : Math.max(s.sliced, 2 * s.made + (total > 0 ? 1 : 0));
  return { ...s, total, sliced, nextId: Math.max(s.nextId, sliced + s.slots.filter(p => p.bubble).length) };
}

/**
 * Plays on with no slicing, a frame at a time, until a bubble that fits is in view: the ticks that took, or -1. When
 * it had to wait, the bubble that rose carries exactly what's left whenever the band has that number (review S4).
 */
let exactRises = 0;
function waitForFit(s: NumberState, most: number): number {
  const start = s.tick, left = leftOf(s), hi = numberLevel(s.level).band.fruit[1];
  while (!somethingFits(s)) {
    if (s.tick - start > most) return -1;
    s = numberStep(s, { type: 'tick' }, 4 / TICKS_PER_SECOND);
  }
  // A bubble already rising when the wait began (its first tick, not yet in view) was numbered for the total before.
  const risen = s.slots.filter(p => p.bubble && p.bubble.start > start && p.bubble.value <= left).map(p => p.bubble!.value);
  if (risen.length && left <= hi) {
    if (!risen.includes(left)) return -2;
    exactRises++;
  }
  return s.tick - start;
}

describe('always a way forward, from every total a child can reach', () => {
  it('brings a bubble that fits, from every total of every target, in every level and seed, Helper off and on', () => {
    let cases = 0, longest = 0, waited = 0;
    for (const l of numberLevels) {
      for (const seed of l.seeds) {
        for (const helper of [false, true]) {
          // The lagoons the bot's play passes through: at each target's start and every 40 frames.
          const samples: NumberState[] = [];
          let frame = 0, made = 0;
          playNumber(l, seed, {
            helper, onFrame: s => {
              if (s.phase === 'play' && (s.made !== made || frame++ % 40 === 0)) samples.push(s);
              made = s.made;
            },
          });
          for (const base of samples) {
            for (let total = 0; total < base.targets[base.made]; total++) {
              const s = withTotal(base, total);
              expect(validNumber(s)).toBe(true);
              const wait = waitForFit(s, WAY_FORWARD_TICKS + 4);
              expect(wait, `${l.id} seed ${seed} helper ${helper} tick ${s.tick} total ${total}`).toBeGreaterThanOrEqual(0);
              longest = Math.max(longest, wait);
              if (wait > 0) waited++;
              cases++;
            }
          }
        }
      }
    }
    expect(cases).toBeGreaterThan(5000);
    // Some totals leave nothing in view fitting, so the wait is really tested.
    expect(waited).toBeGreaterThan(0);
    expect(exactRises).toBeGreaterThan(0);
    expect(longest).toBeLessThanOrEqual(WAY_FORWARD_TICKS + 4);
  });
});

/** A careless child: slices any bubble in view at all, chosen by its own seeded draws. */
function careless(seed: number): Chooser {
  let rng = seed >>> 0;
  return sight => {
    if (!sight.bubbles.length) return null;
    const d = draw(rng, 0, sight.bubbles.length);
    rng = d.rng;
    return d.value === sight.bubbles.length ? fitChooser(sight) : sight.bubbles[d.value];
  };
}

describe('in play, a bubble that fits rises within 0.5 s of nothing fitting', () => {
  it('holds for careless children and the bot, in every level, Helper off and on', () => {
    let longest = 0, waits = 0;
    for (const l of numberLevels) {
      for (const [k, seed] of l.seeds.slice(0, 4).entries()) {
        for (const helper of [false, true]) {
          for (const chooser of [careless(seed + k), fitChooser]) {
            let since = -1;
            const run = playNumber(l, seed, {
              helper, chooser, onFrame: s => {
                if (somethingFits(s)) {
                  if (since >= 0) longest = Math.max(longest, s.tick - since);
                  since = -1;
                } else if (since < 0) {
                  since = s.tick;
                  waits++;
                }
              },
            });
            expect(run.state.phase, `${l.id} seed ${seed}`).toBe('done');
          }
        }
      }
    }
    expect(waits).toBeGreaterThan(0);
    // Measured a frame (4 ticks) at a time.
    expect(longest).toBeLessThanOrEqual(RESURFACE_TICKS + 4);
  });
});

describe('the planning bot', () => {
  it('never swipes faster than 3 H/s (review N3)', () => {
    let fastest = 0;
    for (let y = 0; y <= 0.7; y += 0.0137) {
      const ys = swipeSamples(y);
      expect(ys.length).toBeGreaterThan(10);
      for (let i = 1; i < ys.length; i++) fastest = Math.max(fastest, ((ys[i - 1] - ys[i]) * TICKS_PER_SECOND) / NUMBER_SAMPLE_TICKS);
    }
    expect(fastest).toBeLessThanOrEqual(3);
    expect(fastest).toBeGreaterThan(2.9);
  });
  it('finishes every level and seed, Helper off and on, with all 3 stars', () => {
    for (const l of numberLevels) {
      for (const seed of l.seeds) {
        for (const helper of [false, true]) {
          const run = playNumber(l, seed, { helper });
          const r = numberResult(run.state);
          expect(r, `${l.id} seed ${seed} helper ${helper}`).toMatchObject({ cleared: true, stars: 3, score: l.count, helped: helper });
        }
      }
    }
  });
  it('finishes with Helper switched at the start, middle and end, and the level counts as helped', () => {
    for (const l of numberLevels) {
      const seed = l.seeds[5], plain = playNumber(l, seed, { helper: false }).state.tick;
      for (const at of [0, Math.floor(plain / 8) * 4, plain - 200]) {
        for (const [on, off] of [[true, false], [false, true]]) {
          const run = playNumber(l, seed, { helper: off, switches: [{ tick: Math.max(0, at - (at % 4)), on }] });
          const r = numberResult(run.state)!;
          expect(r, `${l.id} switched at ${at}`).toMatchObject({ cleared: true, stars: 3, score: l.count });
          expect(r.helped).toBe(true);
        }
      }
    }
  });
});
