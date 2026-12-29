import type { Mesh } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { resolveReefLook } from '../src/arcade/games/reef-builder/three/look';
import { craft, fxRun, polyp, rowCells, type FxRun } from './helpers/reef-3d-fx';

vi.mock('react-native', () => ({ Platform: { OS: 'ios' }, AccessibilityInfo: {} }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const worlds = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'] as const;
const open: FxRun[] = [];
afterEach(() => { for (const round of open.splice(0)) round.dispose(); });

function nearBoundary(lines: number, sceneryCycle: typeof worlds | readonly ['w1'], reduced = false) {
  const state = craft('endless', rowCells(3, 0, 6), [polyp(), polyp(), polyp()], { lines, moves: lines * 4, score: lines * 140, fish: [24] });
  const run = fxRun(state, { sceneryCycle, reduced });
  open.push(run);
  return run;
}

const backdrop = (round: FxRun) => ['sky', 'lagoon', 'islets'].map(name => (
  round.world.scene.getObjectByName(name) as Mesh
).geometry);
const colours = (round: FxRun) => backdrop(round).map(g => Array.from(g.getAttribute('color').array));
const clearLine = (round: FxRun) => { round.send({ type: 'place', slot: 0, row: 3, col: 7 }); round.draw(); };

it('cycles in order after each 15 cleared lines, wraps to Little Lagoon and keeps the same round rules', () => {
  for (const [i, from] of worlds.entries()) {
    const lines = 15 * (i + 1) - 1;
    const cycling = nearBoundary(lines, worlds), checkpoint = nearBoundary(lines, ['w1']);
    expect(cycling.world.currentLook, `${lines} lines`).toEqual(resolveReefLook(undefined, from));
    const start = colours(cycling);
    clearLine(cycling);
    clearLine(checkpoint);
    expect(cycling.runtime.round.lines).toBe(lines + 1);
    expect(cycling.runtime.round).toEqual(checkpoint.runtime.round);
    expect(colours(cycling)).toEqual(start);
    const geometry = backdrop(cycling);
    cycling.step(400);
    const halfway = colours(cycling);
    cycling.step(420);
    const end = colours(cycling);
    expect(cycling.world.currentLook).toEqual(resolveReefLook(undefined, worlds[(i + 1) % 6]));
    expect(checkpoint.world.currentLook).toEqual(resolveReefLook());
    for (const [mesh, colors] of halfway.entries()) {
      const index = start[mesh].findIndex((v, c) => Math.abs(v - end[mesh][c]) > 0.02);
      expect(index, `world ${from}, backdrop mesh ${mesh}`).toBeGreaterThanOrEqual(0);
      expect(colors[index]).toBeCloseTo((start[mesh][index] + end[mesh][index]) / 2, 5);
      expect(backdrop(cycling)[mesh]).toBe(geometry[mesh]);
    }
  }
});

it('snaps to exactly the same palette with Reduce Motion on and stays there', () => {
  const still = nearBoundary(14, worlds, true), moving = nearBoundary(14, worlds);
  const start = colours(still);
  clearLine(still);
  clearLine(moving);
  const snapped = colours(still);
  expect(snapped).not.toEqual(start);
  moving.step(820);
  expect(snapped).toEqual(colours(moving));
  still.step(400);
  expect(colours(still)).toEqual(snapped);
});
