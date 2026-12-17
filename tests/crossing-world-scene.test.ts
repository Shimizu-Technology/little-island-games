import { describe, expect, it, vi } from 'vitest';
import {
  Material,
  Matrix4,
  Quaternion,
  Raycaster,
  Vector3,
  type BufferGeometry,
  type InstancedMesh,
  type Mesh,
} from 'three';
import { defaultLook } from '../src/islander/look';
import { LagoonWorld } from '../src/arcade/games/lagoon-run/three/LagoonWorld';
import {
  cameraViewDirection,
  PLAYFIELD_COLUMNS,
  stepCrossingCamera,
  type CrossingCameraInput,
  type CrossingCameraState,
} from '../src/arcade/games/crab-crossing/three/camera';
import {
  CrossingWorld,
  type CrossingMoverData,
  type CrossingRowData,
  type CrossingSceneFrame,
} from '../src/arcade/games/crab-crossing/three/CrossingWorld';
import { CAR_PALETTES, PIECE_LENGTHS } from '../src/arcade/games/crab-crossing/three/pieces';
import { HitFx } from '../src/arcade/games/crab-crossing/play/hitFx';
import { BIRD_AFTER, IdleBird } from '../src/arcade/games/crab-crossing/play/bird';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const ALL_VIEWPORTS = [
  ['375x667', 375, 667],
  ['390x844', 390, 844],
  ['768x1024', 768, 1024],
  ['1024x768', 1024, 768],
  ['1133x744', 1133, 744],
  ['844x390', 844, 390],
] as const;

type WorldInternals = {
  sandLight: { mesh: InstancedMesh };
  sandDark: { mesh: InstancedMesh };
  grassLight: { mesh: InstancedMesh };
  grassDark: { mesh: InstancedMesh };
  roadPlain: { mesh: InstancedMesh };
  roadDashed: { mesh: InstancedMesh };
  tramRail: { mesh: InstancedMesh };
  lagoonLight: { mesh: InstancedMesh };
  lagoonDark: { mesh: InstancedMesh };
  palms: { lit: { mesh: InstancedMesh }; ink: { mesh: InstancedMesh } };
  hibiscus: { lit: { mesh: InstancedMesh }; ink: { mesh: InstancedMesh } };
  boulders: { lit: { mesh: InstancedMesh }; ink: { mesh: InstancedMesh } };
  borderPalms: { mesh: InstancedMesh };
  borderHibiscus: { mesh: InstancedMesh };
  borderBoulders: { mesh: InstancedMesh };
  latteStones: { mesh: InstancedMesh };
  seaTurtles: { mesh: InstancedMesh };
  carLits: { mesh: InstancedMesh }[];
  carInk: { mesh: InstancedMesh };
  buses: { lit: { mesh: InstancedMesh }; ink: { mesh: InstancedMesh } };
  trams: { lit: { mesh: InstancedMesh }; ink: { mesh: InstancedMesh } };
  tramCars: { lit: { mesh: InstancedMesh }; ink: { mesh: InstancedMesh } };
  logs3: { lit: { mesh: InstancedMesh }; ink: { mesh: InstancedMesh } };
  logs4: { lit: { mesh: InstancedMesh }; ink: { mesh: InstancedMesh } };
  rafts: { lit: { mesh: InstancedMesh }; ink: { mesh: InstancedMesh } };
  canoes: { lit: { mesh: InstancedMesh }; ink: { mesh: InstancedMesh } };
  crossingPosts: { lit: { mesh: InstancedMesh }; ink: { mesh: InstancedMesh } };
  lampLeftOn: { mesh: InstancedMesh };
  lampRightOn: { mesh: InstancedMesh };
  lampLeftOff: { mesh: InstancedMesh };
  lampRightOff: { mesh: InstancedMesh };
  kerbStudOff: { mesh: InstancedMesh };
  kerbLampRed: { mesh: InstancedMesh };
  kerbLampAmber: { mesh: InstancedMesh };
  shells: { mesh: InstancedMesh };
  shadowDiscs: { mesh: InstancedMesh };
  shadowRects: { mesh: InstancedMesh };
};

function internals(world: CrossingWorld): WorldInternals {
  return world as unknown as WorldInternals;
}

function groundStripMeshes(world: CrossingWorld): InstancedMesh[] {
  const w = internals(world);
  return [
    w.sandLight.mesh,
    w.sandDark.mesh,
    w.grassLight.mesh,
    w.grassDark.mesh,
    w.roadPlain.mesh,
    w.roadDashed.mesh,
    w.tramRail.mesh,
    w.lagoonLight.mesh,
    w.lagoonDark.mesh,
  ];
}

function collectDrawnGroundRows(world: CrossingWorld): Set<number> {
  const rows = new Set<number>();
  const m = new Matrix4();
  const p = new Vector3();
  for (const mesh of groundStripMeshes(world)) {
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      rows.add(Math.round(-p.z));
    }
  }
  return rows;
}

function makeCameraInput(width: number, height: number, overrides: Partial<CrossingCameraInput> = {}): CrossingCameraInput {
  return {
    row: 4,
    col: 4,
    idleTime: 0,
    helper: false,
    reducedMotion: false,
    countingLevel: false,
    width,
    height,
    ...overrides,
  };
}

/** Build a dense, full-span (-16..40) screen containing every piece and row type well beyond the cull window. */
export function buildBusiestFrame(
  width: number,
  height: number,
  clock = 1.2,
  reducedMotion = false,
  minRow = -16,
  maxRow = 40,
): CrossingSceneFrame {
  const rows: CrossingRowData[] = [];
  for (let row = minRow; row <= maxRow; row++) {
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
              { kind: 'car', col: 1.5, direction: 1, variant: Math.abs(row) },
              { kind: 'car', col: 6.5, direction: 1, variant: Math.abs(row) + 1 },
            ]
          : [
              { kind: 'bus', col: 2.5, direction: -1 },
              { kind: 'car', col: 7.2, direction: -1, variant: Math.abs(row) + 2 },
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
          { kind: 'raft', col: 8.4, direction: -1 },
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
    camera: makeCameraInput(width, height, { row: 4.5, col: 4, reducedMotion }),
    clock,
    reducedMotion,
  };
}

function buildUniformRows(minRow: number, maxRow: number, makeRow: (row: number) => CrossingRowData): CrossingRowData[] {
  const rows: CrossingRowData[] = [];
  for (let row = minRow; row <= maxRow; row++) rows.push(makeRow(row));
  return rows;
}

function settledCameraFor(width: number, height: number, row: number, col: number): CrossingCameraState {
  let cam: CrossingCameraState = { camRow: row, camCol: col, sideOffset: 0, retreating: false };
  const input = makeCameraInput(width, height, { row, col, helper: true });
  for (let f = 0; f < 30; f++) cam = stepCrossingCamera(cam, input, 1 / 60);
  return cam;
}

const _testPt = new Vector3();

/** Exact point-sampled check of whether any point of a world-space box projects inside NDC [-1, 1] x [-1, 1]. */
function isWorldBoxOnScreen(
  world: CrossingWorld,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number,
): boolean {
  const nx = Math.max(1, Math.ceil((maxX - minX) / 0.25));
  const nz = Math.max(1, Math.ceil((maxZ - minZ) / 0.25));
  for (let ix = 0; ix <= nx; ix++) {
    const x = minX + ((maxX - minX) * ix) / nx;
    for (let iz = 0; iz <= nz; iz++) {
      const z = minZ + ((maxZ - minZ) * iz) / nz;
      for (const y of [minY, maxY]) {
        _testPt.set(x, y, z).project(world.camera);
        if (_testPt.x >= -1 && _testPt.x <= 1 && _testPt.y >= -1 && _testPt.y <= 1) {
          return true;
        }
      }
    }
  }
  return false;
}

function isGroundStripOnScreen(world: CrossingWorld, row: number): boolean {
  const z = -row;
  return isWorldBoxOnScreen(world, -16.5, 16.5, -0.38, 0.03, z - 0.5, z + 0.5);
}

const MOVER_WORLD_Y: Record<CrossingMoverData['kind'], readonly [number, number]> = {
  car: [-0.05, 0.73],
  bus: [-0.05, 1.15],
  tram: [-0.04, 1.18],
  tramCar: [-0.04, 1.18],
  log3: [-0.27, 0.1],
  log4: [-0.27, 0.1],
  raft: [-0.15, 0.07],
  canoe: [-0.17, 0.14],
};

