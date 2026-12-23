/**
 * splash p1.08 (issue #476): the tracer's view and its mapping (design note §2, "Mapping"). The full device table is
 * splash p1.13's; here every board size keeps the band whole and clear of the edges, and the mapping is exact.
 */
import { describe, expect, it } from 'vitest';
import { EDGE_CLEAR, lagoonToScreen, screenToLagoon, splashView } from '../src/arcade/games/fruit-splash/play/view';
import { BAND_HALF, REACH_TOP } from '../src/arcade/games/fruit-splash/splash/tuning';

const boards = [
  { label: 'phone upright under the header', width: 390, height: 700, top: 0 },
  { label: 'phone sideways', width: 844, height: 330, top: 0 },
  { label: 'iPad upright', width: 744, height: 1000, top: 0 },
  { label: 'iPad sideways', width: 1133, height: 640, top: 0 },
  { label: 'narrow web window', width: 390, height: 760, top: 0 },
  { label: 'wide web window', width: 1280, height: 700, top: 0 },
  { label: 'with a top overlay', width: 1280, height: 700, top: 60 },
];

describe('the view on every board size', () => {
  for (const b of boards) it(b.label, () => {
    const v = splashView(b.width, b.height, b.top);
    // The band is whole on the board.
    expect(v.band.x).toBeGreaterThanOrEqual(0);
    expect(v.band.x + v.band.width).toBeLessThanOrEqual(b.width + 1e-9);
    expect(v.band.width).toBeCloseTo(2 * BAND_HALF * v.H, 9);
    // The waterline and the highest fruit keep 0.08 H from the board's edges.
    expect(b.height - v.origin.y).toBeGreaterThanOrEqual(EDGE_CLEAR * v.H - 1e-9);
    expect(v.origin.y - REACH_TOP * v.H - b.top).toBeGreaterThanOrEqual(EDGE_CLEAR * v.H - 1e-9);
    // The band is centred.
    expect(v.origin.x).toBe(b.width / 2);
    for (const [x, y] of [[0, 0], [-0.42, 0.9874], [0.3, 0.5], [3, -2]]) {
      const p = lagoonToScreen(v, x, y), back = screenToLagoon(v, p.x, p.y);
      expect(Math.abs(back.x - x)).toBeLessThan(1e-9);
      expect(Math.abs(back.y - y)).toBeLessThan(1e-9);
    }
    // The camera covers exactly the board.
    const tl = lagoonToScreen(v, v.camera.left, v.camera.top), br = lagoonToScreen(v, v.camera.right, v.camera.bottom);
    expect(tl.x).toBeCloseTo(0, 9); expect(tl.y).toBeCloseTo(0, 9);
    expect(br.x).toBeCloseTo(b.width, 9); expect(br.y).toBeCloseTo(b.height, 9);
  });
});
