/** p1.07: six crossing worlds on screen. Each is its own place, nothing in one misleads a child, and Endless travels through them. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Color, Matrix4, Vector3, type BufferGeometry, type InstancedMesh, type Mesh, type MeshBasicMaterial, type WebGLRenderer } from 'three';
import { ALL_VIEWPORTS, buildHeaviestLegalStreams, buildUniformRows } from './helpers/crossing-scene';
import { crabWorlds } from '../src/arcade/registry';
import { endlessWorld, stretchRows, tierOf, TIER_ROWS, worldFor } from '../src/arcade/games/crab-crossing/crossing/course';
import { createCrossing } from '../src/arcade/games/crab-crossing/crossing/engine';
import { crossingLevels } from '../src/arcade/games/crab-crossing/crossing/levels';
import { proved } from '../src/arcade/games/crab-crossing/crossing/proved';
import { restRow, type Row, type World } from '../src/arcade/games/crab-crossing/crossing/world';
import { RowActors } from '../src/arcade/games/crab-crossing/play/actors';
import { CrossingStage } from '../src/arcade/games/crab-crossing/play/scene';
import { CrossingWorld, type CrossingMoverKind, type CrossingRowData } from '../src/arcade/games/crab-crossing/three/CrossingWorld';
import type { InstancedBatch, OutlinedBatch } from '../src/arcade/games/crab-crossing/three/batches';
import { crossingLook } from '../src/arcade/games/crab-crossing/three/look';
import { lagoonRowStrip, restRowStrip, roadRowStrip, ROW_SURFACE_Y, tramRowStrip } from '../src/arcade/games/crab-crossing/three/rows';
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
function draw(world: CrossingWorld, rows: readonly CrossingRowData[], { row, col = 4, width = 768, height = 1024, clock = 1.2, still = false }: View) {
  world.setCameraState({ camRow: row, camCol: col, sideOffset: 0, retreating: false });
  world.update(
    {
      rows,
      islander: { fromRow: row, fromCol: col, toRow: row, toCol: col, progress: 0, direction: 'forward' },
      camera: { row, col, idleTime: 0, helper: true, reducedMotion: still, countingLevel: false, width, height },
      clock,
      reducedMotion: still,
    },
    0,
  );
}
const inView = (world: CrossingWorld, x: number, y: number, z: number) => {
  point.set(x, y, z).project(world.camera);
  return Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1;
};

/** What the rules have on screen that the scene did not draw. */
function missing(world: CrossingWorld, rows: readonly CrossingRowData[]): string[] {
  const out: string[] = [],
    p = pools(world),
    drawn = new Map<InstancedBatch, Set<string>>(),
    has = (b: InstancedBatch, x: number, z: number) => {
      let k = drawn.get(b);
      if (!k) drawn.set(b, (k = keys(b)));
      return k.has(key(x, z));
    };
  for (const r of rows) {
    const z = -r.row,
      y = ROW_SURFACE_Y[r.kind],
      own = world.dressing.worldAt(r.row),
      ground = Object.entries(world.dressing.grounds.get(own)!).filter(([name]) => name.startsWith(r.kind));
    if (inView(world, 0, y, z) && !ground.some(([, b]) => has(b, 0, z))) out.push(`${own} ${r.kind} strip ${r.row}`);
    for (const m of r.movers ?? []) if (inView(world, m.col - 4, y, z) && !has(MOVERS[m.kind](p), m.col - 4, z)) out.push(`${m.kind} ${r.row}:${m.col}`);
    for (const s of r.shells ?? []) if (inView(world, s.col - 4, y, z) && !has(p.shells, s.col - 4, z)) out.push(`shell ${r.row}:${s.col}`);
    for (const o of r.obstacles ?? []) {
      const solid = o.kind === 'boulder' ? p.boulders : own === 'w4' ? world.dressing.clumps! : o.kind === 'palm' ? p.palms : p.hibiscus;
      // A solid is outlined in ink: both pools hold it.
      if (inView(world, o.col - 4, y, z) && !(has(solid.lit, o.col - 4, z) && has(solid.ink, o.col - 4, z))) out.push(`${o.kind} ${r.row}:${o.col}`);
    }
  }
  return out;
}
/** Everything that looks solid in the nine columns is solid in the rules. */
function pretending(world: CrossingWorld, rows: readonly CrossingRowData[]): string[] {
  const p = pools(world),
    solid = new Set(rows.flatMap((r) => (r.obstacles ?? []).map((o) => key(o.col - 4, -r.row))));
  return [p.palms, p.hibiscus, p.boulders, world.dressing.clumps].flatMap((b) => (b ? [...keys(b.lit)].filter((k) => !solid.has(k)) : []));
}
/** Everything a world puts beside the playfield. */
const beside = (world: CrossingWorld) => {
  const d = world.dressing,
    e = extras(world);
  return { borderPalms: d.borderPalms, borderHibiscus: d.borderHibiscus, borderBoulders: d.borderBoulders, latteStones: d.latteStones, seaTurtles: d.seaTurtles, outriggers: e.outriggers, corals: e.corals, lanterns: e.lanterns, trees: e.trees, shelters: e.shelters, birds: e.birds, gliders: e.gliders };
};
const strays = (world: CrossingWorld) =>
  Object.entries(beside(world)).flatMap(([name, b]) => places(b).filter((p) => Math.abs(p.x) < 4.95).map((p) => `${name} at ${key(p.x, p.z)}`));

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

  it.each(ENDLESS_WORLDS)('draws every served seed of %s from end to end: no dropped piece, nothing solid-looking on an open square', (id) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}),
      world = new CrossingWorld(id, defaultLook);
    for (const level of crossingLevels.filter((l) => l.world === id))
      for (const seed of level.seeds) {
        const actors = new RowActors(worldFor(level, seed));
        for (let row = 0; row <= level.distance + 6; row += 5)
          for (const size of [WIDE, TALL]) {
            const rows = rowsOf(actors, row, 3 + row * 0.71);
            draw(world, rows, { row, ...size });
            const where = `${level.id}:${seed} row ${row} at ${size.width}`;
            expect(missing(world, rows), where).toEqual([]);
            expect(pretending(world, rows), where).toEqual([]);
            expect(strays(world), where).toEqual([]);
          }
      }
    expect(warn).not.toHaveBeenCalled();
    world.dispose();
  }, 120_000);

  it('draws every proved Endless stretch in every world it can come up in', () => {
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
            actors = new RowActors(course),
            row = start + Math.floor(stretch.length / 2);
          seen.add(`${tier}:${worldAtRow('endless', row)}`);
          for (const size of [WIDE, TALL]) {
            const rows = rowsOf(actors, row, 2 + seed % 50);
            draw(world, rows, { row, ...size });
            expect(missing(world, rows), `stretch ${tier}:${seed} from ${start}`).toEqual([]);
            expect(pretending(world, rows), `stretch ${tier}:${seed} from ${start}`).toEqual([]);
            drawn++;
          }
        }
    });
    expect(drawn).toBeGreaterThan(proved.endless.flat().length * 2);
    expect([...seen].filter((s) => s.startsWith('6:'))).toHaveLength(6);
    expect(warn).not.toHaveBeenCalled();
    world.dispose();
  }, 120_000);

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
      w5: ['shelters', 'rings', 'rain'],
      w6: ['birds', 'gliders'],
    };
    const all = Object.values(own).flat();
    for (const id of ENDLESS_WORLDS) {
      const world = new CrossingWorld(id, defaultLook),
        e = world.dressing as unknown as Record<string, unknown>;
      draw(world, mixed, { row: 10, ...WIDE, col: 8 });
      for (const name of all) {
        const piece = e[name] as InstancedBatch | Mesh | { lit: InstancedBatch } | { car: InstancedBatch } | null;
        if (!own[id].includes(name)) {
          expect(piece, `${id} ${name}`).toBeNull();
          continue;
        }
        const mesh = 'lit' in piece! ? piece.lit.mesh : 'car' in piece! ? piece.car.mesh : 'mesh' in piece! ? piece.mesh : (piece as Mesh);
        expect(mesh.visible, `${id} ${name}`).toBe(true);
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
      // Rows take turns light and deep, so compare a row with the next of its own kind.
      const whole = apart(tinted(border - 6), tinted(border + 6));
      for (let row = border - 6; row < border + 5; row++)
        expect(apart(tinted(row), tinted(row + 2)), `rows ${row} and ${row + 2}`).toBeLessThan(Math.max(0.03, whole * 0.5));
    }
    world.dispose();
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
    const list = async (w3: string, w6: string) => {
      vi.resetModules();
      const worlds = (await import('../src/arcade/registry')).crabWorlds as unknown as { id: string; detail: string }[];
      worlds.find((w) => w.id === 'w3')!.detail = w3;
      worlds.find((w) => w.id === 'w6')!.detail = w6;
      return (await import('../src/wordgames/lexicon')).getWordLexicon();
    };
    const now = (await import('../src/wordgames/lexicon')).getWordLexicon(),
      old = ['Follow the moon to your burrow.', 'Hop between small islands and moving logs.'] as const;
    expect([...(await list(...old))].sort()).toEqual([...now].sort());
    for (const word of old.join(' ').toUpperCase().match(/[A-Z]{3,}/g)!) expect(now.has(word), word).toBe(true);
    // Only the new sentences say these, so the list must not have learnt them.
    for (const word of ['TRAM', 'TRACKS']) expect(now.has(word), word).toBe(false);
  });
});
