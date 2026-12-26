/**
 * splash p2.01 (issue #488), planted fault: the bot slicing a puffer fish. With the bot module's `playRound` replaced
 * by one that plays the real bot's round and then one more stroke, straight through the first puffer fish it sees with
 * Helper off, `proveSeed` must refuse the seed: once for a clean run, once for a shaky one and once for a Helper-switched
 * one, each naming the run. The count comes from the engine's own `puffed`, so a sliced puffer fish is never missed.
 */
import { describe, expect, it, vi } from 'vitest';

type Bot = typeof import('../src/arcade/games/fruit-splash/splash/bot');
type Fault = { helper: boolean; shaky?: number; switchTick?: number };
/** The one run the fault reaches; null plays every run as the real bot does. */
let fault: Fault | null = null;

vi.mock('../src/arcade/games/fruit-splash/splash/bot', async importOriginal => {
  const actual = await importOriginal<Bot>();
  const { GRID, SAMPLE_TICKS, sightOf } = actual;
  const playRound: Bot['playRound'] = (level, seed, helper, opts = {}) => {
    const hit = fault && fault.helper === helper && fault.shaky === opts.shaky && fault.switchTick === opts.switchAt?.tick;
    if (!hit) return actual.playRound(level, seed, helper, opts);
    // The first puffer fish in the air with Helper off, on the tick it rises slowest.
    let at: { tick: number; o: ReturnType<typeof sightOf>['objects'][number] } | null = null;
    const run = actual.playRound(level, seed, helper, {
      ...opts,
      watch: s => {
        opts.watch?.(s);
        if (s.helper) return;
        for (const o of sightOf(s).objects) if (o.kind === 'puffer' && (!at || (o.id === at.o.id && Math.abs(o.vy) < Math.abs(at.o.vy)))) at = { tick: s.tick, o };
      },
    });
    const found = at as { tick: number; o: ReturnType<typeof sightOf>['objects'][number] } | null;
    if (!found) throw new Error('the planted fault found no puffer fish');
    // Five steps across it, level, from 0.1 H before it to 0.1 H past it, following its drift.
    const step = 0.04 + (found.o.vx * SAMPLE_TICKS) / 240;
    const stroke = { down: found.tick, from: [Math.round((found.o.x - 0.1) * GRID), Math.round(found.o.y * GRID)] as const, step: [Math.round(step * GRID), 0] as const, samples: 6 };
    const strokes = [...run.strokes.map(p => p.stroke), stroke];
    const state = actual.replay(level, seed, helper, strokes, opts.switchAt, opts.watch);
    return { state, strokes: [...run.strokes, { stroke, decided: found.tick, sight: found.tick }], switchAt: opts.switchAt };
  };
  return { ...actual, playRound };
});

const { worldTwoLevels } = await import('../src/arcade/games/fruit-splash/splash/levels');
const { proveSeed, seedProblems, switches } = await import('../src/arcade/games/fruit-splash/splash/prove');

const level = worldTwoLevels[0], seed = level.seeds[0];
/** Helper off to on at the round's end: the switched run with Helper off the longest. */
const late = switches(level).findIndex(w => w.moment === 'end' && !w.from);

describe('planted fault: the bot slices a puffer fish', () => {
  it.each<[string, Fault, string]>([
    ['a clean run', { helper: false }, 'clean, Helper off'],
    ['a shaky run', { helper: false, shaky: 3 }, 'shaky, Helper off pattern 3'],
    ['a Helper-switched run', { helper: false, switchTick: switches(level)[late].tick }, `Helper switched (run ${late})`],
  ])('proveSeed refuses %s that slices one', (_, planted, name) => {
    fault = planted;
    try {
      const p = proveSeed(level, seed);
      const problems = seedProblems(p, level.targets);
      expect(problems).toContain(`${name}: sliced 1 puffer fish`);
      expect(problems.filter(t => t.includes('puffer fish'))).toEqual([`${name}: sliced 1 puffer fish`]);
    } finally {
      fault = null;
    }
  }, 120_000);
});
