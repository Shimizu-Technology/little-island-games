/** p1.07: six crossing worlds on screen. Each is its own place, nothing in one misleads a child, and Endless travels through them. */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Color, Material, Matrix4, Vector3, type BufferGeometry, type InstancedMesh, type Mesh, type MeshBasicMaterial, type WebGLRenderer } from 'three';
import { ALL_VIEWPORTS, buildHeaviestLegalStreams, buildUniformRows } from './helpers/crossing-scene';
import { crabWorlds } from '../src/arcade/registry';
import { endlessWorld, stretchRows, tierOf, TIER_ROWS, worldFor } from '../src/arcade/games/crab-crossing/crossing/course';
import { createCrossing, crossingReduce, crossingStep, crossingWorld, tau, type CrossingState } from '../src/arcade/games/crab-crossing/crossing/engine';
import { crossingLevels } from '../src/arcade/games/crab-crossing/crossing/levels';
import { proved } from '../src/arcade/games/crab-crossing/crossing/proved';
import { restRow, type Row, type World } from '../src/arcade/games/crab-crossing/crossing/world';
import { RowActors } from '../src/arcade/games/crab-crossing/play/actors';
import { CrossingStage } from '../src/arcade/games/crab-crossing/play/scene';
import { CrossingWorld, type CrossingMoverKind, type CrossingRowData } from '../src/arcade/games/crab-crossing/three/CrossingWorld';
import type { InstancedBatch, OutlinedBatch } from '../src/arcade/games/crab-crossing/three/batches';
import { CAMERA_COS_YAW, createCrossingCamera, PORTRAIT_ROWS, ROW_PITCH_VERT, stepCrossingCamera } from '../src/arcade/games/crab-crossing/three/camera';
import { crossingLook } from '../src/arcade/games/crab-crossing/three/look';
import { lagoonRowStrip, restRowStrip, roadRowStrip, ROW_SURFACE_Y, tramRowStrip, WAVE, waveAt } from '../src/arcade/games/crab-crossing/three/rows';
import { blendAt, EASE_ROWS, ENDLESS_WORLDS, LIGHT_LEAD, sceneryWorlds, shareOf, WORLD_ROWS, worldAtRow, type Scenery, type SceneryBlend } from '../src/arcade/games/crab-crossing/three/scenery';
import { RAIN_COVER } from '../src/arcade/games/crab-crossing/three/worldPieces';
import { defaultLook } from '../src/islander/look';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

/**
 * The spec's limits in a world's busiest view, and what else is drawn over a bare world there: the
 * finish or best ribbon (play/mark3d.ts), and the most Kiko (p1.09) and the hit effects (p1.08) may take.
 */
const LIMIT = { calls: 110, triangles: 110_000 };
const RESERVED = { calls: 7 + 4 + 14, triangles: 84 + 6_000 + 6_000 };
const BARE = { calls: LIMIT.calls - RESERVED.calls, triangles: LIMIT.triangles - RESERVED.triangles };

type Pools = Record<'palms' | 'hibiscus' | 'boulders' | 'buses' | 'trams' | 'tramCars' | 'logs3' | 'logs4' | 'rafts' | 'canoes', OutlinedBatch> & {
  carInk: InstancedBatch;
  shells: InstancedBatch;
  shellInk: InstancedBatch;
};
type Dressing = Record<'lamps', Record<string, InstancedBatch> | null> &
  Record<'outriggers' | 'corals' | 'lanterns' | 'flames' | 'trees' | 'shelters' | 'rings' | 'birds' | 'gliders' | 'beams' | 'warmPools' | 'coolPools', InstancedBatch | null> &
  Record<'moon' | 'rain', Mesh | null>;
const pools = (w: CrossingWorld) => w as unknown as Pools;
const extras = (w: CrossingWorld) => w.dressing as unknown as Dressing;
const MOVERS: Record<CrossingMoverKind, (p: Pools) => InstancedBatch> = {
  car: (p) => p.carInk,
  bus: (p) => p.buses.lit,
  tram: (p) => p.trams.lit,
  tramCar: (p) => p.tramCars.lit,
  log3: (p) => p.logs3.lit,
  log4: (p) => p.logs4.lit,
  raft: (p) => p.rafts.lit,
  canoe: (p) => p.canoes.lit,
};

const matrix = new Matrix4(),
  point = new Vector3();
/** Where a pool's pieces stand this frame. */
function places(b: InstancedBatch | null): { x: number; z: number }[] {
  return Array.from({ length: b?.mesh.count ?? 0 }, (_, i) => {
    b!.mesh.getMatrixAt(i, matrix);
    point.setFromMatrixPosition(matrix);
    return { x: point.x, z: point.z };
  });
}
const key = (x: number, z: number) => `${x.toFixed(2)},${z.toFixed(2)}`;
const keys = (b: InstancedBatch | null) => new Set(places(b).map((p) => key(p.x, p.z)));

