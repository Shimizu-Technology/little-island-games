/**
 * order p1.27b: the scenery climbs on every screen, the tray has sand under it, and missed fruit lie apart. Drawing and
 * framing only: nothing under order/ changes. Everything is measured through the scene's own camera.
 *
 * 1. On the upright phone (390 × 844), the iPad upright (820 × 1180) and sideways (1180 × 820) and the narrowest web
 *    view (320 × 800), the camera's view holds scenery at the start (the stand and a palm), mid-climb (1–2 H: palm
 *    tops) and at the top (beyond 2 H: clouds), and at every moment of a World 1 round something shows how high it is.
 * 2. With no bottom safe inset, the drawn tray's lowest point is at least TRAY_SAND (0.03 H) above the screen's bottom
 *    edge; with an inset, the line is still the inset plus 0.06 H up.
 * 3. Missed fruit lie apart: no two resting misses overlap at all, at most SAND_SHOWN lie at once, and every one lies
 *    behind the tray and the Islander.
 * 4. Falling fruit and the tower share the fruit plane (z = 0), in front of the Islander, as designed; the missed fruit
 *    lie behind both.
 *
 * Planted faults (run by hand, results in the PR): the old PALMS / STAND_AT fail block 1 on the phone and 320 views;
 * the old line (inset plus 0.06 H only) fails block 2 at 320 × 800; resting misses at the engine's x fail block 3.
 */
import { describe, expect, it, vi } from 'vitest';
import { Box3, Matrix4, Vector3, type InstancedMesh, type Mesh, type Object3D } from 'three';
import { defaultLook } from '../src/islander/look';
import type { OrderState } from '../src/arcade/games/tall-order/order/engine';
import { FRUIT_KINDS } from '../src/arcade/games/tall-order/order/levels';
import { TRAY_RANGE } from '../src/arcade/games/tall-order/order/tuning';
import { orderFraming, type OrderFraming } from '../src/arcade/games/tall-order/play/framing';
import { crownsGeometry } from '../src/arcade/games/tall-order/three/pieces';
import { REST_GAP, SAND_SHOWN } from '../src/arcade/games/tall-order/three/sandRest';
import { StandWorld } from '../src/arcade/games/tall-order/three/StandWorld';
import { EDGE_CLEAR, TRAY_SAND } from '../src/arcade/games/tall-order/three/view';
import { faceBox, roundAt, towerOf } from './helpers/order-3d';
import { play } from './helpers/order-driver';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** The four aspects the brief names, with their usual safe areas (the web view has none). */
const ASPECTS = [
  { label: 'phone 390 × 844', w: 390, h: 844, top: 47, bottom: 34 },
  { label: 'iPad upright 820 × 1180', w: 820, h: 1180, top: 24, bottom: 20 },
  { label: 'iPad sideways 1180 × 820', w: 1180, h: 820, top: 24, bottom: 20 },
  { label: 'web 320 × 800', w: 320, h: 800, top: 0, bottom: 0 },
] as const;
const frameOf = (a: (typeof ASPECTS)[number] | { w: number; h: number; top: number; bottom: number }) => orderFraming(a.w, a.h, { top: a.top, bottom: a.bottom, left: 0, right: 0 }, 1, false);

/** How much of a box (world) is drawn on screen, as a share of its drawn area (0: none). */
function shownShare(world: StandWorld, b: Box3): number {
  const cam = world.camera, pts: Vector3[] = [];
  for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) pts.push(new Vector3(x, y, z).project(cam));
  const x0 = Math.min(...pts.map(p => p.x)), x1 = Math.max(...pts.map(p => p.x)), y0 = Math.min(...pts.map(p => p.y)), y1 = Math.max(...pts.map(p => p.y));
  const area = (x1 - x0) * (y1 - y0);
  if (area <= 0) return 0;
  const w = Math.max(0, Math.min(1, x1) - Math.max(-1, x0)), h = Math.max(0, Math.min(1, y1) - Math.max(-1, y0));
  return (w * h) / area;
}
const boxOf = (o: Object3D) => { o.updateWorldMatrix(true, true); return new Box3().setFromObject(o); };

