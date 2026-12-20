import { describe, expect, it, vi } from 'vitest';
import {
  Box3,
  DataTexture,
  Line,
  LineDashedMaterial,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Raycaster,
  Vector2,
  Vector3,
  type BufferGeometry,
  type InstancedMesh,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';
import { accessories, bottoms, brows, builds, cheeks, defaultLook, freckles, hairStyles, hats, lashes, outfits, shoes, tops, type IslanderLook } from '../src/islander/look';
import { outfitIds, type OutfitId } from '../src/arcade/progress';
import { cargoKinds, type CargoKind } from '../src/arcade/games/canoe-cargo/engine';
import {
  COMMODITY_COLOURS,
  COS_PITCH,
  gpuResourcesOf,
  HARBOR_ACTORS,
  HARBOR_POOLS,
  HARBOR_TIMBER,
  HarborWorld,
  HOLD_COLS,
  HOLD_ROWS,
  LANTERN_GLOW,
  POKO_COATS,
  POKO_COLOURS,
  resolveHarborLook,
  ROW_STRETCH,
  screenToGrid,
  SIN_PITCH,
  type HarborCell,
  type HarborGridPoint,
  type HarborSceneFrame,
} from '../src/arcade/games/canoe-cargo/three';
import { apart, contrast, hexOf, laid, lightOn, lit, rgb, type Rgb } from './helpers/crossing-colour';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const DEVICES = [
  { label: '375x667', w: 375, h: 667, insets: { top: 20, bottom: 0, left: 0, right: 0 }, overlayTop: 62 },
  { label: '390x844', w: 390, h: 844, insets: { top: 47, bottom: 34, left: 0, right: 0 }, overlayTop: 62 },
  { label: '430x932', w: 430, h: 932, insets: { top: 59, bottom: 34, left: 0, right: 0 }, overlayTop: 62 },
  { label: '744x1133', w: 744, h: 1133, insets: { top: 24, bottom: 20, left: 0, right: 0 }, overlayTop: 62 },
  { label: '1133x744', w: 1133, h: 744, insets: { top: 24, bottom: 20, left: 0, right: 0 }, overlayTop: 62 },
  { label: '844x390', w: 844, h: 390, insets: { top: 0, bottom: 21, left: 59, right: 59 }, overlayTop: 62 },
  { label: '667x375', w: 667, h: 375, insets: { top: 0, bottom: 0, left: 0, right: 0 }, overlayTop: 62 },
] as const;
type Device = (typeof DEVICES)[number];
const MODES = [
  { mode: 'normal', showButtons: false },
  { mode: 'number-voyage', showButtons: true },
] as const;

type Batch = { mesh: InstancedMesh };
type Outlined = { lit: Batch; ink: Batch };
type Internals = {
  sky: Mesh; lagoon: Mesh; headland: Mesh; holdBack: Mesh; holdFrame: Mesh; deck: Mesh;
  parcels: Record<CargoKind, Outlined>; stuck: Outlined; badges: Batch; lantern: Batch;
  canoeBodies: Outlined; canoeSails: Batch; dropColumn: Mesh; highWater: Mesh; rescue: Mesh; weather: Batch; pilings: Outlined;
  lanternMat: Material;
};
const inside = (w: HarborWorld) => w as unknown as Internals;

function frame(d: Device, extra: Partial<HarborSceneFrame> = {}): HarborSceneFrame {
  return { width: d.w, height: d.h, insets: d.insets, overlayTop: d.overlayTop, board: [], clock: 1, reducedMotion: true, ...extra };
}

/** Where the real camera draws a world point, in screen points. */
function toScreen(world: HarborWorld, v: Vector3): { x: number; y: number } {
  const f = world.framing, p = v.clone().project(world.camera);
  return { x: ((p.x + 1) / 2) * f.width, y: ((1 - p.y) / 2) * f.height };
}

/** Screen box of instance `i` of a mesh (or of a whole mesh), read through the real camera. */
function drawnBox(world: HarborWorld, mesh: Mesh | InstancedMesh, i = -1) {
  const m = new Matrix4(), v = new Vector3();
  mesh.updateWorldMatrix(true, true);
  if (i >= 0) (mesh as InstancedMesh).getMatrixAt(i, m); else m.identity();
  m.premultiply(mesh.matrixWorld);
  const p = mesh.geometry.getAttribute('position');
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let k = 0; k < p.count; k++) {
    const s = toScreen(world, v.fromBufferAttribute(p, k).applyMatrix4(m));
    minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x); minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
  }
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, minX, maxX, minY, maxY };
}

/** Screen box of everything visible under an object (meshes only). */
function objectScreenBox(world: HarborWorld, root: Object3D, skip?: (m: Mesh) => boolean) {
  root.updateWorldMatrix(true, true);
  const v = new Vector3();
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  root.traverseVisible(o => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || skip?.(mesh)) return;
    const p = mesh.geometry.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      const s = toScreen(world, v.fromBufferAttribute(p, k).applyMatrix4(mesh.matrixWorld));
      minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x); minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
    }
  });
  return { minX, maxX, minY, maxY };
}

function triangles(g: BufferGeometry): number {
  return (g.index ? g.index.count : g.getAttribute('position').count) / 3;
}

/** Every cell of the hold, one commodity (or stuck crates), with Number Voyage values. */
function fullHold(kind: CargoKind | 'stuck'): HarborCell[] {
  const out: HarborCell[] = [];
  for (let row = 0; row < HOLD_ROWS; row++) for (let col = 0; col < HOLD_COLS; col++) out.push({ row, col, kind: kind === 'stuck' ? 'crate' : kind, stuck: kind === 'stuck', value: 1 + ((row + col) % 3) });
  return out;
}