type View = { row: number; col?: number; width?: number; height?: number; clock?: number; still?: boolean };
/** One frame with the camera settled on the Islander, leaning as it does at the edges. */
function draw(world: CrossingWorld, rows: readonly CrossingRowData[], { row, col = 4, width = 768, height = 1024, clock = 1.2, still = false }: View, visible = true) {
  const camera = { row, col, idleTime: 0, helper: true, reducedMotion: still, countingLevel: false, width, height };
  world.setCameraState(stepCrossingCamera(createCrossingCamera({ row, col }), camera, 10));
  world.update({ rows, islander: { fromRow: row, fromCol: col, toRow: row, toCol: col, progress: 0, direction: 'forward', visible }, camera, clock, reducedMotion: still }, 0);
}
/** A place as one number: hundredths of a square. */
const spot = (x: number, z: number) => Math.round((x + 60) * 100) * 100_000 + Math.round((z + 800) * 100);
const spots = (b: InstancedBatch, out = new Set<number>()) => {
  const at = b.mesh.instanceMatrix.array;
  for (let i = 0; i < b.mesh.count; i++) out.add(spot(at[i * 16 + 12], at[i * 16 + 14]));
  return out;
};
const COLUMNS = [0, 1, 2, 3, 4, 5, 6, 7, 8];
/** What the rules have on screen that the scene did not draw. `onRow` hears each row with any of its nine columns in view. */
function missing(world: CrossingWorld, rows: readonly CrossingRowData[], onRow?: (row: number) => void): string[] {
  const out: string[] = [],
    p = pools(world),
    drawn = new Map<InstancedBatch, Set<number>>(),
    has = (b: InstancedBatch, x: number, z: number) => {
      let k = drawn.get(b);
      if (!k) drawn.set(b, (k = spots(b)));
      return k.has(spot(x, z));
    },
    // In view as the camera's own numbers: three's projection, without its matrices.
    e = world.camera.matrixWorldInverse.elements, c = world.camera,
    shown = (x: number, y: number, z: number) => {
      const sx = e[0] * x + e[4] * y + e[8] * z + e[12], sy = e[1] * x + e[5] * y + e[9] * z + e[13];
      return sx >= c.left && sx <= c.right && sy >= c.bottom && sy <= c.top;
    };
  for (const r of rows) {
    const z = -r.row,
      y = ROW_SURFACE_Y[r.kind];
    const own = world.dressing.worldAt(r.row);
    if (COLUMNS.some((col) => shown(col - 4, y, z))) {
      onRow?.(r.row);
      const g = world.dressing.grounds.get(own)!,
        strips = r.kind === 'sand' ? [g.sandLight, g.sandDark] : r.kind === 'grass' ? [g.grassLight, g.grassDark] : r.kind === 'road' ? [g.roadPlain, g.roadDashed] : r.kind === 'tram' ? [g.tramRail] : [g.lagoonLight, g.lagoonDark];
      if (!strips.some((b) => has(b, 0, z))) out.push(`${own} ${r.kind} strip ${r.row}`);
    }
    for (const m of r.movers ?? []) if (shown(m.col - 4, y, z) && !has(MOVERS[m.kind](p), m.col - 4, z)) out.push(`${m.kind} ${r.row}:${m.col}`);
    for (const h of r.shells ?? []) if (shown(h.col - 4, y, z) && !(has(p.shells, h.col - 4, z) && has(p.shellInk, h.col - 4, z))) out.push(`shell ${r.row}:${h.col}`);
    for (const o of r.obstacles ?? []) {
      const solid = o.kind === 'boulder' ? p.boulders : own === 'w4' ? world.dressing.clumps! : o.kind === 'palm' ? p.palms : p.hibiscus;
      // A solid is outlined in ink: both pools hold it.
      if (shown(o.col - 4, y, z) && !(has(solid.lit, o.col - 4, z) && has(solid.ink, o.col - 4, z))) out.push(`${o.kind} ${r.row}:${o.col}`);
    }
  }
  return out;
}
/** Everything that looks solid in the nine columns is solid in the rules. */
function pretending(world: CrossingWorld, rows: readonly CrossingRowData[]): string[] {
  const p = pools(world),
    solid = new Set(rows.flatMap((r) => (r.obstacles ?? []).map((o) => spot(o.col - 4, -r.row))));
  return [p.palms, p.hibiscus, p.boulders, world.dressing.clumps].flatMap((b) => (b ? [...spots(b.lit)].filter((k) => !solid.has(k)).map(String) : []));
}
/** Everything a world puts beside the playfield. */
const beside = (world: CrossingWorld) => {
  const d = world.dressing,
    e = extras(world);
  return { borderPalms: d.borderPalms, borderHibiscus: d.borderHibiscus, borderBoulders: d.borderBoulders, latteStones: d.latteStones, seaTurtles: d.seaTurtles, outriggers: e.outriggers, corals: e.corals, lanterns: e.lanterns, trees: e.trees, shelters: e.shelters, birds: e.birds, gliders: e.gliders };
};
const strays = (world: CrossingWorld) =>
  Object.entries(beside(world)).flatMap(([name, b]) => {
    if (!b) return [];
    const at = b.mesh.instanceMatrix.array, out: string[] = [];
    for (let i = 0; i < b.mesh.count; i++) if (Math.abs(at[i * 16 + 12]) < 4.95) out.push(`${name} at ${key(at[i * 16 + 12], at[i * 16 + 14])}`);
    return out;
  });

const WIDE = { width: 844, height: 390 },
  TALL = { width: 768, height: 1024 };
const rowsOf = (a: RowActors, row: number, tau: number) => a.rows(row - 20, row + 34, tau, []);

describe('which world a row is', () => {
  it('keeps a level in one world, and moves Endless on every 50 rows, starting again after the sixth', () => {
    for (const w of ENDLESS_WORLDS) for (const row of [-9, 0, 49, 50, 400]) expect(worldAtRow(w, row)).toBe(w);
    expect(WORLD_ROWS).toBe(50);
    expect([-9, 0, 49, 50, 99, 100, 150, 200, 250, 299, 300, 350].map((r) => worldAtRow('endless', r))).toEqual(['w1', 'w1', 'w1', 'w2', 'w2', 'w3', 'w4', 'w5', 'w6', 'w6', 'w1', 'w2']);
    expect(sceneryWorlds('w4')).toEqual(['w4']);
    expect(sceneryWorlds('endless')).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
  });

  it('eases between two worlds over a few rows, with no jump anywhere and nothing to ease inside a level', () => {
    const b: SceneryBlend = { from: 'w1', to: 'w1', t: 0 };
    let last = ENDLESS_WORLDS.map((w) => shareOf(blendAt('endless', -5, b), w));
    for (let row = -5; row <= 660; row += 1 / 12) {
      const now = ENDLESS_WORLDS.map((w) => shareOf(blendAt('endless', row, b), w));
      expect(now.reduce((a, v) => a + v)).toBeCloseTo(1, 9);
      for (let i = 0; i < now.length; i++) expect(Math.abs(now[i] - last[i]), `row ${row}`).toBeLessThan(0.02);
      const border = Math.round(row / WORLD_ROWS) * WORLD_ROWS;
      if (Math.abs(row - border) >= EASE_ROWS) expect(shareOf(b, worldAtRow('endless', row))).toBe(1);
      last = now;
    }
    for (let row = -5; row < 120; row += 0.5) expect(shareOf(blendAt('w3', row, b), 'w3')).toBe(1);
  });
});

