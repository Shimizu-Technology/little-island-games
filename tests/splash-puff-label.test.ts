/**
 * splash p1.21: a sliced puffer fish's −3 stands fully clear of the puffed fish, so its minus never sits in the spikes
 * and a child never reads it as "3", and it reads on every sky.
 *
 * - **Clear of the fish.** On every screen, for puffer fish cut across the band and up to the highest reach, through the
 *   whole time the −3 shows (frame by frame at 60 Hz): the puffed fish, drawn by the real lagoon through the real camera
 *   (its lit body and its ink outline), and the label's box, outline included, never meet. The label stands above the
 *   fish with at least `PUFF_LABEL_GAP` − 1 points of sky between, or, where the screen has no room above, as far beside
 *   it, toward the band's middle. It stays on screen. The box holds the digits at the largest font scale the label allows.
 * - **It reads on every sky.** Its dark outline is at least 4.5:1 against every step of the day and sunset skies, its
 *   light digits at least 4.5:1 against every step of the night's, and the digits at least 7:1 against their outline.
 *
 * Planted fault (fails here): the old placement, 0.1 H + 24 pt above the cut with the line's height below it, puts the
 * minus in the puffed fish's top spikes at the hit pose.
 */
import { describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { timesOfDay } from '../src/home/atmosphere';
import { LagoonWorld, PUFF_GROW, PUFF_GROW_SECONDS } from '../src/arcade/games/fruit-splash/three/LagoonWorld';
import { INK } from '../src/arcade/games/fruit-splash/three/pieces';
import { LAGOON_SKIES } from '../src/arcade/games/fruit-splash/three/sky';
import { PUFF_SECONDS } from '../src/arcade/games/fruit-splash/play/frame';
import { PUFFER_SIZE, REACH_TOP } from '../src/arcade/games/fruit-splash/splash/tuning';
import { lagoonToScreen, screenToLagoon, type SplashView } from '../src/arcade/games/fruit-splash/play/view';
import { PUFF_DIGITS, PUFF_INK, PUFF_LABEL_GAP, PUFF_LABEL_GROW, PUFF_LABEL_HEIGHT, PUFF_LABEL_INK, PUFF_LABEL_LINE, PUFF_LABEL_SCALE, PUFF_OUTLINE, puffLabelBox, type PuffLabelBox } from '../src/arcade/games/fruit-splash/play/puffLabel';
import { contrast, rgb } from './helpers/crossing-colour';
import { devices, viewOf } from './helpers/splash-devices';
import { frameOn, screenBox, type Box } from './helpers/splash-3d';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** Where the puffed fish is cut: across the band (its whole width, the fish inside it), from low over the water to the highest reach. */
function cutsOn(v: SplashView) {
  const half = (v.band.width / 2) / v.H - PUFFER_SIZE / 2, mid = screenToLagoon(v, v.band.x + v.band.width / 2, 0).x;
  // Just left of the middle too: there the label goes to the fish's right.
  return [mid - half, mid - 1e-3, mid, mid + half].flatMap(x => [0.15, 0.5, 0.8, REACH_TOP].map(y => ({ x, y })));
}
/** Every test screen, and the upright iPads again at text 1.2 (just over the largest the label allows). */
const uprightAt12 = [...new Map(devices.filter(d => d.height > d.width && !d.narrow).map(d => [d.label.replace(/, text [\d.]+$/, ''), d] as const)).entries()]
  .map(([label, d]) => ({ ...d, label: `${label}, text 1.2`, fontScale: 1.2 }));
const screens = [...devices, ...uprightAt12];
const AGES = Array.from({ length: Math.floor(PUFF_SECONDS * 60) + 1 }, (_, k) => Math.min(PUFF_SECONDS - 1e-6, k / 60));

/** How far apart the label's box (outline included) and the drawn fish stand, in points: negative where they meet. */
function clearance(label: PuffLabelBox, fish: Box): number {
  const top = label.top - PUFF_OUTLINE, bottom = label.top + label.height + PUFF_OUTLINE;
  const left = label.left - PUFF_OUTLINE, right = label.left + label.width + PUFF_OUTLINE;
  if (label.side === 0) return fish.minY - bottom;
  // Beside it: apart across, or else apart up and down.
  return Math.max(label.side > 0 ? left - fish.maxX : fish.minX - right, fish.minY - bottom, top - fish.maxY);
}

/** The fish as drawn at `age` after a cut at `at`. */
function fishAt(world: LagoonWorld, v: SplashView, at: { x: number; y: number }, age: number): Box {
  world.update({ ...frameOn(v), puffs: [{ x: at.x, y: at.y, age }] });
  return screenBox(world, v, [world.puffs[0].lit, world.puffs[0].ink]);
}

/** The placement before p1.21: its top 0.1 H + 24 pt above the cut, the line's height below. */
function oldLabel(v: SplashView, at: { x: number; y: number }): PuffLabelBox {
  const p = lagoonToScreen(v, at.x, at.y), w = 0.3 * v.H;
  return { left: p.x - w / 2, top: p.y - 0.1 * v.H - 24, width: w, height: PUFF_LABEL_LINE, side: 0 };
}

describe('the puffer fish −3', () => {
  it('uses the lagoon\'s own puff size and ink', () => {
    expect(PUFF_LABEL_GROW).toBe(PUFF_GROW);
    expect(PUFF_LABEL_INK).toBe(INK);
    expect(PUFF_LABEL_HEIGHT).toBeCloseTo(PUFF_LABEL_LINE * PUFF_LABEL_SCALE, 9);
  });

  it.each(screens.map(d => [d.label, d] as const))('%s: stands clear of the puffed fish, on screen, off the header and HUD, all the while it shows', (_, d) => {
    const world = new LagoonWorld(defaultLook), v = viewOf(d);
    const chrome = [v.header, v.score, v.finish, v.pause].filter((r): r is NonNullable<typeof r> => !!r);
    let worst = Infinity;
    for (const at of cutsOn(v)) {
      const label = puffLabelBox(v, at), o = PUFF_OUTLINE;
      // On screen and below the top inset, outline included.
      expect(label.top - o).toBeGreaterThanOrEqual(v.insets.top - 1e-9);
      expect(label.top + label.height + o).toBeLessThanOrEqual(v.height + 1e-9);
      expect(label.left - o).toBeGreaterThanOrEqual(-1e-9);
      expect(label.left + label.width + o).toBeLessThanOrEqual(v.width + 1e-9);
      // Never over the shared header, the score, Finish or Pause.
      for (const r of chrome) {
        const apart = Math.max(r.x - (label.left + label.width + o), label.left - o - (r.x + r.width), r.y - (label.top + label.height + o), label.top - o - (r.y + r.height));
        expect(apart, `cut at ${at.x.toFixed(3)}, ${at.y.toFixed(3)}`).toBeGreaterThanOrEqual(-1e-9);
      }
      for (const age of AGES) worst = Math.min(worst, clearance(label, fishAt(world, v, at, age)));
    }
    expect(worst).toBeGreaterThanOrEqual(PUFF_LABEL_GAP - 1);
  });

  it('the old placement puts the minus in the top spikes at the hit pose (planted fault)', () => {
    for (const d of devices.filter(x => !x.narrow)) {
      const world = new LagoonWorld(defaultLook), v = viewOf(d), at = { x: 0, y: 0.5 };
      expect(clearance(oldLabel(v, at), fishAt(world, v, at, PUFF_GROW_SECONDS))).toBeLessThan(0);
    }
  });

  it.each(timesOfDay)('%s: reads against the sky', sky => {
    expect(contrast(rgb(PUFF_DIGITS), rgb(PUFF_INK))).toBeGreaterThanOrEqual(7);
    const against = sky === 'night' ? PUFF_DIGITS : PUFF_INK;
    for (const [, colour] of LAGOON_SKIES[sky].sky) expect(contrast(rgb(against), rgb(colour))).toBeGreaterThanOrEqual(4.5);
  });
});
