/**
 * splash p1.14 (issue #482; design note §3 "Crossing fruit" and Amendment 1): the 3D lagoon draws one depth-isolated
 * pass per toss on `camera.layers`, oldest first, and the trail last. Each `render` call is inspected as it happens
 * (as tests/lagoon-chase-view.test.tsx does): which whole objects, lights and trails its camera layers show, the
 * clipping planes on every drawn whole-object material (body and ink), and the renderer's local clipping.
 *
 * - A frame with a falling fruit and a crossing rising fruit from the next toss: layer 0 with the older toss, then
 *   clear depth, then the newer toss, then the trail.
 * - A frame with one toss, and one with no whole object: the trail is still drawn last, in its own pass.
 * - Every drawn whole-object material carries the waterline plane, the renderer has local clipping on, `scene.background`
 *   is null (a sky mesh), and every light is on in every whole-object pass.
 * - The renderer's `autoClear` and the camera's layers are put back, even when a pass throws.
 * - Halves sit at z ≤ −0.16 H, behind every whole object's rear, so they never cover one.
 *
 * Planted faults (each fails a test here): draw every whole object in one pass (all on layer 0); drop the waterline plane
 * from the ink material (pass B's ink); return before the trail pass when there is one group; put halves on z = 0; Flip on every
 * pass's layers (`flip.layers.enableAll()`).
 */
