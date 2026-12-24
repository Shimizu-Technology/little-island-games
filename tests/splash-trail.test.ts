/**
 * splash p1.14 (issue #482; spec-fruit-splash "Trail and cut"): the finger trail shows the last 0.18 s, is gone 0.18 s
 * after the finger stops (or lifts), is about 0.04 H wide at the head and thin at the tail, and is the same for
 * everyone. Driven through the pure engine with real touches, then drawn by the 3D lagoon.
 *
 * Planted faults (each fails a test here): keep 0.25 s of trace instead of 0.18 s; forget a lifted finger's trail at
 * once (TrailMemory returning nothing); draw the head 0.06 H wide; tie the trail's colour to the Islander's look.
 */
import { BufferAttribute } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { splashFrame } from '../src/arcade/games/fruit-splash/play/frame';
import { TRAIL_HEAD, TRAIL_SECONDS, TRAIL_TICKS, TrailMemory, trailRibbon, trailWidth } from '../src/arcade/games/fruit-splash/play/trail';
import { LagoonWorld } from '../src/arcade/games/fruit-splash/three/LagoonWorld';
import { splashReduce, type SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { devices, viewOf } from './helpers/splash-devices';
import { toScreen } from './helpers/splash-3d';
import { down, fixed, move, round, runTo, up } from './fixtures/splash';
import { Vector3 } from 'three';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** A finger down low on the left, sweeping right along the bottom (below every fruit) a sample every 4 ticks (60 Hz). */
function sweep(ticks: number): SplashState {
  let s = runTo(round(3), 30, fixed(1 / 60));
  s = splashReduce(s, down(1, -0.4, 0.05));
  for (let k = 1; k * 4 <= ticks; k++) {
    s = runTo(s, s.tick + 4, fixed(1 / 60));
    s = splashReduce(s, move(1, -0.4 + 0.004 * k, 0.05 + 0.0005 * k));
  }
  return s;
}
const view = viewOf(devices[2]);

describe('the trail', () => {
  it('has the issue\'s numbers: 0.18 s long, 0.04 H wide at the head, nothing at the tail', () => {
    expect(TRAIL_SECONDS).toBe(0.18);
    expect(TRAIL_TICKS).toBe(Math.round(0.18 * TICKS_PER_SECOND));
    expect(TRAIL_HEAD).toBe(0.04);
    expect(trailWidth(0)).toBe(0.04);
    expect(trailWidth(0.09)).toBeCloseTo(0.02, 12);
    expect(trailWidth(0.18)).toBe(0);
    for (let a = 0; a < 0.18; a += 0.01) expect(trailWidth(a + 0.01)).toBeLessThan(trailWidth(a));
  });

  it('shows the moving finger\'s last 0.18 s, and nothing older', () => {
    const s = sweep(120), f = splashFrame(s, view, 0, false);
    expect(f.trails).toHaveLength(1);
    const ages = f.trails[0].points.map(p => p.age);
    expect(Math.min(...ages)).toBe(0);
    expect(Math.max(...ages)).toBeLessThanOrEqual(0.18 + 1e-12);
    // It spans the whole 0.18 s: the oldest sample shown is within one sample (4 ticks) of 0.18 s.
    expect(Math.max(...ages)).toBeGreaterThan(0.18 - 4 / TICKS_PER_SECOND);
  });

  it('is gone 0.18 s after the finger stops still, and 0.18 s after it lifts', () => {
    const still = sweep(80), stop = still.tick;
    const at = (s: SplashState, lifted: TrailMemory) => splashFrame(s, view, 0, false, lifted.see(s)).trails.filter(t => t.points.length > 1);
    // Stopped still, finger down: shrinking, then nothing from 0.18 s on.
    const m1 = new TrailMemory();
    let s = still;
    m1.see(s);
    s = runTo(s, stop + TRAIL_TICKS - 4, fixed(1 / 60));
    expect(at(s, m1)).toHaveLength(1);
    s = runTo(s, stop + TRAIL_TICKS + 1, fixed(1 / 60));
    expect(at(s, m1)).toHaveLength(0);
    // Lifted: the engine forgets the finger at once, and the memory keeps its trail fading for the same 0.18 s.
    const m2 = new TrailMemory();
    let l = still;
    m2.see(l);
    l = splashReduce(l, up(1));
    expect(l.hands.fingers).toHaveLength(0);
    expect(at(l, m2)).toHaveLength(1);
    l = runTo(l, stop + TRAIL_TICKS - 4, fixed(1 / 60));
    const fading = at(l, m2);
    expect(fading).toHaveLength(1);
    expect(Math.min(...fading[0].points.map(p => p.age))).toBeGreaterThan(0.18 - 5 / TICKS_PER_SECOND);
    l = runTo(l, stop + TRAIL_TICKS + 1, fixed(1 / 60));
    expect(at(l, m2)).toHaveLength(0);
  });

  it('draws about 0.04 H wide at the head and thin at the tail, the same on every device and for every look', () => {
    const s = sweep(120), plain = new LagoonWorld(defaultLook), dressed = new LagoonWorld({ ...defaultLook, hairStyle: 'afro-puffs', hat: 'captain-cap', outfit: 'skirt-tee' });
    for (const d of devices) {
      const v = viewOf(d), f = splashFrame(s, v, 0, false);
      plain.update(f);
      dressed.update(f);
      const mesh = plain.trails[0], pos = mesh.geometry.getAttribute('position') as BufferAttribute;
      const n = mesh.geometry.drawRange.count / 12 + 1;
      const edge = (k: number, e: number) => toScreen(plain, v, new Vector3(pos.getX(3 * k + e), pos.getY(3 * k + e), pos.getZ(3 * k + e)));
      const width = (k: number) => Math.hypot(edge(k, 0).x - edge(k, 2).x, edge(k, 0).y - edge(k, 2).y) / v.H;
      expect(width(n - 1), d.label).toBeCloseTo(0.04, 3);
      expect(width(0), d.label).toBeLessThan(0.04 * 0.15);
      // The same for everyone: what the trail draws does not depend on the Islander's look.
      const other = dressed.trails[0].geometry;
      expect(Array.from((other.getAttribute('position') as BufferAttribute).array)).toEqual(Array.from(pos.array));
      expect(Array.from((other.getAttribute('color') as BufferAttribute).array)).toEqual(Array.from((mesh.geometry.getAttribute('color') as BufferAttribute).array));
      expect(other.drawRange.count).toBe(mesh.geometry.drawRange.count);
    }
    plain.dispose();
    dressed.dispose();
  });

  it('draws nothing for a trail of fewer than two points', () => {
    const out = new Float32Array(16);
    expect(trailRibbon([], out, 4)).toBe(0);
    expect(trailRibbon([{ x: 0, y: 0, age: 0 }], out, 4)).toBe(0);
    expect(trailRibbon([{ x: 0, y: 0, age: 0.01 }, { x: 0.1, y: 0, age: 0 }], out, 4)).toBe(2);
  });
});
