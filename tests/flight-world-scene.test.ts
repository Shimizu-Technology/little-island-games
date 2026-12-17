import { describe, expect, it, vi } from 'vitest';
import {
  BufferGeometry,
  Material,
  Matrix4,
  Vector3,
  type InstancedMesh,
  type Mesh,
} from 'three';
import { timesOfDay, weatherKinds } from '../src/home/atmosphere';
import { defaultLook } from '../src/islander/look';
import {
  FLIGHT_POOL_CAPACITIES,
  FlightWorld,
  goldenFruitGeometry,
  projectFlightPoint,
  trailFruitGeometry,
  type FlightFruitData,
  type FlightSceneFrame,
  type FlightTreeData,
} from '../src/arcade/games/fruit-bat-flight/three';
import { Group } from 'three';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const ALL_VIEWPORTS = [
  { label: '375x667', width: 375, height: 667 },
  { label: '390x844', width: 390, height: 844 },
  { label: '844x390', width: 844, height: 390 },
  { label: '932x430', width: 932, height: 430 },
  { label: '768x1024', width: 768, height: 1024 },
  { label: '1024x768', width: 1024, height: 768 },
] as const;

type WorldInternals = {
  trunkShafts: { lit: { mesh: InstancedMesh }; ink: { mesh: InstancedMesh } };
  trunkCaps: { lit: { mesh: InstancedMesh }; ink: { mesh: InstancedMesh } };
  goldenFruit: { lit: { mesh: InstancedMesh }; ink: { mesh: InstancedMesh } };
  trailFruit: { lit: { mesh: InstancedMesh }; ink: { mesh: InstancedMesh } };
  windStreaks: { mesh: InstancedMesh };
  windStillArrows: { mesh: InstancedMesh };
  weatherLeaves: { mesh: InstancedMesh };
  weatherSnow: { mesh: InstancedMesh };
  weatherRain: { mesh: InstancedMesh };
  weatherFireflies: { mesh: InstancedMesh };
  starBatch: { mesh: InstancedMesh };
  cloudsA: { mesh: InstancedMesh };
  cloudsB: { mesh: InstancedMesh };
};

function internals(world: FlightWorld): WorldInternals {
  return world as unknown as WorldInternals;
}

function makeDenseFrame(width: number, height: number, clock = 1.2): FlightSceneFrame {
  // Closest spec spacing: 1.15 s * 0.25 H/s = 0.2875 H between trees.
  const spacing = 0.2875;
  const trees: FlightTreeData[] = [];
  const fruit: FlightFruitData[] = [];
  const startX = -0.6;
  for (let i = 0; i < 16; i++) {
    const x = startX + i * spacing;
    const openingY = 0.3 + ((i * 3) % 5) * 0.1;
    const openingHeight = 0.28;
    const widthH = 0.06 + (i % 4) * 0.01;
    trees.push({ x, width: widthH, openingY, openingHeight, id: i });
    fruit.push({ x, y: openingY, kind: 'golden', id: i * 10 });
    // Full 5-fruit trail in every gap between trees.
    for (let k = 1; k <= 5; k++) {
      fruit.push({
        x: x + (spacing * k) / 6,
        y: openingY + Math.sin(k * 0.8) * 0.04,
        kind: 'trail',
        id: i * 10 + k,
      });
    }
  }
  return {
    islander: { x: 0.5, y: 0.52, secondsSinceLift: 0.18, hovering: false },
    trees,
    fruit,
    wind: { direction: 1, state: 'blowing', secondsRemaining: 1.8 },
    width,
    height,
    clock,
    reducedMotion: false,
  };
}

