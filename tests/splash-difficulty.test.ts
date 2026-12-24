/**
 * splash p1.09 (issue #477): World 1's difficulty rows, kept beside the game while it is switched off, checked with
 * the shared difficulty check as tests/flight-boundaries.test.ts checks Fruit Bat's new table. The switch-on change
 * adds the game's case to boundaries.ts (splash p1.19).
 *
 * splash p1.10 (issue #478): Helper's rows, read from the same served seeds flown Helper's way: the same toss pace and
 * objects per toss, a pull of 1.05 H/s² in place of 1.30, and at least 2.4 s in the air in place of 2.0. The shared
 * check refuses a Helper row that is harder.
 */
import { describe, expect, it } from 'vitest';
import { boundaryIssues, easings, type GameTable } from '../src/arcade/boundaries';
import { splashWorldOneTable } from '../src/arcade/games/fruit-splash/splash/difficulty';
import { splashLevels } from '../src/arcade/games/fruit-splash/splash/levels';

const table = splashWorldOneTable();
const edit = (level: string, metric: string, value: number): GameTable[] => [{ ...table, rows: table.rows.map(r => (r.level !== level ? r : { ...r, values: { ...r.values, [metric]: value } })) }];

describe("World 1's difficulty rows", () => {
  it('read toss pace, objects per toss, pull and puffer share from the served seeds, for all eight levels', () => {
    expect(table.game).toBe('fruit-splash');
    expect(table.metrics.map(m => m.id)).toEqual(['pace', 'perToss', 'pull', 'puffers']);
    expect(table.rows.map(r => r.level)).toEqual(splashLevels.map(l => l.id));
    expect(table.rows[0].values).toEqual({ pace: 2.6, perToss: 1, pull: 1.3, puffers: 0 });
    expect(table.rows[7].values).toEqual({ pace: 2, perToss: 1.5, pull: 1.3, puffers: 0 });
  });

  it('pass the shared check and never get easier from W1-1 to W1-8', () => {
    expect(boundaryIssues([], [table])).toEqual([]);
    expect(easings([table])).toEqual([]);
  });

  it('fail a level that eases on any of its rows', () => {
    expect(boundaryIssues([], edit('w1-5', 'pace', 2.5))).toContain('Unexplained easing: fruit-splash w1-4 → w1-5 pace 2.3417 → 2.5');
    expect(boundaryIssues([], edit('w1-8', 'perToss', 1.3))).toContain('Unexplained easing: fruit-splash w1-7 → w1-8 perToss 1.4138 → 1.3');
    expect(boundaryIssues([], edit('w1-3', 'pull', 1.2)).some(i => i.startsWith('Unexplained easing: fruit-splash w1-2 → w1-3 pull'))).toBe(true);
  });
});

describe("World 1's Helper rows", () => {
  it('keep the pace and objects per toss, weaken the pull to 1.05 H/s², and hang every fruit at least 2.4 s, for all eight levels', () => {
    const rows = (metric: string) => table.helper.filter(h => h.metric === metric);
    expect(table.helper).toHaveLength(8 * 4);
    for (const h of [...rows('pace'), ...rows('perToss')]) expect(h.on).toBe(h.off);
    for (const h of rows('pull')) expect([h.off, h.on, h.harder]).toEqual([1.3, 1.05, 'up']);
    for (const h of rows('air')) {
      expect(h.off).toBeGreaterThanOrEqual(2);
      expect(h.on).toBeGreaterThanOrEqual(2.4);
      expect(h.harder).toBe('down');
    }
    expect(rows('pace').map(h => h.level)).toEqual(splashLevels.map(l => l.id));
  });

  it('are never harder, and the shared check finds one that is', () => {
    expect(boundaryIssues([], [table])).toEqual([]);
    const harder: GameTable = { ...table, helper: table.helper.map(h => (h.level === 'w1-4' && h.metric === 'pull' ? { ...h, on: 1.4 } : h)) };
    expect(boundaryIssues([], [harder])).toContain('Helper makes fruit-splash w1-4 pull harder: 1.3 → 1.4');
  });
});
