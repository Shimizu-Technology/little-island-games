import { describe, expect, it } from 'vitest';
import { CORNER_RADIUS, createSample, easeStep, memberDistance, RoundedPath } from '../src/arcade/games/rail-parade/three/path';
import { cornerCuts, glides, SEEDS, straightRuns, turns } from './helpers/rail-path';

// The four walks over simulated parades below measure in plain code (tests/helpers/rail-path.ts)
// and assert once each; an assertion per drawn point took minutes.

describe('Rail Parade path: one smooth line with rounded corners', () => {
  it('rounds every 90° corner with a radius of about 0.45 of a square', () => {
    expect(CORNER_RADIUS).toBeGreaterThanOrEqual(0.4);
    expect(CORNER_RADIUS).toBeLessThanOrEqual(0.5);
  });

  it('keeps every drawn centre within 0.05 of its grid position on straight runs', () => {
    const r = straightRuns(SEEDS.short);
    expect(r.checked).toBeGreaterThan(10_000);
    expect(r.worst).toBeLessThanOrEqual(0.05);
    // Standing still, everyone not on a corner square stands on its square's centre.
    expect(r.worstStill).toBeLessThanOrEqual(0.05);
  });

  it('never cuts a corner: every drawn point stays inside the squares it walks through, so no fence or hedge square is ever crossed', () => {
    const r = cornerCuts(SEEDS.short);
    expect(r.points).toBeGreaterThan(1_000_000);
    expect(r.problems).toEqual([]);
    expect(r.outside).toBe(0);
  });

  it('glides: nobody jumps between frames, across turns, step commits and new chicks joining', () => {
    // A tenth of a step is 0.1 square; nothing may move further than that in one frame.
    const r = glides(SEEDS.long);
    expect(r.compared).toBeGreaterThan(10_000);
    expect(r.worst).toBeLessThanOrEqual(0.1 + 1e-9);
  });

  it('turns followers smoothly around the corners (no 90° snaps) on the same path the Islander laid', () => {
    // Each follower moves 0.05 square per frame here; a 0.45 arc turns 90° over about 0.9 square of path.
    const r = turns(SEEDS.long);
    expect(r.compared).toBeGreaterThan(10_000);
    expect(r.worst).toBeLessThan(Math.PI / 6);
  });

  it('keeps the Islander on the centre line out of a turn, and the corner fully round once it has left', () => {
    const path = new RoundedPath();
    const s = createSample();
    const body = [{ col: 5, row: 5 }, { col: 4, row: 5 }, { col: 3, row: 5 }];
    const next = { col: 5, row: 4 };
    for (const e of [0, 0.3, 0.6, 1]) {
      path.set(next, body, e);
      path.sample(memberDistance(0, true, e), s);
      expect(s.col).toBeCloseTo(5, 9);
      expect(s.row).toBeCloseTo(5 - e, 9);
    }
    // After the step, the corner at the old square is a full quarter circle for Rilla and the chicks.
    path.set(null, [next, ...body.slice(0, 2)], 0);
    expect(path.radius[1]).toBeCloseTo(CORNER_RADIUS, 9);
    path.sample(1, s);
    const off = (1 - Math.SQRT1_2) * CORNER_RADIUS;
    expect(s.col).toBeCloseTo(5 - off, 9);
    expect(s.row).toBeCloseTo(5 - off, 9);
  });

  it('glides steadily in the arcade and eases Clever Chicks’ single steps', () => {
    expect(easeStep(0.25, false)).toBeCloseTo(0.25, 9);
    expect(easeStep(0.25, true)).toBeLessThan(0.25);
    expect(easeStep(0.75, true)).toBeGreaterThan(0.75);
    for (const learning of [false, true]) {
      expect(easeStep(0, learning)).toBe(0);
      expect(easeStep(1, learning)).toBe(1);
    }
  });
});