describe('every course the app serves, drawn', () => {
  it('opens all 48 levels', () => {
    expect(crossingLevels).toHaveLength(48);
    for (const level of crossingLevels) {
      const s = createCrossing(level, level.seeds[0], false),
        stage = new CrossingStage(s, level.world, defaultLook, { kind: 'finish', row: level.distance }, 'island');
      stage.update({ state: s, held: false, idle: 0 }, 1 / 60, 390, 844, false);
      expect(stage.world.dressing.worldAt(0), level.id).toBe(level.world);
      expect(stage.world.measureFrameStats().drawCalls, level.id).toBeGreaterThan(20);
      stage.dispose();
    }
  }, 60_000);

  /** Landscape shows ten rows at once, so a view every eighth row has every row in it. */
  const STEP = 8;
  /** Every size, with the camera settled at the left, middle and right columns. */
  const VIEWS = ALL_VIEWPORTS.flatMap(([, width, height]) => [0, 4, 8].map((col) => ({ width, height, col })));
  /** Draws `rows` in all eighteen views around each stop, and checks every row from `from` to `to` was in view in each. */
  function drawAll(world: CrossingWorld, actors: RowActors, from: number, to: number, where: string) {
    const seen = VIEWS.map(() => new Set<number>());
    for (let row = from; row < to + STEP; row += STEP) {
      const rows = rowsOf(actors, row, 3 + row * 0.71);
      VIEWS.forEach((view, i) => {
        draw(world, rows, { row, ...view });
        const wrong = [...missing(world, rows, (r) => seen[i].add(r)), ...pretending(world, rows), ...strays(world)];
        if (wrong.length) throw new Error(`${where} row ${row} at ${view.width}x${view.height}, column ${view.col}: ${wrong.join(', ')}`);
      });
    }
    seen.forEach((rows, i) => {
      for (let row = from; row <= to; row++) if (!rows.has(row)) throw new Error(`${where}: row ${row} was never in view at ${VIEWS[i].width}x${VIEWS[i].height}, column ${VIEWS[i].col}`);
    });
  }

  it.each(ENDLESS_WORLDS)('draws every row of every served seed of %s at all six sizes and three columns: no dropped piece, nothing solid-looking on an open square', (id) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}),
      world = new CrossingWorld(id, defaultLook);
    for (const level of crossingLevels.filter((l) => l.world === id))
      for (const seed of level.seeds) drawAll(world, new RowActors(worldFor(level, seed)), 0, level.distance + 6, `${level.id}:${seed}`);
    expect(warn).not.toHaveBeenCalled();
    world.dispose();
  }, 120_000);

  it('draws every row of every proved Endless stretch, in every world it can come up in, at all six sizes and three columns', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}),
      world = new CrossingWorld('endless', defaultLook),
      seen = new Set<string>();
    let drawn = 0;
    proved.endless.forEach((seeds, tier) => {
      // The last tier goes on for good, through all six worlds; the others lie in one or two.
      const starts = tier === proved.endless.length - 1 ? [150, 200, 250, 300, 350, 400] : [tier * TIER_ROWS + 1, (tier + 1) * TIER_ROWS - 1];
      for (const seed of seeds)
        for (const start of starts) {
          expect(tierOf(start)).toBe(tier);
          const stretch = stretchRows(tier, seed),
            course: World = { key: `drawn:${tier}:${seed}:${start}`, finish: Infinity, row: (r): Row => stretch[r - start] ?? restRow('sand') },
            last = start + stretch.length - 1;
          for (let row = start; row <= last; row++) seen.add(`${tier}:${worldAtRow('endless', row)}`);
          drawAll(world, new RowActors(course), start, last, `stretch ${tier}:${seed} from ${start}`);
          drawn++;
        }
    });
    expect(drawn).toBeGreaterThan(proved.endless.flat().length);
    expect([...seen].filter((s) => s.startsWith('6:'))).toHaveLength(6);
    expect(warn).not.toHaveBeenCalled();
    world.dispose();
  }, 120_000);

  it('always shows at least half a wave on every served water row, wherever the rides are, on a tall phone', () => {
    /** How far a ride covers to each side of its middle, its foam included. */
    const half: Record<string, number> = { log3: 1.48, log4: 1.98, raft: 0.98, canoe: 1.48 },
      width = (PORTRAIT_ROWS * ROW_PITCH_VERT * 390) / 844;
    const check = (actors: RowActors, from: number, to: number, where: string) => {
      for (let t = 0; t < 12; t += 1.3)
        for (const r of actors.rows(from, to, t, [])) {
          if (r.kind !== 'lagoon') continue;
          for (const col of [0, 4, 8]) {
            // The stretch of the row on screen while the Islander stands on it, leaning as the camera does.
            const lean = ((col - 4) / 4) * 0.135 * width, left = col - 4 - (width / 2 + lean) / CAMERA_COS_YAW, right = col - 4 + (width / 2 - lean) / CAMERA_COS_YAW;
            let most = 0;
            for (let i = 0, x = -Infinity; (x = waveAt(i, Math.abs(r.row) % 2 === 1).x) < right + 1; i++) {
              let open = Math.max(0, Math.min(right, x + WAVE.width / 2) - Math.max(left, x - WAVE.width / 2));
              // Rides never overlap each other, so what each covers adds up.
              for (const m of r.movers!) open -= Math.max(0, Math.min(right, x + WAVE.width / 2, m.col - 4 + half[m.kind]) - Math.max(left, x - WAVE.width / 2, m.col - 4 - half[m.kind]));
              most = Math.max(most, open / WAVE.width);
            }
            if (most < 0.5) throw new Error(`${where} row ${r.row}, column ${col}, at ${t.toFixed(1)} s: only ${most.toFixed(2)} of a wave shows`);
          }
        }
    };
    for (const level of crossingLevels) for (const seed of level.seeds) check(new RowActors(worldFor(level, seed)), 0, level.distance, `${level.id}:${seed}`);
    proved.endless.forEach((seeds, tier) => {
      for (const seed of seeds) {
        const stretch = stretchRows(tier, seed);
        check(new RowActors({ key: `waves:${tier}:${seed}`, finish: Infinity, row: (n): Row => stretch[n] ?? restRow('sand') }), 0, stretch.length - 1, `stretch ${tier}:${seed}`);
      }
    });
  }, 60_000);

  it.each(ENDLESS_WORLDS)('has room in %s for the densest rows the rules allow', (id) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}),
      world = new CrossingWorld(id, defaultLook);
    const row = (make: (row: number) => Omit<CrossingRowData, 'row'>) => buildUniformRows(-20, 44, (r) => ({ row: r, ...make(r) }));
    const dense: CrossingRowData[][] = [
      row((r) => ({ kind: r % 2 ? 'sand' : 'grass', obstacles: [0, 1, 2, 3, 5, 6, 7, 8].map((col) => ({ col, kind: col % 3 ? ('palm' as const) : ('hibiscus' as const) })), shells: [{ col: 4 }, { col: 0 }] })),
      row(() => ({ kind: 'road', movers: [0.5, 3, 5.5, 8].map((col) => ({ kind: 'car' as const, col, direction: 1 as const, variant: 0 })), shells: [{ col: 2 }, { col: 6 }] })),
      row(() => ({ kind: 'road', movers: [0.5, 4, 7.5].map((col) => ({ kind: 'bus' as const, col, direction: -1 as const })) })),
      row((r) => (r % 2 ? { kind: 'tram', tramWarning: 'passing', movers: [{ kind: 'tram', col: 4, direction: 1 }] } : { kind: 'sand', shells: [{ col: 3 }, { col: 5 }] })),
      row(() => ({ kind: 'lagoon', movers: [0.5, 3, 5.5, 8].map((col) => ({ kind: 'raft' as const, col, direction: 1 as const })) })),
      row(() => ({ kind: 'lagoon', movers: [0.5, 4, 7.5].map((col) => ({ kind: 'canoe' as const, col, direction: 1 as const })) })),
    ];
    for (const rows of dense)
      for (const size of [WIDE, TALL]) {
        draw(world, rows, { row: 8, ...size });
        expect(missing(world, rows)).toEqual([]);
      }
    expect(warn).not.toHaveBeenCalled();
    world.dispose();
  });
});

