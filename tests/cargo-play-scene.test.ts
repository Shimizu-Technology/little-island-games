/**
 * CC1.06: the round drawn in the real 3D harbor (play/scene.ts over three/HarborWorld). The lantern
 * landing light on uneven stacks and under overhanging bundles, stuck tide crates in Free Play, the
 * active bundle in the ceiling rows, the Islander's live motion, framing from the "controls" bar,
 * the draw budget during play, and no GPU growth over ten rounds. World 1 and Endless are switched
 * on with this test's own set; the exported CARGO_3D stays empty.
 */
import { describe, expect, it, vi } from 'vitest';
import { Line, LineDashedMaterial, Matrix4, Vector3, type BufferGeometry, type InstancedMesh, type Material, type Mesh, type Texture } from 'three';
import { defaultLook } from '../src/islander/look';
import { outfitIds } from '../src/arcade/progress';
import { cargoLevel } from '../src/arcade/games/canoe-cargo/engine';
import { bundles, fits, landingCells, spawnRow } from '../src/arcade/games/canoe-cargo/cargo/engine';
import { COLS, ROWS } from '../src/arcade/games/canoe-cargo/cargo/tuning';
import { cargo3DLevel, cargoHeaderMode, cargoScoredSeed, type Cargo3DLevel } from '../src/arcade/games/canoe-cargo/play/choose';
import { CargoRun } from '../src/arcade/games/canoe-cargo/play/controller';
import { CargoStage, type CargoView } from '../src/arcade/games/canoe-cargo/play/scene';
import { gpuResourcesOf, screenToGrid, texturesOf, type HarborWorld } from '../src/arcade/games/canoe-cargo/three';
import { endlessAt, holdOf } from './helpers/cargo';

vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios' }, AccessibilityInfo: {} }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy', PressableScale: 'PressableScale' }));

const ON = new Set(['w1', 'endless'] as const);
const W1 = (n: number) => cargo3DLevel(cargoLevel(`w1-${n}` as const), ON)!;
const PHONE: CargoView = { width: 390, height: 797, overlayTop: 48, mode: 'normal' };
const FRAME = 1 / 60;

type Batch = { mesh: InstancedMesh };
type Inside = { lantern: Batch; stuck: { lit: Batch }; parcels: Record<string, { lit: Batch }> };
const inside = (w: HarborWorld) => w as unknown as Inside;

/** Screen centre of instance `i`, through the real camera. */
function drawnCentre(world: HarborWorld, mesh: InstancedMesh, i: number) {
  const m = new Matrix4(), v = new Vector3(), f = world.framing;
  mesh.updateWorldMatrix(true, true);
  mesh.getMatrixAt(i, m);
  m.premultiply(mesh.matrixWorld);
  const p = mesh.geometry.getAttribute('position');
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let k = 0; k < p.count; k++) {
    const s = v.fromBufferAttribute(p, k).applyMatrix4(m).project(world.camera);
    const x = ((s.x + 1) / 2) * f.width, y = ((1 - s.y) / 2) * f.height;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
}
function drawnCells(world: HarborWorld, mesh: InstancedMesh) {
  return Array.from({ length: mesh.count }, (_, i) => screenToGrid(world.framing, drawnCentre(world, mesh, i).x, drawnCentre(world, mesh, i).y));
}
/** Every drawn cell matches one wanted cell within 0.02, one to one. */
function expectCells(drawn: { row: number; col: number }[], wanted: readonly (readonly [number, number])[], what: string) {
  expect(drawn.length, what).toBe(wanted.length);
  const left = [...wanted];
  for (const d of drawn) {
    const k = left.findIndex(([r, c]) => Math.abs(d.row - r) <= 0.02 && Math.abs(d.col - c) <= 0.02);
    expect(k, `${what}: drawn ${d.row.toFixed(3)}, ${d.col.toFixed(3)} is on no wanted cell`).toBeGreaterThanOrEqual(0);
    left.splice(k, 1);
  }
}
function round(level: Cargo3DLevel | 'endless' = W1(1), entropy = 9) {
  const run = new CargoRun(level, cargoScoredSeed(level, entropy), false);
  run.configure({ active: true, helper: false });
  const stage = new CargoStage(defaultLook, 'sunhat');
  return { run, stage };
}

const UNEVEN = [
  holdOf('#........', '##......#', '###...###', '####.####'),
  holdOf('.......#.', '..#....##', '.###...##', '#####.###', '#####.###'),
  holdOf('#.#.#.#.#', '#........', '##.##.##.'),
];
const OVERHANG = [bundles.findIndex((b) => b.id === 'outrigger-boom'), bundles.findIndex((b) => b.id === 'corner-basket')];