/**
 * The tones a built model shows the camera and how much of its drawn area each covers: its triangles
 * rasterised along the 8° view (instances are scaled by ROW_STRETCH vertically), nearest face winning.
 */
function visibleTones(g: BufferGeometry): { rgb: Rgb; share: number }[] {
  const geo = g.index ? g.toNonIndexed() : g;
  const p = geo.getAttribute('position'), c = geo.getAttribute('color'), res = 120;
  const pts: [number, number, number][] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i) * ROW_STRETCH, z = p.getZ(i);
    pts.push([x * res, (y * COS_PITCH - z * SIN_PITCH) * res, y * SIN_PITCH + z * COS_PITCH]);
  }
  const x0 = Math.min(...pts.map(q => q[0])), y0 = Math.min(...pts.map(q => q[1]));
  const W = Math.ceil(Math.max(...pts.map(q => q[0])) - x0) + 2, H = Math.ceil(Math.max(...pts.map(q => q[1])) - y0) + 2;
  const depth = new Float32Array(W * H).fill(-Infinity), owner = new Int32Array(W * H).fill(-1);
  for (let i = 0; i < p.count; i += 3) {
    const [a, b, d] = [pts[i], pts[i + 1], pts[i + 2]];
    const area = (b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-9) continue;
    for (let py = Math.floor(Math.min(a[1], b[1], d[1]) - y0); py <= Math.ceil(Math.max(a[1], b[1], d[1]) - y0); py++) {
      for (let px = Math.floor(Math.min(a[0], b[0], d[0]) - x0); px <= Math.ceil(Math.max(a[0], b[0], d[0]) - x0); px++) {
        const X = px + x0 + 0.5, Y = py + y0 + 0.5;
        const w0 = ((b[0] - X) * (d[1] - Y) - (d[0] - X) * (b[1] - Y)) / area, w1 = ((d[0] - X) * (a[1] - Y) - (a[0] - X) * (d[1] - Y)) / area, w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * a[2] + w1 * b[2] + w2 * d[2], k = py * W + px;
        if (z > depth[k]) { depth[k] = z; owner[k] = i; }
      }
    }
  }
  const tones = new Map<string, { rgb: Rgb; n: number }>();
  let total = 0;
  for (const i of owner) {
    if (i < 0) continue;
    const t: Rgb = [c.getX(i), c.getY(i), c.getZ(i)];
    const key = t.map(v => v.toFixed(5)).join();
    const tone = tones.get(key) ?? { rgb: t, n: 0 };
    tone.n++; tones.set(key, tone); total++;
  }
  if (geo !== g) geo.dispose();
  return [...tones.values()].map(t => ({ rgb: t.rgb, share: t.n / total })).sort((a, b) => b.share - a.share);
}

/** The heaviest Islander a child can choose, one category at a time. */
function heaviestLook(): IslanderLook {
  const count = (look: IslanderLook) => {
    const world = new HarborWorld(look);
    let t = 0;
    world.rig.root.traverse(o => { const m = o as Mesh; if (m.isMesh) t += triangles(m.geometry); });
    world.dispose();
    return t;
  };
  let look: IslanderLook = { ...defaultLook };
  const pick = <K extends keyof IslanderLook>(key: K, options: readonly IslanderLook[K][]) => {
    let best = options[0], most = -1;
    for (const option of options) { const t = count({ ...look, [key]: option }); if (t > most) { most = t; best = option; } }
    look = { ...look, [key]: best };
  };
  pick('hairStyle', hairStyles);
  pick('hat', hats);
  pick('outfit', outfits);
  pick('accessory', accessories);
  pick('top', tops);
  pick('bottom', bottoms);
  pick('build', builds);
  pick('shoes', shoes);
  pick('brows', brows);
  pick('lashes', lashes);
  pick('freckles', freckles);
  pick('cheeks', cheeks);
  return look;
}

describe('Canoe Cargo harbor: full-bleed Picnic Harbor', () => {
  it('covers every screen edge to edge, behind the top bar too, with sky, lagoon and headland', () => {
    const world = new HarborWorld(defaultLook);
    const w = inside(world), ray = new Raycaster();
    for (const d of DEVICES) {
      world.update(frame(d));
      world.scene.updateMatrixWorld(true);
      for (let i = 0; i <= 12; i++) {
        for (let j = 0; j <= 12; j++) {
          const ndc = new Vector2(-1 + (2 * i) / 12, -1 + (2 * j) / 12);
          ray.setFromCamera(ndc, world.camera);
          const hit = ray.intersectObjects([w.sky, w.lagoon, w.headland], false)[0];
          expect(hit, `${d.label} at ${ndc.x}, ${ndc.y}`).toBeDefined();
        }
      }
      // The lagoon shows on both sides of the hold and the headland behind the header.
      const head = drawnBox(world, w.headland);
      expect(head.minY, d.label).toBeLessThan(world.framing.top);
      const water = drawnBox(world, w.lagoon);
      expect(water.maxY).toBeGreaterThanOrEqual(d.h);
      expect(water.minX).toBeLessThanOrEqual(0);
      expect(water.maxX).toBeGreaterThanOrEqual(d.w);
    }
    world.dispose();
  });

  it('frames the carved hold and its bamboo gunwales around the exact 9 x 14 cells', () => {
    const world = new HarborWorld(defaultLook);
    const w = inside(world);
    for (const d of DEVICES) {
      world.update(frame(d));
      const f = world.framing, back = drawnBox(world, w.holdBack), rim = drawnBox(world, w.holdFrame);
      expect(Math.abs(back.minX - f.hold.x)).toBeLessThan(0.02 * f.cell * 2);
      expect(Math.abs(back.maxX - (f.hold.x + f.hold.width))).toBeLessThan(0.02 * f.cell * 2);
      // The frame stands around the cells, never over them.
      expect(rim.minX).toBeLessThan(f.hold.x);
      expect(rim.maxX).toBeGreaterThan(f.hold.x + f.hold.width);
      expect(rim.minY).toBeLessThan(f.hold.y);
      expect(rim.maxY).toBeGreaterThan(f.hold.y + f.hold.height);
    }
    // The timber, bamboo and lashing tones are all in the frame.
    const tones = new Set(visibleTones(w.holdFrame.geometry).map(t => hexOf(t.rgb)));
    for (const tone of [HARBOR_TIMBER.wall, HARBOR_TIMBER.bamboo, HARBOR_TIMBER.lashing]) expect(tones.has(tone.toLowerCase()), tone).toBe(true);
    world.dispose();
  });
});

