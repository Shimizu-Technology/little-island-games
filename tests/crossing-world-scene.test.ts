import { describe, expect, it, vi } from 'vitest';
import {
  Material,
  Matrix4,
  Vector3,
  type BufferGeometry,
  type InstancedMesh,
  type Mesh,
} from 'three';
import { defaultLook } from '../src/islander/look';
import { LagoonWorld } from '../src/arcade/games/lagoon-run/three/LagoonWorld';
import {
  CrossingWorld,
  type CrossingRowData,
  type CrossingSceneFrame,
} from '../src/arcade/games/crab-crossing/three/CrossingWorld';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** Build a dense, worst-case 24-row screen containing every single piece and row type at once. */
export function buildBusiestFrame(width: number, height: number, clock = 1.2, reducedMotion = false): CrossingSceneFrame {
  const rows: CrossingRowData[] = [];
  for (let row = -3; row <= 20; row++) {
    const mod = ((row % 8) + 8) % 8;
    if (mod === 0) {
      rows.push({
        row,
        kind: row % 16 === 0 ? 'sand' : 'grass',
        obstacles: [
          { col: 0, kind: 'palm' },
          { col: 2, kind: 'hibiscus' },
          { col: 6, kind: 'boulder' },
          { col: 8, kind: 'palm' },
        ],
        shells: [{ col: 4, id: row * 10 + 4 }],
      });
    } else if (mod === 1 || mod === 2) {
      rows.push({
        row,
        kind: 'road',
        movers: mod === 1
          ? [
              { kind: 'car', col: 1.5, direction: 1, variant: row },
              { kind: 'car', col: 6.5, direction: 1, variant: row + 1 },
            ]
          : [
              { kind: 'bus', col: 2.5, direction: -1 },
              { kind: 'car', col: 7.2, direction: -1, variant: row + 2 },
            ],
        shells: mod === 1 ? [{ col: 4, id: row * 10 + 4 }] : undefined,
      });
    } else if (mod === 3) {
      rows.push({
        row,
        kind: 'tram',
        tramWarning: 'passing',
        movers: [{ kind: 'tram', col: 4, direction: row % 2 === 0 ? 1 : -1 }],
      });
    } else if (mod === 4) {
      rows.push({
        row,
        kind: 'grass',
        obstacles: [
          { col: 1, kind: 'boulder' },
          { col: 7, kind: 'hibiscus' },
        ],
        shells: [{ col: 3, id: row * 10 + 3 }],
      });
    } else if (mod === 5) {
      rows.push({
        row,
        kind: 'lagoon',
        movers: [
          { kind: 'log3', col: 1.8, direction: 1 },
          { kind: 'log4', col: 6.5, direction: 1 },
        ],
      });
    } else if (mod === 6) {
      rows.push({
        row,
        kind: 'lagoon',
        movers: [
          { kind: 'raft', col: 1.2, direction: -1 },
          { kind: 'canoe', col: 5.4, direction: -1 },
          { kind: 'raft', col: 8.6, direction: -1 },
        ],
      });
    } else {
      rows.push({
        row,
        kind: 'sand',
        obstacles: [
          { col: 0, kind: 'hibiscus' },
          { col: 5, kind: 'palm' },
          { col: 8, kind: 'boulder' },
        ],
      });
    }
  }

  return {
    rows,
    islander: {
      fromRow: 4,
      fromCol: 4,
      toRow: 5,
      toCol: 4,
      progress: 0.35,
      direction: 'forward',
    },
    camera: {
      row: 4.5,
      col: 4,
      furthestRow: 5,
      hopProgress: 0.35,
      idleTime: 0,
      helper: false,
      reducedMotion,
      countingLevel: false,
      width,
      height,
    },
    clock,
    reducedMotion,
  };
}