describe('the drawing limits', () => {
  it.each([...ENDLESS_WORLDS, 'endless'] as const)('%s stays inside them in its busiest view at all six sizes, with Kiko, the hit effects and the ribbon on', (id) => {
    const world = new CrossingWorld(id, defaultLook);
    const most = { calls: 0, triangles: 0 };
    const check = (rows: readonly CrossingRowData[], row: number, where: string) => {
      for (const [size, width, height] of ALL_VIEWPORTS)
        for (const col of [0, 4, 8]) {
          draw(world, rows, { row, col, width, height });
          const s = world.measureFrameStats();
          most.calls = Math.max(most.calls, s.drawCalls);
          most.triangles = Math.max(most.triangles, s.triangles);
          if (s.drawCalls > BARE.calls || s.triangles > BARE.triangles) throw new Error(`${where} ${size} col ${col}: ${s.drawCalls} draw calls, ${s.triangles} triangles`);
        }
    };
    if (id === 'endless')
      for (const seed of [1, 7, 23]) {
        const actors = new RowActors(endlessWorld(seed));
        for (let row = 0; row <= 360; row += 3) check(rowsOf(actors, row, 3 + row * 0.71), row, `Endless ${seed} row ${row}`);
      }
    else
      for (const level of crossingLevels.filter((l) => l.world === id))
        for (const seed of level.seeds) {
          const actors = new RowActors(worldFor(level, seed));
          for (let row = 0; row <= level.distance; row += 4) check(rowsOf(actors, row, 3 + row * 0.71), row, `${level.id}:${seed} row ${row}`);
        }
    // Busier than any course served: the heaviest rows the generator's limits allow, everywhere at once.
    const from = id === 'endless' ? 2 * WORLD_ROWS - 5 : 4;
    for (const [name, rows] of buildHeaviestLegalStreams(from - 24, from + 40)) check(rows, from, name);
    expect(most.calls).toBeGreaterThan(50);
    expect(most.triangles).toBeGreaterThan(60_000);
    world.dispose();
  }, 120_000);
});