function hasInstanceAt(mesh: InstancedMesh, x: number, z: number, tol = 0.05): boolean {
  const m = new Matrix4();
  const p = new Vector3();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    p.setFromMatrixPosition(m);
    if (Math.abs(p.x - x) <= tol && Math.abs(p.z - z) <= tol) return true;
  }
  return false;
}

/**
 * Heaviest legal streams derived from the crossing generator's limits (generator.ts):
 * - at most 6 hazard rows before a rest strip (1–2 rows)
 * - neighbouring hazard bands differ; tram bands are 1 row; roads 1–4; lagoon 1–4
 * - roads: up to 3 vehicles per lane period; lagoon: up to 4 rides; tram: 1 full 3-car tram
 * - rest strips: non-adjacent blockers (<= 4–5); shells <= 2/row on rest and road rows.
 */
export function buildHeaviestLegalStreams(minRow = -16, maxRow = 40): [string, CrossingRowData[]][] {
  const road3Buses = (row: number): CrossingRowData => ({
    row,
    kind: 'road',
    movers: [
      { kind: 'bus', col: 0.5, direction: 1 },
      { kind: 'bus', col: 4.0, direction: 1 },
      { kind: 'bus', col: 7.5, direction: 1 },
    ],
    shells: [
      { col: 2, id: row * 10 + 2 },
      { col: 6, id: row * 10 + 6 },
    ],
  });
  const tramFull = (row: number): CrossingRowData => ({
    row,
    kind: 'tram',
    tramWarning: 'passing',
    movers: [{ kind: 'tram', col: 4.0, direction: 1 }],
  });
  const lagoonDense = (row: number): CrossingRowData => ({
    row,
    kind: 'lagoon',
    movers: [
      { kind: 'canoe', col: -0.5, direction: row % 2 === 0 ? 1 : -1 },
      { kind: 'canoe', col: 3.5, direction: row % 2 === 0 ? 1 : -1 },
      { kind: 'canoe', col: 7.5, direction: row % 2 === 0 ? 1 : -1 },
    ],
  });
  const restDense = (row: number): CrossingRowData => ({
    row,
    kind: row % 2 === 0 ? 'sand' : 'grass',
    obstacles: [
      { col: 0, kind: 'palm' },
      { col: 2, kind: 'palm' },
      { col: 6, kind: 'palm' },
      { col: 8, kind: 'palm' },
    ],
    shells: [
      { col: 4, id: row * 10 + 4 },
      { col: 5, id: row * 10 + 5 },
    ],
  });

  return [
    [
      'legal-road-heavy (4road+tram+road+rest)',
      buildUniformRows(minRow, maxRow, row => {
        const m = ((row % 7) + 7) % 7;
        if (m === 0) return restDense(row);
        if (m === 5) return tramFull(row);
        return road3Buses(row);
      }),
    ],
    [
      'legal-tram-heavy (tram/road x3 + rest)',
      buildUniformRows(minRow, maxRow, row => {
        const m = ((row % 7) + 7) % 7;
        if (m === 0) return restDense(row);
        return m % 2 === 1 ? tramFull(row) : road3Buses(row);
      }),
    ],
    [
      'legal-brief-repeat (rest+3bus-roads+tram)',
      buildUniformRows(minRow, maxRow, row => {
        const m = ((row % 5) + 5) % 5;
        if (m === 0) {
          return {
            row,
            kind: 'sand',
            obstacles: [
              { col: 1, kind: 'palm' },
              { col: 7, kind: 'hibiscus' },
            ],
          };
        }
        if (m === 4) return tramFull(row);
        return road3Buses(row);
      }),
    ],
    [
      'legal-lagoon-heavy (road+tram+4lagoon+rest)',
      buildUniformRows(minRow, maxRow, row => {
        const m = ((row % 7) + 7) % 7;
        if (m === 0) return restDense(row);
        if (m === 1) return road3Buses(row);
        if (m === 2) return tramFull(row);
        return lagoonDense(row);
      }),
    ],
    ['legal-rest-beyond (4 non-adj palms)', buildUniformRows(minRow, maxRow, restDense)],
  ];
}