describe('FlightWorld 3D forest scene', () => {
  it('draws every tree trunk and opening within 1% of H of its collision bounds when projected through the camera', () => {
    const world = new FlightWorld('w1', defaultLook);
    const wInt = internals(world);
    const instMat = new Matrix4();
    const v = new Vector3();

    const testCases: readonly { width: number; openingY: number; openingHeight: number }[] = [
      { width: 0.06, openingY: 0.25, openingHeight: 0.27 },
      { width: 0.075, openingY: 0.5, openingHeight: 0.34 },
      { width: 0.09, openingY: 0.75, openingHeight: 0.38 },
      { width: 0.09, openingY: 0.25, openingHeight: 0.44 },
    ];

    for (const vp of ALL_VIEWPORTS) {
      for (const tc of testCases) {
        const treeX = 2.4;
        world.update({
          islander: { x: treeX, y: tc.openingY, secondsSinceLift: 0.12, hovering: false },
          trees: [{ x: treeX, width: tc.width, openingY: tc.openingY, openingHeight: tc.openingHeight }],
          fruit: [],
          width: vp.width,
          height: vp.height,
          clock: 0.5,
          reducedMotion: true,
        });

        const view = world.currentView;
        // Logical collision edges projected at z = 0 (expressed in playfield heights H from screen top/left).
        const logLeft = projectFlightPoint(view, treeX, treeX - tc.width * 0.5, tc.openingY);
        const logRight = projectFlightPoint(view, treeX, treeX + tc.width * 0.5, tc.openingY);
        const logLowerEdge = projectFlightPoint(view, treeX, treeX, tc.openingY - tc.openingHeight * 0.5);
        const logUpperEdge = projectFlightPoint(view, treeX, treeX, tc.openingY + tc.openingHeight * 0.5);

        // Convert normalised screen delta to playfield heights (H): 1 H vertical = view.playfieldFillY screen height.
        const screenYToH = (dy: number) => Math.abs(dy) / view.playfieldFillY;
        const screenXToH = (dx: number) => Math.abs(dx) * view.visibleWidthH;

        let drawnMinX = Infinity;
        let drawnMaxX = -Infinity;
        // Remember screenY grows downward: lower trunk's highest edge has MINIMUM screenY among lower vertices;
        // upper trunk's lowest edge has MAXIMUM screenY among upper vertices.
        let lowerDrawnTopScreenY = Infinity;
        let upperDrawnBotScreenY = -Infinity;

        const trunkMeshes: InstancedMesh[] = [
          wInt.trunkShafts.lit.mesh,
          wInt.trunkShafts.ink.mesh,
          wInt.trunkCaps.lit.mesh,
          wInt.trunkCaps.ink.mesh,
        ];

        for (const mesh of trunkMeshes) {
          const pos = mesh.geometry.getAttribute('position');
          for (let inst = 0; inst < mesh.count; inst++) {
            mesh.getMatrixAt(inst, instMat);
            const isLower = inst % 2 === 0;
            for (let vi = 0; vi < pos.count; vi++) {
              v.fromBufferAttribute(pos, vi).applyMatrix4(instMat).project(world.camera);
              const sx = (v.x + 1) * 0.5;
              const sy = (1 - v.y) * 0.5;
              if (sx < drawnMinX) drawnMinX = sx;
              if (sx > drawnMaxX) drawnMaxX = sx;
              if (isLower) {
                if (sy < lowerDrawnTopScreenY) lowerDrawnTopScreenY = sy;
              } else {
                if (sy > upperDrawnBotScreenY) upperDrawnBotScreenY = sy;
              }
            }
          }
        }

        const errLeftH = screenXToH(drawnMinX - logLeft.screenX);
        const errRightH = screenXToH(drawnMaxX - logRight.screenX);
        const errLowerH = screenYToH(lowerDrawnTopScreenY - logLowerEdge.screenY);
        const errUpperH = screenYToH(upperDrawnBotScreenY - logUpperEdge.screenY);

        const tag = `${vp.label} w=${tc.width} y=${tc.openingY} h=${tc.openingHeight}`;
        expect(errLeftH, `${tag} left edge`).toBeLessThan(0.01);
        expect(errRightH, `${tag} right edge`).toBeLessThan(0.01);
        expect(errLowerH, `${tag} lower opening edge`).toBeLessThan(0.01);
        expect(errUpperH, `${tag} upper opening edge`).toBeLessThan(0.01);
      }
    }

    world.dispose();
  });

  it('draws golden fruit and trail fruit with clearly different shapes and colours', () => {
    const golden = goldenFruitGeometry();
    const trail = trailFruitGeometry();
    golden.computeBoundingBox();
    trail.computeBoundingBox();

    const gSize = golden.boundingBox!.getSize(new Vector3());
    const tSize = trail.boundingBox!.getSize(new Vector3());
    // Distinct silhouettes: mango is taller than wide; 5-point starfruit-berry is flatter and wider in XY.
    expect(gSize.y / gSize.x).toBeGreaterThan(1.08);
    expect(tSize.z).toBeLessThan(gSize.z * 0.7);
    expect(golden.getAttribute('position').count).not.toBe(trail.getAttribute('position').count);

    // Distinct dominant colours (gold vs ruby-coral).
    const avgColor = (g: BufferGeometry) => {
      const col = g.getAttribute('color');
      let r = 0, gr = 0, b = 0;
      for (let i = 0; i < col.count; i++) {
        r += col.getX(i);
        gr += col.getY(i);
        b += col.getZ(i);
      }
      return [r / col.count, gr / col.count, b / col.count];
    };
    const [gr, gg, gb] = avgColor(golden);
    const [tr, tg, tb] = avgColor(trail);
    const colorDist = Math.hypot(gr - tr, gg - tg, gb - tb);
    expect(colorDist).toBeGreaterThan(0.25);

    golden.dispose();
    trail.dispose();
  });

  it('stays within 120 draw calls and 120,000 triangles with zero pool overflow on the densest wide screen', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const world = new FlightWorld('w1', defaultLook, {
      atmosphere: { timeOfDay: 'night', weather: 'rain' },
    });

    for (const vp of [...ALL_VIEWPORTS, { label: '1366x768', width: 1366, height: 768 }]) {
      const frame = makeDenseFrame(vp.width, vp.height, 2.4);
      world.update(frame, 1 / 60);
      const stats = world.measureFrameStats();
      expect(stats.drawCalls, `${vp.label} drawCalls`).toBeLessThanOrEqual(120);
      expect(stats.triangles, `${vp.label} triangles`).toBeLessThanOrEqual(120_000);
      expect(stats.drawCalls, `${vp.label} non-empty`).toBeGreaterThan(15);
    }

    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
    world.dispose();
  });

  it('warns once in development when a pool overflows', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const world = new FlightWorld('w1', defaultLook);

    const overflowTrees: FlightTreeData[] = Array.from(
      { length: FLIGHT_POOL_CAPACITIES.trunkHalves },
      (_, i) => ({ x: 0.5 + i * 0.01, width: 0.07, openingY: 0.5, openingHeight: 0.34, id: i }),
    );
    world.update({
      islander: { x: 0.5, y: 0.5, secondsSinceLift: 0, hovering: true },
      trees: overflowTrees,
      fruit: [],
      width: 844,
      height: 390,
      clock: 0,
      reducedMotion: false,
    });

    expect(warnSpy).toHaveBeenCalled();
    expect(warnSpy.mock.calls.some(args => String(args[0]).includes('[FlightWorld] Pool'))).toBe(true);
    warnSpy.mockRestore();
    world.dispose();
  });

  it('renders every Home sky and weather cleanly while keeping wind gusts and Reduce Motion accurate', () => {
    const world = new FlightWorld('w1', defaultLook);
    const wInt = internals(world);

    for (const timeOfDay of timesOfDay) {
      for (const weather of weatherKinds) {
        world.update({
          islander: { x: 1, y: 0.5, secondsSinceLift: 0.2, hovering: false },
          trees: [{ x: 1.4, width: 0.075, openingY: 0.5, openingHeight: 0.34 }],
          fruit: [{ x: 1.4, y: 0.5, kind: 'golden' }],
          width: 390,
          height: 844,
          clock: 1.0,
          reducedMotion: false,
          atmosphere: { timeOfDay, weather },
        });
        expect(wInt.starBatch.mesh.count > 0).toBe(timeOfDay === 'night');
        expect(wInt.weatherLeaves.mesh.count > 0).toBe(weather === 'leaves');
        expect(wInt.weatherSnow.mesh.count > 0).toBe(weather === 'snow');
        expect(wInt.weatherRain.mesh.count > 0).toBe(weather === 'rain');
        expect(wInt.weatherFireflies.mesh.count > 0).toBe(weather === 'fireflies');
      }
    }

    // Wind streaks show gust direction at least 1 s before a gust starts (coming) and while blowing.
    const m = new Matrix4();
    const up = new Vector3();
    for (const direction of [1, -1] as const) {
      world.update({
        islander: { x: 1, y: 0.5, secondsSinceLift: 0.2, hovering: false },
        trees: [],
        fruit: [],
        wind: { direction, state: 'coming', secondsRemaining: 1.2 },
        width: 390,
        height: 844,
        clock: 1.0,
        reducedMotion: false,
      });
      expect(wInt.windStreaks.mesh.count).toBeGreaterThanOrEqual(10);
      expect(wInt.windStillArrows.mesh.count).toBe(0);
      wInt.windStreaks.mesh.getMatrixAt(0, m);
      up.set(0, 1, 0).transformDirection(m);
      expect(Math.sign(up.y)).toBe(direction);

      // Under Reduce Motion, wind streaks become a still directional arrow pointing in `direction`.
      world.update({
        islander: { x: 1, y: 0.5, secondsSinceLift: 0.2, hovering: false },
        trees: [],
        fruit: [],
        wind: { direction, state: 'coming', secondsRemaining: 1.2 },
        width: 390,
        height: 844,
        clock: 1.0,
        reducedMotion: true,
      });
      expect(wInt.windStreaks.mesh.count).toBe(0);
      expect(wInt.windStillArrows.mesh.count).toBeGreaterThan(0);
      wInt.windStillArrows.mesh.getMatrixAt(0, m);
      up.set(0, 1, 0).transformDirection(m);
      expect(Math.sign(up.y)).toBe(direction);
    }

    // Flat world never activates horizon bend.
    expect(world.materials.bend.value).toBe(0);

    world.dispose();
  });

  it('wires extension slots (companion, effects, rings) and frees every geometry and material on dispose', () => {
    const companionUpdates = vi.fn();
    const effectsUpdates = vi.fn();
    const ringsUpdates = vi.fn();
    const companionDispose = vi.fn();
    const effectsDispose = vi.fn();
    const ringsDispose = vi.fn();

    const world = new FlightWorld('w1', defaultLook, {
      companion: () => ({ root: new Group(), update: companionUpdates, dispose: companionDispose }),
      effects: () => ({ root: new Group(), update: effectsUpdates, dispose: effectsDispose }),
      rings: () => ({ root: new Group(), update: ringsUpdates, dispose: ringsDispose }),
    });

    world.update(makeDenseFrame(390, 844, 0.5), 1 / 60);
    // Switch atmosphere and verify sky rebuild disposes replaced sky geometries cleanly.
    world.setAtmosphere({ timeOfDay: 'sunset', weather: 'leaves' });
    world.update(makeDenseFrame(390, 844, 1.0), 1 / 60);

    expect(companionUpdates).toHaveBeenCalledTimes(2);
    expect(effectsUpdates).toHaveBeenCalledTimes(2);
    expect(ringsUpdates).toHaveBeenCalledTimes(2);

    // Collect every reachable geometry and material before disposal.
    const geos = new Set<BufferGeometry>();
    const mats = new Set<Material>();
    world.scene.traverse(o => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      geos.add(m.geometry);
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mats.add(mat);
    });

    const disposedGeos = new Set<BufferGeometry>();
    const disposedMats = new Set<Material>();
    const geoSpy = vi.spyOn(BufferGeometry.prototype, 'dispose').mockImplementation(function (this: BufferGeometry) {
      disposedGeos.add(this);
    });
    const matSpy = vi.spyOn(Material.prototype, 'dispose').mockImplementation(function (this: Material) {
      disposedMats.add(this);
    });

    world.dispose();

    for (const g of geos) expect(disposedGeos.has(g)).toBe(true);
    for (const mat of mats) expect(disposedMats.has(mat)).toBe(true);
    expect(companionDispose).toHaveBeenCalledTimes(1);
    expect(effectsDispose).toHaveBeenCalledTimes(1);
    expect(ringsDispose).toHaveBeenCalledTimes(1);

    geoSpy.mockRestore();
    matSpy.mockRestore();
  });

  it('tracks taken and fading fruit without breaking pooling', () => {
    const world = new FlightWorld('w1', defaultLook);
    const wInt = internals(world);

    world.update({
      islander: { x: 0, y: 0.5, secondsSinceLift: 0.1, hovering: false },
      trees: [],
      fruit: [
        { x: 0.2, y: 0.5, kind: 'golden', taken: false },
        { x: 0.3, y: 0.5, kind: 'golden', taken: true },
        { x: 0.25, y: 0.45, kind: 'trail', fading: false },
        { x: 0.32, y: 0.48, kind: 'trail', fading: 0.5 },
        { x: 0.38, y: 0.5, kind: 'trail', fading: 1.0 },
      ],
      width: 390,
      height: 844,
      clock: 0.5,
      reducedMotion: false,
    });

    expect(wInt.goldenFruit.lit.mesh.count).toBe(1);
    expect(wInt.trailFruit.lit.mesh.count).toBe(2);

    // Confirm taken/fading scale shrinks properly.
    const m0 = new Matrix4();
    const m1 = new Matrix4();
    const s0 = new Vector3();
    const s1 = new Vector3();
    wInt.trailFruit.lit.mesh.getMatrixAt(0, m0);
    wInt.trailFruit.lit.mesh.getMatrixAt(1, m1);
    s0.setFromMatrixScale(m0);
    s1.setFromMatrixScale(m1);
    expect(s1.x).toBeLessThan(s0.x);

    world.dispose();
  });
});
