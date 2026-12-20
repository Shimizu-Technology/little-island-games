import { describe, expect, it } from 'vitest';
import { BANK_CAPS } from '../src/puzzles/bank';
import { LAUNCH_SAMPLES, measureScale, percentile } from '../scripts/puzzles/scale';
import { saveCatalog } from '../src/state/challenge';

describe('timing percentile', () => {
  const BUDGET_MS = 150;
  /** A steady 10 ms run with `slow` runs at 500 ms, spread through the sequence. */
  const runs = (count: number, slow: number) => Array.from({ length: count }, (_, i) => ((i * 7) % count < slow ? 500 : 10));

  it('takes 60 runs, as docs/SAVE_CONTRACT.md says', () => {
    expect(LAUNCH_SAMPLES).toBe(60);
  });
  it('keeps one slow run, and the three slowest, out of p95', () => {
    for (const slow of [0, 1, 3]) {
      const timings = runs(LAUNCH_SAMPLES, slow);
      expect(timings.filter(t => t === 500)).toHaveLength(slow);
      expect(percentile(timings, 0.95)).toBe(10);
    }
  });
  it('still fails the budget once more than 5% of runs are slow', () => {
    for (const slow of [4, LAUNCH_SAMPLES / 2, LAUNCH_SAMPLES - 1, LAUNCH_SAMPLES]) {
      const timings = runs(LAUNCH_SAMPLES, slow);
      expect(timings.filter(t => t === 500)).toHaveLength(slow);
      expect(percentile(timings, 0.95)).toBeGreaterThan(BUDGET_MS);
    }
  });
  it('reads the nearest rank whatever the order', () => {
    const descending = Array.from({ length: 100 }, (_, i) => 100 - i);
    expect(percentile(descending, 0.5)).toBe(50);
    expect(percentile(descending, 0.95)).toBe(95);
    expect(percentile(descending, 1)).toBe(100);
    expect(percentile([7], 0.95)).toBe(7);
    // A percentage passed by mistake (95, not 0.95) still reads the slowest run, never past the end.
    expect(percentile(descending, 95)).toBe(100);
    // Twelve runs cannot leave an outlier out, which is why the launch loops take more.
    expect(percentile(runs(12, 1), 0.95)).toBe(500);
  });
});

describe('format at full catalog scale', () => {
  it('holds every boot and manifest limit at 65,083 entries', async () => {
    // The shipped banks are registered here, as they are under `npm run puzzles:scale`; the fixture takes their slots.
    const shipped = { banks: [...saveCatalog.banks], codecs: [...saveCatalog.codecs], dares: [...saveCatalog.dares], contexts: [...saveCatalog.contexts] };
    const r = await measureScale({ samples: 20 });
    expect(shipped.banks.filter(([slot]) => slot < r.packs).length).toBeGreaterThan(0);
    // They are all back afterwards.
    expect({ banks: [...saveCatalog.banks], codecs: [...saveCatalog.codecs], dares: [...saveCatalog.dares], contexts: [...saveCatalog.contexts] }).toEqual(shipped);
    expect(r.launch.paused.map(p=>p.sessions)).toEqual([1,8,56]);
    for(const paused of r.launch.paused){
      expect(paused.samples).toBe(LAUNCH_SAMPLES);
      expect(paused.assetReads).toBe(0);
      expect(paused.structureP95Ms).toBeGreaterThanOrEqual(0);
      expect(paused.structureP95Ms).toBeLessThan(r.launch.budgets.structureP95Ms);
    }
    expect(r.launch.continue.coldP95Ms).toBeLessThan(r.launch.budgets.continueColdP95Ms);
    expect(r.launch.continue.warmP95Ms).toBeLessThan(r.launch.budgets.continueWarmP95Ms);
    expect(r.launch.continue.refsPerOpen).toBe(1);
    expect(r.launch.continue.samples).toBe(LAUNCH_SAMPLES);
    if(r.launch.continue.retainedHeapBytes!==null)expect(r.launch.continue.retainedHeapBytes).toBeLessThanOrEqual(r.launch.budgets.decodedBytes);
    expect(r.saveFragmentBytes).toBeLessThan(100_000);
    expect(r.launch.aggregateEagerBytes).toBeLessThan(120_000);
    expect(r.entries).toBe(65083);
    expect(r.modelEntries).toBe(65083);
    expect(r.rootBytes).toBeLessThanOrEqual(BANK_CAPS.rootBytes);
    expect(r.largestFamilyBytes).toBeLessThanOrEqual(BANK_CAPS.familyBytes);
    expect(r.catalogBytes).toBeLessThanOrEqual(BANK_CAPS.catalogBytes);
    expect(r.packs).toBeLessThanOrEqual(BANK_CAPS.slots);
    expect(r.modelIssues).toEqual([]);
    expect(r.verify?.errors).toBe(0);
    expect(r.verify?.replayed).toBe(65083);
    // Two packs held plus one being checked, as text, plus the largest manifest.
    expect(BANK_CAPS.packBytes * 3 * 2 + BANK_CAPS.familyBytes).toBeLessThanOrEqual(BANK_CAPS.decodedBytes);
  }, 900_000);
});