describe('Canoe Cargo harbor: cargo drawn where the rules count it', () => {
  it('centres every parcel, stuck crate and badge within 0.02 cell of its grid cell, across all 14 rows', () => {
    const world = new HarborWorld(defaultLook);
    const w = inside(world);
    let worst = 0;
    for (const d of DEVICES) {
      for (const kind of [...cargoKinds, 'stuck'] as const) {
        world.update(frame(d, { board: fullHold(kind), active: [{ row: -2, col: 4, kind: 'fish' }, { row: -1, col: 4, kind: 'fish' }], mode: 'number-voyage' }));
        const f = world.framing;
        const batch = kind === 'stuck' ? w.stuck : w.parcels[kind];
        const cells = fullHold(kind);
        expect(batch.lit.mesh.count).toBe(kind === 'fish' ? cells.length + 2 : cells.length);
        for (let i = 0; i < cells.length; i++) {
          const b = drawnBox(world, batch.lit.mesh, i), g = screenToGrid(f, b.cx, b.cy);
          const err = Math.max(Math.abs(g.row - cells[i].row), Math.abs(g.col - cells[i].col));
          worst = Math.max(worst, err);
          expect(err, `${d.label} ${kind} ${cells[i].row},${cells[i].col}`).toBeLessThanOrEqual(0.02);
          // The ink hull shares the place.
          const ink = drawnBox(world, batch.ink.mesh, i), gi = screenToGrid(f, ink.cx, ink.cy);
          expect(Math.max(Math.abs(gi.row - cells[i].row), Math.abs(gi.col - cells[i].col))).toBeLessThanOrEqual(0.02);
        }
        for (let i = 0; i < cells.length; i++) {
          const b = drawnBox(world, w.badges.mesh, i), g = screenToGrid(f, b.cx, b.cy);
          expect(Math.max(Math.abs(g.row - cells[i].row), Math.abs(g.col - cells[i].col))).toBeLessThanOrEqual(0.02);
        }
      }
    }
    console.log('worst drawn parcel centre error (cells):', worst);
    world.dispose();
  });

  it('builds the four shape-independent commodities in their own colours, each cell the same size', () => {
    const world = new HarborWorld(defaultLook);
    const w = inside(world);
    const sizes = new Set<string>();
    for (const kind of cargoKinds) {
      const tones = visibleTones(w.parcels[kind].lit.mesh.geometry);
      // The commodity's own colour covers the most of what the camera sees.
      expect(hexOf(tones[0].rgb), kind).toBe(COMMODITY_COLOURS[kind].body.toLowerCase());
      w.parcels[kind].lit.mesh.geometry.computeBoundingBox();
      const bb = w.parcels[kind].lit.mesh.geometry.boundingBox!;
      sizes.add(`${(bb.max.x - bb.min.x).toFixed(2)}x${(bb.max.y - bb.min.y).toFixed(2)}`);
      expect(bb.max.x - bb.min.x).toBeLessThan(1);
      expect(bb.max.y - bb.min.y).toBeLessThan(1);
    }
    expect(sizes.size).toBe(1);
    // Every pair of commodities reads apart.
    for (const a of cargoKinds) for (const b of cargoKinds) if (a < b) expect(apart(rgb(COMMODITY_COLOURS[a].body), rgb(COMMODITY_COLOURS[b].body)), `${a}/${b}`).toBeGreaterThan(15);
    world.dispose();
  });

  it('makes weathered driftwood-and-rope stuck crates that read apart from player cargo, with no padlock', () => {
    const world = new HarborWorld(defaultLook);
    const w = inside(world);
    const tones = visibleTones(w.stuck.lit.mesh.geometry);
    const shown = new Set(tones.map(t => hexOf(t.rgb)));
    const allowed = new Set([HARBOR_ACTORS.driftwood, HARBOR_ACTORS.driftwoodLight, HARBOR_ACTORS.driftwoodDark, HARBOR_ACTORS.rope].map(c => c.toLowerCase()));
    // Only driftwood and rope: nothing metal, no lock.
    for (const t of shown) expect(allowed.has(t), t).toBe(true);
    expect(shown.has(HARBOR_ACTORS.rope.toLowerCase())).toBe(true);
    expect(hexOf(tones[0].rgb)).toMatch(new RegExp([HARBOR_ACTORS.driftwood, HARBOR_ACTORS.driftwoodLight].map(c => c.toLowerCase()).join('|')));
    for (const kind of cargoKinds) {
      const near = Math.min(...tones.filter(t => t.share > 0.1).map(t => apart(t.rgb, rgb(COMMODITY_COLOURS[kind].body))));
      expect(near, kind).toBeGreaterThan(15);
    }
    world.dispose();
  });
});

