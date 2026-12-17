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
  projectGridPoint,
  stepCrossingCamera,
  visibleRowBounds,
  type CrossingCameraInput,
} from '../src/arcade/games/crab-crossing/three/camera';
import {
  CrossingWorld,
  type CrossingMoverData,
  type CrossingRowData,
  type CrossingSceneFrame,
} from '../src/arcade/games/crab-crossing/three/CrossingWorld';
import { CAR_PALETTES, PIECE_LENGTHS } from '../src/arcade/games/crab-crossing/three/pieces';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const ALL_VIEWPORTS = [
  ['375x667', 375, 667],
  ['390x844', 390, 844],
  ['768x1024', 768, 1024],
  ['1024x768', 1024, 768],
  ['1133x744', 1133, 744],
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

describe('CrossingWorld scene assembly, culling, budgets, tram visibility, pools, matrix invariants and disposal', () => {
  it('stays within 120 draw calls and 105,000 triangles across all 5 viewports with rows -16..40 for busy mix and heaviest single row types', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const world = new CrossingWorld('w1', defaultLook, { row: 4, col: 4 });

    const singleTypeSets: [string, CrossingRowData[]][] = [
      [
        'all-rest',
        buildUniformRows(-16, 40, row => ({
          row,
          kind: row % 2 === 0 ? 'sand' : 'grass',
          obstacles: [
            { col: 0, kind: 'palm' },
            { col: 2, kind: 'hibiscus' },
            { col: 6, kind: 'boulder' },
            { col: 8, kind: 'palm' },
          ],
          shells: [{ col: 4, id: row * 10 + 4 }],
        })),
      ],
      [
        'all-road',
        buildUniformRows(-16, 40, row => ({
          row,
          kind: 'road',
          movers: row % 2 === 0
            ? [
                { kind: 'car', col: 1.5, direction: 1, variant: Math.abs(row) },
                { kind: 'car', col: 6.5, direction: 1, variant: Math.abs(row) + 1 },
              ]
            : [
                { kind: 'bus', col: 2.5, direction: -1 },
                { kind: 'car', col: 7.2, direction: -1, variant: Math.abs(row) + 2 },
              ],
          shells: [{ col: 4, id: row * 10 + 4 }],
        })),
      ],
      [
        'all-lagoon',
        buildUniformRows(-16, 40, row => ({
          row,
          kind: 'lagoon',
          movers: [
            { kind: 'log3', col: 0.8, direction: 1 },
            { kind: 'log3', col: 4.3, direction: 1 },
            { kind: 'log3', col: 7.8, direction: 1 },
          ],
        })),
      ],
    ];

    for (const [vpLabel, w, h] of ALL_VIEWPORTS) {
      // Busy mixed scene with rows -16..40.
      world.setCameraState({ camRow: 4, camCol: 4, retreating: false });
      world.update(buildBusiestFrame(w, h), 1 / 60);
      const busyStats = world.measureFrameStats();
      expect(busyStats.drawCalls, `busy ${vpLabel} calls`).toBeGreaterThan(20);
      expect(busyStats.drawCalls, `busy ${vpLabel} calls <= 120`).toBeLessThanOrEqual(120);
      expect(busyStats.triangles, `busy ${vpLabel} tris <= 105,000`).toBeLessThanOrEqual(105_000);

      // Heaviest single row types with rows -16..40.
      for (const [kindLabel, rows] of singleTypeSets) {
        world.setCameraState({ camRow: 4, camCol: 4, retreating: false });
        world.update(
          {
            rows,
            islander: { fromRow: 4, fromCol: 4, toRow: 4, toCol: 4, progress: 0, direction: 'forward' },
            camera: makeCameraInput(w, h, { row: 4, col: 4 }),
            clock: 1.0,
            reducedMotion: false,
          },
          1 / 60,
        );
        const stats = world.measureFrameStats();
        expect(stats.drawCalls, `${kindLabel} ${vpLabel} calls <= 120`).toBeLessThanOrEqual(120);
        expect(stats.triangles, `${kindLabel} ${vpLabel} tris <= 105,000`).toBeLessThanOrEqual(105_000);
      }
    }

    world.dispose();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('culls strictly to the camera window without clipping any visible row across all 5 sizes, fractional positions, forward motion and drop-back', () => {
    const world = new CrossingWorld('w1', defaultLook, { row: 4, col: 4 });
    const fullRows = buildUniformRows(-20, 45, row => ({
      row,
      kind: row % 3 === 0 ? 'lagoon' : row % 3 === 1 ? 'sand' : 'road',
    }));

    const checkNoVisibleRowMissing = (label: string, w: number, h: number) => {
      const drawn = collectDrawnGroundRows(world);
      const state = world.cameraState;
      // Far off-screen rows must actually be culled.
      expect(drawn.has(-20), `${label} culls -20`).toBe(false);
      expect(drawn.has(45), `${label} culls 45`).toBe(false);

      // Every row with ANY visible point (ground strip depth y=-0.14..0 or tall prop y=1.60) must be drawn.
      const pt = { screenX: 0, screenY: 0 };
      for (let row = -18; row <= 43; row++) {
        let rowVisible = false;
        // Sample across visible columns and both ground edge (-0.5..+0.5) and tall prop height (y=0..-0.14..1.60).
        for (const rOff of [-0.5, 0, 0.5]) {
          for (const y of [-0.14, 0, 1.55]) {
            for (let col = -8; col <= 16; col += 2) {
              projectGridPoint(state, row + rOff, col, w, h, y, pt);
              if (pt.screenX >= 0 && pt.screenX <= 1 && pt.screenY >= 0 && pt.screenY <= 1) {
                rowVisible = true;
                break;
              }
            }
            if (rowVisible) break;
          }
          if (rowVisible) break;
        }
        if (rowVisible) {
          expect(drawn.has(row), `${label}: visible row ${row} must be drawn (camRow=${state.camRow.toFixed(2)})`).toBe(true);
        }
      }
    };

    for (const [vpLabel, w, h] of ALL_VIEWPORTS) {
      // Static & fractional camera positions.
      for (const frac of [4.0, 4.35, 4.75, 4.95]) {
        world.setCameraState({ camRow: frac, camCol: 4, retreating: false });
        world.update(
          {
            rows: fullRows,
            islander: { fromRow: frac, fromCol: 4, toRow: frac, toCol: 4, progress: 0, direction: 'forward' },
            camera: makeCameraInput(w, h, { row: frac, col: 4, helper: true }),
            clock: 0.5,
            reducedMotion: false,
          },
          0,
        );
        checkNoVisibleRowMissing(`${vpLabel} frac=${frac}`, w, h);
      }

      // Camera moving forward fast (5 hops/s) and then dropping back 7 rows on a hit.
      world.setCameraState({ camRow: 10, camCol: 4, retreating: false });
      let row = 10;
      for (let f = 0; f < 30; f++) {
        row += 5 / 60;
        world.update(
          {
            rows: fullRows,
            islander: { fromRow: row, fromCol: 4, toRow: row, toCol: 4, progress: 0, direction: 'forward' },
            camera: makeCameraInput(w, h, { row, col: 4 }),
            clock: f / 60,
            reducedMotion: false,
          },
          1 / 60,
        );
      }
      checkNoVisibleRowMissing(`${vpLabel} moving forward`, w, h);

      // Drop back 7 rows (retreating keep-in-view).
      const dropRow = Math.floor(row) - 7;
      for (let f = 0; f < 10; f++) {
        world.update(
          {
            rows: fullRows,
            islander: { fromRow: dropRow, fromCol: 4, toRow: dropRow, toCol: 4, progress: 0, direction: 'back' },
            camera: makeCameraInput(w, h, { row: dropRow, col: 4 }),
            clock: 1 + f / 60,
            reducedMotion: false,
          },
          1 / 60,
        );
        checkNoVisibleRowMissing(`${vpLabel} drop-back f=${f}`, w, h);
      }
    }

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

            // Raycast from camera toward every on-screen lit light; at least one must be completely unobstructed.
            const targets = occluders();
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

  it('never silently drops pieces when every row in the cull window holds the densest legal row of each type, and warns in dev on overflow', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const world = new CrossingWorld('w1', defaultLook, { row: 4, col: 4 });
    const wInt = internals(world);
    const width = 768;
    const height = 1024; // Widest portrait = largest cull window (22 rows).

    const expectedVisibleCount = () => {
      const b = visibleRowBounds(4, 16, world.camera.right - world.camera.left);
      return b.maxRow - b.minRow + 1;
    };

    const runUniform = (rows: CrossingRowData[]) => {
      world.setCameraState({ camRow: 4, camCol: 4, retreating: false });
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
      return expectedVisibleCount();
    };

    // 1. Densest lagoon rows: 3 log3 / row (previously overflowed 48 and dropped logs silently!).
    const visLog3 = runUniform(
      buildUniformRows(-16, 40, row => ({
        row,
        kind: 'lagoon',
        movers: [
          { kind: 'log3', col: 0.5, direction: 1 },
          { kind: 'log3', col: 4.0, direction: 1 },
          { kind: 'log3', col: 7.5, direction: 1 },
        ],
      })),
    );
    expect(wInt.logs3.lit.mesh.count).toBe(visLog3 * 3);
    expect(wInt.logs3.ink.mesh.count).toBe(visLog3 * 3);

    // 2. Densest log4 (2/row), raft (4/row), canoe (3/row).
    const visLog4 = runUniform(
      buildUniformRows(-16, 40, row => ({
        row,
        kind: 'lagoon',
        movers: [
          { kind: 'log4', col: 1.5, direction: -1 },
          { kind: 'log4', col: 6.5, direction: -1 },
        ],
      })),
    );
    expect(wInt.logs4.lit.mesh.count).toBe(visLog4 * 2);
    expect(wInt.logs4.ink.mesh.count).toBe(visLog4 * 2);

    const visRaft = runUniform(
      buildUniformRows(-16, 40, row => ({
        row,
        kind: 'lagoon',
        movers: [
          { kind: 'raft', col: 0.5, direction: 1 },
          { kind: 'raft', col: 3.0, direction: 1 },
          { kind: 'raft', col: 5.5, direction: 1 },
          { kind: 'raft', col: 8.0, direction: 1 },
        ],
      })),
    );
    expect(wInt.rafts.lit.mesh.count).toBe(visRaft * 4);
    expect(wInt.rafts.ink.mesh.count).toBe(visRaft * 4);

    const visCanoe = runUniform(
      buildUniformRows(-16, 40, row => ({
        row,
        kind: 'lagoon',
        movers: [
          { kind: 'canoe', col: 0.5, direction: -1 },
          { kind: 'canoe', col: 4.0, direction: -1 },
          { kind: 'canoe', col: 7.5, direction: -1 },
        ],
      })),
    );
    expect(wInt.canoes.lit.mesh.count).toBe(visCanoe * 3);
    expect(wInt.canoes.ink.mesh.count).toBe(visCanoe * 3);

    // 3. Densest road rows: 4 cars/row all of the SAME colour variant (for every car colour + carInk + shadowRects).
    for (let variant = 0; variant < CAR_PALETTES.length; variant++) {
      const visCars = runUniform(
        buildUniformRows(-16, 40, row => ({
          row,
          kind: 'road',
          movers: [
            { kind: 'car', col: 0.5, direction: 1, variant },
            { kind: 'car', col: 3.0, direction: 1, variant },
            { kind: 'car', col: 5.5, direction: 1, variant },
            { kind: 'car', col: 8.0, direction: 1, variant },
          ],
        })),
      );
      expect(wInt.carLits[variant].mesh.count, `car variant ${variant}`).toBe(visCars * 4);
      expect(wInt.carInk.mesh.count, `car ink variant ${variant}`).toBe(visCars * 4);
      expect(wInt.shadowRects.mesh.count, `car shadows variant ${variant}`).toBe(visCars * 4);
    }

    // 4. Densest bus rows (3/row) and tram rows (1 tram + posts + 18 kerb studs).
    const visBus = runUniform(
      buildUniformRows(-16, 40, row => ({
        row,
        kind: 'road',
        movers: [
          { kind: 'bus', col: 0.5, direction: -1 },
          { kind: 'bus', col: 4.0, direction: -1 },
          { kind: 'bus', col: 7.5, direction: -1 },
        ],
      })),
    );
    expect(wInt.buses.lit.mesh.count).toBe(visBus * 3);
    expect(wInt.buses.ink.mesh.count).toBe(visBus * 3);
    expect(wInt.shadowRects.mesh.count).toBe(visBus * 3);

    const visTram = runUniform(
      buildUniformRows(-16, 40, row => ({
        row,
        kind: 'tram',
        tramWarning: 'warn',
        movers: [{ kind: 'tram', col: 4, direction: 1 }],
      })),
    );
    expect(wInt.trams.lit.mesh.count).toBe(visTram);
    expect(wInt.crossingPosts.lit.mesh.count).toBe(visTram * 2);
    expect(wInt.kerbLampRed.mesh.count + wInt.kerbLampAmber.mesh.count).toBe(visTram * 18);

    // 5. Densest rest rows (8 obstacles/row + shells).
    const visPalms = runUniform(
      buildUniformRows(-16, 40, row => ({
        row,
        kind: 'sand',
        obstacles: [0, 1, 2, 3, 5, 6, 7, 8].map(col => ({ col, kind: 'palm' as const })),
        shells: [{ col: 4, id: row }],
      })),
    );
    expect(wInt.palms.lit.mesh.count).toBe(visPalms * 8);
    expect(wInt.palms.ink.mesh.count).toBe(visPalms * 8);
    expect(wInt.shells.mesh.count).toBe(visPalms);

    // Zero overflow warnings across every single densest legal test.
    expect(warn).not.toHaveBeenCalled();

    // Deliberate pathological overflow triggers a dev warning instead of failing silently.
    runUniform(
      buildUniformRows(-16, 40, row => ({
        row,
        kind: 'road',
        movers: Array.from({ length: 10 }, (_, k) => ({
          kind: 'car' as const,
          col: k,
          direction: 1 as const,
          variant: 0,
        })),
      })),
    );
    expect(warn).toHaveBeenCalled();

    world.dispose();
    warn.mockRestore();
  });

  it('verifies instance matrices directly: exact mover positions and facing, nothing extra inside |x| <= 4.5, crossing post clearance, and full ground strip coverage', () => {
    const world = new CrossingWorld('w1', defaultLook, { row: 4, col: 4 });
    const wInt = internals(world);

    const givenObstacles: { row: number; col: number; kind: 'palm' | 'hibiscus' | 'boulder' }[] = [
      { row: 4, col: 1, kind: 'palm' },
      { row: 4, col: 7, kind: 'boulder' },
      { row: 8, col: 3, kind: 'hibiscus' },
    ];
    const givenMovers: { row: number; mover: CrossingMoverData }[] = [
      { row: 5, mover: { kind: 'car', col: 1.75, direction: 1, variant: 0 } },
      { row: 5, mover: { kind: 'car', col: 6.25, direction: -1, variant: 1 } },
      { row: 6, mover: { kind: 'bus', col: 2.5, direction: -1 } },
      { row: 7, mover: { kind: 'tram', col: 4.0, direction: 1 } },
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
      if (row === 7) {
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

    world.setCameraState({ camRow: 4, camCol: 4, retreating: false });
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

    // No border scenery, latte stone, sea turtle, or crossing post/lamp may ever sit inside |x| <= 4.5.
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

    // Crossing posts also clear the tram's ±0.42 canopy path in Z (plinth radius 0.17 -> |dz| >= 0.59).
    expect(wInt.crossingPosts.lit.mesh.count).toBe(2);
    for (let i = 0; i < wInt.crossingPosts.lit.mesh.count; i++) {
      wInt.crossingPosts.lit.mesh.getMatrixAt(i, m);
      pos.setFromMatrixPosition(m);
      expect(Math.abs(pos.x), 'post outside playfield').toBeGreaterThanOrEqual(4.8);
      expect(Math.abs(pos.z - -7), 'post plinth clear of tram z-path').toBeGreaterThanOrEqual(0.59);
    }

    // 3. Every row in view (including 12+ rows ahead in portrait 390x844) has a ground strip.
    const drawnRows = collectDrawnGroundRows(world);
    for (let r = 0; r <= 16; r++) {
      expect(drawnRows.has(r), `ground strip present for visible row ${r}`).toBe(true);
    }

    world.dispose();
  });

  it('closes both sides with scenery and keeps sea turtles strictly outside the path of logs carried past the edge', () => {
    const world = new CrossingWorld('w1', defaultLook, { row: 4, col: 4 });
    const wInt = internals(world);

    // Wide landscape with logs carried far past both edges.
    const rows = buildUniformRows(-12, 30, row => {
      if (row % 3 === 0) {
        return {
          row,
          kind: 'lagoon',
          movers: [
            { kind: 'log4', col: -2.0, direction: -1 },
            { kind: 'log4', col: 10.0, direction: 1 },
          ],
        };
      }
      return { row, kind: row % 2 === 0 ? 'sand' : 'grass' };
    });

    // Test at both center and left edge (so left turtles are in view).
    for (const camCol of [4, 0.8]) {
      world.setCameraState({ camRow: 4, camCol, retreating: false });
      world.update(
        {
          rows,
          islander: { fromRow: 4, fromCol: camCol < 2 ? 0 : 4, toRow: 4, toCol: camCol < 2 ? 0 : 4, progress: 0, direction: 'forward' },
          camera: makeCameraInput(1133, 744, { row: 4, col: camCol < 2 ? 0 : 4, helper: true }),
          clock: 1.0,
          reducedMotion: false,
        },
        0,
      );

      const m = new Matrix4();
      const p = new Vector3();
      if (camCol === 4) {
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
      }

      // Every drawn sea turtle must be outside |x| >= 8.5 (clear of any log4 carried past the edge)
      // and must never overlap any mover on its row.
      expect(wInt.seaTurtles.mesh.count).toBeGreaterThan(0);
      for (let i = 0; i < wInt.seaTurtles.mesh.count; i++) {
        wInt.seaTurtles.mesh.getMatrixAt(i, m);
        p.setFromMatrixPosition(m);
        expect(Math.abs(p.x), `turtle ${i} outside log carry-off path`).toBeGreaterThanOrEqual(8.5);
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
      camera: makeCameraInput(390, 844, { row: 4, col: 4, helper: true, reducedMotion }),
      clock,
      reducedMotion,
    });

    // Unlit: quiet studs only, zero glowing post or kerb lamps.
    world.setCameraState({ camRow: 4, camCol: 4, retreating: false });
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