/** What scenery is in view: the stand, each palm's crown, the trunks, and the clouds (each by its own box). */
function inView(world: StandWorld) {
  world.scene.updateMatrixWorld(true);
  const stand = shownShare(world, boxOf(world.stand));
  const crowns = world.palmsAt.map(p => {
    const g = crownsGeometry([p]);
    g.computeBoundingBox();
    const b = g.boundingBox!.clone().applyMatrix4(world.palms.matrixWorld);
    g.dispose();
    return shownShare(world, b);
  });
  const trunks = world.palms.children.slice(2).some(m => shownShare(world, boxOf(m)) > 0);
  const m = new Matrix4(), cloud = new Box3();
  world.clouds.geometry.computeBoundingBox();
  let clouds = 0;
  for (let i = 0; i < world.clouds.count; i++) {
    world.clouds.getMatrixAt(i, m);
    cloud.copy(world.clouds.geometry.boundingBox!).applyMatrix4(m.premultiply(world.clouds.matrixWorld));
    if (shownShare(world, cloud) > 0.25) clouds++;
  }
  return { stand, palm: Math.max(0, ...crowns), crowns, trunks, clouds };
}

describe('1. the scenery climbs with the tower on every screen', () => {
  it('start: the stand and a palm in view; mid-climb (1–2 H): palm tops; the top (beyond 2 H): clouds, on each of the four aspects', () => {
    const world = new StandWorld(defaultLook), report: string[] = [];
    for (const a of ASPECTS) {
      const f = frameOf(a), seen: string[] = [];
      for (const n of [0, 12, 16, 20, 24, 30, 34, 40, 46, 52, 60, 80]) {
        world.update({ state: roundAt(0, towerOf(n)), framing: f, reducedMotion: true, dt: 0 });
        const v = inView(world), cam = world.bottom, tag = `${a.label}, camera ${cam.toFixed(2)} H`;
        seen.push(`${cam.toFixed(2)}: stand ${v.stand.toFixed(2)} palm ${v.palm.toFixed(2)} clouds ${v.clouds}`);
        if (cam === 0) {
          // Most of the stand, and a whole palm crown.
          expect(v.stand, tag).toBeGreaterThan(0.99);
          expect(v.palm, tag).toBeGreaterThan(0.99);
        } else if (cam >= 1 && cam <= 1.7) {
          expect(v.palm, tag).toBeGreaterThan(0.3);
        } else if (cam > 2) {
          expect(v.clouds, tag).toBeGreaterThanOrEqual(2);
        }
      }
      report.push(`${a.label}: ${seen.join('; ')}`);
    }
    console.log('in view by camera height:\n' + report.join('\n'));
    world.dispose();
  });

  it('every frame of a World 1 round shows how high it is, on each of the four aspects: never a stretch of plain sky', () => {
    const run = play('w1-1', 3, () => true, { seconds: 120, keep: 6 });
    for (const a of ASPECTS) {
      const world = new StandWorld(defaultLook), f = frameOf(a);
      let top = 0;
      for (const s of run.states) {
        world.update({ state: s, framing: f, reducedMotion: true, dt: 0.1 });
        top = Math.max(top, world.bottom);
        const v = inView(world);
        expect(v.stand > 0 || v.palm > 0.2 || v.clouds > 0, `${a.label} at camera ${world.bottom.toFixed(2)} H, tick ${s.tick}`).toBe(true);
      }
      // The whole climb, from the sand into the cloud sky above, as high as a camera climbs well past the round.
      for (let n = 0; n <= 80; n += 2) {
        world.update({ state: roundAt(0, towerOf(n)), framing: f, reducedMotion: true, dt: 0 });
        const v = inView(world);
        expect(v.stand > 0 || v.palm > 0.2 || v.clouds > 0, `${a.label}, ${n} fruit (camera ${world.bottom.toFixed(2)} H)`).toBe(true);
      }
      console.log(`${a.label}: World 1 round climbed to ${top.toFixed(2)} H`);
      world.dispose();
    }
  });

  it('the scenery stays behind the fruit plane, and never in front of the play envelope', () => {
    const world = new StandWorld(defaultLook);
    for (const a of ASPECTS) {
      world.update({ state: roundAt(0), framing: frameOf(a), reducedMotion: true, dt: 0 });
      for (const o of [world.stand, world.palms, world.shore]) expect(boxOf(o).max.z, a.label).toBeLessThan(-1);
    }
    world.dispose();
  });
});