describe('the lantern landing light', () => {
  it('lights exactly (landingRow(s) + r, s.col + c), within 0.02 cell, for the Outrigger Boom and Corner Basket on uneven stacks', () => {
    const { run, stage } = round();
    let checked = 0;
    for (const board of UNEVEN) {
      for (const bundle of OVERHANG) {
        for (let turn = 0; turn < 4; turn++) {
          for (let col = -2; col < COLS; col++) {
            const piece = { ...run.state.piece, bundle, turn };
            if (!fits(board, piece, 0, col)) continue;
            run.state = { ...run.state, board, piece, row: 0, col, phase: 'play' };
            stage.update(run, PHONE, true);
            const wanted = landingCells(run.state);
            expectCells(drawnCells(stage.world, inside(stage.world).lantern.mesh), wanted, `${bundles[bundle].id} turn ${turn} col ${col}`);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
    // A warm glow in the cells: no outline, no dashed perimeter anywhere in the harbor.
    stage.world.scene.traverse((o) => {
      expect((o as Line).isLine ?? false).toBe(false);
      const mat = (o as Mesh).material as Material | undefined;
      expect(mat instanceof LineDashedMaterial).toBe(false);
    });
    stage.dispose();
  });
  it('follows a slide and a turn on the very next frame drawn', () => {
    const { run, stage } = round();
    run.state = { ...run.state, board: UNEVEN[1], piece: { ...run.state.piece, bundle: OVERHANG[0], turn: 0 } };
    stage.update(run, PHONE, true);
    run.touchBegin();
    run.slide(-2);
    run.tap();
    run.lift();
    stage.update(run, PHONE, true);
    expectCells(drawnCells(stage.world, inside(stage.world).lantern.mesh), landingCells(run.state), 'after slide and turn');
    // The frame drawn is the state as it stands: no smoothing, no lag.
    for (let i = 0; i < 20; i++) {
      run.step(FRAME);
      stage.update(run, PHONE, false);
      expect(stage.frame!.landing).toEqual(landingCells(run.state).map(([row, col]) => ({ row, col })));
    }
    stage.dispose();
  });
  it('goes out while no bundle is in play (breath, clear beat, rescue, endings)', () => {
    const { run, stage } = round();
    run.touchBegin();
    run.flick();
    stage.update(run, PHONE, true);
    expect(run.state.phase).toBe('breath');
    expect(inside(stage.world).lantern.mesh.count).toBe(0);
    expect(stage.frame!.active).toEqual([]);
    stage.dispose();
  });
});

describe('the active bundle', () => {
  it('draws a Bamboo Plank or Canoe Mast turned on its spawn frame in ceiling row -1', () => {
    for (const id of ['bamboo-plank', 'canoe-mast']) {
      const { run, stage } = round();
      const bundle = bundles.findIndex((b) => b.id === id);
      run.state = { ...run.state, piece: { ...run.state.piece, bundle, turn: 0 }, row: spawnRow({ bundle }), col: 3 };
      run.touchBegin();
      run.tap();
      expect(run.state.piece.turn).toBe(1);
      stage.update(run, PHONE, true);
      const kind = run.state.piece.kind;
      const drawn = drawnCells(stage.world, inside(stage.world).parcels[kind].lit.mesh);
      expect(Math.min(...drawn.map((d) => d.row))).toBeCloseTo(-1, 1);
      expect(stage.frame!.active!.some((c) => c.row === -1)).toBe(true);
      stage.dispose();
    }
  });
});

describe('Free Play tide rows', () => {
  it('draws stuck tide crates as weathered driftwood, each within 0.02 cell of its grid cell', () => {
    const level = 'endless' as const;
    const run = new CargoRun(level, 41, false);
    run.configure({ active: true, helper: false });
    // Twelve rows sent puts the round in the second tier, where wide tides rise every 14 loads.
    run.state = { ...endlessAt(12, 41), sinceTide: 13 };
    run.touchBegin();
    run.flick();
    run.lift();
    for (let i = 0; i < 30 && run.state.tides === 0; i++) run.step(FRAME);
    expect(run.state.tides).toBe(1);
    const stage = new CargoStage(defaultLook, 'island');
    stage.update(run, { ...PHONE, mode: 'endless' }, true);
    const stuck: [number, number][] = [];
    run.state.board.forEach((p, i) => { if (p?.stuck) stuck.push([Math.floor(i / COLS), i % COLS]); });
    expect(stuck.length).toBe(COLS - 4);
    expect(stuck.every(([r]) => r === ROWS - 1)).toBe(true);
    expectCells(drawnCells(stage.world, inside(stage.world).stuck.lit.mesh), stuck, 'tide crates');
    stage.dispose();
  });
});

describe('the Islander and the frame', () => {
  it('leans with a slide and lifts with a drop, then settles', () => {
    const { run, stage } = round();
    run.touchBegin();
    run.slide(1);
    stage.update(run, PHONE, false);
    expect(stage.frame!.islander!.steer).toBe(1);
    run.lift();
    run.touchBegin();
    run.flick();
    stage.update(run, PHONE, false);
    expect(stage.frame!.islander!.lift).toBe(1);
    for (let i = 0; i < 90; i++) run.step(FRAME);
    stage.update(run, PHONE, false);
    expect(stage.frame!.islander!.lift).toBeLessThan(0.1);
    stage.dispose();
  });
  it('frames the dock band and hold from the "controls" bar: overlayTop is the bar\'s 48 pt', () => {
    // The shared screen gives a "controls" board the top safe area (0 inside this route) plus 48 pt
    // (arcadeOverlayTop, proved in arcade-header-mode.test.tsx), whatever the header measured.
    expect(cargoHeaderMode(W1(1), ON)).toBe('controls');
    const top = 48;
    const { run, stage } = round();
    for (const [w, h] of [[375, 623], [390, 797], [430, 885], [744, 1113], [1133, 724], [844, 369], [667, 375]]) {
      stage.update(run, { width: w, height: h, overlayTop: top, mode: 'normal' }, true);
      const f = stage.world.framing;
      expect(stage.frame!.overlayTop).toBe(48);
      expect(f.top).toBeGreaterThanOrEqual(48);
      expect(f.top).toBeLessThanOrEqual(50);
      expect(f.hold.y).toBeGreaterThanOrEqual(f.top);
      if (f.orientation === 'portrait') expect(f.hold.y).toBeCloseTo(f.top + f.dockBand, 6);
    }
    stage.dispose();
  });
  it('stays within 120 draw calls and 120,000 triangles while a round plays', () => {
    const { run, stage } = round('endless', 3);
    let most = 0;
    for (let i = 0; i < 240; i++) {
      if (i % 20 === 0) { run.touchBegin(); run.flick(); run.lift(); }
      run.step(FRAME);
      stage.update(run, { ...PHONE, mode: 'endless' }, false);
      const st = stage.world.measureFrameStats();
      most = Math.max(most, st.drawCalls);
      expect(st.triangles).toBeLessThanOrEqual(120_000);
    }
    expect(most).toBeLessThanOrEqual(120);
    stage.dispose();
  });
});

describe('GPU memory over ten rounds', () => {
  it('frees every geometry, material and texture each round builds, so ten rounds in a row grow nothing', () => {
    const live = new Set<BufferGeometry | Material | Texture>();
    const counts: number[] = [];
    for (let r = 0; r < 10; r++) {
      const level = r % 2 ? 'endless' as const : W1(1 + (r % 8));
      const run = new CargoRun(level, cargoScoredSeed(level, r * 7919), r % 3 === 0);
      run.configure({ active: true, helper: r % 3 === 0 });
      const stage = new CargoStage(defaultLook, outfitIds[r % outfitIds.length], { timeOfDay: r % 2 ? 'night' : 'day', weather: r % 2 ? 'rain' : 'clear' });
      for (let i = 0; i < 120; i++) {
        if (i % 25 === 0) { run.touchBegin(); run.flick(); run.lift(); }
        run.step(FRAME);
        stage.update(run, r % 2 ? { width: 844, height: 369, overlayTop: 48, mode: 'endless' } : PHONE, false);
      }
      const { geometries, materials, textures } = gpuResourcesOf(stage.world.scene);
      const owned = stage.world.ownedResources();
      // Textures count too: those in the graph and those on materials the harbor keeps outside it.
      const ownTextures = [...textures, ...owned.materials.flatMap((m) => texturesOf(m))];
      const all = [...geometries, ...owned.geometries, ...materials, ...owned.materials, ...ownTextures];
      for (const x of all) { live.add(x); x.addEventListener('dispose', () => live.delete(x)); }
      counts.push(new Set(all).size);
      stage.dispose();
      expect([...live].map((x) => (x as { type?: string }).type), `round ${r + 1}`).toEqual([]);
    }
    // Each round builds about the same harbor, and none keeps anything after it goes.
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(12);
  });
});

describe('a fresh hold on "Try again"', () => {
  it('builds the next round and draws its first frame within 0.15 s', () => {
    const times: number[] = [];
    for (let i = 0; i < 5; i++) {
      const at = performance.now();
      const { run, stage } = round(W1(1), 1000 + i);
      stage.update(run, PHONE, false);
      times.push(performance.now() - at);
      stage.dispose();
    }
    times.sort((a, b) => a - b);
    const median = times[2];
    console.log('fresh hold build and first frame (ms)', times.map((t) => t.toFixed(1)).join(', '));
    // A loaded shared host only waits longer; the work is the same.
    if (process.env.LITTLE_ISLAND_SLOW_HOST !== '1') expect(median).toBeLessThan(150);
    const { run } = round(W1(1));
    expect(run.state.phase).toBe('play');
    expect(run.state.pause).toBe('none');
  });
});

