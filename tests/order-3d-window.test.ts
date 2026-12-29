/**
 * order p1.09 (issue #505), design note order p1.01 section 3: fruit come into view through the playfield's top edge.
 * Falling fruit draw only below a clip plane through the camera and that edge, set each frame from the eased camera, on
 * the fruit's own cloned materials only, and off in the end view. Checked on the iPad mini held sideways, the iPhone 15
 * and a 320 × 800 web view, with the camera eased 0, 0.05 and 0.10 H short of where it will stand.
 */
import { describe, expect, it, vi } from 'vitest';
import { Matrix4, Vector3, type Material, type Mesh } from 'three';
import { defaultLook } from '../src/islander/look';
import { followBottom, spawnBottom } from '../src/arcade/games/tall-order/order/camera';
import type { OrderFruit, OrderState } from '../src/arcade/games/tall-order/order/engine';
import { FRUIT_KINDS } from '../src/arcade/games/tall-order/order/levels';
import { FRUIT_SIZE } from '../src/arcade/games/tall-order/order/tuning';
import { StandWorld } from '../src/arcade/games/tall-order/three/StandWorld';
import { cameraPose } from '../src/arcade/games/tall-order/three/view';
import { fruitWindow, inWindow } from '../src/arcade/games/tall-order/three/window';
import { framingOf, roundAt, toScreen, towerOf, type OrderView } from './helpers/order-3d';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const VIEWS: readonly OrderView[] = [
  { label: 'iPad mini sideways', w: 1133, h: 744, top: 24, bottom: 20 },
  { label: 'iPhone 15 upright', w: 393, h: 852, top: 59, bottom: 34 },
  { label: '320 × 800 web view', w: 320, h: 800, top: 0, bottom: 0 },
];
/** How far short of its follow target the eased camera stands: no ease, mid-ease, and the most a catch's ease moves. */
const OFFSETS = [0, 0.05, 0.1];
/** Ten fruit caught: the camera has climbed, so a catch's ease moves it. */
const CAUGHT = 10;

/** A round mid-ease: the camera `offset` short of its follow target, with `fruit` falling. */
function easing(offset: number, fruit: OrderFruit[] = []): OrderState {
  const s = roundAt(0, towerOf(CAUGHT));
  return { ...s, camera: { from: followBottom(CAUGHT) - offset, at: s.tick }, fruit };
}
const fruitAt = (n: number, x: number, bottom: number, tick: number): OrderFruit => ({ n, kind: FRUIT_KINDS[n % 6], order: 0, x, at: tick, from: bottom, fall: 0.32, tag: 'needed' });

