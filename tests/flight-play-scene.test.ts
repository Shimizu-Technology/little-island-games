/**
 * p2.04 (issue #188): the flight as drawn (play/scene.ts) from a real flight (play/controller.ts),
 * without a screen. Trees are drawn where the rules count them, within 1% of H; ten flights in a row
 * leave nothing behind; the camera never moves while the world does.
 */
import { describe, expect, it, vi } from 'vitest';
import { Matrix4, Vector3, type BufferGeometry, type InstancedMesh, type Material, type Mesh, type Object3D, type Texture } from 'three';
import { defaultLook } from '../src/islander/look';
import { flightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { FlightRun } from '../src/arcade/games/fruit-bat-flight/play/controller';
import { FlightStage } from '../src/arcade/games/fruit-bat-flight/play/scene';
import { WORLD_H } from '../src/arcade/games/fruit-bat-flight/three';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const FRAME = 1 / 60;
const W11 = flightLevel('w1-1')!;
/**
 * `clear` is the header and HUD's share of the height, measured from the layout: a 390 × 844 phone
 * with a 59 pt notch and the header at 2x text reaches about 0.24; a 375 × 667 phone at 2x about 0.24;
 * a phone on its side, with the slim one-line header, about 0.16.
 */
const SIZES = [
  { label: 'phone portrait', w: 390, h: 844, clear: 0.24 },
  { label: 'small phone portrait', w: 375, h: 667, clear: 0.24 },
  { label: 'phone landscape', w: 844, h: 390, clear: 0.16 },
  { label: 'iPad portrait', w: 768, h: 1024, clear: 0.14 },
  { label: 'iPad landscape', w: 1024, h: 768, clear: 0.11 },
] as const;

type Batch = { mesh: InstancedMesh };
const trunkBatches = (stage: FlightStage) => (stage.world as unknown as { trunks: { lit: Batch; ink: Batch }[] }).trunks;

/** A flight that taps now and then, from each hover too: it lifts, falls, brushes the leaves and hits trees. */
function* flight(level: typeof W11 | 'endless', frames: number) {
  const run = new FlightRun(level, 3, false);
  run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
  for (let i = 0; i < frames && !run.result(); i++) {
    if (run.state.phase === 'start' || run.state.phase === 'hover' || (i % 23 === 0 && run.state.y < 0.55)) run.tap();
    run.step(FRAME);
    yield run;
  }
}

describe('trees drawn where the rules count them', () => {
  it('draws every trunk side and opening edge within 1% of H of the rules\' tree, through a whole flight, at every size', () => {
    const m = new Matrix4(),
      v = new Vector3(),
      worst = { side: 0, edge: 0 };
    let checked = 0;
    for (const size of SIZES) {
      for (const level of [W11, 'endless' as const]) {
        const stage = new FlightStage({ world: 'w1', look: defaultLook });
        stage.setClearTop(size.clear);
        let frame = 0;
        for (const run of flight(level, 60 * 40)) {
          const view = run.view();
          stage.update(view, FRAME, size.w, size.h, false);
          if (frame++ % 7) continue;
          const camera = stage.world.camera,
            sight = stage.world.currentView,
            xH = (d: number) => (Math.abs(d) * sight.visibleWidthH) / 2,
            yH = (d: number) => (Math.abs(d) * sight.visibleHeightH) / 2;
          for (const t of trunkBatches(stage)) {
            for (const mesh of [t.lit.mesh, t.ink.mesh]) {
              const pos = mesh.geometry.getAttribute('position');
              for (let i = 0; i < mesh.count; i++) {
                mesh.getMatrixAt(i, m);
                const tree = view.trees.find((r) => Math.abs(r.x * WORLD_H - m.elements[12]) < 1e-6);
                expect(tree, `${size.label}: a drawn trunk the rules don't have`).toBeDefined();
                const upper = m.elements[5] < 0;
                let lo = Infinity,
                  hi = -Infinity,
                  edge = upper ? Infinity : -Infinity;
                for (let j = 0; j < pos.count; j++) {
                  v.fromBufferAttribute(pos, j).applyMatrix4(m).project(camera);
                  lo = Math.min(lo, v.x);
                  hi = Math.max(hi, v.x);
                  edge = upper ? Math.min(edge, v.y) : Math.max(edge, v.y);
                }
                const p = (x: number, y: number) => v.set(x * WORLD_H, y * WORLD_H, 0).project(camera).clone();
                const left = p(tree!.x - tree!.width / 2, 0.5).x,
                  right = p(tree!.x + tree!.width / 2, 0.5).x,
                  rule = p(tree!.x, upper ? tree!.mid + tree!.open / 2 : tree!.mid - tree!.open / 2).y;
                const side = Math.max(xH(lo - left), xH(hi - right)),
                  off = yH(edge - rule);
                worst.side = Math.max(worst.side, side);
                worst.edge = Math.max(worst.edge, off);
                checked++;
              }
            }
          }
        }
        stage.dispose();
      }
    }
    expect(checked).toBeGreaterThan(1000);
    // Recorded for the PR: the worst drawn-versus-counted difference over whole flights.
    console.log('drawn against counted trees, worst over whole flights at every size (H):', worst);
    expect(worst.side).toBeLessThan(0.01);
    expect(worst.edge).toBeLessThan(0.01);
  });

  it('keeps the playfield below the header and HUD, at least 80% of a landscape screen, and leaves showing below', () => {
    for (const size of SIZES) {
      const stage = new FlightStage({ world: 'w1', look: defaultLook }),
        run = new FlightRun(W11, 0, false);
      stage.setClearTop(size.clear);
      stage.update(run.view(), 0, size.w, size.h, false);
      const sight = stage.world.currentView;
      expect(sight.playfieldTopScreenY, size.label).toBeGreaterThanOrEqual(size.clear - 1e-9);
      expect(sight.playfieldBottomScreenY, size.label).toBeLessThanOrEqual(0.98 + 1e-9);
      if (size.w > size.h) expect(sight.playfieldFillY, size.label).toBeGreaterThanOrEqual(0.8);
      else expect(sight.playfieldFillY, size.label).toBeGreaterThanOrEqual(0.7 - 1e-9);
      stage.dispose();
    }
  });

  it('keeps 70% in portrait and leaves showing when the header and HUD ask for more than the screen has', () => {
    const stage = new FlightStage({ world: 'w1', look: defaultLook });
    stage.setClearTop(0.35);
    stage.update(new FlightRun(W11, 0, false).view(), 0, 375, 667, false);
    expect(stage.world.currentView.playfieldFillY).toBeCloseTo(0.7, 12);
    expect(stage.world.currentView.playfieldBottomScreenY).toBeCloseTo(0.98, 12);
    stage.dispose();
  });
});

describe('the camera', () => {
  it('never moves while the world moves: a new header height waits for a hover, "Tap to fly" or a pause', () => {
    const stage = new FlightStage({ world: 'w1', look: defaultLook }),
      run = new FlightRun(W11, 0, false);
    run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
    stage.setClearTop(0.2);
    stage.update(run.view(), FRAME, 390, 844, false);
    expect(stage.world.currentView.playfieldTopScreenY).toBeCloseTo(0.2, 12);
    run.tap();
    run.step(FRAME);
    stage.update(run.view(), FRAME, 390, 844, false);
    // The HUD wraps mid-flight (a longer score): nothing moves until the world is still.
    stage.setClearTop(0.26);
    for (let i = 0; i < 30; i++) {
      run.step(FRAME);
      stage.update(run.view(), FRAME, 390, 844, false);
      expect(stage.world.currentView.playfieldTopScreenY).toBeCloseTo(0.2, 12);
    }
    run.configure({ active: false, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
    stage.update(run.view(), 0, 390, 844, false);
    expect(stage.world.currentView.playfieldTopScreenY).toBeCloseTo(0.26, 12);
    stage.dispose();
  });
});

describe('memory', () => {
  it('grows nothing over ten flights in a row, and leaves nothing behind after each', () => {
    const live = { geometries: new Set<BufferGeometry>(), materials: new Set<Material>(), textures: new Set<Texture>(), instanced: new Set<InstancedMesh>() };
    const track = <T extends { addEventListener(type: 'dispose', fn: () => void): void }>(set: Set<T>, item: T) => {
      if (set.has(item)) return;
      set.add(item);
      item.addEventListener('dispose', () => set.delete(item));
    };
    const watch = (root: Object3D) =>
      root.traverse((o) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        track(live.geometries, mesh.geometry);
        for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          track(live.materials, mat);
          for (const value of Object.values(mat)) if ((value as Texture | null)?.isTexture) track(live.textures, value as Texture);
        }
        if ((o as InstancedMesh).isInstancedMesh) track(live.instanced, o as InstancedMesh);
      });
    const peaks: number[] = [];
    for (let n = 0; n < 10; n++) {
      const stage = new FlightStage({ world: 'w1', look: defaultLook, atmosphere: n % 2 ? { timeOfDay: 'night', weather: 'rain' } : undefined });
      let peak = 0,
        frame = 0;
      for (const run of flight(n % 3 === 2 ? 'endless' : W11, 60 * 30)) {
        stage.update(run.view(), FRAME, 390, 844, false, n % 2 ? { timeOfDay: 'night', weather: 'rain' } : { timeOfDay: 'sunset', weather: 'clear' });
        if (frame++ % 30 === 0) {
          watch(stage.world.scene);
          peak = Math.max(peak, live.geometries.size + live.materials.size + live.textures.size + live.instanced.size);
        }
      }
      stage.dispose();
      expect(live.geometries.size, `geometries left after flight ${n + 1}`).toBe(0);
      expect(live.materials.size, `materials left after flight ${n + 1}`).toBe(0);
      expect(live.textures.size, `textures left after flight ${n + 1}`).toBe(0);
      expect(live.instanced.size, `instanced meshes left after flight ${n + 1}`).toBe(0);
      peaks.push(peak);
    }
    // The tenth flight holds no more than the first (sky changes included).
    expect(Math.max(...peaks)).toBe(Math.max(peaks[0], peaks[1]));
  });
});