describe('each world is its own place', () => {
  /** One of every kind of row, over and over. */
  const mixed = buildUniformRows(-20, 60, (row): CrossingRowData => {
    const m = ((row % 5) + 5) % 5;
    if (m === 1) return { row, kind: 'road', movers: [{ kind: 'car', col: 2, direction: 1 }, { kind: 'bus', col: 6, direction: -1 }] };
    if (m === 2) return { row, kind: 'lagoon', movers: [{ kind: 'canoe', col: 4, direction: 1 }] };
    if (m === 4) return { row, kind: 'tram', tramWarning: 'warn', movers: [{ kind: 'tram', col: 4, direction: 1 }] };
    return { row, kind: m ? 'grass' : 'sand', obstacles: [{ col: 2, kind: 'palm' }, { col: 6, kind: 'hibiscus' }], shells: [{ col: 4 }] };
  });

  it('keeps every world its name', () => {
    expect(crabWorlds.map((w) => w.name)).toEqual(['Sunny Coast', 'Canoe Lagoon', 'Moonlit Tide', 'Mangrove Channels', 'Rainy Coast', 'Sunrise Sandbar', 'Number Lagoon']);
  });

  it('gives each world the things only it has', () => {
    const own: Record<string, string[]> = {
      w1: [],
      w2: ['outriggers', 'corals'],
      w3: ['lanterns', 'flames', 'lamps', 'beams', 'warmPools', 'coolPools', 'moon'],
      w4: ['trees', 'clumps'],
      w5: ['shelters', 'puddles', 'rings', 'rain'],
      w6: ['birds', 'gliders'],
    };
    const all = Object.values(own).flat();
    for (const id of ENDLESS_WORLDS) {
      const world = new CrossingWorld(id, defaultLook),
        e = world.dressing as unknown as Record<string, unknown>;
      const shown = new Set<string>(),
        meshOf = (name: string) => {
          const piece = e[name] as InstancedBatch | Mesh | { lit: InstancedBatch } | { car: InstancedBatch };
          return 'lit' in piece ? piece.lit.mesh : 'car' in piece ? piece.car.mesh : 'mesh' in piece ? piece.mesh : (piece as Mesh);
        };
      for (let row = 10; row < 15; row++) {
        draw(world, mixed, { row, ...WIDE, col: 8 });
        for (const name of own[id]) if (meshOf(name).visible) shown.add(name);
      }
      for (const name of all) {
        if (own[id].includes(name)) expect(shown.has(name), `${id} ${name}`).toBe(true);
        else expect(e[name], `${id} ${name}`).toBeNull();
      }
      world.dispose();
    }
  });

  it('has latte stones and turtles in every world, beside the playfield and never on it', () => {
    for (const id of ENDLESS_WORLDS) {
      const world = new CrossingWorld(id, defaultLook);
      let stones = 0, turtles = 0;
      for (let row = 0; row < 45; row += 5)
        for (const col of [0, 8]) {
          draw(world, mixed, { row, col, ...WIDE });
          stones += world.dressing.latteStones.mesh.count;
          turtles += world.dressing.seaTurtles.mesh.count;
          expect(strays(world), id).toEqual([]);
        }
      expect(stones, `${id} latte stones`).toBeGreaterThan(0);
      expect(turtles, `${id} turtles`).toBeGreaterThan(0);
      world.dispose();
    }
  });

  it('draws nothing that stands up on the nine columns but the rules’ own pieces', () => {
    /** A twentieth of a square: foam, pebbles and puddles, nothing a child would hop around. */
    const FLAT = 0.05;
    const tallest = (g: BufferGeometry) => {
      const p = g.getAttribute('position');
      let top = -Infinity;
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 4.4) top = Math.max(top, p.getY(i));
      g.dispose();
      return top;
    };
    for (const id of ENDLESS_WORLDS) {
      const look = crossingLook(id);
      for (const alt of [false, true]) {
        for (const kind of ['sand', 'grass'] as const) expect(tallest(restRowStrip(kind, alt, look)), `${id} ${kind}`).toBeLessThan(FLAT);
        expect(tallest(roadRowStrip(alt, alt, look)), `${id} road`).toBeLessThan(ROW_SURFACE_Y.road + FLAT);
        expect(tallest(lagoonRowStrip(alt, look)), `${id} lagoon`).toBeLessThan(ROW_SURFACE_Y.lagoon + FLAT);
      }
      expect(tallest(tramRowStrip(look)), `${id} tram`).toBeLessThan(ROW_SURFACE_Y.tram + 0.11);
    }
  });

  it('gives every car, bus and tram its lamps and a beam ahead of it in Moonlit Tide', () => {
    const world = new CrossingWorld('w3', defaultLook),
      p = pools(world),
      e = extras(world);
    draw(world, mixed, { row: 10, width: 1024, height: 768 });
    for (const [kind, batch] of [['car', p.carInk], ['bus', p.buses.lit], ['tram', p.trams.lit]] as const) {
      expect(batch.mesh.count, kind).toBeGreaterThan(1);
      expect(keys(e.lamps![kind]), kind).toEqual(keys(batch));
    }
    const vehicles = p.carInk.mesh.count + p.buses.lit.mesh.count + p.trams.lit.mesh.count;
    expect(e.beams!.mesh.count).toBe(vehicles);
    // The car drives to the right, so its beam starts on its right.
    const car = places(p.carInk)[0];
    expect(places(e.beams).some((b) => b.z === car.z && b.x > car.x + 0.8)).toBe(true);
    expect(e.coolPools!.mesh.count).toBe(1);
    world.dispose();
  });

  it('puts the moonlight at the Islander’s feet out while a hit or a splash hides them', () => {
    const world = new CrossingWorld('w3', defaultLook);
    for (const visible of [true, false, true]) {
      draw(world, mixed, { row: 10 }, visible);
      expect(extras(world).coolPools!.mesh.count).toBe(visible ? 1 : 0);
    }
    world.dispose();
  });

  it('keeps Rainy Coast’s shelters and umbrellas clear of what stands beside the playfield', () => {
    const world = new CrossingWorld('w5', defaultLook),
      d = world.dressing,
      reach = (b: InstancedBatch) => {
        b.mesh.geometry.computeBoundingBox();
        return b.mesh.geometry.boundingBox!;
      },
      shelter = reach(extras(world).shelters!),
      near = Math.max(...[d.borderPalms, d.borderHibiscus, d.borderBoulders, d.latteStones, d.seaTurtles].map((b) => Math.max(...[reach(b).max.x, -reach(b).min.x, reach(b).max.z, -reach(b).min.z])));
    const sides = new Set<number>();
    for (let row = 0; row < 40; row += 5)
      for (const col of [0, 8]) {
        draw(world, mixed, { row, col, ...WIDE });
        for (const { x } of places(extras(world).shelters)) {
          sides.add(Math.sign(x));
          // The squares beside the playfield have their middle at 5. Leaning views close the gap, so it is a wide one.
          expect(x < 0 ? -(x + shelter.max.x) : x + shelter.min.x).toBeGreaterThan(5 + near + 0.4);
        }
      }
    expect(sides.size).toBe(2);
    world.dispose();
  });

  it('frees every material it made', () => {
    for (const id of [...ENDLESS_WORLDS, 'endless'] as const) {
      const made = new Set<Material>(), freed = new Set<Material>(),
        set = Material.prototype.setValues;
      // Every material's constructor passes through setValues.
      const making = vi.spyOn(Material.prototype, 'setValues').mockImplementation(function (this: Material, values) {
          made.add(this);
          set.call(this, values);
        }),
        freeing = vi.spyOn(Material.prototype, 'dispose').mockImplementation(function (this: Material) {
          freed.add(this);
        });
      const world = new CrossingWorld(id, defaultLook);
      draw(world, mixed, { row: 10 });
      world.dispose();
      making.mockRestore();
      freeing.mockRestore();
      expect(made.size, id).toBeGreaterThan(6);
      expect([...made].filter((m) => !freed.has(m)).map((m) => m.type), id).toEqual([]);
    }
  });

  it('never lets Rainy Coast’s rain hide anything, and fills the view with it at every size', () => {
    expect(RAIN_COVER).toBeLessThan(0.02);
    const world = new CrossingWorld('w5', defaultLook),
      rain = extras(world).rain!,
      at = rain.geometry.getAttribute('position');
    let top = -Infinity, bottom = Infinity, right = -Infinity;
    for (let i = 0; i < at.count; i++) {
      top = Math.max(top, at.getY(i));
      bottom = Math.min(bottom, at.getY(i));
      right = Math.max(right, at.getX(i));
    }
    for (const [size, width, height] of ALL_VIEWPORTS)
      for (const still of [false, true])
        for (let clock = 0; clock < 0.5; clock += 0.04) {
          draw(world, mixed, { row: 10, width, height, clock, still });
          expect((rain.material as MeshBasicMaterial).opacity).toBeLessThan(0.9);
          const c = world.camera,
            // The rain in the camera's own frame.
            hung = rain.position.clone().sub(c.position).applyQuaternion(c.quaternion.clone().invert());
          expect(hung.y + top, `${size} top`).toBeGreaterThan(c.top);
          expect(hung.y + bottom, `${size} bottom`).toBeLessThan(c.bottom);
          expect(hung.x + right, `${size} right`).toBeGreaterThan(c.right);
          expect(hung.x - right, `${size} left`).toBeLessThan(c.left);
        }
    world.dispose();
  });

  it.each(ENDLESS_WORLDS)('holds %s still with Reduce Motion', (id) => {
    const world = new CrossingWorld(id, defaultLook),
      shown = () =>
        world.scene.children
          .filter((o) => o !== world.islander.root && (o as Mesh).isMesh && o.visible)
          .map((o) => {
            const m = o as InstancedMesh;
            return m.isInstancedMesh ? Array.from(m.instanceMatrix.array.slice(0, m.count * 16)) : m.matrixWorld.toArray();
          });
    draw(world, mixed, { row: 10, clock: 0.1, still: true });
    const first = shown();
    for (const clock of [0.37, 1.9, 6.02]) {
      draw(world, mixed, { row: 10, clock, still: true });
      expect(shown()).toEqual(first);
    }
    world.dispose();
  });
});