describe('Canoe Cargo harbor: lantern landing light', () => {
  const sets: { name: string; cells: HarborGridPoint[] }[] = [
    { name: 'flat 1x4 on the floor', cells: [0, 1, 2, 3].map(c => ({ row: 13, col: c + 2 })) },
    { name: 'upright bundle against the wall', cells: [9, 10, 11].map(r => ({ row: r, col: 8 })) },
    { name: 'overhanging L on an uneven stack', cells: [{ row: 6, col: 3 }, { row: 7, col: 3 }, { row: 8, col: 3 }, { row: 6, col: 4 }] },
    { name: 'corner basket in the ceiling rows', cells: [{ row: -1, col: 0 }, { row: 0, col: 0 }, { row: 0, col: 1 }] },
    { name: 'fractional grid point', cells: [{ row: 4.5, col: 2.25 }] },
  ];

  it('draws each lit cell exactly at the grid coordinates passed to it (within 0.02 cell)', () => {
    const world = new HarborWorld(defaultLook);
    const w = inside(world);
    for (const d of DEVICES) {
      for (const set of sets) {
        world.update(frame(d, { landing: set.cells }));
        const f = world.framing;
        expect(w.lantern.mesh.count).toBe(set.cells.length);
        for (let i = 0; i < set.cells.length; i++) {
          const b = drawnBox(world, w.lantern.mesh, i), g = screenToGrid(f, b.cx, b.cy);
          expect(Math.abs(g.row - set.cells[i].row), `${d.label} ${set.name} row`).toBeLessThanOrEqual(0.02);
          expect(Math.abs(g.col - set.cells[i].col), `${d.label} ${set.name} col`).toBeLessThanOrEqual(0.02);
          // It fills its own cell and stays inside it: a square glow, never spilling into a neighbour.
          expect((b.maxX - b.minX) / f.cell).toBeCloseTo(LANTERN_GLOW, 2);
          expect((b.maxY - b.minY) / f.cell).toBeCloseTo(LANTERN_GLOW, 2);
        }
      }
      world.update(frame(d, { landing: [] }));
      expect(w.lantern.mesh.visible).toBe(false);
    }
    world.dispose();
  });

  it('is a filled warm glow with zero dashed perimeter outline', () => {
    const world = new HarborWorld(defaultLook);
    const w = inside(world);
    world.update(frame(DEVICES[1], { landing: sets[2].cells, board: fullHold('crate').filter(c => c.row > 9) }));
    // No line objects or dashed materials anywhere in the harbor.
    world.scene.traverse(o => {
      expect((o as Line).isLine ?? false, o.name).toBe(false);
      const mat = (o as Mesh).material as Material | undefined;
      if (mat) expect(mat instanceof LineDashedMaterial).toBe(false);
    });
    // Filled: the glow's triangles cover the cell's middle and most of its area, in the two lantern tones only.
    const g = w.lantern.mesh.geometry, p = g.getAttribute('position');
    let area = 0;
    for (let i = 0; i < p.count; i += 3) {
      const ax = p.getX(i), ay = p.getY(i), bx = p.getX(i + 1), by = p.getY(i + 1), cx = p.getX(i + 2), cy = p.getY(i + 2);
      if (Math.abs(p.getZ(i)) < 0.002) area += Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / 2;
    }
    expect(area).toBeGreaterThan(0.75 * LANTERN_GLOW * LANTERN_GLOW);
    const tones = visibleTones(g);
    expect(new Set(tones.map(t => hexOf(t.rgb)))).toEqual(new Set([HARBOR_ACTORS.lantern, HARBOR_ACTORS.lanternCore].map(c => c.toLowerCase())));
    // The pale core sits in the middle of the cell, and the warm glow is most of the light.
    expect(tones.find(t => hexOf(t.rgb) === HARBOR_ACTORS.lanternCore.toLowerCase())!.share).toBeLessThan(0.4);
    world.dispose();
  });
});

describe('Canoe Cargo harbor: every Home sky and weather', () => {
  it('applies each sky and weather while parcels, stuck crates, numbers and the lantern light stay high-contrast', () => {
    const world = new HarborWorld(defaultLook);
    const w = inside(world);
    const report: Record<string, number> = {};
    const skies = new Set<string>();
    const parcelTones = Object.fromEntries(cargoKinds.map(k => [k, visibleTones(w.parcels[k].lit.mesh.geometry)[0].rgb])) as Record<CargoKind, Rgb>;
    const stuckTone = visibleTones(w.stuck.lit.mesh.geometry)[0].rgb;
    const backTones = visibleTones(w.holdBack.geometry);
    const badgeTones = visibleTones(w.badges.mesh.geometry).map(t => t.rgb);
    const lanternTones = visibleTones(w.lantern.mesh.geometry).map(t => t.rgb);
    const opacity = (w.lanternMat as MeshBasicMaterial).opacity;
    for (const timeOfDay of timesOfDay) {
      for (const weather of weatherKinds) {
        const atmosphere: Atmosphere = { timeOfDay, weather };
        world.update(frame(DEVICES[1], { atmosphere, board: fullHold('crate').slice(-27), landing: [{ row: 5, col: 4 }], mode: 'number-voyage' }));
        expect(world.currentLook).toEqual(resolveHarborLook(atmosphere));
        expect(w.weather.mesh.visible, `${timeOfDay} ${weather}`).toBe(weather !== 'clear');
        skies.add(resolveHarborLook(atmosphere).skyTop);
        // Colours as the scene's own lights show them on a face turned to the camera.
        const light = lightOn(world.scene, [0, 0, 1]);
        for (const back of backTones) {
          const panel = lit(back.rgb, light);
          const check = (name: string, colour: Rgb, min = 3) => {
            const c = contrast(colour, panel);
            const key = `${timeOfDay}/${weather} ${name}`;
            report[key] = Math.min(report[key] ?? Infinity, Math.round(c * 100) / 100);
            expect(c, `${name} on ${timeOfDay} ${weather} hold`).toBeGreaterThanOrEqual(min);
          };
          for (const kind of cargoKinds) check(kind, lit(parcelTones[kind], light));
          check('stuck crate', lit(stuckTone, light));
          // The lantern light is self-lit, laid over the dark planks at its opacity.
          for (const t of lanternTones) check(`lantern ${hexOf(t)}`, laid(t, panel, opacity), 4.5);
          // Number badges are self-lit cream discs with a dark rim.
          check('number badge', badgeTones[0], 4.5);
        }
        // Each parcel stays apart from its own ink outline, and numerals from their badges.
        const ink = rgb(`#${world.materials.ink.color.getHexString()}`);
        for (const kind of cargoKinds) expect(contrast(lit(parcelTones[kind], light), ink), `${kind} ink on ${timeOfDay} ${weather}`).toBeGreaterThanOrEqual(3);
      }
    }
    expect(contrast(rgb(HARBOR_ACTORS.badgeDigit), rgb(HARBOR_ACTORS.badge))).toBeGreaterThanOrEqual(7);
    expect(skies.size).toBeGreaterThanOrEqual(timesOfDay.length);
    console.log('lowest contrasts on the hold planks:', Object.entries(report).sort((a, b) => a[1] - b[1]).slice(0, 6));
    world.dispose();
  });
});