describe('the falling-fruit window', () => {
  it('test 1: points on the plane at z = -0.1, 0 and +0.1 H land on the playfield\'s top within 0.5 pt', () => {
    const world = new StandWorld(defaultLook);
    for (const v of VIEWS) for (const offset of OFFSETS) {
      const f = framingOf(v);
      world.update({ state: easing(offset), framing: f, reducedMotion: true, dt: 0 });
      const n = world.window.normal, c = world.window.constant, cam = world.bottom;
      expect(cam).toBeCloseTo(followBottom(CAUGHT) - offset, 12);
      for (const z of [-0.1, 0, 0.1]) for (const x of [-0.26, 0, 0.26]) {
        const y = -(n.z * z + c) / n.y, s = toScreen(world, f, new Vector3(x, y, z));
        expect(Math.abs(s.y - f.fieldTop), `${v.label}, ease ${offset}, z ${z}`).toBeLessThanOrEqual(0.5);
      }
      // Planted fault: a flat world plane, y = the playfield's top, misses by points at the fruit's front and back.
      const flat = toScreen(world, f, new Vector3(0, cam + 1, 0.1));
      expect(Math.abs(flat.y - f.fieldTop), v.label).toBeGreaterThan(0.5);
    }
    world.dispose();
  });

  it('test 2: at the tick a fruit spawns, its bottom at the fruit plane lies on or above the plane', () => {
    for (const v of VIEWS) for (const offset of OFFSETS) {
      const f = framingOf(v), cam = followBottom(CAUGHT) - offset, pose = cameraPose(f, cam), w = fruitWindow(pose, cam);
      for (const x of [-0.12, 0, 0.12]) {
        const bottom = spawnBottom(CAUGHT), side = w.normal[1] * bottom + w.constant;
        expect(side, `${v.label}, ease ${offset}`).toBeLessThanOrEqual(1e-12);
        // At no ease the bottom sits on the edge; a round fruit's back may dip under it by at most r(1 - cos α).
        const alpha = Math.atan2(Math.abs(w.normal[2]), Math.abs(w.normal[1])), sliver = (FRUIT_SIZE / 2) * (1 - Math.cos(alpha));
        expect(sliver).toBeLessThan(0.01);
        expect(inWindow(w, x, bottom - 1e-9, 0)).toBe(offset === 0);
      }
    }
  });

  it('test 3: no kept part of any falling fruit ever draws above the playfield\'s top or into the top inset, mid-ease', () => {
    const world = new StandWorld(defaultLook), m = new Matrix4(), p = new Vector3();
    for (const v of VIEWS) for (const offset of OFFSETS) {
      const f = framingOf(v), spawn = spawnBottom(CAUGHT);
      const fruit = Array.from({ length: 8 }, (_, i) => fruitAt(i, -0.12 + i * 0.034, spawn - i * 0.02, 2000));
      world.update({ state: easing(offset, fruit), framing: f, reducedMotion: true, dt: 0 });
      let kept = 0;
      for (const kind of FRUIT_KINDS) {
        const mesh = world.fruit[kind].lit, pos = mesh.geometry.getAttribute('position');
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, m);
          for (let k = 0; k < pos.count; k++) {
            p.fromBufferAttribute(pos, k).applyMatrix4(m);
            if (world.window.distanceToPoint(p) < 0) continue;
            kept++;
            const s = toScreen(world, f, p);
            expect(s.y, `${v.label}, ease ${offset}`).toBeGreaterThanOrEqual(f.fieldTop - 0.5);
            expect(s.y, `${v.label}, ease ${offset}`).toBeGreaterThanOrEqual(f.insets.top);
          }
        }
      }
      expect(kept, `${v.label}, ease ${offset}`).toBeGreaterThan(0);
    }
    world.dispose();
    // Planted fault: with the plane off, every vertex is kept, and the spawning fruit's top draws above the edge.
  });

  it('test 4: only the fruit\'s own materials carry the plane, and the end view turns it off', () => {
    const world = new StandWorld(defaultLook), f = framingOf(VIEWS[0]);
    world.update({ state: easing(0.05, [fruitAt(0, 0, 1, 2000)]), framing: f, reducedMotion: true, dt: 0 });
    const clipped = new Set<Material>();
    world.scene.traverse(o => { const mat = (o as Mesh).material as Material | undefined; if (mat && mat.clippingPlanes?.length) clipped.add(mat); });
    expect([...clipped]).toEqual(expect.arrayContaining([world.fruitLit, world.fruitInk]));
    expect(clipped.size).toBe(2);
    for (const shared of [world.materials.lit, world.materials.ink, world.materials.shadow, world.materials.glow]) expect(shared.clippingPlanes?.length ?? 0).toBe(0);
    // The Islander, the palms and the tray draw with the scene's shared materials, never the clipped ones.
    for (const part of [world.islanderRoot, world.palms, world.tray]) part.traverse(o => { const mat = (o as Mesh).material; if (mat) expect(clipped.has(mat as Material)).toBe(false); });
    world.update({ state: easing(0.05, [fruitAt(0, 0, 1, 2000)]), framing: f, reducedMotion: true, dt: 0, end: { bottomH: 0, zoom: 1, x: 0, dip: 0, far: false, walk: 0, cheer: -1, t: 0 } });
    expect(world.fruitLit.clippingPlanes ?? []).toHaveLength(0);
    expect(world.fruitInk.clippingPlanes ?? []).toHaveLength(0);
    world.update({ state: easing(0.05), framing: f, reducedMotion: true, dt: 0 });
    expect(world.fruitLit.clippingPlanes).toEqual([world.window]);
    world.dispose();
    // Planted fault: the plane set on the scene's shared lit material clips the Islander's head above the edge: this fails.
  });
});