describe('Endless crossing into the next world', () => {
  /** Hop on at full pace from `from` to `to`, a frame at a time. */
  function* travel(world: CrossingWorld, from: number, to: number) {
    const actors = new RowActors(endlessWorld(11));
    for (let frame = 0, row = from; row < to; frame++, row += 5 / 60) {
      const rows = rowsOf(actors, row | 0, 3 + frame / 60);
      draw(world, rows, { row, clock: frame / 60 });
      yield { row, rows };
    }
  }

  it('builds nothing on the way: the same meshes, shapes, materials and pools from row 40 to row 310', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}),
      world = new CrossingWorld('endless', defaultLook),
      inventory = () => {
        const out: unknown[] = [];
        world.scene.traverse((o) => {
          const m = o as InstancedMesh;
          out.push(o, m.geometry, m.material, m.instanceMatrix, m.instanceColor);
        });
        return out;
      },
      before = inventory();
    const worlds = new Set<string>();
    for (const { row } of travel(world, 40, 310)) {
      worlds.add(world.dressing.worldAt(row));
      const now = inventory();
      // Compared by identity: a new object anywhere is a build on that frame.
      if (now.length !== before.length || now.some((o, i) => o !== before[i])) throw new Error(`something was built at row ${row}`);
    }
    expect([...worlds]).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
    expect(warn).not.toHaveBeenCalled();
    world.dispose();
  }, 120_000);

  it('keeps each row its own world’s from the moment it comes into view, so no row on screen ever changes', () => {
    const world = new CrossingWorld('endless', defaultLook);
    for (const border of [50, 100, 150, 200, 250, 300])
      for (const { row, rows } of travel(world, border - 14, border + 8)) expect(missing(world, rows), `row ${row}`).toEqual([]);
    const both = [...world.dressing.grounds.keys()];
    expect(both).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
    world.dispose();
  }, 60_000);

  it('turns the light a little each frame, never at once', () => {
    const world = new CrossingWorld('endless', defaultLook),
      lights = world.scene.children.filter((o) => (o as unknown as { isLight?: boolean }).isLight) as unknown as { color: Color; groundColor?: Color; intensity: number }[],
      read = () => [...(world.scene.background as Color).toArray(), ...lights.flatMap((l) => [...l.color.toArray(), ...(l.groundColor?.toArray() ?? []), l.intensity / 4]), (extras(world).moon!.material as MeshBasicMaterial).opacity, (extras(world).rain!.material as MeshBasicMaterial).opacity];
    for (const border of [50, 100, 150, 200, 250, 300]) {
      let last: number[] | null = null, steps = 0;
      const first: number[] = [];
      for (const { row } of travel(world, border - 14, border + 8)) {
        const now = read();
        if (!last) first.push(...now);
        else now.forEach((v, i) => expect(Math.abs(v - last![i]), `row ${row} value ${i}`).toBeLessThan(0.025));
        if (last && now.some((v, i) => v !== last![i])) steps++;
        last = now;
      }
      // About eight rows of change, at five rows a second: over a second and a half, not one frame.
      expect(steps, `border ${border}`).toBeGreaterThan(80);
      expect(last!.some((v, i) => Math.abs(v - first[i]) > 0.03), `border ${border} changes`).toBe(true);
    }
    // The light has turned by the time the child stands in the new world.
    const look = crossingLook('w3');
    draw(world, buildUniformRows(90, 140, (row) => ({ row, kind: 'sand' })), { row: 100 + EASE_ROWS - LIGHT_LEAD });
    expect((world.scene.background as Color).getHexString()).toBe(new Color(look.background).getHexString());
    world.dispose();
  }, 60_000);

  it('lets the water change colour from row to row, not in one step', () => {
    const world = new CrossingWorld('endless', defaultLook);
    const tinted = (row: number): Color => {
      for (const [id, g] of world.dressing.grounds)
        for (const [name, colour] of [['lagoonLight', 'water'], ['lagoonDark', 'waterDeep']] as const) {
          const i = places(g[name]).findIndex((p) => p.z === -row);
          if (i < 0) continue;
          const t = new Color().fromBufferAttribute(g[name].mesh.instanceColor!, i);
          return new Color(crossingLook(id)[colour]).multiply(t);
        }
      throw new Error(`row ${row} has no water`);
    };
    const apart = (a: Color, b: Color) => Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b));
    for (const border of [50, 100, 150, 200, 250, 300]) {
      draw(world, buildUniformRows(border - 20, border + 30, (row) => ({ row, kind: 'lagoon' })), { row: border - 4 });
      // Rows take turns light and deep, so compare a row with the next of its own kind. Night and rain keep more of
      // their own water (a brighter one would come too close to their ground), so their neighbour does the changing.
      const whole = apart(tinted(border - 6), tinted(border + 6));
      let between = 0;
      for (let row = border - 6; row < border + 5; row++) {
        const step = apart(tinted(row), tinted(row + 2));
        expect(step, `rows ${row} and ${row + 2}`).toBeLessThan(Math.max(0.03, whole * 0.85));
        if (step > whole * 0.02) between++;
      }
      expect(between, `border ${border}`).toBeGreaterThan(4);
    }
    world.dispose();
  });

  it('never recolours a row already drawn when a water pool is full', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}),
      world = new CrossingWorld('endless', defaultLook),
      pool = world.dressing.grounds.get('w2')!.lagoonLight;
    while (pool.count < pool.capacity) world.dressing.ground({ row: 80, kind: 'lagoon' }, false, -80);
    const before = Array.from(pool.mesh.instanceColor!.array);
    // A row at the border leans toward the next world's water, so writing its colour would show.
    world.dressing.ground({ row: 98, kind: 'lagoon' }, false, -98);
    expect(Array.from(pool.mesh.instanceColor!.array)).toEqual(before);
    expect(pool.count).toBe(pool.capacity);
    expect(warn).toHaveBeenCalledTimes(1);
    world.dispose();
  });

  describe('as a round plays it', () => {
    const FRAME = 1 / 60;
    /** Day into night: the border where the light and the water change most. */
    const BORDER = 2 * WORLD_ROWS;
    /** One frame of a child who hops on after standing `wait` frames on each row, until the first hit. */
    function play(s: CrossingState, wait: number, stood: { frames: number }): CrossingState {
      stood.frames = s.hop ? 0 : stood.frames + 1;
      const next = !s.hop && s.lives.hit === 0 && stood.frames > wait ? crossingReduce(s, { type: 'hop', direction: 'up' }) : s;
      return crossingStep(next, { type: 'tick' }, FRAME);
    }
    /** A real round that rested before the border, crossed the border, and was hit there with the camera come along. */
    function overTheBorder(): { start: CrossingState; wait: number } {
      for (let seed = 0; seed < 600; seed++) {
        const course = endlessWorld(seed);
        let rest = BORDER - 1;
        while (course.row(rest).kind !== 'rest') rest--;
        if (rest > BORDER - 3) continue;
        for (let col = 0; col < 9; col++) {
          if (course.row(rest).solid & (1 << col)) continue;
          for (let later = 0; later < 8; later++)
            for (const wait of [2, 6, 12, 20, 30]) {
              const start: CrossingState = { ...createCrossing('endless', seed), row: rest, furthest: rest, lastRest: rest, x: col, travel: 6000 + later * 900 }, stood = { frames: 0 };
              let s = start, frames = 0;
              for (; frames < 300 && s.lives.hit === 0; frames++) s = play(s, wait, stood);
              if (s.lives.hit === 1 && s.impact!.row >= BORDER && s.row === rest && frames > 45) return { start, wait };
            }
        }
      }
      throw new Error('no round is hit just past the border');
    }
    const { start, wait } = overTheBorder();
    /** Everything the child sees but the Islander: where each piece is, its tint, and the light. */
    const picture = (stage: CrossingStage) => {
      const w = stage.world;
      return w.scene.children.flatMap((o) => {
        const l = o as unknown as { isLight?: true; color: Color; groundColor?: Color; intensity: number }, m = o as InstancedMesh;
        if (l.isLight) return [[...l.color.toArray(), ...(l.groundColor?.toArray() ?? []), l.intensity]];
        if (!m.isMesh || !m.visible) return [];
        return [m.isInstancedMesh ? [...m.instanceMatrix.array.slice(0, m.count * 16), ...(m.instanceColor?.array.slice(0, m.count * 3) ?? [])] : m.matrixWorld.toArray()];
      }).concat([(w.scene.background as Color).toArray(), w.camera.matrixWorld.toArray(), w.camera.projectionMatrix.toArray()]);
    };
    const light = (stage: CrossingStage) => [...(stage.world.scene.background as Color).toArray(), ...stage.world.scene.children.flatMap((o) => ((o as unknown as { isLight?: true }).isLight ? (o as unknown as { color: Color }).color.toArray() : []))];
    /** The scene drew every row and piece in view, each row as its own world, and holds the Islander on screen. */
    const whole = (stage: CrossingStage, s: CrossingState, actors: RowActors, where: string) => {
      const rows = actors.rows(stage.rows.minRow - 1, stage.rows.maxRow + 1, tau(s), s.taken);
      expect(missing(stage.world, rows), where).toEqual([]);
      const feet = stage.world.islander.root.position.clone().project(stage.world.camera);
      expect(Math.abs(feet.x), where).toBeLessThan(1);
      expect(Math.abs(feet.y), where).toBeLessThan(1);
    };

    it.each([[390, 844, false], [390, 844, true], [844, 390, false], [844, 390, true]])('takes a hit that sends the child back over the border in its stride (%sx%s, Reduce Motion %s)', (width, height, reduced) => {
      let s = start;
      const stood = { frames: 0 };
      const stage = new CrossingStage(s, 'endless', defaultLook, null, 'island'), actors = new RowActors(crossingWorld(s));
      let last: number[] | null = null, lastCam = 0, after = 0, over = false;
      const turned: number[] = [];
      for (let f = 0; f < 600 && after < 90; f++) {
        s = play(s, wait, stood);
        over ||= s.row >= BORDER || (s.impact?.row ?? 0) >= BORDER;
        if (s.lives.hit) after++;
        stage.update({ state: s, held: false, idle: 0 }, FRAME, width, height, reduced);
        whole(stage, s, actors, `frame ${f}`);
        const now = light(stage), cam = stage.world.cameraState.camRow;
        // The light goes only where the camera goes: a still camera never changes it, and no row of travel changes it by more than its share.
        if (last) now.forEach((v, i) => expect(Math.abs(v - last![i]), `frame ${f} value ${i}`).toBeLessThanOrEqual(Math.abs(cam - lastCam) * 0.2 + 1e-9));
        turned.push(cam);
        last = now;
        lastCam = cam;
      }
      expect(over).toBe(true);
      expect(s.row).toBeLessThan(BORDER);
      expect(after).toBe(90);
      // It did carry the camera back, on the screen that shows the fewest rows below the Islander.
      if (width > height) expect(Math.max(...turned)).toBeGreaterThan(turned.at(-1)! + 0.5);
      expect([BORDER - 1, BORDER].map((r) => stage.world.dressing.worldAt(r))).toEqual(['w2', 'w3']);
      stage.dispose();
    });

    it('turns with the device at the border, both ways, with every row still drawn', () => {
      const s: CrossingState = { ...start, row: start.row, x: 4 },
        stage = new CrossingStage(s, 'endless', defaultLook, null, 'island'), actors = new RowActors(crossingWorld(s)), worlds = new Set<string>();
      for (const [w, h] of [[390, 844], [844, 390], [390, 844], [1024, 768], [768, 1024]])
        for (let f = 0; f < 30; f++) {
          stage.update({ state: s, held: false, idle: 0 }, FRAME, w, h, f % 2 === 1);
          whole(stage, s, actors, `${w}x${h} frame ${f}`);
          for (const r of [stage.rows.minRow, stage.rows.maxRow]) worlds.add(stage.world.dressing.worldAt(r));
        }
      expect([...worlds].sort()).toEqual(['w2', 'w3']);
      stage.dispose();
    });

    it('holds the whole picture still while paused in the middle of the change', () => {
      let s = start;
      const stage = new CrossingStage(s, 'endless', defaultLook, null, 'island');
      const blend: SceneryBlend = { from: 'w1', to: 'w1', t: 0 };
      const stood = { frames: 0 };
      for (let f = 0; f < 600 && s.lives.hit === 0 && !(blend.t > 0.4 && s.hop); f++) {
        s = play(s, wait, stood);
        stage.update({ state: s, held: false, idle: 0 }, FRAME, 768, 1024, false);
        blendAt('endless', stage.world.cameraState.camRow + LIGHT_LEAD, blend);
      }
      // In the middle of a hop and of the change.
      expect(s.hop).not.toBeNull();
      expect([blend.from, blend.to]).toEqual(['w2', 'w3']);
      expect(blend.t).toBeGreaterThan(0.4);
      expect(blend.t).toBeLessThan(0.95);
      stage.update({ state: s, held: false, idle: 0 }, 0, 768, 1024, false);
      const before = picture(stage);
      for (let f = 0; f < 30; f++) {
        stage.update({ state: s, held: false, idle: 0 }, 0, 768, 1024, false);
        expect(picture(stage)).toEqual(before);
      }
      stage.dispose();
    });
  });

  it('gets the next worlds’ shaders ready with the first frame, once, and only in Endless', () => {
    for (const [id, times] of [['endless', 1], ['w3', 0]] as [Scenery, number][]) {
      const world = new CrossingWorld(id, defaultLook),
        renderer = { compile: vi.fn(), render: vi.fn() };
      for (let i = 0; i < 3; i++) world.render(renderer as unknown as WebGLRenderer);
      expect(renderer.compile).toHaveBeenCalledTimes(times);
      expect(renderer.render).toHaveBeenCalledTimes(3);
      world.dispose();
    }
  });
});