describe('CrossingWorld scene assembly, culling, budgets, tram visibility, pools, matrix invariants and disposal', () => {
  it('stays within 120 draw calls and 105,000 triangles for every heaviest legal stream across all 6 sizes and cols 0/4/8, and < 120,000 for uniform tram/road rows', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const world = new CrossingWorld('w1', defaultLook, { row: 4, col: 4 });
    const legalStreams = buildHeaviestLegalStreams(-16, 40);

    const uniformImpossible: [string, CrossingRowData[]][] = [
      [
        'uniform-tram',
        buildUniformRows(-16, 40, row => ({
          row,
          kind: 'tram',
          tramWarning: 'passing',
          movers: [{ kind: 'tram', col: 4, direction: 1 }],
        })),
      ],
      [
        'uniform-road-3bus',
        buildUniformRows(-16, 40, row => ({
          row,
          kind: 'road',
          movers: [
            { kind: 'bus', col: 0.5, direction: -1 },
            { kind: 'bus', col: 4.0, direction: -1 },
            { kind: 'bus', col: 7.5, direction: -1 },
          ],
        })),
      ],
      [
        'uniform-road-4car',
        buildUniformRows(-16, 40, row => ({
          row,
          kind: 'road',
          movers: [
            { kind: 'car', col: 0.5, direction: 1, variant: 0 },
            { kind: 'car', col: 3.0, direction: 1, variant: 1 },
            { kind: 'car', col: 5.5, direction: 1, variant: 2 },
            { kind: 'car', col: 8.0, direction: 1, variant: 3 },
          ],
        })),
      ],
    ];

    for (const [vpLabel, w, h] of ALL_VIEWPORTS) {
      // Busy mixed scene with rows -16..40.
      world.setCameraState({ camRow: 4, camCol: 4, sideOffset: 0, retreating: false });
      world.update(buildBusiestFrame(w, h), 1 / 60);
      const busyStats = world.measureFrameStats();
      expect(busyStats.drawCalls, `busy ${vpLabel} calls`).toBeGreaterThan(20);
      expect(busyStats.drawCalls, `busy ${vpLabel} calls <= 120`).toBeLessThanOrEqual(120);
      expect(busyStats.triangles, `busy ${vpLabel} tris <= 105,000`).toBeLessThanOrEqual(105_000);

      // Heaviest legal streams across columns 0, 4 and 8.
      for (const [streamLabel, rows] of legalStreams) {
        for (const col of [0, 4, 8] as const) {
          const cam = settledCameraFor(w, h, 4, col);
          world.setCameraState(cam);
          world.update(
            {
              rows,
              islander: { fromRow: 4, fromCol: col, toRow: 4, toCol: col, progress: 0, direction: 'forward' },
              camera: makeCameraInput(w, h, { row: 4, col, helper: true }),
              clock: 0.1,
              reducedMotion: false,
            },
            0,
          );
          const stats = world.measureFrameStats();
          expect(stats.drawCalls, `${streamLabel} ${vpLabel} c${col} calls <= 120`).toBeLessThanOrEqual(120);
          expect(stats.triangles, `${streamLabel} ${vpLabel} c${col} tris <= 105,000`).toBeLessThanOrEqual(105_000);
        }
      }

      // Impossible uniform tram and road streams must still stay under 120,000.
      for (const [kindLabel, rows] of uniformImpossible) {
        for (const col of [0, 4, 8] as const) {
          const cam = settledCameraFor(w, h, 4, col);
          world.setCameraState(cam);
          world.update(
            {
              rows,
              islander: { fromRow: 4, fromCol: col, toRow: 4, toCol: col, progress: 0, direction: 'forward' },
              camera: makeCameraInput(w, h, { row: 4, col, helper: true }),
              clock: 0.1,
              reducedMotion: false,
            },
            0,
          );
          const stats = world.measureFrameStats();
          expect(stats.drawCalls, `${kindLabel} ${vpLabel} c${col} calls <= 120`).toBeLessThanOrEqual(120);
          expect(stats.triangles, `${kindLabel} ${vpLabel} c${col} tris < 120,000`).toBeLessThan(120_000);
        }
      }
    }

    world.dispose();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('stays within 110 draw calls and 110,000 triangles with a splash, its drops and the bird on top of the busiest views', () => {
    const world = new CrossingWorld('w1', defaultLook, { row: 4, col: 4 });
    const fx = new HitFx(world.scene);
    const bird = new IdleBird(world.scene, world.materials);
    // More than a round can show at once: a splash at its fullest and the bird in mid-visit.
    fx.show({ kind: 'splash', row: 5, x: 4, tick: 0 }, 0.4, false);
    for (let t = 0; t < BIRD_AFTER + 2; t += 0.1) bird.update(true, t, 4, 4, 0.1, false);
    expect([fx.root.visible, bird.root.visible]).toEqual([true, true]);
    const bare = new CrossingWorld('w1', defaultLook, { row: 4, col: 4 });
    for (const [vpLabel, w, h] of ALL_VIEWPORTS) {
      const frames: [string, CrossingSceneFrame][] = [['busy', buildBusiestFrame(w, h)]];
      for (const [label, rows] of buildHeaviestLegalStreams(-16, 40))
        for (const col of [0, 4, 8])
          frames.push([`${label} c${col}`, { rows, islander: { fromRow: 4, fromCol: col, toRow: 4, toCol: col, progress: 0, direction: 'forward' }, camera: makeCameraInput(w, h, { row: 4, col, helper: true }), clock: 0.1, reducedMotion: false }]);
      for (const [label, frame] of frames) {
        const cam = settledCameraFor(w, h, frame.camera.row, frame.camera.col);
        for (const each of [world, bare]) {
          each.setCameraState(cam);
          each.update(frame, 0);
        }
        const stats = world.measureFrameStats();
        expect(stats.drawCalls, `${label} ${vpLabel} calls`).toBeLessThanOrEqual(110);
        expect(stats.triangles, `${label} ${vpLabel} triangles`).toBeLessThanOrEqual(110_000);
        const plain = bare.measureFrameStats();
        expect(stats.drawCalls - plain.drawCalls).toBeLessThanOrEqual(14);
        expect(stats.triangles - plain.triangles).toBeLessThanOrEqual(6_000);
      }
    }
    fx.dispose();
    bird.dispose();
    world.dispose();
    bare.dispose();
  });

  it('culls every instanced piece sideways without popping or dropping any visible piece (including post shadows) across all 6 sizes, cols 0/4/8, and while moving', () => {
    const world = new CrossingWorld('w1', defaultLook, { row: 4, col: 4 });
    const wInt = internals(world);

    // Confirm off-screen pieces ARE actually culled sideways on a narrow portrait phone (390x844).
    const road3BusRows = buildUniformRows(-16, 40, row => ({
      row,
      kind: 'road',
      movers: [
        { kind: 'bus', col: -3.5, direction: 1 },
        { kind: 'bus', col: 4.0, direction: 1 },
        { kind: 'bus', col: 11.5, direction: 1 },
      ],
    }));
    world.setCameraState({ camRow: 4, camCol: 4, sideOffset: 0, retreating: false });
    world.update(
      {
        rows: road3BusRows,
        islander: { fromRow: 4, fromCol: 4, toRow: 4, toCol: 4, progress: 0, direction: 'forward' },
        camera: makeCameraInput(390, 844, { row: 4, col: 4, helper: true }),
        clock: 0.1,
        reducedMotion: false,
      },
      0,
    );
    const drawnRoadRows = collectDrawnGroundRows(world).size;
    // Far left/right buses at col -3.5 and col 11.5 must be culled sideways so count is far below 3 * drawnRoadRows.
    expect(wInt.buses.lit.mesh.count).toBeLessThan(drawnRoadRows * 2);
    expect(wInt.buses.lit.mesh.count).toBeGreaterThan(10);
    expect(wInt.buses.ink.mesh.count).toBe(wInt.buses.lit.mesh.count);
    expect(wInt.shadowRects.mesh.count).toBe(wInt.buses.lit.mesh.count);

    // Rich mixed world with every instanced piece kind, including tram rows preceded by rest strips
    // so crossing posts + post shadows enter/exit the top corner smoothly.
    const buildRichRows = (slide: number): CrossingRowData[] =>
      buildUniformRows(-18, 42, row => {
        const m = ((row % 6) + 6) % 6;
        if (m === 0) {
          return {
            row,
            kind: 'sand',
            obstacles: [
              { col: 0, kind: 'palm' },
              { col: 4, kind: 'hibiscus' },
              { col: 8, kind: 'boulder' },
            ],
            shells: [
              { col: 2, id: row * 10 + 2 },
              { col: 6, id: row * 10 + 6 },
            ],
          };
        }
        if (m === 1) {
          return {
            row,
            kind: 'tram',
            tramWarning: 'warn',
            movers: [{ kind: 'tram', col: 1 + slide * 6, direction: 1 }],
          };
        }
        if (m === 2) {
          return {
            row,
            kind: 'road',
            movers: [
              { kind: 'car', col: 0.5 + slide * 2, direction: 1, variant: 0 },
              { kind: 'bus', col: 6.5 - slide * 2, direction: -1 },
            ],
            shells: [{ col: 3, id: row * 10 + 3 }],
          };
        }
        if (m === 3) {
          return {
            row,
            kind: 'lagoon',
            movers: [
              { kind: 'log3', col: 0.8 + slide * 2, direction: 1 },
              { kind: 'log4', col: 6.8 - slide * 2, direction: 1 },
            ],
          };
        }
        if (m === 4) {
          return {
            row,
            kind: 'lagoon',
            movers: [
              { kind: 'raft', col: 1.0 + slide * 2, direction: -1 },
              { kind: 'canoe', col: 6.0 - slide * 2, direction: -1 },
            ],
          };
        }
        return {
          row,
          kind: 'grass',
          obstacles: [
            { col: 1, kind: 'boulder' },
            { col: 7, kind: 'palm' },
          ],
        };
      });

    const verifyNoVisiblePieceMissing = (label: string, rows: CrossingRowData[]) => {
      const drawnRows = collectDrawnGroundRows(world);
      const rowKindMap = new Map(rows.map(r => [r.row, r.kind]));
      for (const r of rows) {
        const z = -r.row;
        // Ground strip check.
        if (isGroundStripOnScreen(world, r.row)) {
          expect(drawnRows.has(r.row), `${label}: visible ground row ${r.row}`).toBe(true);
        }
        // Movers + shadows check.
        for (const mv of r.movers ?? []) {
          const halfX = PIECE_LENGTHS[mv.kind] * 0.5;
          const [minY, maxY] = MOVER_WORLD_Y[mv.kind];
          const mx = mv.col - 4;
          if (isWorldBoxOnScreen(world, mx - halfX, mx + halfX, minY, maxY, z - 0.45, z + 0.45)) {
            const mesh =
              mv.kind === 'car' ? wInt.carLits[mv.variant ?? 0].mesh
                : mv.kind === 'bus' ? wInt.buses.lit.mesh
                  : mv.kind === 'tram' ? wInt.trams.lit.mesh
                    : mv.kind === 'tramCar' ? wInt.tramCars.lit.mesh
                      : mv.kind === 'log3' ? wInt.logs3.lit.mesh
                        : mv.kind === 'log4' ? wInt.logs4.lit.mesh
                          : mv.kind === 'raft' ? wInt.rafts.lit.mesh
                            : wInt.canoes.lit.mesh;
            expect(hasInstanceAt(mesh, mx, z), `${label}: visible ${mv.kind} at (${r.row}, ${mv.col})`).toBe(true);
          }
        }
        // Playfield obstacles check.
        for (const ob of r.obstacles ?? []) {
          const ox = ob.col - 4;
          const maxY = ob.kind === 'palm' ? 1.66 : 0.65;
          if (isWorldBoxOnScreen(world, ox - 0.47, ox + 0.47, -0.05, maxY, z - 0.45, z + 0.45)) {
            const mesh =
              ob.kind === 'palm' ? wInt.palms.lit.mesh
                : ob.kind === 'hibiscus' ? wInt.hibiscus.lit.mesh
                  : wInt.boulders.lit.mesh;
            expect(hasInstanceAt(mesh, ox, z), `${label}: visible ${ob.kind} at (${r.row}, ${ob.col})`).toBe(true);
          }
        }
        // Shells check.
        for (const sh of r.shells ?? []) {
          const sx = sh.col - 4;
          if (isWorldBoxOnScreen(world, sx - 0.29, sx + 0.29, 0.0, 0.55, z - 0.24, z + 0.24)) {
            expect(hasInstanceAt(wInt.shells.mesh, sx, z), `${label}: visible shell at (${r.row}, ${sh.col})`).toBe(true);
          }
        }
        // Tram posts + post shadows (including top-corner shadow reach!) & kerb lights.
        if (r.kind === 'tram') {
          const prevKind = rowKindMap.get(r.row - 1);
          if (prevKind === 'sand' || prevKind === 'grass') {
            const posZ = z + 0.62;
            for (const pCol of [-0.9, 8.9]) {
              const lx = pCol - 4;
              // Include full post height AND post shadow disc (r = 0.22 around posZ).
              if (isWorldBoxOnScreen(world, lx - 0.31, lx + 0.31, 0.0, 1.5, posZ - 0.22, posZ + 0.24)) {
                expect(hasInstanceAt(wInt.crossingPosts.lit.mesh, lx, posZ), `${label}: visible post/shadow at row ${r.row} col ${pCol}`).toBe(true);
                expect(hasInstanceAt(wInt.shadowDiscs.mesh, lx, posZ), `${label}: visible post shadow disc at row ${r.row} col ${pCol}`).toBe(true);
              }
            }
          }
          for (const kzOff of [-0.45, 0.45]) {
            const kz = z + kzOff;
            for (let col = 0; col < PLAYFIELD_COLUMNS; col++) {
              const kx = col - 4;
              if (isWorldBoxOnScreen(world, kx - 0.12, kx + 0.12, 0, 0.05, kz - 0.05, kz + 0.05)) {
                const present =
                  hasInstanceAt(wInt.kerbLampRed.mesh, kx, kz) ||
                  hasInstanceAt(wInt.kerbLampAmber.mesh, kx, kz) ||
                  hasInstanceAt(wInt.kerbStudOff.mesh, kx, kz);
                expect(present, `${label}: visible kerb light at row ${r.row} col ${col}`).toBe(true);
              }
            }
          }
        }
      }
    };

    for (const [vpLabel, w, h] of ALL_VIEWPORTS) {
      for (const col of [0, 4, 8] as const) {
        // Test fractional forward positions + sliding movers (catches top-corner post shadow pop too).
        for (const step of [0, 0.25, 0.5, 0.75]) {
          const cam = settledCameraFor(w, h, 4 + step, col);
          const rows = buildRichRows(step);
          world.setCameraState(cam);
          world.update(
            {
              rows,
              islander: { fromRow: 4 + step, fromCol: col, toRow: 4 + step, toCol: col, progress: 0, direction: 'forward' },
              camera: makeCameraInput(w, h, { row: 4 + step, col, helper: true }),
              clock: 0.1,
              reducedMotion: false,
            },
            0,
          );
          verifyNoVisiblePieceMissing(`${vpLabel} c${col} step=${step}`, rows);
        }
      }

      // While moving forward and dropping back 7 rows.
      world.setCameraState({ camRow: 10, camCol: 4, sideOffset: 0, retreating: false });
      let row = 10;
      const movingRows = buildRichRows(0.3);
      for (let f = 0; f < 15; f++) {
        row += 5 / 60;
        world.update(
          {
            rows: movingRows,
            islander: { fromRow: row, fromCol: 4, toRow: row, toCol: 4, progress: 0, direction: 'forward' },
            camera: makeCameraInput(w, h, { row, col: 4 }),
            clock: f / 60,
            reducedMotion: false,
          },
          1 / 60,
        );
      }
      verifyNoVisiblePieceMissing(`${vpLabel} moving forward`, movingRows);

      const dropRow = Math.floor(row) - 7;
      for (let f = 0; f < 6; f++) {
        world.update(
          {
            rows: movingRows,
            islander: { fromRow: dropRow, fromCol: 4, toRow: dropRow, toCol: 4, progress: 0, direction: 'back' },
            camera: makeCameraInput(w, h, { row: dropRow, col: 4 }),
            clock: 1 + f / 60,
            reducedMotion: false,
          },
          1 / 60,
        );
      }
      verifyNoVisiblePieceMissing(`${vpLabel} drop-back`, movingRows);
    }

    world.dispose();
  });

  it('draws crossing posts only when the row before a tram is a rest strip so no post overlaps any mover path', () => {
    const world = new CrossingWorld('w1', defaultLook, { row: 4, col: 4 });
    const wInt = internals(world);

    // Tram rows preceded by sand (row 4), grass (row 8), road (row 12), lagoon (row 16), and tram (row 19).
    const rows: CrossingRowData[] = buildUniformRows(-10, 30, row => {
      if (row === 3) return { row, kind: 'sand' };
      if (row === 4) return { row, kind: 'tram', tramWarning: 'warn', movers: [{ kind: 'tram', col: 4, direction: 1 }] };
      if (row === 7) return { row, kind: 'grass' };
      if (row === 8) return { row, kind: 'tram', tramWarning: 'warn', movers: [{ kind: 'tram', col: 4, direction: -1 }] };
      if (row === 11) return { row, kind: 'road', movers: [{ kind: 'bus', col: 0, direction: 1 }, { kind: 'car', col: 8, direction: 1 }] };
      if (row === 12) return { row, kind: 'tram', tramWarning: 'warn', movers: [{ kind: 'tram', col: 4, direction: 1 }] };
      if (row === 15) return { row, kind: 'lagoon', movers: [{ kind: 'log4', col: 0, direction: 1 }, { kind: 'log4', col: 8, direction: 1 }] };
      if (row === 16) return { row, kind: 'tram', tramWarning: 'warn' };
      if (row === 18) return { row, kind: 'tram', tramWarning: 'warn' };
      if (row === 19) return { row, kind: 'tram', tramWarning: 'warn' };
      return { row, kind: 'sand' };
    });

    const rowMap = new Map(rows.map(r => [r.row, r]));
    const m = new Matrix4();
    const pos = new Vector3();

    // Check across landscape windows that cover every tram row above (posts on both sides visible at 844x390).
    for (const camRow of [4, 12, 16]) {
      world.setCameraState({ camRow, camCol: 4, sideOffset: 0, retreating: false });
      world.update(
        {
          rows,
          islander: { fromRow: camRow, fromCol: 4, toRow: camRow, toCol: 4, progress: 0, direction: 'forward' },
          camera: makeCameraInput(844, 390, { row: camRow, col: 4, helper: true }),
          clock: 0.1,
          reducedMotion: false,
        },
        0,
      );

      // Every drawn post must belong to a tram row preceded by a rest strip and never overlap any mover's Z-path.
      for (let i = 0; i < wInt.crossingPosts.lit.mesh.count; i++) {
        wInt.crossingPosts.lit.mesh.getMatrixAt(i, m);
        pos.setFromMatrixPosition(m);
        const postMinZ = pos.z - 0.17;
        const postMaxZ = pos.z + 0.245; // includes front lamp lens reach
        const tramRow = Math.round(-(pos.z - 0.62));
        const prevRow = rowMap.get(tramRow - 1);
        expect(prevRow?.kind === 'sand' || prevRow?.kind === 'grass', `post at tram row ${tramRow} must follow rest strip, got ${prevRow?.kind}`).toBe(true);

        // Check zero Z-overlap with any moving piece's lane path in tramRow, tramRow - 1, or tramRow + 1.
        for (const checkRow of [tramRow - 1, tramRow, tramRow + 1]) {
          const rd = rowMap.get(checkRow);
          if (!rd) continue;
          const hasMovingPath = rd.kind === 'road' || rd.kind === 'tram' || rd.kind === 'lagoon' || (rd.movers?.length ?? 0) > 0;
          if (!hasMovingPath) continue;
          const laneMinZ = -checkRow - 0.43;
          const laneMaxZ = -checkRow + 0.43;
          const overlaps = postMinZ < laneMaxZ && postMaxZ > laneMinZ;
          expect(overlaps, `post at z=${pos.z.toFixed(2)} must not overlap ${rd.kind} row ${checkRow} [${laneMinZ.toFixed(2)}, ${laneMaxZ.toFixed(2)}]`).toBe(false);
        }
      }

      if (camRow === 4) {
        // Tram row 4 (after sand) and row 8 (after grass) MUST draw posts.
        expect(hasInstanceAt(wInt.crossingPosts.lit.mesh, -4.9, -4 + 0.62)).toBe(true);
        expect(hasInstanceAt(wInt.crossingPosts.lit.mesh, 4.9, -4 + 0.62)).toBe(true);
        expect(hasInstanceAt(wInt.crossingPosts.lit.mesh, -4.9, -8 + 0.62)).toBe(true);
      }
      if (camRow === 12) {
        // Tram row 12 (after road) and row 16 (after lagoon) MUST draw zero posts (kerb lights still active!).
        expect(hasInstanceAt(wInt.crossingPosts.lit.mesh, -4.9, -12 + 0.62)).toBe(false);
        expect(hasInstanceAt(wInt.crossingPosts.lit.mesh, 4.9, -12 + 0.62)).toBe(false);
        expect(wInt.kerbLampRed.mesh.count + wInt.kerbLampAmber.mesh.count).toBeGreaterThanOrEqual(18);
      }
    }

    world.dispose();
  });

  it('returns an immutable copy from world.cameraState and copies cleanly via readCameraState', () => {
    const world = new CrossingWorld('w1', defaultLook, { row: 4, col: 4 });
    const initial = world.cameraState;
    expect(initial.camRow).toBe(4);
    expect(initial.camCol).toBe(4);

    // Advancing the world must NOT mutate the previously captured cameraState reference.
    const rows = buildUniformRows(-10, 30, row => ({ row, kind: 'sand' }));
    world.update(
      {
        rows,
        islander: { fromRow: 10, fromCol: 1, toRow: 10, toCol: 1, progress: 0, direction: 'forward' },
        camera: makeCameraInput(390, 844, { row: 10, col: 1, helper: true }),
        clock: 0.2,
        reducedMotion: false,
      },
      0.25,
    );

    const afterUpdate = world.cameraState;
    expect(afterUpdate).not.toBe(initial);
    expect(afterUpdate.camRow).toBeGreaterThan(initial.camRow);
    expect(afterUpdate.camCol).toBe(1);
    expect(initial.camRow).toBe(4);
    expect(initial.camCol).toBe(4);
    expect(initial.sideOffset).toBe(0);

    // Calling setCameraState must NOT mutate any previously returned snapshot either.
    world.setCameraState({ camRow: 20, camCol: 7, sideOffset: -1.1, retreating: true });
    expect(afterUpdate.camRow).toBeLessThan(15);
    expect(afterUpdate.retreating).toBe(false);

    // Zero-allocation readCameraState copies into the caller's scratch object.
    const out = { camRow: 0, camCol: 0, sideOffset: 0, retreating: false };
    const returned = world.readCameraState(out);
    expect(returned).toBe(out);
    expect(out).toEqual({ camRow: 20, camCol: 7, sideOffset: -1.1, retreating: true });

    world.dispose();
  });

  it('keeps at least 3 lit tram warning lights on screen and never all covered by obstacles, props or the Islander across cols 0..8 and tram rows 1..8 ahead', () => {
    const world = new CrossingWorld('w1', defaultLook, { row: 4, col: 4 });
    const wInt = internals(world);
    const [vx, vy, vz] = cameraViewDirection();
    const toCamera = new Vector3(vx, vy, vz).normalize();
    const rayDir = toCamera.clone().negate();
    const raycaster = new Raycaster();
    const m = new Matrix4();
    const pos = new Vector3();
    const ndc = new Vector3();

    const islanderMeshes: Mesh[] = [];
    world.islander.root.traverse(obj => {
      if ((obj as Mesh).isMesh) islanderMeshes.push(obj as Mesh);
    });

    const occluders = () => [
      wInt.palms.lit.mesh,
      wInt.hibiscus.lit.mesh,
      wInt.boulders.lit.mesh,
      wInt.borderPalms.mesh,
      wInt.borderHibiscus.mesh,
      wInt.borderBoulders.mesh,
      wInt.latteStones.mesh,
      wInt.crossingPosts.lit.mesh,
      ...islanderMeshes,
    ].filter(o => o.visible);

    const viewports = [
      ['375x667', 375, 667],
      ['390x844', 390, 844],
      ['1133x744', 1133, 744],
    ] as const;

    const islanderRow = 4;

    for (const [vpLabel, width, height] of viewports) {
      for (let col = 0; col < PLAYFIELD_COLUMNS; col++) {
        // Settle the camera for this Islander column (includes Item 8 middle-third lean).
        let cam = { camRow: islanderRow, camCol: col, retreating: false };
        for (let f = 0; f < 30; f++) {
          cam = stepCrossingCamera(cam, makeCameraInput(width, height, { row: islanderRow, col, helper: true }), 1 / 60);
        }

        for (let ahead = 1; ahead <= 8; ahead++) {
          const tramRow = islanderRow + ahead;
          const rows = buildUniformRows(-12, 30, row => {
            if (row === tramRow) {
              return { row, kind: 'tram', tramWarning: 'warn' };
            }
            if (row === tramRow - 1) {
              // Dense rest strip right before the tram row (leaves Islander's column open if on it).
              return {
                row,
                kind: 'sand',
                obstacles: [
                  ...(col !== 1 ? [{ col: 1, kind: 'palm' as const }] : []),
                  ...(col !== 4 ? [{ col: 4, kind: 'hibiscus' as const }] : []),
                  ...(col !== 7 ? [{ col: 7, kind: 'boulder' as const }] : []),
                ],
              };
            }
            return { row, kind: row % 2 === 0 ? 'sand' : 'grass' };
          });

          for (const [phaseLabel, clock, reducedMotion] of [
            ['flash-A', 0.1, false],
            ['flash-B', 0.3, false],
            ['reduce-motion', 0.1, true],
          ] as const) {
            world.setCameraState(cam);
            world.update(
              {
                rows,
                islander: {
                  fromRow: islanderRow,
                  fromCol: col,
                  toRow: islanderRow,
                  toCol: col,
                  progress: 0,
                  direction: 'forward',
                },
                camera: makeCameraInput(width, height, { row: islanderRow, col, helper: true, reducedMotion }),
                clock,
                reducedMotion,
              },
              0,
            );

            // Verify zero border props sit on edge columns (-1 and 9) of the rest row just before the tram row.
            const beforeZ = -(tramRow - 1);
            for (const borderMesh of [
              wInt.borderPalms.mesh,
              wInt.borderHibiscus.mesh,
              wInt.borderBoulders.mesh,
              wInt.latteStones.mesh,
            ]) {
              for (let i = 0; i < borderMesh.count; i++) {
                borderMesh.getMatrixAt(i, m);
                pos.setFromMatrixPosition(m);
                if (Math.abs(pos.z - beforeZ) < 0.2) {
                  expect(Math.abs(pos.x + 5), `${vpLabel} no edge prop at col -1 before tram`).toBeGreaterThan(0.3);
                  expect(Math.abs(pos.x - 5), `${vpLabel} no edge prop at col 9 before tram`).toBeGreaterThan(0.3);
                }
              }
            }

            // Collect all lit light positions (post lamps + kerb red & amber studs) for this tram row.
            const litPositions: Vector3[] = [];
            const pushLit = (mesh: InstancedMesh, localOffset: Vector3) => {
              for (let i = 0; i < mesh.count; i++) {
                mesh.getMatrixAt(i, m);
                const wp = localOffset.clone().applyMatrix4(m);
                litPositions.push(wp);
              }
            };
            pushLit(wInt.lampLeftOn.mesh, new Vector3(-0.21, 0.88, 0.14));
            pushLit(wInt.lampRightOn.mesh, new Vector3(0.21, 0.88, 0.14));
            pushLit(wInt.kerbLampRed.mesh, new Vector3(0, 0.026, 0));
            pushLit(wInt.kerbLampAmber.mesh, new Vector3(0, 0.026, 0));

            const onScreenLit: Vector3[] = [];
            for (const lp of litPositions) {
              ndc.copy(lp).project(world.camera);
              if (ndc.x >= -0.99 && ndc.x <= 0.99 && ndc.y >= -0.99 && ndc.y <= 0.99) {
                onScreenLit.push(lp);
              }
            }

            const tag = `${vpLabel} col=${col} ahead=${ahead} ${phaseLabel}`;
            expect(onScreenLit.length, `${tag}: >= 3 lit lights on screen`).toBeGreaterThanOrEqual(3);

            // Raycast from camera toward every on-screen lit light; recompute instanced bounding spheres
            // before casting so raycasts never miss hits against stale broad-phase spheres.
            const targets = occluders();
            for (const target of targets) {
              const inst = target as InstancedMesh;
              if (inst.isInstancedMesh) {
                inst.boundingSphere = null;
                inst.boundingBox = null;
                inst.computeBoundingSphere();
              }
            }
            let clearCount = 0;
            for (const lp of onScreenLit) {
              const origin = lp.clone().addScaledVector(toCamera, 20);
              raycaster.set(origin, rayDir);
              raycaster.near = 0;
              raycaster.far = 19.95;
              const hits = raycaster.intersectObjects(targets, false);
              if (hits.length === 0) clearCount++;
            }
            expect(clearCount, `${tag}: at least one on-screen lit light unobstructed`).toBeGreaterThanOrEqual(1);
          }
        }
      }
    }

    world.dispose();
  });

  it('never silently drops visible pieces when every row holds the densest legal row of each type, and warns once per pool on overflow', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const world = new CrossingWorld('w1', defaultLook, { row: 4, col: 4 });
    const wInt = internals(world);

    const runUniform = (rows: CrossingRowData[], width = 844, height = 390) => {
      world.setCameraState({ camRow: 4, camCol: 4, sideOffset: 0, retreating: false });
      world.update(
        {
          rows,
          islander: { fromRow: 4, fromCol: 4, toRow: 4, toCol: 4, progress: 0, direction: 'forward' },
          camera: makeCameraInput(width, height, { row: 4, col: 4, helper: true }),
          clock: 0.1,
          reducedMotion: false,
        },
        0,
      );
    };

    const verifyAllVisibleMoversDrawn = (
      label: string,
      rows: CrossingRowData[],
      mesh: InstancedMesh,
      inkMesh: InstancedMesh,
      kind: CrossingMoverData['kind'],
    ) => {
      const halfX = PIECE_LENGTHS[kind] * 0.5;
      const [minY, maxY] = MOVER_WORLD_Y[kind];
      let expectedOnScreen = 0;
      for (const r of rows) {
        const z = -r.row;
        for (const mv of r.movers ?? []) {
          const mx = mv.col - 4;
          if (isWorldBoxOnScreen(world, mx - halfX, mx + halfX, minY, maxY, z - 0.45, z + 0.45)) {
            expectedOnScreen++;
            expect(hasInstanceAt(mesh, mx, z), `${label} visible ${kind} at (${r.row}, ${mv.col})`).toBe(true);
          }
        }
      }
      expect(mesh.count, `${label} drawn >= visible`).toBeGreaterThanOrEqual(expectedOnScreen);
      expect(inkMesh.count, `${label} ink matches lit`).toBe(mesh.count);
      expect(expectedOnScreen, `${label} exercises dense screen`).toBeGreaterThan(25);
    };

    // Check at BOTH 768x1024 (most visible rows) and 844x390 (widest horizontal span, all 9 cols in view).
    for (const [vpLabel, width, height] of [
      ['768x1024', 768, 1024],
      ['844x390', 844, 390],
    ] as const) {
      // 1. Densest lagoon rows: 3 log3 / row (previously overflowed 48 and dropped logs silently!).
      const log3Rows = buildUniformRows(-16, 40, row => ({
        row,
        kind: 'lagoon',
        movers: [
          { kind: 'log3', col: 0.5, direction: 1 },
          { kind: 'log3', col: 4.0, direction: 1 },
          { kind: 'log3', col: 7.5, direction: 1 },
        ],
      }));
      runUniform(log3Rows, width, height);
      verifyAllVisibleMoversDrawn(`log3 ${vpLabel}`, log3Rows, wInt.logs3.lit.mesh, wInt.logs3.ink.mesh, 'log3');

      // 2. Densest log4 (2/row), raft (4/row), canoe (3/row).
      const log4Rows = buildUniformRows(-16, 40, row => ({
        row,
        kind: 'lagoon',
        movers: [
          { kind: 'log4', col: 1.5, direction: -1 },
          { kind: 'log4', col: 6.5, direction: -1 },
        ],
      }));
      runUniform(log4Rows, width, height);
      verifyAllVisibleMoversDrawn(`log4 ${vpLabel}`, log4Rows, wInt.logs4.lit.mesh, wInt.logs4.ink.mesh, 'log4');

      const raftRows = buildUniformRows(-16, 40, row => ({
        row,
        kind: 'lagoon',
        movers: [
          { kind: 'raft', col: 0.5, direction: 1 },
          { kind: 'raft', col: 3.0, direction: 1 },
          { kind: 'raft', col: 5.5, direction: 1 },
          { kind: 'raft', col: 8.0, direction: 1 },
        ],
      }));
      runUniform(raftRows, width, height);
      verifyAllVisibleMoversDrawn(`raft ${vpLabel}`, raftRows, wInt.rafts.lit.mesh, wInt.rafts.ink.mesh, 'raft');

      const canoeRows = buildUniformRows(-16, 40, row => ({
        row,
        kind: 'lagoon',
        movers: [
          { kind: 'canoe', col: 0.5, direction: -1 },
          { kind: 'canoe', col: 4.0, direction: -1 },
          { kind: 'canoe', col: 7.5, direction: -1 },
        ],
      }));
      runUniform(canoeRows, width, height);
      verifyAllVisibleMoversDrawn(`canoe ${vpLabel}`, canoeRows, wInt.canoes.lit.mesh, wInt.canoes.ink.mesh, 'canoe');

      // 3. Densest road rows: 4 cars/row all of the SAME colour variant + carInk + shadowRects.
      for (let variant = 0; variant < CAR_PALETTES.length; variant++) {
        const carRows = buildUniformRows(-16, 40, row => ({
          row,
          kind: 'road',
          movers: [
            { kind: 'car', col: 0.5, direction: 1, variant },
            { kind: 'car', col: 3.0, direction: 1, variant },
            { kind: 'car', col: 5.5, direction: 1, variant },
            { kind: 'car', col: 8.0, direction: 1, variant },
          ],
        }));
        runUniform(carRows, width, height);
        verifyAllVisibleMoversDrawn(`car[${variant}] ${vpLabel}`, carRows, wInt.carLits[variant].mesh, wInt.carInk.mesh, 'car');
        expect(wInt.shadowRects.mesh.count).toBe(wInt.carLits[variant].mesh.count);
      }

      // 4. Densest bus rows (3/row) and alternating rest/tram rows (so posts + kerb lights + trams all populate).
      const busRows = buildUniformRows(-16, 40, row => ({
        row,
        kind: 'road',
        movers: [
          { kind: 'bus', col: 0.5, direction: -1 },
          { kind: 'bus', col: 4.0, direction: -1 },
          { kind: 'bus', col: 7.5, direction: -1 },
        ],
      }));
      runUniform(busRows, width, height);
      verifyAllVisibleMoversDrawn(`bus ${vpLabel}`, busRows, wInt.buses.lit.mesh, wInt.buses.ink.mesh, 'bus');
      expect(wInt.shadowRects.mesh.count).toBe(wInt.buses.lit.mesh.count);

      const restTramRows = buildUniformRows(-16, 40, row =>
        row % 2 === 0
          ? { row, kind: 'sand' }
          : { row, kind: 'tram', tramWarning: 'warn', movers: [{ kind: 'tram', col: 4, direction: 1 }] },
      );
      runUniform(restTramRows, width, height);
      expect(wInt.trams.lit.mesh.count).toBeGreaterThanOrEqual(5);
      expect(wInt.crossingPosts.lit.mesh.count).toBeGreaterThanOrEqual(8);
      expect(wInt.kerbLampRed.mesh.count + wInt.kerbLampAmber.mesh.count).toBeGreaterThanOrEqual(70);

      // 5. Densest rest rows (8 obstacles/row + shells).
      const palmRows = buildUniformRows(-16, 40, row => ({
        row,
        kind: 'sand',
        obstacles: [0, 1, 2, 3, 5, 6, 7, 8].map(col => ({ col, kind: 'palm' as const })),
        shells: [{ col: 4, id: row }],
      }));
      runUniform(palmRows, width, height);
      expect(wInt.palms.lit.mesh.count).toBeGreaterThan(70);
      expect(wInt.palms.ink.mesh.count).toBe(wInt.palms.lit.mesh.count);
      expect(wInt.shells.mesh.count).toBeGreaterThan(8);
    }

    // Zero overflow warnings across every single densest legal test.
    expect(warn).not.toHaveBeenCalled();

    // Deliberate pathological overflow triggers a dev warning ONCE per pool (not repeated every frame!).
    const overflowRows = buildUniformRows(-16, 40, row => ({
      row,
      kind: 'road',
      movers: Array.from({ length: 14 }, (_, k) => ({
        kind: 'car' as const,
        col: 2 + (k % 5),
        direction: 1 as const,
        variant: 0,
      })),
    }));
    runUniform(overflowRows, 768, 1024);
    const warningsAfterFrame1 = warn.mock.calls.length;
    expect(warningsAfterFrame1).toBeGreaterThan(0);

    // Repeating the same overflowing frame must NOT spam warnings again.
    runUniform(overflowRows, 768, 1024);
    expect(warn.mock.calls.length).toBe(warningsAfterFrame1);

    world.dispose();
    warn.mockRestore();
  });

  it('verifies instance matrices directly: exact mover positions and facing, nothing extra inside |x| <= 4.5, crossing post clearance, and full ground strip coverage', () => {
    const world = new CrossingWorld('w1', defaultLook, { row: 4, col: 4 });
    const wInt = internals(world);

    const givenObstacles: { row: number; col: number; kind: 'palm' | 'hibiscus' | 'boulder' }[] = [
      { row: 4, col: 1, kind: 'palm' },
      { row: 4, col: 7, kind: 'boulder' },
      { row: 7, col: 3, kind: 'hibiscus' },
    ];
    const givenMovers: { row: number; mover: CrossingMoverData }[] = [
      { row: 5, mover: { kind: 'car', col: 1.75, direction: 1, variant: 0 } },
      { row: 5, mover: { kind: 'car', col: 6.25, direction: -1, variant: 1 } },
      { row: 6, mover: { kind: 'bus', col: 2.5, direction: -1 } },
      { row: 8, mover: { kind: 'tram', col: 4.0, direction: 1 } },
      { row: 9, mover: { kind: 'log3', col: 2.25, direction: 1 } },
      { row: 9, mover: { kind: 'log4', col: 6.75, direction: -1 } },
      { row: 10, mover: { kind: 'raft', col: 1.5, direction: -1 } },
      { row: 10, mover: { kind: 'canoe', col: 5.5, direction: 1 } },
    ];

    const rows = buildUniformRows(-12, 30, row => {
      if (row === 5 || row === 6) {
        return {
          row,
          kind: 'road',
          movers: givenMovers.filter(g => g.row === row).map(g => g.mover),
        };
      }
      if (row === 8) {
        // Preceded by rest row 7 so both crossing posts are drawn (at wide viewport).
        return {
          row,
          kind: 'tram',
          tramWarning: 'warn',
          movers: givenMovers.filter(g => g.row === row).map(g => g.mover),
        };
      }
      if (row === 9 || row === 10) {
        return {
          row,
          kind: 'lagoon',
          movers: givenMovers.filter(g => g.row === row).map(g => g.mover),
        };
      }
      return {
        row,
        kind: row % 2 === 0 ? 'sand' : 'grass',
        obstacles: givenObstacles.filter(o => o.row === row).map(({ col, kind }) => ({ col, kind })),
      };
    });

    world.setCameraState({ camRow: 4, camCol: 4, sideOffset: 0, retreating: false });
    world.update(
      {
        rows,
        islander: { fromRow: 4, fromCol: 4, toRow: 4, toCol: 4, progress: 0, direction: 'forward' },
        camera: makeCameraInput(390, 844, { row: 4, col: 4, helper: true }),
        clock: 0.1,
        reducedMotion: false,
      },
      0,
    );

    const m = new Matrix4();
    const pos = new Vector3();
    const quat = new Quaternion();
    const scl = new Vector3();
    const fwd = new Vector3();

    // 1. Every moving piece's world x === col - 4, z === -row, and facing matches mv.direction.
    const checkMoverBatch = (mesh: InstancedMesh, expected: { row: number; mover: CrossingMoverData }[]) => {
      expect(mesh.count).toBe(expected.length);
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        m.decompose(pos, quat, scl);
        fwd.set(1, 0, 0).applyQuaternion(quat);
        const match = expected.find(
          e => Math.abs(pos.x - (e.mover.col - 4)) < 1e-4 && Math.abs(pos.z - -e.row) < 1e-4,
        );
        expect(match, `mover instance (${pos.x.toFixed(2)}, ${pos.z.toFixed(2)}) matches exact col - 4`).toBeDefined();
        expect(fwd.x, `${match?.mover.kind} facing direction`).toBeCloseTo(match!.mover.direction, 4);
      }
    };

    checkMoverBatch(wInt.carLits[0].mesh, givenMovers.filter(g => g.mover.kind === 'car' && g.mover.variant === 0));
    checkMoverBatch(wInt.carLits[1].mesh, givenMovers.filter(g => g.mover.kind === 'car' && g.mover.variant === 1));
    checkMoverBatch(wInt.buses.lit.mesh, givenMovers.filter(g => g.mover.kind === 'bus'));
    checkMoverBatch(wInt.trams.lit.mesh, givenMovers.filter(g => g.mover.kind === 'tram'));
    checkMoverBatch(wInt.logs3.lit.mesh, givenMovers.filter(g => g.mover.kind === 'log3'));
    checkMoverBatch(wInt.logs4.lit.mesh, givenMovers.filter(g => g.mover.kind === 'log4'));
    checkMoverBatch(wInt.rafts.lit.mesh, givenMovers.filter(g => g.mover.kind === 'raft'));
    checkMoverBatch(wInt.canoes.lit.mesh, givenMovers.filter(g => g.mover.kind === 'canoe'));

    // 2. Given playfield obstacles sit at exact col - 4, -row, and ZERO extra obstacles/scenery/posts sit in |x| <= 4.5.
    const checkObstacleBatch = (mesh: InstancedMesh, kind: 'palm' | 'hibiscus' | 'boulder') => {
      const exp = givenObstacles.filter(o => o.kind === kind);
      expect(mesh.count, `playfield ${kind} count`).toBe(exp.length);
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        pos.setFromMatrixPosition(m);
        const found = exp.find(o => Math.abs(pos.x - (o.col - 4)) < 1e-4 && Math.abs(pos.z - -o.row) < 1e-4);
        expect(found, `${kind} at (${pos.x}, ${pos.z})`).toBeDefined();
      }
    };
    checkObstacleBatch(wInt.palms.lit.mesh, 'palm');
    checkObstacleBatch(wInt.hibiscus.lit.mesh, 'hibiscus');
    checkObstacleBatch(wInt.boulders.lit.mesh, 'boulder');

    // 3. Every row in view (including 12+ rows ahead in portrait 390x844) has a ground strip.
    const drawnRows = collectDrawnGroundRows(world);
    for (let r = 0; r <= 16; r++) {
      expect(drawnRows.has(r), `ground strip present for visible row ${r}`).toBe(true);
    }

    // Check border scenery & crossing posts at landscape 844x390 where both edges of row 8 are in view.
    world.setCameraState({ camRow: 6, camCol: 4, sideOffset: 0, retreating: false });
    world.update(
      {
        rows,
        islander: { fromRow: 6, fromCol: 4, toRow: 6, toCol: 4, progress: 0, direction: 'forward' },
        camera: makeCameraInput(844, 390, { row: 6, col: 4, helper: true }),
        clock: 0.1,
        reducedMotion: false,
      },
      0,
    );

    const strictlyOutsideMeshes: [string, InstancedMesh][] = [
      ['borderPalms', wInt.borderPalms.mesh],
      ['borderHibiscus', wInt.borderHibiscus.mesh],
      ['borderBoulders', wInt.borderBoulders.mesh],
      ['latteStones', wInt.latteStones.mesh],
      ['seaTurtles', wInt.seaTurtles.mesh],
      ['crossingPosts', wInt.crossingPosts.lit.mesh],
      ['lampLeftOn', wInt.lampLeftOn.mesh],
      ['lampRightOn', wInt.lampRightOn.mesh],
      ['lampLeftOff', wInt.lampLeftOff.mesh],
      ['lampRightOff', wInt.lampRightOff.mesh],
    ];
    for (const [label, mesh] of strictlyOutsideMeshes) {
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        pos.setFromMatrixPosition(m);
        expect(Math.abs(pos.x), `${label}[${i}] outside playfield |x| > 4.5`).toBeGreaterThan(4.5);
      }
    }

    // Crossing posts on row 8 (after rest row 7) also clear the tram's ±0.42 canopy path in Z.
    expect(wInt.crossingPosts.lit.mesh.count).toBe(2);
    for (let i = 0; i < wInt.crossingPosts.lit.mesh.count; i++) {
      wInt.crossingPosts.lit.mesh.getMatrixAt(i, m);
      pos.setFromMatrixPosition(m);
      expect(Math.abs(pos.x), 'post outside playfield').toBeGreaterThanOrEqual(4.8);
      expect(Math.abs(pos.z - -8), 'post plinth clear of tram z-path').toBeGreaterThanOrEqual(0.59);
    }

    world.dispose();
  });

  it('closes both sides with scenery and places sea turtles and reef boulders where no log can reach so they never disappear as logs pass', () => {
    const world = new CrossingWorld('w1', defaultLook, { row: 4, col: 4 });
    const wInt = internals(world);

    const makeRows = (logColLeft: number, logColRight: number) =>
      buildUniformRows(-12, 30, row => {
        if (row % 3 === 0) {
          return {
            row,
            kind: 'lagoon',
            movers: [
              { kind: 'log4', col: logColLeft, direction: -1 },
              { kind: 'log4', col: logColRight, direction: 1 },
            ],
          };
        }
        return { row, kind: row % 2 === 0 ? 'sand' : 'grass' };
      });

    const m = new Matrix4();
    const p = new Vector3();

    // Verify border scenery closes both sides at 844x390 and 1133x744.
    world.setCameraState({ camRow: 4, camCol: 4, sideOffset: 0, retreating: false });
    world.update(
      {
        rows: makeRows(-3.4, 11.4),
        islander: { fromRow: 4, fromCol: 4, toRow: 4, toCol: 4, progress: 0, direction: 'forward' },
        camera: makeCameraInput(844, 390, { row: 4, col: 4, helper: true }),
        clock: 1.0,
        reducedMotion: false,
      },
      0,
    );
    let leftBorder = 0;
    let rightBorder = 0;
    for (const mesh of [wInt.borderPalms.mesh, wInt.borderHibiscus.mesh, wInt.borderBoulders.mesh, wInt.latteStones.mesh]) {
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        p.setFromMatrixPosition(m);
        if (p.x < -4.5) leftBorder++;
        if (p.x > 4.5) rightBorder++;
      }
    }
    expect(leftBorder).toBeGreaterThan(10);
    expect(rightBorder).toBeGreaterThan(10);
    expect(wInt.latteStones.mesh.count).toBeGreaterThan(0);

    // Sweep a log4 across the entire engine visibleThings span (-3.49..11.49, edges -5.49..13.49 -> |x| <= 9.49):
    // turtles and boulders must stay visible with identical counts and never overlap any log.
    const cam = settledCameraFor(844, 390, 4, 0);
    let baselineTurtles = -1;
    let baselineBoulders = -1;
    for (const logPos of [-3.45, -2.5, 0, 4, 8, 10.5, 11.45]) {
      const rows = makeRows(logPos, 8 - logPos);
      world.setCameraState(cam);
      world.update(
        {
          rows,
          islander: { fromRow: 4, fromCol: 0, toRow: 4, toCol: 0, progress: 0, direction: 'forward' },
          camera: makeCameraInput(844, 390, { row: 4, col: 0, helper: true }),
          clock: 1.0,
          reducedMotion: false,
        },
        0,
      );
      expect(wInt.seaTurtles.mesh.count).toBeGreaterThan(0);
      if (baselineTurtles < 0) {
        baselineTurtles = wInt.seaTurtles.mesh.count;
        baselineBoulders = wInt.borderBoulders.mesh.count;
      } else {
        expect(wInt.seaTurtles.mesh.count, `turtles never vanish at logPos=${logPos}`).toBe(baselineTurtles);
        expect(wInt.borderBoulders.mesh.count, `boulders never vanish at logPos=${logPos}`).toBe(baselineBoulders);
      }

      for (let i = 0; i < wInt.seaTurtles.mesh.count; i++) {
        wInt.seaTurtles.mesh.getMatrixAt(i, m);
        p.setFromMatrixPosition(m);
        // Engine max log4 edge is |x| = 9.5; turtle half-width is 0.45 -> |x| >= 10.0 guarantees zero overlap.
        expect(Math.abs(p.x), `turtle ${i} beyond max log4 reach`).toBeGreaterThanOrEqual(10.0);
        const row = Math.round(-p.z);
        const col = p.x + 4;
        const rowData = rows.find(r => r.row === row);
        for (const mv of rowData?.movers ?? []) {
          const half = PIECE_LENGTHS[mv.kind] * 0.5;
          expect(Math.abs(col - mv.col), `turtle clear of ${mv.kind} at row ${row}`).toBeGreaterThan(half + 0.45);
        }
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

  it('switches tram post and kerb lights between quiet off studs, alternating red/amber flash, and steady Reduce Motion', () => {
    const world = new CrossingWorld('w1', defaultLook);
    const wInt = internals(world);
    const tramOnlyRows = buildUniformRows(-10, 20, row => ({
      row,
      kind: row === 6 ? 'tram' : 'sand',
      tramWarning: row === 6 ? 'warn' : undefined,
    }));
    const frameFor = (clock: number, reducedMotion: boolean, warn: 'off' | 'warn' = 'warn'): CrossingSceneFrame => ({
      rows: tramOnlyRows.map(r => (r.row === 6 ? { ...r, tramWarning: warn } : r)),
      islander: { fromRow: 4, fromCol: 4, toRow: 4, toCol: 4, progress: 0, direction: 'forward' },
      camera: makeCameraInput(844, 390, { row: 4, col: 4, helper: true, reducedMotion }),
      clock,
      reducedMotion,
    });

    // Unlit: quiet studs only, zero glowing post or kerb lamps (at 844x390 both posts and all 18 kerb studs are in view).
    world.setCameraState({ camRow: 4, camCol: 4, sideOffset: 0, retreating: false });
    world.update(frameFor(0.1, false, 'off'), 0);
    expect(wInt.kerbStudOff.mesh.count).toBe(18);
    expect(wInt.kerbLampRed.mesh.count).toBe(0);
    expect(wInt.kerbLampAmber.mesh.count).toBe(0);
    expect(wInt.lampLeftOn.mesh.count).toBe(0);
    expect(wInt.lampRightOn.mesh.count).toBe(0);

    // Normal mode phase A (clock = 0.1): left post lamp lit + 9 red & 9 amber kerb studs.
    world.update(frameFor(0.1, false, 'warn'), 0);
    expect(wInt.lampLeftOn.mesh.count).toBe(2);
    expect(wInt.lampRightOn.mesh.count).toBe(0);
    expect(wInt.kerbLampRed.mesh.count).toBe(9);
    expect(wInt.kerbLampAmber.mesh.count).toBe(9);
    expect(wInt.kerbStudOff.mesh.count).toBe(0);
    const mA = new Matrix4();
    const pA = new Vector3();
    wInt.kerbLampRed.mesh.getMatrixAt(0, mA);
    pA.setFromMatrixPosition(mA);

    // Normal mode phase B (clock = 0.3): right post lamp lit + kerb red/amber positions swap!
    world.update(frameFor(0.3, false, 'warn'), 0);
    expect(wInt.lampLeftOn.mesh.count).toBe(0);
    expect(wInt.lampRightOn.mesh.count).toBe(2);
    expect(wInt.kerbLampRed.mesh.count).toBe(9);
    expect(wInt.kerbLampAmber.mesh.count).toBe(9);
    const mB = new Matrix4();
    const pB = new Vector3();
    wInt.kerbLampRed.mesh.getMatrixAt(0, mB);
    pB.setFromMatrixPosition(mB);
    expect(Math.hypot(pA.x - pB.x, pA.z - pB.z), 'kerb red/amber flash flips phase').toBeGreaterThan(0.5);

    // Reduce Motion: both post lamps AND all 18 kerb studs stay steadily lit across clocks.
    world.update(frameFor(0.1, true, 'warn'), 0);
    expect(wInt.lampLeftOn.mesh.count).toBe(2);
    expect(wInt.lampRightOn.mesh.count).toBe(2);
    expect(wInt.kerbLampRed.mesh.count + wInt.kerbLampAmber.mesh.count).toBe(18);
    wInt.kerbLampRed.mesh.getMatrixAt(0, mA);
    pA.setFromMatrixPosition(mA);
    world.update(frameFor(0.3, true, 'warn'), 0);
    wInt.kerbLampRed.mesh.getMatrixAt(0, mB);
    pB.setFromMatrixPosition(mB);
    expect(Math.hypot(pA.x - pB.x, pA.z - pB.z), 'Reduce Motion stays steady').toBeLessThan(1e-5);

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
