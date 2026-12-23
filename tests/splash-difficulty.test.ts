/**
 * splash p1.09 (issue #477): World 1's difficulty rows, kept beside the game while it is switched off, checked with
 * the shared difficulty check as tests/flight-boundaries.test.ts checks Fruit Bat's new table. The switch-on change
 * adds the game's case to boundaries.ts (splash p1.19).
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