describe('the words promise the game a child gets', () => {
  it('names no burrow, small island or hop limit in a world, level or goal', () => {
    const words = [...crabWorlds.map((w) => w.detail), ...crossingLevels.flatMap((l) => [l.name, ...l.goals])];
    expect(words).toHaveLength(7 + 48 * 4);
    expect(words.filter((w) => /burrow|small island|hop limit|hops?\b.*\bat most|at most.*\bhops?\b|fewer hops/i.test(w))).toEqual([]);
    expect(crabWorlds.find((w) => w.id === 'w3')!.detail).toBe('Cross the tram tracks by moonlight.');
    expect(crabWorlds.find((w) => w.id === 'w6')!.detail).toBe('Long crossings. One sandbar at a time.');
  });

  it('adds no word to the word games’ list and takes none away', async () => {
    // What 4.0.0 (21) shipped. A found word that left the list would refuse a child's whole save.
    const before = readFileSync('tests/fixtures/word-lexicon-4.0.0-21.txt', 'utf8').trim().split(/\s+/),
      now = (await import('../src/wordgames/lexicon')).getWordLexicon();
    expect(before).toHaveLength(1894);
    expect(before.filter((word) => !now.has(word)), 'taken away').toEqual([]);
    expect([...now].filter((word) => !before.includes(word)), 'added').toEqual([]);
  });
});