describe('CrossingWorld scene assembly, budgets, scenery closure and disposal', () => {
  it('stays well within 120 draw calls and 120,000 triangles on the busiest full screen in portrait and landscape', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const world = new CrossingWorld('w1', defaultLook, { row: 4, col: 4 });

    for (const [label, w, h] of [
      ['portrait phone', 390, 844],
      ['landscape iPad', 1133, 744],
    ] as const) {
      world.update(buildBusiestFrame(w, h), 1 / 60);
      const stats = world.measureFrameStats();
      expect(stats.drawCalls, `${label} non-empty`).toBeGreaterThan(20);
      expect(stats.drawCalls, `${label} draw calls <= 120`).toBeLessThanOrEqual(120);
      expect(stats.triangles, `${label} non-empty tris`).toBeGreaterThan(5000);
      expect(stats.triangles, `${label} triangles <= 120,000`).toBeLessThanOrEqual(120_000);
    }

    world.dispose();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('closes both sides of the 9-column playfield with scenery and keeps latte stones & sea turtles outside walkable columns', () => {
    const world = new CrossingWorld('w1', defaultLook, { row: 4, col: 4 });
    world.update(buildBusiestFrame(1133, 744), 1 / 60);

    const m = new Matrix4();
    const p = new Vector3();
    let leftBorderCount = 0;
    let rightBorderCount = 0;

    // Collect every lit InstancedMesh placement outside the 9-column playfield (x < -4.5 or x > 4.5).
    world.scene.traverse(obj => {
      const inst = obj as InstancedMesh;
      if (!inst.isInstancedMesh || !inst.visible || inst.material !== world.materials.lit) return;
      for (let i = 0; i < inst.count; i++) {
        inst.getMatrixAt(i, m);
        p.setFromMatrixPosition(m);
        if (p.x < -4.5) leftBorderCount++;
        if (p.x > 4.5) rightBorderCount++;
      }
    });

    expect(leftBorderCount).toBeGreaterThan(20);
    expect(rightBorderCount).toBeGreaterThan(20);

    // Check specifically that latte stones and sea turtles exist and NEVER sit inside cols 0..8 ([-4.5, 4.5]).
    const latteMesh = (world as unknown as { latteStones: { lit: { mesh: InstancedMesh } } }).latteStones.lit.mesh;
    const turtleMesh = (world as unknown as { seaTurtles: { lit: { mesh: InstancedMesh } } }).seaTurtles.lit.mesh;
    expect(latteMesh.count).toBeGreaterThan(0);
    expect(turtleMesh.count).toBeGreaterThan(0);

    for (const [label, inst] of [['latteStone', latteMesh], ['seaTurtle', turtleMesh]] as const) {
      for (let i = 0; i < inst.count; i++) {
        inst.getMatrixAt(i, m);
        p.setFromMatrixPosition(m);
        expect(Math.abs(p.x), `${label} instance ${i} outside playfield`).toBeGreaterThan(4.5);
      }
    }

    world.dispose();
  });

  it('keeps the bent horizon off even after Lagoon Run ran with curve enabled', () => {
    const lagoon = new LagoonWorld('w1', 'island', defaultLook);
    expect(lagoon.bend.value).toBeGreaterThan(0);

    const crossing = new CrossingWorld('w1', defaultLook);
    expect(crossing.materials.bend.value).toBe(0);
    for (const mat of [
      crossing.materials.lit,
      crossing.materials.gold,
      crossing.materials.ink,
      crossing.materials.glow,
      crossing.materials.shadow,
    ]) {
      expect(mat.onBeforeCompile).toBe(Material.prototype.onBeforeCompile);
    }

    crossing.dispose();
    lagoon.dispose();
  });

  it('switches tram crossing lights to steady lit under Reduce Motion and alternating flash otherwise', () => {
    const world = new CrossingWorld('w1', defaultLook);
    const frameBase = buildBusiestFrame(390, 844, 0.1, false);
    const leftOn = (world as unknown as { lampLeftOn: { mesh: InstancedMesh } }).lampLeftOn.mesh;
    const rightOn = (world as unknown as { lampRightOn: { mesh: InstancedMesh } }).lampRightOn.mesh;

    // Normal mode at clock = 0.1 (floor(0.4) % 2 === 0 -> left lit, right off).
    world.update(frameBase, 1 / 60);
    expect(leftOn.count).toBeGreaterThan(0);
    expect(rightOn.count).toBe(0);

    // Normal mode at clock = 0.3 (floor(1.2) % 2 === 1 -> right lit, left off).
    world.update({ ...frameBase, clock: 0.3 }, 1 / 60);
    expect(leftOn.count).toBe(0);
    expect(rightOn.count).toBeGreaterThan(0);

    // Reduce Motion: both lamps stay steadily lit with no flashing.
    world.update({ ...frameBase, clock: 0.1, reducedMotion: true }, 1 / 60);
    expect(leftOn.count).toBeGreaterThan(0);
    expect(rightOn.count).toBe(leftOn.count);

    world.dispose();
  });

  it('frees 100% of created geometries and materials on dispose across 10 consecutive runs', () => {
    for (let run = 0; run < 10; run++) {
      const world = new CrossingWorld('w1', defaultLook);
      world.update(buildBusiestFrame(390, 844, run * 0.5), 1 / 60);

      const geos = new Set<BufferGeometry>();
      const mats = new Set<Material>();
      const freedGeos = new Set<BufferGeometry>();
      const freedMats = new Set<Material>();

      world.scene.traverse(o => {
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        geos.add(mesh.geometry);
        for (const mt of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          mats.add(mt);
        }
      });

      expect(geos.size).toBeGreaterThan(25);
      expect(mats.size).toBeGreaterThan(3);

      for (const g of geos) g.addEventListener('dispose', () => freedGeos.add(g));
      for (const mt of mats) mt.addEventListener('dispose', () => freedMats.add(mt));

      world.dispose();
      expect(freedGeos.size, `run ${run} geometries`).toBe(geos.size);
      expect(freedMats.size, `run ${run} materials`).toBe(mats.size);
    }
  });
});