describe('Canoe Cargo harbor: the child\'s Islander and Poko on the dock', () => {
  const pick = [DEVICES[0], DEVICES[3], DEVICES[4], DEVICES[6]];

  /** Stand checks: on the deck, never over the hold, face to the camera. */
  function checkStand(world: HarborWorld, label: string) {
    const f = world.framing;
    const box = objectScreenBox(world, world.rig.root, m => m === world.rig.shadow);
    const hold = f.hold;
    if (f.orientation === 'portrait') expect(box.maxY, `${label} above the hold`).toBeLessThanOrEqual(hold.y + 0.5);
    else expect(box.maxX, `${label} left of the hold`).toBeLessThanOrEqual(hold.x);
    expect(box.minX, `${label} left edge`).toBeGreaterThanOrEqual(0);
    expect(box.minY, `${label} top edge`).toBeGreaterThanOrEqual(0);
    // Feet on the deck: the rig's feet line meets the deck's top.
    world.rig.root.updateWorldMatrix(true, true);
    const feet = new Vector3().setFromMatrixPosition(world.rig.root.matrixWorld);
    const deck = new Box3().setFromObject(inside(world).deck);
    expect(feet.y, label).toBeCloseTo(deck.max.y, 5);
    expect(feet.z).toBeGreaterThan(deck.min.z);
    expect(feet.z).toBeLessThan(deck.max.z);
    // Face toward the camera: the head's forward (-z in the rig) points back up the view.
    const fwd = new Vector3(0, 0, -1).transformDirection(world.rig.head.matrixWorld);
    expect(fwd.dot(new Vector3(0, SIN_PITCH, COS_PITCH)), label).toBeGreaterThan(0.8);
  }

  it('stands every saved Islander (face on; every hairstyle, hat and outfit) on the dock beside the hold', () => {
    const world = new HarborWorld(defaultLook);
    // The face is built.
    let faceMeshes = 0;
    world.rig.head.traverse(o => { if ((o as Mesh).isMesh) faceMeshes++; });
    expect(faceMeshes).toBeGreaterThan(2);
    const looks: [string, IslanderLook][] = [
      ...hairStyles.map(v => [`hair ${v}`, { ...defaultLook, hairStyle: v }] as [string, IslanderLook]),
      ...hats.map(v => [`hat ${v}`, { ...defaultLook, hat: v }] as [string, IslanderLook]),
      ...outfits.map(v => [`outfit ${v}`, { ...defaultLook, outfit: v }] as [string, IslanderLook]),
      ...accessories.map(v => [`accessory ${v}`, { ...defaultLook, accessory: v }] as [string, IslanderLook]),
    ];
    for (const [name, look] of looks) {
      world.setIslanderLook(look);
      for (const d of pick) {
        world.update(frame(d));
        checkStand(world, `${name} ${d.label}`);
      }
    }
    world.dispose();
  });

  it('gives the Islander subtle steer, lift and paddle-wave poses that never reach over the hold', () => {
    const world = new HarborWorld(heavyHat());
    const rest = (() => { world.update(frame(DEVICES[1])); return snapshot(world); })();
    const poses = { 'steer left': { steer: -1 }, 'steer right': { steer: 1 }, lift: { lift: 1 }, 'paddle wave': { wave: 1 }, 'lift and steer': { lift: 0.6, steer: 0.7 } } as const;
    for (const [name, pose] of Object.entries(poses)) {
      for (const d of DEVICES) {
        for (const clock of [0.3, 1.1, 2.7]) {
          world.update(frame(d, { islander: pose, clock, reducedMotion: false }));
          checkStand(world, `${name} ${d.label} ${clock}`);
        }
      }
      world.update(frame(DEVICES[1], { islander: pose }));
      expect(snapshot(world), name).not.toEqual(rest);
      expect(world.paddle.group.visible, name).toBe('wave' in pose);
    }
    // Steering leans and looks toward the side the bundle slides to, on screen.
    const headX = (steer: number) => {
      world.update(frame(DEVICES[1], { islander: { steer } }));
      world.rig.root.updateWorldMatrix(true, true);
      return new Vector3(0, 0, -1).transformDirection(world.rig.head.matrixWorld).x;
    };
    expect(headX(1)).toBeGreaterThan(0.1);
    expect(headX(-1)).toBeLessThan(-0.1);
    // The paddle is lifted overhead in the wave: above the Islander's head.
    world.update(frame(DEVICES[1], { islander: { wave: 1 } }));
    const blade = objectScreenBox(world, world.paddle.group), head = objectScreenBox(world, world.rig.head);
    expect(blade.minY).toBeLessThan(head.minY);
    // Reduce Motion holds the wave still.
    world.update(frame(DEVICES[1], { islander: { wave: 1 }, clock: 1, reducedMotion: true }));
    const a = snapshot(world);
    world.update(frame(DEVICES[1], { islander: { wave: 1 }, clock: 4, reducedMotion: true }));
    expect(snapshot(world)).toEqual(a);
    world.dispose();
  });

  function heavyHat(): IslanderLook { return { ...defaultLook, hat: hats[hats.length - 1] }; }
  function snapshot(world: HarborWorld) {
    return [world.rig.body, world.rig.spine, world.rig.head, world.rig.armL, world.rig.armR, world.rig.foreL, world.rig.foreR, world.rig.thighL, world.rig.shinL]
      .map(j => [j.rotation.x, j.rotation.y, j.rotation.z, j.position.y].map(v => v.toFixed(5)).join());
  }

  it('keeps Poko on its own piling and every dock piling in the pool on very wide web windows', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const world = new HarborWorld(defaultLook);
    const w = inside(world), m = new Matrix4(), at = new Vector3();
    const flat = { top: 0, bottom: 0, left: 0, right: 0 };
    for (const [width, height] of [[1920, 450], [2560, 400], [3440, 1440], [1280, 300], [960, 600]]) {
      world.update({ width, height, insets: flat, overlayTop: 62, board: [], clock: 1, reducedMotion: true });
      const pilings = w.pilings.lit.mesh;
      expect(pilings.count, `${width}x${height}`).toBeLessThanOrEqual(HARBOR_POOLS.pilings);
      expect(pilings.count).toBeGreaterThan(4);
      // Poko's piling is always drawn, and Poko stands on it.
      const perch = world.pokoPerch;
      pilings.getMatrixAt(0, m);
      at.setFromMatrixPosition(m);
      expect(at.x).toBeCloseTo(perch.x, 5);
      expect(at.y).toBeCloseTo(perch.y, 5);
      world.poko.root.updateWorldMatrix(true, true);
      const feet = new Vector3().setFromMatrixPosition(world.poko.root.matrixWorld);
      expect(feet.y).toBeCloseTo(perch.y + perch.height, 5);
      expect(feet.x).toBeCloseTo(perch.x, 5);
    }
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
    world.dispose();
  });

  it('perches 3D Poko on a dock piling beside the Islander in all four outfits, never over the hold', () => {
    const world = new HarborWorld(defaultLook);
    const hats = new Set<string>();
    for (const outfit of outfitIds) {
      for (const d of DEVICES) {
        world.update(frame(d, { outfit }));
        const f = world.framing, box = objectScreenBox(world, world.poko.root), hold = f.hold;
        const overlapsHold = box.maxX > hold.x && box.minX < hold.x + hold.width && box.maxY > hold.y && box.minY < hold.y + hold.height;
        expect(overlapsHold, `${outfit} ${d.label} ${JSON.stringify(box)}`).toBe(false);
        expect(box.minY).toBeGreaterThanOrEqual(0);
        // Feet on the top of Poko's own piling.
        const perch = world.pokoPerch;
        world.poko.root.updateWorldMatrix(true, true);
        const feet = new Vector3().setFromMatrixPosition(world.poko.root.matrixWorld);
        expect(feet.y).toBeCloseTo(perch.y + perch.height, 5);
        expect(feet.x).toBeCloseTo(perch.x, 5);
        // Beside the Islander: on the same dock, to one side.
        const isl = objectScreenBox(world, world.rig.root, m => m === world.rig.shadow);
        expect(Math.abs((box.minX + box.maxX) / 2 - (isl.minX + isl.maxX) / 2)).toBeLessThan(f.width / 3);
        expect(box.minX > isl.minX).toBe(true);
      }
      expect(world.outfit).toBe(outfit);
      // The outfit shows: Poko's coat colour, and a hat of its own.
      const tones = new Set<string>();
      world.poko.root.traverse(o => { const m = o as Mesh; if (m.isMesh && m.material === world.materials.lit) visibleTones(m.geometry).forEach(t => tones.add(hexOf(t.rgb))); });
      expect(tones.has(POKO_COATS[outfit].toLowerCase()), outfit).toBe(true);
      for (const part of [POKO_COLOURS.beak, POKO_COLOURS.beakHook, POKO_COLOURS.body, POKO_COLOURS.wing]) expect(tones.has(part.toLowerCase()), `${outfit} ${part}`).toBe(true);
      hats.add([...tones].sort().join());
    }
    expect(hats.size).toBe(outfitIds.length);
    // Chunky outlined style: every lit part of Poko has an ink hull.
    let litParts = 0, inkParts = 0;
    world.poko.root.traverse(o => { const m = o as Mesh; if (!m.isMesh) return; if (m.material === world.materials.ink) inkParts++; else litParts++; });
    expect(inkParts).toBe(litParts);
    world.dispose();
  });
});

