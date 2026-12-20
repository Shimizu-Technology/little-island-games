/**
 * p1.04, p1.13: the difficulty table (src/arcade/boundaries.ts and docs/ARCADE_BOUNDARIES.md) reads every
 * Rail Parade level from the 3D parade. Each world shows the parade's steady step, its chicks, hedge
 * squares and snake; Clever Chicks shows its steady glide with no hedges or snake. The chain never
 * eases except the named counting-to-spelling rest beat, and Helper is never harder.
 */
import { describe, expect, it } from 'vitest';
import { boundaryIssues, boundaryMarkdown, buildBoundaryTables, easings } from '../src/arcade/boundaries';
import { restBeats } from '../src/arcade/restBeats';
import { paradeLevel } from '../src/arcade/games/rail-parade/parade/levels';
import { allParadeLevels } from '../src/arcade/games/rail-parade/play/allLevels';

const round = (n: number) => Number(n.toFixed(4));
const tables = buildBoundaryTables();
const rail = tables.find((t) => t.game === 'rail-parade')!;

/** The parade's numbers for a level: its steady step, chicks, hedge squares and snake. */
function fresh(id: string) {
  const l = paradeLevel(id as 'w1-1')!;
  return { tick: l.stepMs / 1000, tickPeak: l.stepMs / 1000, food: l.target, hedges: l.hedges.length, snake: l.snake?.span ?? 0 };
}

describe('the difficulty table reads the 3D parade', () => {
  it('lists every level in the arcade order, each with the parade\'s own numbers', () => {
    expect(rail.rows.map((r) => r.level)).toEqual(allParadeLevels.map((l) => l.id));
    expect(rail.rows).toHaveLength(56);
    for (const r of rail.rows) expect(r.values, r.level).toEqual(fresh(r.level));
    expect(rail.rows.find((r) => r.level === 'w1-4')!.values.snake).toBe(0);
  });

  it('gives Clever Chicks a steady glide, its tiles, no hedges or snake', () => {
    for (const r of rail.rows.filter((x) => x.level.startsWith('learn-'))) expect(r.values).toMatchObject({ tick: 0.12, tickPeak: 0.12, hedges: 0, snake: 0 });
  });

  it('slows the step by a quarter with Helper on, in every ordinary level', () => {
    expect(rail.helper).toHaveLength(48);
    for (const h of rail.helper) {
      const l = paradeLevel(h.level)!;
      expect([h.off, h.on], h.level).toEqual([l.stepMs / 1000, round(Math.round(l.stepMs * 1.25) / 1000)]);
    }
  });

  it('never eases, keeps Helper no harder and keeps the counting-to-spelling rest beat', () => {
    expect(boundaryIssues(restBeats, tables)).toEqual([]);
    const eased = easings(tables).filter((e) => e.game === 'rail-parade');
    expect(eased.map((e) => `${e.level} ${e.metric}`)).toEqual(['learn-5 food']);
    expect(restBeats.some((n) => n.game === 'rail-parade' && n.level === 'learn-5' && 'restBeat' in n)).toBe(true);
  });

  it('no longer names a switch in the table\'s introduction', () => {
    const md = boundaryMarkdown(restBeats, tables);
    expect(md).toContain("Rail Parade's step stays steady inside a level.");
    expect(md).not.toMatch(/RAIL_3D|switched on|today's board/);
  });
});