describe('2. the whole tray shows, with a little sand under it', () => {
  /** The drawn tray's lowest point on screen, in points from the top, through the camera. */
  function trayBottom(world: StandWorld, f: OrderFraming): number {
    world.scene.updateMatrixWorld(true);
    let low = -Infinity;
    const v = new Vector3();
    for (const m of world.tray.children as Mesh[]) {
      if (!m.visible) continue;
      const p = m.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const s = v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).project(world.camera);
        low = Math.max(low, ((1 - s.y) / 2) * f.height);
      }
    }
    return low;
  }

  it(`with no bottom inset the drawn tray's lowest point is at least ${TRAY_SAND} H above the screen's bottom edge, Helper's tray too; the face stays in view`, () => {
    const views = [...ASPECTS, { label: 'web 390 × 844', w: 390, h: 844, top: 0, bottom: 0 }, { label: 'iPhone SE', w: 375, h: 667, top: 20, bottom: 0 }, { label: 'web 1280 × 800', w: 1280, h: 800, top: 0, bottom: 0 }];
    const report: string[] = [];
    for (const v of views) {
      const f = frameOf(v);
      // The spec's line still holds: the inset plus 0.06 H at least.
      expect(v.h - f.line, v.label).toBeGreaterThanOrEqual(v.bottom + EDGE_CLEAR * f.H - 1e-9);
      for (const helper of [false, true]) for (const tray of [-TRAY_RANGE, 0, TRAY_RANGE]) {
        const world = new StandWorld(defaultLook);
        world.update({ state: roundAt(tray, [], helper), framing: f, reducedMotion: true, dt: 0 });
        const gap = (v.h - trayBottom(world, f)) / f.H;
        expect(gap, `${v.label}, tray ${tray}${helper ? ', Helper' : ''}`).toBeGreaterThanOrEqual(TRAY_SAND - 1e-6);
        if (tray === 0 && !helper) report.push(`${v.label}: ${(gap * f.H).toFixed(1)} pt (${gap.toFixed(3)} H) of sand under the tray, fruit ${f.fruit.toFixed(1)} pt`);
        const face = faceBox(world, null, f, tray);
        expect(f.line - face.minY * f.H, `${v.label}: the face's lowest point on screen`).toBeLessThan(v.h);
        expect(f.line - face.maxY * f.H, `${v.label}: the face's top on screen`).toBeGreaterThan(0);
        world.dispose();
      }
    }
    console.log('sand under the tray:\n' + report.join('\n'));
  });
});