describe('Canoe Cargo harbor: effect models (motion comes later)', () => {
  it('shows the sailing canoe, sea-foam drop column, high-water glow and rescue foam only when asked, where asked', () => {
    const world = new HarborWorld(defaultLook);
    const w = inside(world);
    const d = DEVICES[1];
    world.update(frame(d));
    for (const mesh of [w.canoeBodies.lit.mesh, w.canoeSails.mesh, w.dropColumn, w.highWater, w.rescue]) expect(mesh.visible).toBe(false);
    world.update(frame(d, {
      canoes: [{ row: 4, col: -3 }, { row: 8, col: 12 }],
      dropColumn: { col: 3, width: 2, fromRow: 1, toRow: 9 },
      highWater: true,
      rescue: { row: 4 },
    }));
    expect(w.canoeBodies.lit.mesh.count).toBe(2);
    expect(w.canoeSails.mesh.count).toBe(2);
    expect(w.highWater.visible && w.rescue.visible && w.dropColumn.visible).toBe(true);
    const f = world.framing;
    // The foam column spans the bundle's two columns, from where it started down to where it landed.
    const col = drawnBox(world, w.dropColumn);
    const top = screenToGrid(f, col.cx, col.minY), bottom = screenToGrid(f, col.cx, col.maxY);
    expect(screenToGrid(f, col.cx, col.cy).col).toBeCloseTo(3.5, 1);
    expect(top.row + 0.5).toBeCloseTo(1, 0);
    expect(bottom.row + 0.5).toBeLessThanOrEqual(9.05);
    // The amber glow runs along the top gunwale, above the hold's cells.
    const glow = drawnBox(world, w.highWater);
    expect(glow.maxY).toBeLessThanOrEqual(f.hold.y + 0.1 * f.cell);
    expect(glow.minX).toBeLessThan(f.hold.x);
    expect(glow.maxX).toBeGreaterThan(f.hold.x + f.hold.width);
    // Canoes sail on the lagoon. Held upright they share the open water under the hold (tests/cargo-on-screen-fixes.test.ts).
    const canoe = drawnBox(world, w.canoeBodies.lit.mesh, 0);
    expect(canoe.maxX).toBeLessThan(f.hold.x);
    const m = new Matrix4(), at = new Vector3();
    const waterline = (i: number) => {
      w.canoeBodies.lit.mesh.getMatrixAt(i, m);
      return toScreen(world, at.setFromMatrixPosition(m).applyMatrix4(w.canoeBodies.lit.mesh.matrixWorld)).y;
    };
    const lane = world.canoeLane!;
    expect(lane.top).toBeGreaterThanOrEqual(f.hold.y + f.hold.height);
    expect(waterline(0)).toBeCloseTo(lane.waterline, 3);
    expect(waterline(1)).toBeCloseTo(lane.waterline, 3);
    // Held sideways they sail behind the hold, each with its waterline on its row's lower edge: every row of the
    // hold, top to bottom, gets its own height on the lagoon.
    for (const dev of DEVICES.filter(v => v.w > v.h)) {
      world.update(frame(dev, { canoes: Array.from({ length: 4 }, (_, i) => ({ row: i * 4 + 1, col: -2 })) }));
      const g = world.framing;
      expect(world.canoeLane).toBeNull();
      for (let i = 0; i < 4; i++) expect(waterline(i), `${dev.label} row ${i * 4 + 1}`).toBeCloseTo(g.hold.y + (i * 4 + 2) * g.cell, 3);
    }
    world.update(frame(d, { canoes: [{ row: 4, col: -3 }] }));
    // Tones: sea foam, amber, rescue foam, our crab-claw sail with its coral stripe.
    const tones = (g: BufferGeometry) => new Set(visibleTones(g).map(t => hexOf(t.rgb)));
    expect(tones(w.dropColumn.geometry).has(HARBOR_ACTORS.foam.toLowerCase())).toBe(true);
    expect(tones(w.highWater.geometry).has(HARBOR_ACTORS.highWater.toLowerCase())).toBe(true);
    expect(tones(w.rescue.geometry).has(HARBOR_ACTORS.rescueFoam.toLowerCase())).toBe(true);
    const sail = tones(w.canoeSails.mesh.geometry);
    expect(sail.has(HARBOR_TIMBER.sail.toLowerCase()) && sail.has(HARBOR_TIMBER.sailStripe.toLowerCase())).toBe(true);
    world.update(frame(d));
    for (const mesh of [w.canoeBodies.lit.mesh, w.dropColumn, w.highWater, w.rescue]) expect(mesh.visible).toBe(false);
    world.dispose();
  });

  it('never moves the camera: no pan, zoom or shake whatever the frame holds', () => {
    const world = new HarborWorld(defaultLook);
    for (const d of DEVICES) {
      world.update(frame(d));
      const proj = [...world.camera.projectionMatrix.elements], pose = [...world.camera.matrixWorld.elements];
      for (const extra of [
        { board: fullHold('taro'), highWater: true, rescue: { row: 2 }, clock: 3, reducedMotion: false },
        { islander: { wave: 1, steer: 1 }, dropColumn: { col: 0, width: 4, fromRow: 0, toRow: 13 }, clock: 9.5, reducedMotion: false },
        { atmosphere: { timeOfDay: 'night', weather: 'rain' } as Atmosphere, outfit: 'starlight' as OutfitId, clock: 0.01 },
      ]) {
        world.update(frame(d, extra));
        expect(world.camera.projectionMatrix.elements).toEqual(proj);
        expect(world.camera.matrixWorld.elements).toEqual(pose);
        expect(world.camera.zoom).toBe(1);
      }
    }
    world.dispose();
  });
});

