/**
 * order p1.19: the 3D beach's own parts of the native fixes from gate a2.
 *
 * - F3, the iPhone horizon: the sand and sea were two triangles each, 40 H wide. On a narrow iPhone view their far
 *   corners sat dozens of view-widths past the screen's edges, and the iOS Simulator's GL drew them as a tilted wedge
 *   (gate a2, `video/sheets-iphone-w1-1/`). The ground is now cut into tiles no wider than GROUND_TILE, so every
 *   triangle stays near the view's own size and the horizon is level everywhere.
 * - F2, a turned iPad: every frame the camera's aspect and field of view follow the board's framing, so after a turn
 *   and back the beach is drawn for the screen it is on. (The GL drawing buffer's own size is the shared stage's: see
 *   the slot request for kit3d/GLStage.tsx.)
 * - The #641 follow-up N1: a miss pushed out of the engine's twelve sinks smoothly into the sand over 0.4 s.
 */
import { describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera, Vector3, Vector4, type BufferGeometry } from 'three';
import { defaultLook } from '../src/islander/look';
import { FRUIT_KINDS } from '../src/arcade/games/tall-order/order/levels';
import { FRUIT_SIZE } from '../src/arcade/games/tall-order/order/tuning';
import { SAND_DEPTH, SINK_SECONDS } from '../src/arcade/games/tall-order/three/alive';
import { GROUND_TILE, SAND_NEAR, SAND_WIDE, sandGeometry } from '../src/arcade/games/tall-order/three/pieces';
import { StandWorld } from '../src/arcade/games/tall-order/three/StandWorld';
import { cameraPose } from '../src/arcade/games/tall-order/three/view';
import { framingOf, roundAt, towerOf, viewNamed } from './helpers/order-3d';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** Every triangle of a geometry, as three corners. */
function triangles(g: BufferGeometry): Vector3[][] {
  const p = g.getAttribute('position'), index = g.getIndex(), out: Vector3[][] = [];
  const at = (i: number) => new Vector3().fromBufferAttribute(p, i);
  const n = index ? index.count : p.count;
  for (let i = 0; i < n; i += 3) out.push([0, 1, 2].map(k => at(index ? index.getX(i + k) : i + k)));
  return out;
}