describe('3. missed fruit lie apart', () => {
  /** Every missed fruit lying still in the sand (z at the sand's depth): its drawn x span in world H, at its depth. */
  function resting(world: StandWorld) {
    const m = new Matrix4(), v = new Vector3(), out: { kind: string; x: number; z: number; scale: number }[] = [];
    for (const kind of FRUIT_KINDS) {
      const mesh: InstancedMesh = world.fruit[kind].lit;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        v.setFromMatrixPosition(m);
        if (v.z < -0.5) out.push({ kind, x: v.x, z: v.z, scale: new Vector3().setFromMatrixScale(m).x });
      }
    }
    return out;
  }

  it(`after misses at the same place, at most ${SAND_SHOWN} lie at once, no two overlapping, all behind the tray and the Islander`, () => {
    const world = new StandWorld(defaultLook), f = frameOf(ASPECTS[0]);
    let s: OrderState = roundAt(0, towerOf(2));
    world.update({ state: s, framing: f, reducedMotion: false, dt: 1 / 60 });
    // Twelve misses, all at x = 0.05, landing one after another, then time to settle.
    for (let k = 1; k <= 12; k++) {
      s = { ...s, tick: s.tick + 60, missed: k, sand: [...s.sand, { kind: FRUIT_KINDS[k % 6], x: 0.05 }].slice(-12) };
      for (let i = 0; i < 40; i++) world.update({ state: { ...s, tick: s.tick + i }, framing: f, reducedMotion: false, dt: 1 / 60 });
      const lying = resting(world).filter(r => r.scale > 0.999);
      expect(lying.length, `${k} missed`).toBeLessThanOrEqual(SAND_SHOWN);
      expect(lying.length, `${k} missed`).toBe(Math.min(k, SAND_SHOWN));
      const xs = lying.map(r => r.x).sort((a, b) => a - b);
      // A fruit lying on its side is at most 0.11 H long: places REST_GAP apart never overlap (overlap share 0).
      for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1], `${k} missed: ${xs.map(x => x.toFixed(3))}`).toBeGreaterThanOrEqual(REST_GAP - 1e-6);
      // Behind the tray (z 0 and its depth) and the Islander.
      world.islanderRoot.updateWorldMatrix(true, true);
      const islander = boxOf(world.islanderRoot);
      for (const r of lying) expect(r.z, `${k} missed`).toBeLessThan(islander.min.z);
    }
    // The engine still counts every miss.
    expect(s.missed).toBe(12);
    world.dispose();
  });

  it('each lying miss is in view before the camera climbs, on the narrowest screen', () => {
    const world = new StandWorld(defaultLook), f = frameOf(ASPECTS[3]);
    let s: OrderState = roundAt(0, towerOf(1));
    for (const [k, x] of [[1, -0.12], [2, 0.12], [3, -0.12], [4, 0.12], [5, 0]].map(([k, x]) => [k, x] as const)) {
      s = { ...s, tick: s.tick + 60, missed: k, sand: [...s.sand, { kind: 'mango' as const, x }] };
      for (let i = 0; i < 40; i++) world.update({ state: { ...s, tick: s.tick + i }, framing: f, reducedMotion: true, dt: 1 / 60 });
    }
    const m = new Matrix4(), v = new Vector3();
    for (let i = 0; i < world.fruit.mango.lit.count; i++) {
      world.fruit.mango.lit.getMatrixAt(i, m);
      v.setFromMatrixPosition(m);
      if (v.z > -0.5) continue;
      const p = v.clone().project(world.camera);
      expect(Math.abs(p.x), `a miss lying at x ${v.x.toFixed(3)}`).toBeLessThan(1);
    }
    world.dispose();
  });
});

describe('4. the draw order', () => {
  it('falling fruit and the tower stand in the fruit plane, in front of the Islander; missed fruit lie behind both', () => {
    const world = new StandWorld(defaultLook), f = frameOf(ASPECTS[0]), base = roundAt(0.05, towerOf(4));
    const s: OrderState = { ...base, fruit: [{ n: 50, kind: 'banana', order: 0, x: 0.1, at: base.tick, from: 0.5, fall: 0.32, tag: 'needed' }], missed: 1, sand: [{ kind: 'lime', x: 0.08 }] };
    world.update({ state: s, framing: f, reducedMotion: true, dt: 0 });
    const m = new Matrix4(), v = new Vector3(), zs: Record<string, number[]> = {};
    for (const kind of FRUIT_KINDS) for (let i = 0; i < world.fruit[kind].lit.count; i++) { world.fruit[kind].lit.getMatrixAt(i, m); (zs[kind] ??= []).push(v.setFromMatrixPosition(m).z); }
    // The tower (mango, banana, papaya, starfruit runs) and the falling banana: all at z = 0.
    expect(zs.banana.every(z => z === 0)).toBe(true);
    expect(zs.mango.every(z => z === 0)).toBe(true);
    const islander = boxOf(world.islanderRoot);
    expect(islander.max.z).toBeLessThan(0);
    expect(Math.max(...zs.lime)).toBeLessThan(islander.min.z);
    world.dispose();
  });
});