describe('Canoe Cargo harbor: budget and disposal', () => {
  it('stays within 120 draw calls and 120,000 triangles at maximum load, on every screen, with the heaviest Islander', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const look = heaviestLook();
    // The most draw calls and the most triangles are tracked separately: they peak on different holds.
    type Peak = { value: number; at: string };
    const most = { drawCalls: { value: 0, at: '' } as Peak, triangles: { value: 0, at: '' } as Peak };
    // The heaviest commodity fills the whole hold (every cell one kind), then a mixed hold with stuck crates.
    const heaviest = [...cargoKinds].sort((a, b) => {
      const world = new HarborWorld(defaultLook), w = inside(world);
      const t = (k: CargoKind) => triangles(w.parcels[k].lit.mesh.geometry);
      const out = t(b) - t(a);
      world.dispose();
      return out;
    })[0];
    // Every parcel shows a 3, Number Voyage's heaviest numeral, so the numbered holds cost the most they can.
    const threes = (cells: HarborCell[]) => cells.map(c => ({ ...c, value: 3 }));
    const mixed = threes(fullHold('crate').map((c, i) => ({ ...c, kind: cargoKinds[i % 4], stuck: c.row >= 9 })));
    for (const atmosphere of [{ timeOfDay: 'night', weather: 'fireflies' }, { timeOfDay: 'day', weather: 'rain' }, { timeOfDay: 'sunset', weather: 'leaves' }] as Atmosphere[]) {
      for (const outfit of outfitIds) {
        const world = new HarborWorld(look, { outfit, atmosphere });
        for (const d of DEVICES) {
          for (const { mode, showButtons } of MODES) {
            for (const [label, board] of [[`full ${heaviest}`, threes(fullHold(heaviest))], ['mixed', mixed]] as const) {
              world.update(frame(d, {
                board, mode, showButtons, atmosphere, outfit, clock: 6, reducedMotion: false,
                active: [{ row: -3, col: 3, kind: heaviest, value: 3 }, { row: -2, col: 3, kind: heaviest, value: 3 }, { row: -1, col: 3, kind: heaviest, value: 3 }, { row: -1, col: 4, kind: heaviest, value: 3 }],
                landing: [{ row: 0, col: 3 }, { row: 1, col: 3 }, { row: 2, col: 3 }, { row: 2, col: 4 }],
                // CC1.20: Helper's golden shimmer on a four-cell hint spot (drawn in Number Voyage only).
                hint: { cells: [{ row: 4, col: 0 }, { row: 4, col: 1 }, { row: 5, col: 0 }, { row: 5, col: 1 }], glow: 1 },
                canoes: [{ row: 2, col: -3 }, { row: 5, col: -6 }, { row: 8, col: 11 }, { row: 11, col: 14 }],
                dropColumn: { col: 3, width: 2, fromRow: -3, toRow: 3 },
                highWater: true, rescue: { row: 3 }, islander: { wave: 1, steer: 0.5, lift: 0.5 },
                // CC1.09's effects, all at once: a Full Voyage's gold flash, lantern glow, spotlight and spray, the hull moving and Poko cheering.
                flash: { rows: [10, 11, 12, 13], sweep: 1, glow: 1 }, lanternGlow: 1, spotlight: 1, amber: 0.8, hull: 0.05, poko: { cheer: 1 },
                spray: Array.from({ length: HARBOR_POOLS.spray }, (_, i) => ({ row: (i * 5) % 14, col: i % 9, size: 1 })),
              }));
              const st = world.measureFrameStats();
              const key = d.label, at = `${key} ${mode}${showButtons ? ' buttons' : ''} ${label} ${atmosphere.weather} ${outfit}`;
              if (st.drawCalls > most.drawCalls.value) most.drawCalls = { value: st.drawCalls, at };
              if (st.triangles > most.triangles.value) most.triangles = { value: st.triangles, at };
              expect(st.drawCalls, `${key} ${outfit} draw calls`).toBeLessThanOrEqual(120);
              expect(st.triangles, `${key} ${outfit} triangles`).toBeLessThanOrEqual(120_000);
            }
          }
        }
        world.dispose();
      }
    }
    console.log('heaviest look', look, 'heaviest parcel', heaviest, 'peaks at maximum load', most);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('frees every geometry, material and texture, recursively, on dispose', () => {
    const world = new HarborWorld(defaultLook, { outfit: 'starlight', atmosphere: { timeOfDay: 'night', weather: 'snow' } });
    world.update(frame(DEVICES[4], { board: fullHold('fish'), landing: [{ row: 0, col: 0 }], canoes: [{ row: 1, col: -2 }], dropColumn: { col: 0, width: 1, fromRow: 0, toRow: 3 }, highWater: true, rescue: { row: 1 }, islander: { wave: 1 }, atmosphere: { timeOfDay: 'night', weather: 'snow' } }));
    // A textured piece nested deep in the graph proves textures are freed too.
    const texture = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    world.rig.head.add(new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: texture })));
    const { geometries, materials, textures } = gpuResourcesOf(world.scene);
    const owned = world.ownedResources();
    for (const g of owned.geometries) geometries.add(g);
    for (const m of owned.materials) materials.add(m);
    expect(textures.has(texture)).toBe(true);
    const freed = new Set<BufferGeometry | Material | Texture>();
    const all = [...geometries, ...materials, ...textures];
    for (const r of all) r.addEventListener('dispose', () => freed.add(r));
    world.dispose();
    expect(all.filter(r => !freed.has(r)).map(r => (r as { type?: string }).type)).toEqual([]);
    expect(geometries.size).toBeGreaterThan(30);
  });

  it('frees what it replaces and grows nothing over ten rounds of changing screens, skies, outfits and looks', () => {
    const world = new HarborWorld(defaultLook);
    const live = new Set<BufferGeometry>(), seen = new Set<BufferGeometry>();
    const watch = () => {
      const { geometries } = gpuResourcesOf(world.scene);
      for (const g of [...geometries, ...world.ownedResources().geometries]) {
        if (seen.has(g)) continue;
        seen.add(g); live.add(g);
        g.addEventListener('dispose', () => live.delete(g));
      }
    };
    watch();
    const sizes: number[] = [];
    for (let round = 0; round < 10; round++) {
      const atmosphere: Atmosphere = { timeOfDay: timesOfDay[round % 3], weather: weatherKinds[round % weatherKinds.length] };
      world.update(frame(DEVICES[round % DEVICES.length], { board: fullHold(cargoKinds[round % 4]), atmosphere, outfit: outfitIds[round % 4], clock: round, islander: { wave: round % 2 } }));
      world.setIslanderLook({ ...defaultLook, hairStyle: hairStyles[round % hairStyles.length] });
      watch();
      const held = new Set([...gpuResourcesOf(world.scene).geometries, ...world.ownedResources().geometries]);
      expect([...live].filter(g => !held.has(g))).toEqual([]);
      sizes.push(held.size);
    }
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(4);
    world.dispose();
    expect(live.size).toBe(0);
  });
});