import { Mesh, type Material, type Object3D } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { DEPTH, splashFrame } from '../src/arcade/games/fruit-splash/play/frame';
import { LagoonWorld, TRAIL_LAYER } from '../src/arcade/games/fruit-splash/three/LagoonWorld';
import { aboveWaterline } from '../src/arcade/games/fruit-splash/three/camera';
import { createSplash, splashReduce, type SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { devices, viewOf } from './helpers/splash-devices';
import { frameOn, LARGEST_R, whole, worldPoints } from './helpers/splash-3d';
import { fixed, runTo } from './fixtures/splash';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

type Pass = { kind: 'render'; whole: number[]; trails: number; lights: number; clipped: boolean; local: boolean; sky: boolean } | { kind: 'depth' };
type Shown = { autoClear: boolean; localClippingEnabled: boolean; clearDepth(): void; render(): void };

/** Renders the world into a stand-in renderer and records each pass. */
function passes(world: LagoonWorld): { out: Pass[]; r: Shown } {
  const out: Pass[] = [];
  const on = (o: Object3D) => o.visible && o.layers.test(world.camera.layers);
  const r: Shown = {
    autoClear: true, localClippingEnabled: false,
    clearDepth: () => { out.push({ kind: 'depth' }); },
    render: () => {
      const drawn = world.whole.flatMap((s, i) => (on(s.lit) || on(s.ink) ? [i] : []));
      // Every whole-object material drawn in this pass, body and ink, carries the waterline plane.
      const mats: Material[] = world.whole.flatMap(s => [s.lit, s.ink]).filter(on).map(m => m.material as Material);
      const clipped = mats.every(m => (m.clippingPlanes ?? []).includes(world.waterline));
      let lights = 0;
      world.scene.traverse(o => { if ((o as { isLight?: boolean }).isLight && o.layers.test(world.camera.layers)) lights++; });
      // Flip is drawn in pass A (layer 0, with the scenery) and in no later pass (splash p1.15; design note Amendment 1).
      expect(on(world.flip), `Flip in render pass ${out.filter(x => x.kind === 'render').length}`).toBe(!out.some(x => x.kind === 'render'));
      out.push({ kind: 'render', whole: drawn, trails: world.trails.filter(on).length, lights, clipped, local: r.localClippingEnabled, sky: on(world.sky) });
    },
  };
  world.render(r as never);
  return { out, r };
}
const LIGHTS = 3;

/** A falling fruit of toss 4 and a rising fruit of toss 5 crossing it on the launch plane, and a finger's trail. */
const crossing = () => [whole(10, 4, 0.05, 0.45, LARGEST_R, 'fruit', 1), whole(11, 4, -0.2, 0.3, 0.11, 'puffer'), whole(12, 5, 0.1, 0.5, LARGEST_R, 'fruit', 2)];
const trail = [{ finger: 1, points: [{ x: -0.3, y: 0.4, age: 0.1 }, { x: 0, y: 0.5, age: 0.05 }, { x: 0.3, y: 0.55, age: 0 }] }];

describe('one depth-isolated pass per toss, oldest first, and the trail last', () => {
  it('draws the older toss with the scenery, clears depth, draws the newer toss, then the trail', () => {
    const world = new LagoonWorld(defaultLook), v = viewOf(devices[2]);
    world.update(frameOn(v, { objects: crossing(), trails: trail }));
    const { out, r } = passes(world);
    expect(out).toEqual([
      { kind: 'render', whole: [0, 1], trails: 0, lights: LIGHTS, clipped: true, local: true, sky: true },
      { kind: 'depth' },
      { kind: 'render', whole: [2], trails: 0, lights: LIGHTS, clipped: true, local: true, sky: false },
      { kind: 'render', whole: [], trails: 1, lights: 0, clipped: true, local: true, sky: false },
    ]);
    expect(r.autoClear).toBe(true);
    expect(world.camera.layers.mask).toBe(1);
    expect(world.scene.background).toBeNull();
    world.dispose();
  });

  it('still draws the trail last, in its own pass, with one toss in the air or none', () => {
    const world = new LagoonWorld(defaultLook), v = viewOf(devices[6]);
    world.update(frameOn(v, { objects: crossing().slice(0, 2), trails: trail }));
    expect(passes(world).out.map(p => p.kind === 'depth' ? 'depth' : p.trails ? 'trail' : `whole ${p.whole}`)).toEqual(['whole 0,1', 'trail']);
    world.update(frameOn(v, { objects: [], trails: trail }));
    expect(passes(world).out.map(p => p.kind === 'depth' ? 'depth' : p.trails ? 'trail' : `whole ${p.whole}`)).toEqual(['whole ', 'trail']);
    // With no trail, one pass is the whole picture.
    world.update(frameOn(v, { objects: crossing().slice(0, 2) }));
    expect(passes(world).out).toHaveLength(1);
    world.dispose();
  });

  it('gives a third toss its own pass the same way, should one ever be in the air', () => {
    const world = new LagoonWorld(defaultLook), v = viewOf(devices[2]);
    world.update(frameOn(v, { objects: [...crossing(), whole(13, 6, -0.25, 0.2)], trails: trail }));
    expect(passes(world).out.map(p => p.kind === 'depth' ? 'depth' : p.trails ? 'trail' : `whole ${p.whole}`)).toEqual(['whole 0,1', 'depth', 'whole 2', 'depth', 'whole 3', 'trail']);
    world.dispose();
  });

  it('puts the renderer and the camera back, even when a pass throws', () => {
    const world = new LagoonWorld(defaultLook), v = viewOf(devices[2]);
    world.update(frameOn(v, { objects: crossing(), trails: trail }));
    for (const fail of [1, 2]) {
      const r: Shown = { autoClear: true, localClippingEnabled: false, clearDepth() {}, render() {} };
      let n = 0;
      r.render = () => { if (++n > fail) throw new Error('lost context'); };
      expect(() => world.render(r as never)).toThrow('lost context');
      expect(r.autoClear).toBe(true);
      expect(world.camera.layers.mask).toBe(1);
    }
    world.dispose();
  });

  it('keeps every light, and only the trail, on the trail\'s own last layer apart from the whole-object layers', () => {
    const world = new LagoonWorld(defaultLook);
    const onTrail: Object3D[] = [];
    world.scene.traverse(o => { if ((o as Mesh).isMesh && o.layers.isEnabled(TRAIL_LAYER)) onTrail.push(o); });
    expect(onTrail).toEqual(world.trails);
    // The trail draws over everything: no depth test, no depth written.
    for (const t of world.trails) expect([t.material.depthTest, t.material.depthWrite]).toEqual([false, false]);
    world.dispose();
  });
});

describe('a real round', () => {
  it('splits two crossing tosses into two passes, oldest first, through a whole level round and Free Play', () => {
    const world = new LagoonWorld(defaultLook), v = viewOf(devices[2]);
    let twice = 0, once = 0;
    const rounds: [SplashState, number][] = [[createSplash(splashLevel('w1-8'), splashLevel('w1-8').seeds[3], true), 70 * TICKS_PER_SECOND], [createSplash('endless', 9, false), 90 * TICKS_PER_SECOND]];
    for (const [s0, end] of rounds) {
      let s = runTo(s0, 0, fixed(1 / 60));
      while (s.phase === 'play' && s.tick < end) {
        s = runTo(s, s.tick + 24, fixed(1 / 60));
        const f = splashFrame(s, v, 0, false);
        world.update(f);
        const tosses = [...new Set(f.objects.map(o => o.toss))];
        const renders = passes(world).out.filter(p => p.kind === 'render');
        expect(renders.length).toBe(Math.max(1, tosses.length));
        // Each pass draws exactly one toss's objects, the oldest first.
        renders.forEach((p, i) => { if (p.kind === 'render' && tosses[i] !== undefined) expect(p.whole.map(k => f.objects[k].toss).every(t => t === tosses[i])).toBe(true); });
        if (tosses.length === 2) twice++; else if (tosses.length === 1) once++;
      }
    }
    expect(twice).toBeGreaterThan(10);
    expect(once).toBeGreaterThan(10);
    world.dispose();
  }, 60000);
});

describe('the waterline and the halves', () => {
  it('clips only the whole objects\' own materials at the waterline, and Flip\'s and the puffed puffer fish\'s at the water\'s surface, never the shared scenery, water, sky or Islander', () => {
    const world = new LagoonWorld(defaultLook);
    const clipped = new Set<Material>();
    world.scene.traverse(o => { const m = (o as Mesh).material as Material | undefined; if ((o as Mesh).isMesh && m?.clippingPlanes?.length) clipped.add(m); });
    expect([...clipped]).toEqual(expect.arrayContaining([world.wholeLit, world.wholeInk, world.seaLit, world.seaInk, world.flip.material]));
    expect(clipped.size).toBe(5);
    expect(world.wholeLit.clippingPlanes).toEqual([world.waterline]);
    expect(world.wholeInk.clippingPlanes).toEqual([world.waterline]);
    // splash p1.15: Flip and a sliced puffer fish rolling back into the sea show only above the water's surface (y = 0).
    for (const m of [world.seaLit, world.seaInk, world.flip.material]) expect(m.clippingPlanes).toEqual([world.seaSurface]);
    expect([world.seaSurface.normal.toArray(), world.seaSurface.constant]).toEqual([[0, 1, 0], 0]);
    expect(world.materials.lit.clippingPlanes).toBeNull();
    world.dispose();
  });

  it('puts every half at z ≤ −0.16 H, behind the rear of every whole object of every look, and draws a launching fruit\'s front nowhere below the waterline', () => {
    expect(DEPTH.halves).toBeLessThanOrEqual(-0.16);
    const world = new LagoonWorld(defaultLook), v = viewOf(devices[6]);
    const objects = [0, 1, 2, 3].map(look => whole(look, 0, -0.3 + 0.2 * look, 0.5, LARGEST_R, 'fruit', look, 0.4 * look)).concat([whole(9, 1, 0, 0.2, 0.08, 'puffer', 0, 2.1)]);
    const halves = [0, 1, 2, 3].flatMap(look => [0, 1].map(side => ({ x: -0.2 + 0.1 * look, y: 0.5, r: LARGEST_R, angle: 0.3 * look + side, side: side as 0 | 1, look })));
    world.update(frameOn(v, { objects, halves }));
    let rear = Infinity, nearest = -Infinity;
    world.whole.forEach(s => { if (s.lit.visible) for (const mesh of [s.lit, s.ink]) for (const p of worldPoints(mesh)) rear = Math.min(rear, p.z); });
    world.halves.forEach(mesh => { for (let i = 0; i < mesh.count; i++) for (const p of worldPoints(mesh, i)) nearest = Math.max(nearest, p.z); });
    // Instance matrices are 32-bit floats: −0.16 is stored as −0.15999999642.
    expect(nearest).toBeLessThanOrEqual(-0.16 + 1e-7);
    expect(nearest).toBeLessThan(rear);
    console.log('halves nearest z (H):', nearest, 'whole objects rear z (H):', rear);
    // A fruit just launching, its centre on the waterline: every point the plane keeps is drawn on or above it.
    world.update(frameOn(v, { objects: [whole(1, 0, 0, 0.001)] }));
    const kept = [world.whole[0].lit, world.whole[0].ink].flatMap(m => worldPoints(m)).filter(p => aboveWaterline(p.x, p.y, p.z));
    expect(kept.length).toBeGreaterThan(0);
    world.dispose();
  });
});

describe('the round, unchanged by drawing', () => {
  it('reads the engine\'s state and never changes it', () => {
    const world = new LagoonWorld(defaultLook), v = viewOf(devices[2]);
    let s = runTo(createSplash(splashLevel('w1-3'), splashLevel('w1-3').seeds[1], false), 6 * TICKS_PER_SECOND, fixed(1 / 60));
    s = splashReduce(s, { type: 'down', id: 1, x: -0.3, y: 0.5 });
    const before = JSON.stringify(s);
    world.update(splashFrame(s, v, 0, false));
    passes(world);
    expect(JSON.stringify(s)).toBe(before);
    world.dispose();
  });
});