describe('F3: the ground is level on every screen', () => {
  it('no ground triangle is wider or deeper than a tile, so none reaches far past a narrow view', () => {
    const tris = triangles(sandGeometry());
    let widest = 0, deepest = 0;
    for (const t of tris) {
      widest = Math.max(widest, Math.max(...t.map(v => v.x)) - Math.min(...t.map(v => v.x)));
      deepest = Math.max(deepest, Math.max(...t.map(v => v.z)) - Math.min(...t.map(v => v.z)));
    }
    expect(GROUND_TILE).toBe(0.5);
    expect(widest).toBeLessThanOrEqual(GROUND_TILE + 1e-9);
    expect(deepest).toBeLessThanOrEqual(GROUND_TILE + 1e-9);
    // Still the whole beach: as wide as before, and still well under the 120,000-triangle budget.
    const xs = tris.flat().map(v => v.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(SAND_WIDE, 9);
    expect(tris.length).toBeLessThan(2000);
    // Planted fault: the old planes (one segment each way) have triangles 40 H wide: the first check fails.
  });

  it('how far the old corners reached past the view: the iPhone\'s far wider than the iPad\'s (the numbers in the PR)', () => {
    const report: string[] = [];
    const reach: Record<string, number> = {};
    for (const label of ['iPhone 15 upright', 'iPhone SE upright', 'iPad mini upright', 'iPad mini sideways']) {
      const f = framingOf(viewNamed(label)), pose = cameraPose(f, 0), camera = new PerspectiveCamera(pose.fov, pose.aspect, 0.1, 40);
      camera.position.set(pose.x, pose.y, pose.z);
      camera.updateMatrixWorld(true);
      camera.updateProjectionMatrix();
      // The old sand plane's near right corner, in clip space, then its distance past the view's edge in view widths.
      const world = new StandWorld(defaultLook);
      world.update({ state: roundAt(0), framing: f, reducedMotion: true, dt: 0 });
      const y = world.sand.position.y;
      world.dispose();
      const clip = new Vector4(SAND_WIDE / 2, y, SAND_NEAR, 1).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
      reach[label] = clip.x / clip.w;
      report.push(`${label}: x/w ${reach[label].toFixed(1)}`);
    }
    console.log('old sand corner, in view half-widths:', report.join('; '));
    expect(reach['iPhone 15 upright']).toBeGreaterThan(reach['iPad mini upright']);
  });
});

describe('F2: after a turn, the camera follows the screen', () => {
  it('upright, sideways and upright again: the camera\'s aspect, field of view and projection are the new screen\'s each time', () => {
    const world = new StandWorld(defaultLook);
    const upright = framingOf(viewNamed('iPad mini upright')), sideways = framingOf(viewNamed('iPad mini sideways'));
    const state = roundAt(0.05, towerOf(6));
    for (const f of [upright, sideways, upright, sideways, upright]) {
      world.update({ state, framing: f, reducedMotion: false, dt: 1 / 60 });
      const pose = cameraPose(f, world.bottom), c = world.camera;
      expect(c.aspect).toBeCloseTo(f.width / f.height, 12);
      expect(c.fov).toBeCloseTo(pose.fov, 9);
      // The projection was rebuilt for it: the same as a fresh camera made for this screen.
      const fresh = new PerspectiveCamera(pose.fov, pose.aspect, c.near, c.far);
      fresh.updateProjectionMatrix();
      c.projectionMatrix.elements.forEach((e, i) => expect(e).toBeCloseTo(fresh.projectionMatrix.elements[i], 9));
      // Nothing is drawn above the playfield's top: the window plane passes through the camera and the top edge.
      expect(c.position.y).toBeCloseTo(pose.y, 12);
    }
    world.dispose();
    // Planted fault: a camera that keeps its first aspect (the squeeze in gate a2's ipad-turn-6) fails the first check
    // on the sideways frame.
  });
});

describe('N1 (#641 follow-up): the oldest miss sinks smoothly away', () => {
  it('sampled every frame: it goes down and shrinks steadily from where it lay, is under the sand before it goes, and goes after 0.4 s', () => {
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('web 390'));
    const base = roundAt(0, towerOf(2)), sand = Array.from({ length: 12 }, (_, i) => ({ kind: FRUIT_KINDS[(i % 5) + 1], x: -0.12 + i * 0.02 }));
    // The oldest kept miss is the only mango, so its instance is found by kind.
    sand[0] = { kind: 'mango', x: -0.12 };
    const s0 = { ...base, missed: 12, sand };
    world.update({ state: s0, framing: f, reducedMotion: false, dt: 1 / 60 });
    const mango = () => {
      const mesh = world.fruit.mango.lit, out: { y: number; scale: number; z: number }[] = [];
      const m = mesh.instanceMatrix;
      for (let i = 0; i < mesh.count; i++) {
        const e = m.array.slice(i * 16, i * 16 + 16);
        out.push({ y: e[13], z: e[14], scale: Math.hypot(e[0], e[1], e[2]) });
      }
      return out.filter(p => Math.abs(p.z - SAND_DEPTH) < 1e-9);
    };
    const lying = mango();
    expect(lying).toHaveLength(1);
    const s1 = { ...s0, tick: s0.tick + 4, missed: 13, sand: [...sand.slice(1), { kind: 'lime' as const, x: 0.11 }] };
    const sandY = world.sand.position.y, samples: { y: number; scale: number }[] = [];
    let goneAt = -1;
    for (let i = 0; i <= 40; i++) {
      world.update({ state: { ...s1, tick: s1.tick + 4 * i }, framing: f, reducedMotion: false, dt: i === 0 ? 0 : 1 / 60 });
      const now = mango();
      if (!now.length) { goneAt = i; break; }
      samples.push(now[0]);
    }
    // It starts where it lay, whole.
    expect(samples[0].y).toBeCloseTo(lying[0].y, 9);
    expect(samples[0].scale).toBeCloseTo(1, 9);
    // Every frame it is lower and smaller than the one before, by no more than a frame's share of the sink.
    const step = 1 / 60 / SINK_SECONDS;
    for (let i = 1; i < samples.length; i++) {
      expect(samples[i].y).toBeLessThan(samples[i - 1].y);
      expect(samples[i].scale).toBeLessThan(samples[i - 1].scale);
      expect(samples[i - 1].scale - samples[i].scale).toBeLessThanOrEqual(step + 1e-6);
      expect(samples[i - 1].y - samples[i].y).toBeLessThanOrEqual(step * FRUIT_SIZE / 2 + 1e-6);
    }
    // Its last drawn frame: its top (at most half a fruit over its middle, as it has shrunk) is under the sand's top.
    const last = samples[samples.length - 1];
    expect(last.y + (FRUIT_SIZE / 2) * last.scale).toBeLessThan(sandY + FRUIT_SIZE * 0.1);
    // It goes once the 0.4 s sink is over: after 24 frames at 60 a second (25 when the clock's sum rounds just under).
    expect(goneAt).toBeGreaterThanOrEqual(Math.round(SINK_SECONDS * 60));
    expect(goneAt).toBeLessThanOrEqual(Math.round(SINK_SECONDS * 60) + 1);
    world.dispose();
    // Planted fault: a miss dropped at once when pushed out (no sink) is gone on the first frame: the 0.4 s check fails.
  });
});
