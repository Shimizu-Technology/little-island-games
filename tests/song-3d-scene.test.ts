/**
 * SS1.10: the 3D Shell Song shore and its six shells, read through the real camera, the real geometry,
 * materials and lights (spec: "The shore, the shells and the look", "Screen layout", "Sound, light and
 * access"; Testing Decisions, "Scene seam"). This file alone owns the guide's ΔE check (ruling I3) and the
 * drawn lit-to-unlit luminance check (ruling H7).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { DataTexture, FrontSide, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, OrthographicCamera, PlaneGeometry, Vector3, type BufferGeometry, type Material } from 'three';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';
import { song3DLayout, type Song3DLayout, type Song3DRect, type Song3DScreen } from '../src/arcade/games/shell-song/play/layout';
import { SONG3D_SHELLS } from '../src/arcade/games/shell-song/song/shells';
import { song3DLevel } from '../src/arcade/games/shell-song/song/levels3d';
import {
  CONCH,
  COS_PITCH,
  drawnBoxOf,
  guideRingStrength,
  hexRgb,
  RING,
  SHADOW,
  shadowOf,
  shellModel,
  SIN_PITCH,
  SONG3D_GUIDE_BREATH_SECONDS,
  SONG3D_LIFT,
  SONG3D_PITCH_DEG,
  SONG3D_WAVE_FADE_SECONDS,
  symbolGeometry,
  symbolShape,
  waveStrength,
} from '../src/arcade/games/shell-song/scene/shells3d';
import { gpuResourcesOf, resolveShoreLook, SEA_Y, SHORE_INK_PT, ShoreWorld, shoreFraming, SYMBOL_RIDGE, type Song3DShellLook, type Song3DStageFrame } from '../src/arcade/games/shell-song/scene/shore';
import { SONG3D_SHELL_COUNTS, SONG3D_WINDOWS } from './helpers/song-3d-windows';
import { apart, hexOf, lightOn, luminance, rgb, SIGHT_NAMES, type Rgb } from './helpers/crossing-colour';
import { appFiles, closure, edgesOf } from './helpers/import-graph';
import { SONG3D_BOARD_FILES } from './helpers/song-3d-board-files';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const SCREENS: readonly Song3DScreen[] = ['world', 'free-parts', 'parts-open', 'word'];
const IPHONE = SONG3D_WINDOWS.find(r => r.width === 390 && r.height === 844)!;
const layoutOf = (row: (typeof SONG3D_WINDOWS)[number], count = 6, screen: Song3DScreen = 'world') => song3DLayout(row.width, row.height, row.insets, 1, count, screen);
const frameOf = (layout: Song3DLayout, extra: Partial<Song3DStageFrame> = {}): Song3DStageFrame => ({ layout, clock: 1, reducedMotion: false, ...extra });
const allLit = (n: number, since = 1): Song3DShellLook[] => Array.from({ length: n }, () => ({ light: 'lit', since }));
const one = (n: number, slot: number, look: Song3DShellLook): Song3DShellLook[] => Array.from({ length: n }, (_, i) => (i === slot ? look : { light: 'unlit' }));

type Box = { minX: number; maxX: number; minY: number; maxY: number };
/** Where the real camera draws a world point, in window points (the GL view covers the arena). */
/** One shore for every check that only draws frames (each frame sets the whole look); the disposal check builds its own. */
let sharedWorld: ShoreWorld | null = null;
const theWorld = () => (sharedWorld ??= new ShoreWorld());
afterAll(() => { sharedWorld?.dispose(); sharedWorld = null; });

/**
 * The real camera's window mapping, as two affine rows over world coordinates: window x = X · (p, 1) and
 * window y = Y · (p, 1). An orthographic camera's projection is affine (its w row is 0 0 0 1, checked here),
 * so this is exactly what `Vector3.project` does, read once per frame instead of once per vertex.
 */
function windowRows(world: ShoreWorld): { X: number[]; Y: number[] } {
  const c = world.camera, a = world.layout!.arena;
  c.updateMatrixWorld(true);
  const e = new Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).elements;
  expect([e[3], e[7], e[11], e[15]].map(v => Math.abs(v - 0) < 1e-12 || Math.abs(v - 1) < 1e-12)).toEqual([true, true, true, true]);
  expect(e[15]).toBe(1);
  const hw = a.width / 2, hh = a.height / 2;
  return { X: [e[0] * hw, e[4] * hw, e[8] * hw, a.x + (e[12] + 1) * hw], Y: [-e[1] * hh, -e[5] * hh, -e[9] * hh, a.y + (1 - e[13]) * hh] };
}
const rowDot = (r: number[], x: number, y: number, z: number) => r[0] * x + r[1] * y + r[2] * z + r[3];
/** A window row carried back into a mesh's own space through its (affine) world matrix: r · M. */
function throughMatrix(r: number[], m: Matrix4): number[] {
  const e = m.elements;
  return [0, 1, 2, 3].map(j => r[0] * e[j * 4] + r[1] * e[j * 4 + 1] + r[2] * e[j * 4 + 2] + r[3] * e[j * 4 + 3]);
}
/** Every drawn vertex of a mesh (each instance of an instanced one), in window points. */
function drawnPoints(world: ShoreWorld, mesh: Mesh): { x: number; y: number }[] {
  mesh.updateWorldMatrix(true, false);
  const pos = mesh.geometry.getAttribute('position'), out: { x: number; y: number }[] = [], m = new Matrix4();
  if (!pos) return out;
  const { X, Y } = windowRows(world);
  const inst = mesh as unknown as InstancedMesh, n = inst.isInstancedMesh ? inst.count : 1;
  for (let i = 0; i < n; i++) {
    if (inst.isInstancedMesh) { inst.getMatrixAt(i, m); m.premultiply(mesh.matrixWorld); } else m.copy(mesh.matrixWorld);
    const x = throughMatrix(X, m), y = throughMatrix(Y, m);
    for (let k = 0; k < pos.count; k++) { const px = pos.getX(k), py = pos.getY(k), pz = pos.getZ(k); out.push({ x: rowDot(x, px, py, pz), y: rowDot(y, px, py, pz) }); }
  }
  return out;
}
/** The least and greatest of d · p over a position buffer, kept per buffer (and its version) and direction. */
const extremes = new WeakMap<object, Map<string, [number, number]>>();
function extremeAlong(pos: { count: number; version?: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number }, d: number[]): [number, number] {
  const len = Math.hypot(d[0], d[1], d[2]);
  if (len === 0) return [0, 0];
  const u = [d[0] / len, d[1] / len, d[2] / len], key = `${pos.version ?? 0}:${u.map(v => v.toFixed(12)).join()}`;
  let byDir = extremes.get(pos);
  if (!byDir) { byDir = new Map(); extremes.set(pos, byDir); }
  let mm = byDir.get(key);
  if (!mm) {
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < pos.count; k++) { const v = u[0] * pos.getX(k) + u[1] * pos.getY(k) + u[2] * pos.getZ(k); if (v < lo) lo = v; if (v > hi) hi = v; }
    mm = [lo, hi]; byDir.set(key, mm);
  }
  return [mm[0] * len, mm[1] * len];
}
/** A mesh's drawn box in window points: exactly the box of `drawnPoints`, as an affine map's extremes over its vertices. */
function drawnBox(world: ShoreWorld, mesh: Mesh): Box & { cx: number; cy: number } {
  mesh.updateWorldMatrix(true, false);
  const pos = mesh.geometry.getAttribute('position'), m = new Matrix4();
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const { X, Y } = windowRows(world);
  const inst = mesh as unknown as InstancedMesh, n = pos ? (inst.isInstancedMesh ? inst.count : 1) : 0;
  for (let i = 0; i < n; i++) {
    if (inst.isInstancedMesh) { inst.getMatrixAt(i, m); m.premultiply(mesh.matrixWorld); } else m.copy(mesh.matrixWorld);
    const x = throughMatrix(X, m), y = throughMatrix(Y, m), [x0, x1] = extremeAlong(pos, x), [y0, y1] = extremeAlong(pos, y);
    minX = Math.min(minX, x0 + x[3]); maxX = Math.max(maxX, x1 + x[3]); minY = Math.min(minY, y0 + y[3]); maxY = Math.max(maxY, y1 + y[3]);
  }
  return { minX, maxX, minY, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}
const unionBox = (...bs: Box[]): Box & { cx: number; cy: number } => {
  const minX = Math.min(...bs.map(b => b.minX)), maxX = Math.max(...bs.map(b => b.maxX)), minY = Math.min(...bs.map(b => b.minY)), maxY = Math.max(...bs.map(b => b.maxY));
  return { minX, maxX, minY, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
};
function boxOf(points: { x: number; y: number }[]): Box & { cx: number; cy: number } {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of points) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
  return { minX, maxX, minY, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}
const inside = (b: Box, r: Song3DRect, pad = 0) => b.minX >= r.x + pad - 1e-6 && b.maxX <= r.x + r.width - pad + 1e-6 && b.minY >= r.y + pad - 1e-6 && b.maxY <= r.y + r.height - pad + 1e-6;
const overlaps = (b: Box, r: Song3DRect) => b.maxX > r.x && b.minX < r.x + r.width && b.maxY > r.y && b.minY < r.y + r.height;
const named = (world: ShoreWorld, name: string) => world.scene.getObjectByName(name) as Mesh;
const centreOf = (r: Song3DRect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

/** Raster coverage (1 point a pixel) of meshes over a box of the window: every triangle through the real camera. */
function coverage(world: ShoreWorld, meshes: Mesh[], box: Song3DRect, res = 1): Uint8Array {
  const W = Math.ceil(box.width * res), H = Math.ceil(box.height * res), mask = new Uint8Array(W * H);
  const { X, Y } = windowRows(world);
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false);
    const pos = mesh.geometry.getAttribute('position'), idx = mesh.geometry.getIndex(), n = idx ? idx.count : pos.count;
    const x = throughMatrix(X, mesh.matrixWorld), y = throughMatrix(Y, mesh.matrixWorld);
    const pts = Array.from({ length: pos.count }, (_, k) => { const px = pos.getX(k), py = pos.getY(k), pz = pos.getZ(k); return [(rowDot(x, px, py, pz) - box.x) * res, (rowDot(y, px, py, pz) - box.y) * res]; });
    for (let t = 0; t < n; t += 3) {
      const [a, b, c] = [t, t + 1, t + 2].map(q => pts[idx ? idx.getX(q) : q]);
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (Math.abs(area) < 1e-9) continue;
      for (let py = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); py <= Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], c[1]))); py++) {
        for (let px = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); px <= Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0]))); px++) {
          const X = px + 0.5, Y = py + 0.5;
          const w0 = ((b[0] - X) * (c[1] - Y) - (c[0] - X) * (b[1] - Y)) / area, w1 = ((c[0] - X) * (a[1] - Y) - (a[0] - X) * (c[1] - Y)) / area;
          if (w0 >= -1e-9 && w1 >= -1e-9 && 1 - w0 - w1 >= -1e-9) mask[py * W + px] = 1;
        }
      }
    }
  }
  return mask;
}

/** The colour a face leaves the screen in, as three's Lambert material adds it up: body × pattern × light, plus its own glow. */
function drawnShellLuminance(world: ShoreWorld, slot: number): number {
  const body = named(world, `shell.${SONG3D_SHELLS[slot].id}.body`), mat = body.material as Material & { color: { r: number; g: number; b: number }; emissive: { r: number; g: number; b: number } };
  const g = body.geometry, p = g.getAttribute('position'), c = g.getAttribute('color'), eye = new Vector3(0, SIN_PITCH, COS_PITCH);
  const a = new Vector3(), b = new Vector3(), d = new Vector3(), n = new Vector3();
  let sum = 0, total = 0;
  for (let t = 0; t < p.count; t += 3) {
    a.fromBufferAttribute(p, t); b.fromBufferAttribute(p, t + 1); d.fromBufferAttribute(p, t + 2);
    n.subVectors(b, a).cross(d.clone().sub(a));
    const area = n.length() / 2, facing = n.normalize().dot(eye);
    if (facing <= 0) continue;
    const light = lightOn(world.scene, [n.x, n.y, n.z]);
    const ch = (i: 0 | 1 | 2, base: number, glow: number) => Math.min(1, base * c.getComponent(t, i) * light[i] + glow);
    const col: Rgb = [ch(0, mat.color.r, mat.emissive.r), ch(1, mat.color.g, mat.emissive.g), ch(2, mat.color.b, mat.emissive.b)];
    // What the camera sees of the face: its area turned toward the camera.
    sum += luminance(col) * area * facing; total += area * facing;
  }
  return sum / total;
}

describe('Shell Song 3D: the fixed shore camera', () => {
  it('rebuilds the backdrop when only the arena changes', () => {
    const world = theWorld();
    const layout = layoutOf(IPHONE);
    world.update(frameOf(layout));
    const sky = named(world, 'sky').geometry;
    const arena = { ...layout.arena, width: layout.arena.width + 40 };
    world.update(frameOf({ ...layout, arena }));
    expect(world.camera.right).toBe(arena.x + arena.width);
    expect(world.framing?.arena).toEqual(arena);
    expect(named(world, 'sky').geometry).not.toBe(sky);
  });

  it('is orthographic, 45° down, framed on the arena (so the GL view covers it all, under the bar too), and never moves, zooms or shakes', () => {
    const world = theWorld();
    expect(world.camera).toBeInstanceOf(OrthographicCamera);
    for (const row of SONG3D_WINDOWS) {
      const layout = layoutOf(row);
      world.update(frameOf(layout));
      const dir = new Vector3();
      world.camera.getWorldDirection(dir);
      expect((Math.asin(-dir.y) * 180) / Math.PI, row.name).toBeCloseTo(SONG3D_PITCH_DEG, 6);
      expect(Math.abs(dir.x)).toBeLessThan(1e-9);
      expect(world.camera.zoom).toBe(1);
      // The view's corners are the arena's corners.
      const a = layout.arena, c = world.camera;
      expect([c.left, c.right, -c.top, -c.bottom]).toEqual([a.x, a.x + a.width, a.y, a.y + a.height]);
      // The renderer refreshes the camera's matrices from its position and turn, so the pose is read the same way.
      const pose = () => { const c = world.camera; c.updateMatrixWorld(true); return [...c.position.toArray(), ...c.quaternion.toArray(), c.zoom, ...c.matrixWorld.elements, ...c.projectionMatrix.elements].map(v => v.toFixed(9)).join(); };
      const rest = pose();
      const busy: Partial<Song3DStageFrame>[] = [
        { shells: allLit(6, 0), wave: 0.3 },
        { shells: one(6, 2, { light: 'guide', since: 0.4 }), atmosphere: { timeOfDay: 'night', weather: 'rain' }, clock: 9.1 },
        { reducedMotion: true, atmosphere: { timeOfDay: 'sunset', weather: 'snow' }, wave: 0.1 },
      ];
      for (const extra of busy) { world.update(frameOf(layout, extra)); expect(pose(), row.name).toBe(rest); }
      // The shell count and the screen never move the camera either.
      for (const count of SONG3D_SHELL_COUNTS) for (const screen of SCREENS) { world.update(frameOf(layoutOf(row, count, screen))); expect(pose()).toBe(rest); }
    }
  });

  it('frames a wider shore, in shells, on every one-row window than on any two-row window', () => {
    const widths = SONG3D_WINDOWS.map(row => ({ row, f: shoreFraming(layoutOf(row)) }));
    const one = widths.filter(w => w.row.rows === 1).map(w => w.f.shoreWidth), two = widths.filter(w => w.row.rows === 2).map(w => w.f.shoreWidth);
    expect(one.length).toBe(6);
    expect(Math.min(...one)).toBeGreaterThan(Math.max(...two));
  });
});

describe('Shell Song 3D: shells on their touch areas (SS1.06), on all 17 layout rows', () => {
  it('draws every shell\'s middle within 2 pt of its touch area\'s centre, for 3 to 6 shells on every screen, unlit, guided and lit', () => {
    const world = theWorld();
    let worst = 0;
    const faults: string[] = [];
    for (const row of SONG3D_WINDOWS) for (const count of SONG3D_SHELL_COUNTS) for (const screen of SCREENS) {
      const layout = layoutOf(row, count, screen);
      for (const light of ['unlit', 'guide', 'lit'] as const) for (const reducedMotion of [false, true]) {
        world.update(frameOf(layout, { shells: Array.from({ length: count }, () => ({ light, since: 1 })), reducedMotion }));
        layout.shells.forEach((spot, slot) => {
          const drawn = drawnBox(world, named(world, `shell.${SONG3D_SHELLS[slot].id}.body`));
          const c = centreOf(spot.area);
          // A lit shell lifts 4% of its size (never under Reduce Motion): measured from where it rests.
          const lift = light === 'lit' && !reducedMotion ? SONG3D_LIFT * layout.size * COS_PITCH : 0;
          const off = Math.hypot(drawn.cx - c.x, drawn.cy + lift - c.y);
          worst = Math.max(worst, off);
          if (!(off <= 2)) faults.push(`${row.name} ${count} ${screen} ${light}${reducedMotion ? ' rm' : ''} slot ${slot}: ${off.toFixed(3)} pt`);
        });
      }
    }
    expect(faults).toEqual([]);
    console.log('largest drawn-centre offset (pt):', worst.toFixed(4));
  });

  it('keeps each shell, its outline, its rings, its picture and its shadow inside its own touch area: never on another shell\'s area or the screen edge', () => {
    const world = theWorld();
    let tightest = Infinity;
    const faults: string[] = [];
    for (const row of SONG3D_WINDOWS) for (const count of SONG3D_SHELL_COUNTS) for (const screen of SCREENS) {
      const layout = layoutOf(row, count, screen);
      // Lit (lifted, its ring full grown) and guided (its ring at full strength) are each drawn.
      for (const light of ['lit', 'guide'] as const) {
        world.update(frameOf(layout, { shells: Array.from({ length: count }, () => ({ light, since: 5 })), wave: null }));
        const symbols = drawnPoints(world, named(world, 'symbols')), shadows = drawnPoints(world, named(world, 'shadows'));
        layout.shells.forEach((spot, slot) => {
          const id = SONG3D_SHELLS[slot].id;
          const parts = [`shell.${id}.body`, `shell.${id}.ink`, light === 'lit' ? `shell.${id}.ring` : `shell.${id}.guide`];
          const mine = (pts: { x: number; y: number }[]) => pts.filter(p => p.x >= spot.hit.x && p.x <= spot.hit.x + spot.hit.width && p.y >= spot.hit.y && p.y <= spot.hit.y + spot.hit.height);
          const boxes = parts.map(n => drawnBox(world, named(world, n)));
          // Its ring centres on the shell's drawn middle across the screen, wherever the model's own origin lies.
          if (!(Math.abs(boxes[2].cx - boxes[0].cx) <= 0.5)) faults.push(`${row.name} ${count} ${screen} ${light} ${id}: ring ${(boxes[2].cx - boxes[0].cx).toFixed(2)} pt off the shell's middle`);
          const b = unionBox(...boxes, boxOf([...mine(symbols), ...mine(shadows)]));
          tightest = Math.min(tightest, b.minX - spot.area.x, spot.area.x + spot.area.width - b.maxX, b.minY - spot.area.y, spot.area.y + spot.area.height - b.maxY);
          const at = `${row.name} ${count} ${screen} ${light} ${id}`;
          if (!inside(b, spot.area)) faults.push(`${at}: ${JSON.stringify(b)} outside ${JSON.stringify(spot.area)}`);
          for (const [other, o] of layout.shells.entries()) if (other !== slot && overlaps(b, o.area)) faults.push(`${at}: on shell ${other}'s area`);
          if (!inside(b, layout.arena, 2)) faults.push(`${at}: within 2 pt of the screen edge`);
        });
        // Every picture and every shadow belongs to one shell's area: none falls between them or across another.
        for (const pts of [symbols, shadows]) {
          const homeless = pts.filter(p => !layout.shells.some(s => p.x >= s.area.x && p.x <= s.area.x + s.area.width && p.y >= s.area.y && p.y <= s.area.y + s.area.height));
          if (homeless.length) faults.push(`${row.name} ${count} ${screen}: ${homeless.length} points between areas`);
        }
      }
    }
    expect(faults).toEqual([]);
    console.log('tightest margin inside a touch area (pt):', tightest.toFixed(2));
  });
});

describe('Shell Song 3D: one Guam tide-line beach', () => {
  it('lays each shell\'s own soft shadow under it: the shape of its own footprint, on every row', () => {
    const world = theWorld(), faults: string[] = [];
    const prints = SONG3D_SHELLS.map((_, slot) => { const m = shellModel(slot, 0.02), fp = shadowOf(m.lit); m.lit.dispose(); m.ink.dispose(); return fp; });
    for (const row of SONG3D_WINDOWS) {
      const layout = layoutOf(row), D = layout.size;
      world.update(frameOf(layout));
      const pts = drawnPoints(world, named(world, 'shadows'));
      layout.shells.forEach((spot, slot) => {
        const fp = prints[slot], a = fp.rx * SHADOW.grow * D, b = fp.rz * SHADOW.grow * D, c = Math.cos(fp.angle), sn = Math.sin(fp.angle);
        // The drawn box of its footprint's ellipse, turned as the footprint is and seen at the camera's pitch.
        const want = { w: 2 * Math.hypot(a * c, b * sn), h: 2 * SIN_PITCH * Math.hypot(a * sn, b * c) };
        const got = boxOf(pts.filter(p => p.x >= spot.area.x && p.x <= spot.area.x + spot.area.width && p.y >= spot.area.y && p.y <= spot.area.y + spot.area.height));
        if (!(Math.abs(got.maxX - got.minX - want.w) < 0.02 * D && Math.abs(got.maxY - got.minY - want.h) < 0.02 * D)) faults.push(`${row.name} ${SONG3D_SHELLS[slot].shell}: shadow ${(got.maxX - got.minX).toFixed(1)}×${(got.maxY - got.minY).toFixed(1)}, its footprint ${want.w.toFixed(1)}×${want.h.toFixed(1)}`);
      });
    }
    expect(faults).toEqual([]);
  });


  it('fills the whole arena opaquely with its own sky, sea and sand, so the shared play scene never shows through', () => {
    const world = theWorld();
    for (const row of SONG3D_WINDOWS) {
      const layout = layoutOf(row);
      world.update(frameOf(layout));
      const mask = coverage(world, ['sky', 'sea', 'sand'].map(n => named(world, n)), layout.arena, 1);
      const holes = mask.reduce((n, v) => n + (v ? 0 : 1), 0);
      expect(holes, row.name).toBe(0);
      for (const n of ['sky', 'sea', 'sand']) {
        const mat = named(world, n).material as Material;
        expect(mat.transparent, n).toBe(false);
      }
      expect(world.scene.background).not.toBeNull();
    }
  });

  it('draws the reef flat\'s darker patches face up, where the camera sees them, on the flat alone, on all 17 rows', () => {
    // The sea's material culls back faces, so a face wound away from the camera is never drawn: every sea face,
    // the patches' included, must turn toward the camera, and the patches must be there to see.
    const world = theWorld();
    const patch = hexRgb(resolveShoreLook().sky.reefPatch);
    for (const row of SONG3D_WINDOWS) {
      const layout = layoutOf(row);
      world.update(frameOf(layout));
      const sea = named(world, 'sea');
      expect((sea.material as Material).side, 'sea material culls back faces').toBe(FrontSide);
      const toCamera = world.camera.position.clone().normalize();
      const pos = sea.geometry.getAttribute('position'), col = sea.geometry.getAttribute('color');
      const f = shoreFraming(layout), a = new Vector3(), b = new Vector3(), c = new Vector3();
      sea.updateWorldMatrix(true, false);
      const Y = throughMatrix(windowRows(world).Y, sea.matrixWorld);
      let patches = 0, away = 0, astray = 0, lifted = 0;
      for (let t = 0; t < pos.count; t += 3) {
        a.fromBufferAttribute(pos, t); b.fromBufferAttribute(pos, t + 1); c.fromBufferAttribute(pos, t + 2);
        const facing = b.clone().sub(a).cross(c.clone().sub(a)).dot(toCamera);
        if (facing <= 0) away++;
        const isPatch = [0, 1, 2].every(k => Math.abs(col.getX(t + k) - patch[0]) + Math.abs(col.getY(t + k) - patch[1]) + Math.abs(col.getZ(t + k) - patch[2]) < 1e-4);
        if (!isPatch) continue;
        patches++;
        // Lifted clear of the sea plane (several depth steps), so the depth test never stripes them into it.
        if (!(Math.min(a.y, b.y, c.y) >= SEA_Y + 1)) lifted++;
        for (const v of [a, b, c]) { const y = rowDot(Y, v.x, v.y, v.z); if (!(y > f.reefEdge + 1 && y < f.shore)) astray++; }
      }
      expect(astray, `${row.name}: patch corners off the reef flat`).toBe(0);
      expect(lifted, `${row.name}: patches lying in the sea plane`).toBe(0);
      expect(away, `${row.name}: sea faces turned away from the camera`).toBe(0);
      expect(patches, row.name).toBeGreaterThanOrEqual(6 * 14);
    }
  });

  it('keeps the horizon, headland, palms and surf whole inside the arena, below the bar, and off every touch area, on all 17 rows', () => {
    const world = theWorld(), faults: string[] = [];
    // The palms' drawn halves, measured once for each palm geometry and camera pose (they change with the window only).
    const halves = new Map<string, Box[]>();
    for (const row of SONG3D_WINDOWS) for (const count of SONG3D_SHELL_COUNTS) for (const screen of SCREENS) {
      const layout = layoutOf(row, count, screen), at = `${row.name} ${count} ${screen}`;
      world.update(frameOf(layout));
      const f = world.framing!, a = layout.arena;
      const below = { x: a.x, y: f.barBottom, width: a.width, height: a.y + a.height - f.barBottom };
      if (!(f.horizon > f.barBottom)) faults.push(`${at}: horizon under the bar`);
      for (const name of ['palms.lit', 'palms.ink', 'headland.lit', 'headland.ink']) {
        const b = drawnBox(world, named(world, name));
        if (!inside(b, below, 1)) faults.push(`${at} ${name}: ${JSON.stringify(b)} not inside ${JSON.stringify(below)}`);
        for (const [k, s] of layout.shells.entries()) if (overlaps(b, s.hit)) faults.push(`${at} ${name}: on shell ${k}'s touch area`);
      }
      // The headland stands on the horizon: its foot is at the waterline, never floating in the sky.
      const head = drawnBox(world, named(world, 'headland.lit'));
      if (!(head.maxY > f.horizon && head.maxY < f.horizon + 8)) faults.push(`${at}: headland foot ${head.maxY.toFixed(1)} vs horizon ${f.horizon}`);
      // Each palm stands on the sand behind the shells, not in the sea or the sky.
      const palm = named(world, 'palms.lit'), key = `${palm.geometry.uuid}|${world.camera.matrixWorld.elements.join()}|${world.camera.projectionMatrix.elements.join()}`;
      let sides = halves.get(key);
      if (!sides) {
        const pts = drawnPoints(world, palm);
        sides = [-1, 1].map(side => boxOf(pts.filter(p => (side < 0 ? p.x < a.x + a.width / 2 : p.x >= a.x + a.width / 2))));
        halves.set(key, sides);
      }
      sides.forEach((b, i) => { if (!(b.maxY > f.shore && b.maxY <= f.sceneBottom)) faults.push(`${at}: palm ${i} foot ${b.maxY.toFixed(1)} not between shore ${f.shore} and ${f.sceneBottom}`); });
      // The surf (the foam at the water's edge and the reef's breaking line) lies below the bar, above the shells.
      const foam = drawnBox(world, named(world, 'foam'));
      if (!(foam.minY > f.barBottom && foam.maxY < Math.min(...layout.shells.map(s => s.hit.y)))) faults.push(`${at}: surf ${foam.minY.toFixed(1)}..${foam.maxY.toFixed(1)}`);
      if (!(f.horizon < f.reefEdge && f.reefEdge < f.shore)) faults.push(`${at}: horizon, reef and shore out of order`);
    }
    expect(faults).toEqual([]);
  });

  it('outlines each palm\'s trunk and fronds in ink but leaves the sand mound at its foot bare, on all 17 rows', () => {
    const world = theWorld(), faults: string[] = [];
    for (const row of SONG3D_WINDOWS) {
      const layout = layoutOf(row), a = layout.arena, mid = a.x + a.width / 2;
      world.update(frameOf(layout));
      const lit = drawnPoints(world, named(world, 'palms.lit')), ink = drawnPoints(world, named(world, 'palms.ink'));
      for (const side of [-1, 1]) {
        const mine = (pts: { x: number; y: number }[]) => pts.filter(p => (side < 0 ? p.x < mid : p.x >= mid));
        // Across the mound's lowest 3 pt, the ink is only the trunk's: far narrower than the mound, never round it.
        const foot = boxOf(mine(lit)).maxY, band = (pts: { x: number; y: number }[]) => boxOf(mine(pts).filter(p => p.y >= foot - 3));
        const mound = band(lit), outline = band(ink), wide = (b: Box) => (b.maxX > b.minX ? b.maxX - b.minX : 0);
        if (!(wide(outline) < 0.6 * wide(mound))) faults.push(`${row.name} palm ${side}: ink ${wide(outline).toFixed(1)} pt wide across a ${wide(mound).toFixed(1)} pt mound`);
      }
    }
    expect(faults).toEqual([]);
  });

  it('is the same beach under every Home sky and weather: only colours, lights and the falling weather change', () => {
    const world = theWorld();
    const layout = layoutOf(IPHONE);
    const shape = () => ['sky', 'sea', 'sand', 'foam', 'palms.lit', 'headland.lit', 'symbols'].map(n => Float32Array.from(named(world, n).geometry.getAttribute('position').array as Float32Array));
    const same = (a: Float32Array[], b: Float32Array[]) => a.length === b.length && a.every((p, i) => p.length === b[i].length && p.every((v, k) => Math.abs(v - b[i][k]) < 5e-4));
    world.update(frameOf(layout));
    const first = shape(), skies = new Set<string>();
    for (const timeOfDay of timesOfDay) for (const weather of weatherKinds) {
      world.update(frameOf(layout, { atmosphere: { timeOfDay, weather } }));
      expect(same(shape(), first), `${timeOfDay} ${weather}`).toBe(true);
      skies.add(world.currentLook.skyTop);
      const w = world.scene.getObjectByName('weather') as InstancedMesh;
      expect(w.visible, weather).toBe(weather !== 'clear');
    }
    expect(skies.size).toBeGreaterThanOrEqual(timesOfDay.length);
    // The frame has no world, level or palette of its own to pass: the sky and weather are the only inputs.
    const src = readFileSync('src/arcade/games/shell-song/scene/shore.ts', 'utf8');
    expect(src).not.toMatch(/levels3d|WorldId|ArcadeLevel/);
  });

  it('lets the weather fall over the sea only, behind the palms, and holds it still under Reduce Motion', () => {
    const world = theWorld(), faults: string[] = [];
    for (const row of SONG3D_WINDOWS) for (const weather of ['rain', 'snow', 'leaves', 'fireflies'] as const) {
      const layout = layoutOf(row);
      const drawn = (clock: number, reducedMotion: boolean) => {
        world.update(frameOf(layout, { atmosphere: { timeOfDay: 'day', weather }, clock, reducedMotion }));
        return drawnPoints(world, world.scene.getObjectByName('weather') as Mesh);
      };
      const pts = drawn(3, false);
      expect(world.weatherDrawn).toBeGreaterThan(10);
      expect(Math.max(...pts.map(p => p.y)), `${row.name} ${weather}`).toBeLessThan(world.framing!.shore);
      expect(Math.min(...pts.map(p => p.y))).toBeLessThan(world.framing!.horizon);
      expect(drawn(0, true)).toEqual(drawn(7, true));
      expect(drawn(1, false)).not.toEqual(drawn(2, false));
      // The particles are drawn wholly behind the palms: every particle is farther from the camera than the
      // farthest point of any palm, so no drop, flake or leaf ever crosses a trunk or a frond.
      const dir = new Vector3(), v = new Vector3(), m = new Matrix4();
      world.camera.getWorldDirection(dir);
      const depthOf = (mesh: Mesh, instance?: number) => {
        mesh.updateWorldMatrix(true, false);
        if (instance === undefined) m.copy(mesh.matrixWorld); else { (mesh as unknown as InstancedMesh).getMatrixAt(instance, m); m.premultiply(mesh.matrixWorld); }
        const pos = mesh.geometry.getAttribute('position');
        let near = Infinity, far = -Infinity;
        for (let k = 0; k < pos.count; k++) { const d = v.fromBufferAttribute(pos, k).applyMatrix4(m).sub(world.camera.position).dot(dir); near = Math.min(near, d); far = Math.max(far, d); }
        return { near, far };
      };
      const w = world.scene.getObjectByName('weather') as InstancedMesh;
      let nearestDrop = Infinity;
      for (let i = 0; i < w.count; i++) nearestDrop = Math.min(nearestDrop, depthOf(w, i).near);
      const farthestPalm = Math.max(depthOf(named(world, 'palms.lit')).far, depthOf(named(world, 'palms.ink')).far);
      if (!(nearestDrop > farthestPalm)) faults.push(`${row.name} ${weather}: weather at ${nearestDrop.toFixed(2)} in front of a palm at ${farthestPalm.toFixed(2)}`);
    }
    expect(faults).toEqual([]);
  });
});

describe('Shell Song 3D: six distinct island shells', () => {
  it('grows the helmet conch\'s spire into its body whorl with no ledge: read from the built model, no ring stands out past the next', () => {
    // The built conch (shellModel), its body read back ring by ring: its body is the first part of the merged model,
    // made by surface(around, rings, …), which lays down `around` triangles round the spire's tip, then two a grid
    // cell, ring by ring, the first corner of each cell's first triangle being that ring's point in that column.
    const { around, rings } = CONCH, m = shellModel(3, 0.02), p = m.lit.getAttribute('position');
    const point = (r: number, a: number) => new Vector3().fromBufferAttribute(p, (around + ((r - 1) * around + a) * 2) * 3);
    const radii: number[][] = [];
    for (let r = 1; r <= rings - 2; r++) {
      const ring = Array.from({ length: around }, (_, a) => point(r, a)), mid = ring.reduce((c, q) => c.add(q), new Vector3()).divideScalar(around);
      radii.push(ring.map(q => q.distanceTo(mid)));
    }
    m.lit.dispose(); m.ink.dispose();
    const mean = radii.map(ring => ring.reduce((x, y) => x + y, 0) / around), widest = mean.indexOf(Math.max(...mean)), R = mean[widest];
    // The body whorl is the widest part: no spire tier stands out wider than the body it grows into.
    expect(widest, 'the widest ring lies in the body whorl').toBeGreaterThan(rings * 0.4);
    expect(widest, 'the widest ring lies in the body whorl').toBeLessThan(rings * 0.8);
    // From the spire's tip to the widest ring, no ring stands out past the next one toward the body by more than 12% of
    // the widest radius (the spire's tiers step up toward the body, never down onto it, so no ledge hangs a prong
    // or folds where the outline shows through); past the widest ring, none stands out past the next toward the canal.
    // The lip rolling into the opening is the largest drop the shell is built with, about 10%.
    const faults: string[] = [];
    for (let i = 0; i + 1 < radii.length; i++) for (let a = 0; a < around; a++) {
      const out = i < widest ? radii[i][a] - radii[i + 1][a] : radii[i + 1][a] - radii[i][a];
      if (out > 0.12 * R) faults.push(`ring ${i + 1} column ${a}: ${(out / R).toFixed(3)} of the widest radius`);
    }
    expect(faults).toEqual([]);
  });

  it('draws no outline across the helmet conch\'s front at the smallest phones\' ink width: no ink face in front of its lit surface', () => {
    // The ink hull is drawn from its back faces. Wherever one of those comes nearer the camera than the lit surface
    // over the same spot, a dark line shows through the shell's face. Rasterised at 2 pixels a point on the
    // smallest phones (portrait and sideways), and judged away from the outline itself (more than 1 pt inside the
    // lit silhouette), where the two meet at a grazing angle.
    const sizes = [...new Set(SONG3D_WINDOWS.filter(r => Math.min(r.width, r.height) === 320).flatMap(r => SONG3D_SHELL_COUNTS.map(n => layoutOf(r, n).size)))];
    expect(sizes.length).toBeGreaterThan(0);
    const depthOf = (x: number, y: number, z: number) => -(y * SIN_PITCH + z * COS_PITCH);
    for (const D of sizes) {
      const m = shellModel(3, SHORE_INK_PT / D), S = 2 * D, W = Math.ceil(S * 1.2), half = W / 2;
      const raster = (g: BufferGeometry, back: boolean) => {
        const buf = new Float32Array(W * W).fill(Infinity), p = g.getAttribute('position');
        for (let t = 0; t < p.count; t += 3) {
          const P = [0, 1, 2].map(k => new Vector3().fromBufferAttribute(p, t + k));
          const n = P[1].clone().sub(P[0]).cross(P[2].clone().sub(P[0])), facing = n.y * SIN_PITCH + n.z * COS_PITCH;
          if (back ? facing >= 0 : facing <= 0) continue;
          const [a, b, c] = P.map(q => [half + q.x * S, half + (q.z * SIN_PITCH - q.y * COS_PITCH) * S, depthOf(q.x, q.y, q.z)]);
          const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
          if (Math.abs(area) < 1e-12) continue;
          for (let py = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); py <= Math.min(W - 1, Math.ceil(Math.max(a[1], b[1], c[1]))); py++)
            for (let px = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); px <= Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0]))); px++) {
              const X = px + 0.5, Y = py + 0.5, w0 = ((b[0] - X) * (c[1] - Y) - (c[0] - X) * (b[1] - Y)) / area, w1 = ((c[0] - X) * (a[1] - Y) - (a[0] - X) * (c[1] - Y)) / area, w2 = 1 - w0 - w1;
              if (w0 < 0 || w1 < 0 || w2 < 0) continue;
              const k = py * W + px, d = w0 * a[2] + w1 * b[2] + w2 * c[2];
              if (d < buf[k]) buf[k] = d;
            }
        }
        return buf;
      };
      const lit = raster(m.lit, false), ink = raster(m.ink, true);
      m.lit.dispose(); m.ink.dispose();
      const inner = (k: number) => { const x = k % W, y = (k - x) / W; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (!(lit[(y + dy) * W + x + dx] < Infinity)) return false; return true; };
      let shows = 0, face = 0;
      for (let k = 0; k < W * W; k++) if (lit[k] < Infinity && inner(k)) { face++; if (ink[k] < lit[k] - 1e-4) shows++; }
      expect(face, `D ${D}`).toBeGreaterThan(1000);
      expect(shows, `D ${D}: ink shows through on ${shows} of ${face} pixels`).toBe(0);
    }
  });

  it('rests every shell on the sand, the helmet conch with its lowest point on it like the others', () => {
    const low = SONG3D_SHELLS.map((_, slot) => {
      const m = shellModel(slot, 0.02);
      m.lit.computeBoundingBox();
      const y = m.lit.boundingBox!.min.y;
      m.lit.dispose(); m.ink.dispose();
      return y;
    });
    // None hovers above the sand; none sinks into it past a twentieth of a shell; the conch sits right on it.
    for (const y of low) { expect(y).toBeLessThanOrEqual(0.002); expect(y).toBeGreaterThan(-0.05); }
    expect(Math.abs(low[3])).toBeLessThan(0.002);
  });

  it('casts the helmet conch\'s contact shadow from where it rests, not from its whole plan, on all 17 rows', () => {
    // Measured from the drawn scene alone: the conch's lowest tenth (where it touches the sand) and its whole plan,
    // each laid flat on the sand at the shadow's height and seen through the camera, against the drawn shadow.
    const world = theWorld(), faults: string[] = [], id = SONG3D_SHELLS[3].id;
    for (const row of SONG3D_WINDOWS) {
      const layout = layoutOf(row), spot = layout.shells[3];
      world.update(frameOf(layout));
      const body = named(world, `shell.${id}.body`), shadows = named(world, 'shadows');
      body.updateWorldMatrix(true, false); shadows.updateWorldMatrix(true, false);
      const pos = body.geometry.getAttribute('position'), pts = Array.from({ length: pos.count }, (_, k) => new Vector3().fromBufferAttribute(pos, k).applyMatrix4(body.matrixWorld));
      const sandY = new Vector3().fromBufferAttribute(shadows.geometry.getAttribute('position'), 0).applyMatrix4(shadows.matrixWorld).y;
      const { X, Y } = windowRows(world), flat = (q: Vector3) => ({ x: rowDot(X, q.x, sandY, q.z), y: rowDot(Y, q.x, sandY, q.z) });
      const y0 = Math.min(...pts.map(q => q.y)), y1 = Math.max(...pts.map(q => q.y));
      const plan = boxOf(pts.map(flat)), rest = boxOf(pts.filter(q => q.y <= y0 + 0.1 * (y1 - y0)).map(flat));
      const drawn = boxOf(drawnPoints(world, shadows).filter(p => p.x >= spot.area.x && p.x <= spot.area.x + spot.area.width && p.y >= spot.area.y && p.y <= spot.area.y + spot.area.height));
      const w = (drawn.maxX - drawn.minX) / (plan.maxX - plan.minX), h = (drawn.maxY - drawn.minY) / (plan.maxY - plan.minY);
      // Its drawn box covers well under half of the drawn box of the conch's whole plan.
      if (!(w * h < 0.45)) faults.push(`${row.name}: shadow ${w.toFixed(2)} × ${h.toFixed(2)} of its whole plan`);
      if (!(rest.cx > drawn.minX && rest.cx < drawn.maxX && rest.cy > drawn.minY && rest.cy < drawn.maxY)) faults.push(`${row.name}: shadow not under where it rests`);
    }
    expect(faults).toEqual([]);
  });

  it('builds the six shells in SS1.02\'s slot order, each with its own silhouette', () => {
    expect(SONG3D_SHELLS.map(s => [s.slot, s.shell, s.symbol])).toEqual([
      [0, 'striped turban', 'diamond'], [1, 'auger spire', 'square'], [2, 'sundial shell', 'star'],
      [3, 'helmet conch', 'crescent'], [4, 'top shell', 'triangle'], [5, 'spotted cowrie', 'circle'],
    ]);
    const models = SONG3D_SHELLS.map((_, slot) => shellModel(slot, 0.02));
    const size = models.map(m => {
      m.lit.computeBoundingBox();
      const b = m.lit.boundingBox!;
      const span = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z];
      return { long: Math.max(span[0], span[2]), short: Math.min(span[0], span[2]), height: span[1], drawn: drawnBoxOf([m.lit]) };
    });
    const [turban, auger, sundial, helmet, top, cowrie] = size;
    // Auger: a long thin spike. Sundial: a flat disc. Top shell: a tall cone. Helmet: the widest, heaviest
    // footprint. Cowrie: a smooth low dome. Turban: a round whorl.
    expect(auger.long / auger.height).toBeGreaterThan(3.5);
    expect(sundial.height / sundial.long).toBeLessThan(0.3);
    expect(sundial.short / sundial.long).toBeGreaterThan(0.9);
    expect(top.height / top.long).toBeGreaterThan(0.95);
    // The helmet is the heaviest: the most shell, by volume, of the six.
    const volumes = models.map(m => { const p = m.lit.getAttribute('position'); let v = 0; for (let t = 0; t < p.count; t += 3) v += new Vector3().fromBufferAttribute(p, t).dot(new Vector3().fromBufferAttribute(p, t + 1).cross(new Vector3().fromBufferAttribute(p, t + 2))) / 6; return v; });
    expect(volumes.indexOf(Math.max(...volumes))).toBe(3);
    expect(helmet.long).toBeGreaterThan(0.55);
    // The helmet reads as a shell, not a cap: it turns its opening to the viewer, a dark aperture (pattern 0.4 or
    // darker) inside a pale lip (pattern 1), each a real share of what the camera sees of it, and its spire comes
    // to a point at one end of its long side.
    const seen = (g: BufferGeometry) => {
      const p = g.getAttribute('position'), c = g.getAttribute('color'), eye = new Vector3(0, SIN_PITCH, COS_PITCH), a = new Vector3(), b = new Vector3(), d = new Vector3();
      let all = 0, dark = 0, pale = 0;
      for (let t = 0; t < p.count; t += 3) {
        a.fromBufferAttribute(p, t); b.fromBufferAttribute(p, t + 1); d.fromBufferAttribute(p, t + 2);
        const facing = b.sub(a).cross(d.sub(a)).dot(eye) / 2;
        if (facing <= 0) continue;
        all += facing;
        if (c.getX(t) <= 0.4) dark += facing; else if (c.getX(t) >= 0.999) pale += facing;
      }
      return { dark: dark / all, pale: pale / all };
    };
    const opening = seen(models[3].lit);
    expect(opening.dark, 'helmet aperture').toBeGreaterThan(0.04);
    expect(opening.pale, 'helmet lip').toBeGreaterThan(0.04);
    for (const slot of [0, 5]) expect(seen(models[slot].lit).dark, `${SONG3D_SHELLS[slot].shell} has no aperture`).toBe(0);
    const hp = models[3].lit.getAttribute('position'), pts = Array.from({ length: hp.count }, (_, k) => [hp.getX(k), hp.getZ(k) * SIN_PITCH - hp.getY(k) * COS_PITCH]);
    const xs = pts.map(q => q[0]), x0 = Math.min(...xs), x1 = Math.max(...xs), ys = pts.map(q => q[1]), tall = Math.max(...ys) - Math.min(...ys);
    const tip = (from: number, to: number) => { const near = pts.filter(q => q[0] >= from && q[0] <= to).map(q => q[1]); return (Math.max(...near) - Math.min(...near)) / tall; };
    expect(Math.min(tip(x0, x0 + 0.06 * (x1 - x0)), tip(x1 - 0.06 * (x1 - x0), x1)), 'helmet spire tip').toBeLessThan(0.2);
    console.log('helmet aperture and lip, share of its seen area:', opening.dark.toFixed(3), opening.pale.toFixed(3));
    expect(cowrie.long / cowrie.short).toBeGreaterThan(1.25);
    expect(cowrie.height / cowrie.long).toBeLessThan(0.45);
    expect(turban.short / turban.long).toBeGreaterThan(0.85);
    expect(turban.height / turban.long).toBeGreaterThan(0.6);
    for (const s of size) { expect(s.drawn.width).toBeLessThanOrEqual(0.6401); expect(s.drawn.height).toBeLessThanOrEqual(0.5201); }
    // Their silhouettes differ: no two drawn outlines overlap by more than 75% (intersection over union).
    const masks = models.map(m => {
      const g = m.lit, p = g.getAttribute('position'), R = 80, mask = new Uint8Array(R * R), s = 100;
      for (let t = 0; t < p.count; t += 3) {
        const pts = [0, 1, 2].map(k => { const x = p.getX(t + k), y = p.getZ(t + k) * SIN_PITCH - p.getY(t + k) * COS_PITCH; return [x * s + R / 2, y * s + R / 2]; });
        const [a, b, c] = pts, area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
        if (Math.abs(area) < 1e-9) continue;
        // Only the pixels in the triangle's own box can be inside it.
        const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(R - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
        const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(R - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
        for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
          const X = px + 0.5, Y = py + 0.5, w0 = ((b[0] - X) * (c[1] - Y) - (c[0] - X) * (b[1] - Y)) / area, w1 = ((c[0] - X) * (a[1] - Y) - (a[0] - X) * (c[1] - Y)) / area;
          if (w0 >= 0 && w1 >= 0 && 1 - w0 - w1 >= 0) mask[py * R + px] = 1;
        }
      }
      return mask;
    });
    for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) {
      let both = 0, any = 0;
      for (let k = 0; k < masks[i].length; k++) { both += masks[i][k] & masks[j][k]; any += masks[i][k] | masks[j][k]; }
      expect(both / any, `${SONG3D_SHELLS[i].shell} / ${SONG3D_SHELLS[j].shell}`).toBeLessThan(0.75);
    }
    for (const m of models) { m.lit.dispose(); m.ink.dispose(); }
  });

  it('rings every shell with an outline that faces outward, and draws its picture in the sand in front of it', () => {
    // Every face of every model turns outward (a closed shape with positive volume), so its ink hull surrounds it.
    for (let slot = 0; slot < 6; slot++) {
      const { lit, ink } = shellModel(slot, 0.02);
      const vol = (g: BufferGeometry) => { const p = g.getAttribute('position'); let v = 0; for (let t = 0; t < p.count; t += 3) { const a = new Vector3().fromBufferAttribute(p, t), b = new Vector3().fromBufferAttribute(p, t + 1), c = new Vector3().fromBufferAttribute(p, t + 2); v += a.dot(b.cross(c)) / 6; } return v; };
      expect(vol(lit), SONG3D_SHELLS[slot].shell).toBeGreaterThan(0);
      expect(vol(ink)).toBeGreaterThan(vol(lit));
      lit.dispose(); ink.dispose();
    }
    // The pictures: a diamond, a square, a star, a crescent, a triangle and a circle.
    const corners = (s: ReturnType<typeof symbolShape>) => s.getPoints().length - 1;
    expect(['diamond', 'square', 'star', 'crescent', 'triangle', 'circle'].map(n => corners(symbolShape(n as never)))).toEqual([4, 4, 10, 50, 3, 32]);
    // Each picture sits in the sand below its shell, clear of the shell's drawn outline, on every row, count and
    // screen: where the touch area is short (T near D) the picture shrinks to the sand left, never into the shell.
    // All the pictures on a beach share one size: each drawn picture's height over its own shape's height at size 1.
    const unitHeight = SONG3D_SHELLS.map(s => { const g = symbolGeometry(s.symbol, 1, 0, '#000000', SYMBOL_RIDGE); g.computeBoundingBox(); const h = (g.boundingBox!.max.z - g.boundingBox!.min.z) * SIN_PITCH; g.dispose(); return h; });
    const world = theWorld(), faults: string[] = [];
    let smallest = Infinity, smallestSize = Infinity;
    for (const row of SONG3D_WINDOWS) for (const count of SONG3D_SHELL_COUNTS) for (const screen of SCREENS) {
      const layout = layoutOf(row, count, screen), at = `${row.name} ${count} ${screen}`;
      world.update(frameOf(layout));
      const pts = drawnPoints(world, named(world, 'symbols'));
      const sizes = layout.shells.map((spot, slot) => {
        const id = SONG3D_SHELLS[slot].id;
        const shell = unionBox(drawnBox(world, named(world, `shell.${id}.body`)), drawnBox(world, named(world, `shell.${id}.ink`)));
        const mine = boxOf(pts.filter(p => p.x >= spot.area.x && p.x <= spot.area.x + spot.area.width && p.y >= spot.area.y && p.y <= spot.area.y + spot.area.height));
        if (!(Math.abs(mine.cx - centreOf(spot.area).x) < 0.1 * layout.size)) faults.push(`${at} ${id}: picture off centre`);
        if (!(mine.minY - shell.maxY >= 1)) faults.push(`${at} ${id}: picture ${(mine.minY - shell.maxY).toFixed(2)} pt from the shell`);
        smallest = Math.min(smallest, mine.maxY - mine.minY);
        return (mine.maxY - mine.minY) / unitHeight[slot];
      });
      if (!(Math.max(...sizes) - Math.min(...sizes) < 0.01)) faults.push(`${at}: pictures of ${sizes.map(v => v.toFixed(2)).join(', ')} pt`);
      smallestSize = Math.min(smallestSize, ...sizes);
    }
    expect(faults).toEqual([]);
    // Still a readable picture at its smallest: no smaller than any picture before they shared one size.
    expect(smallest).toBeGreaterThanOrEqual(15.8);
    console.log('smallest drawn sand picture (pt):', smallest.toFixed(1), '; smallest picture size (pt):', smallestSize.toFixed(1));
  });
});

describe('Shell Song 3D: lit, guide and unlit (rulings H7 and I3)', () => {
  it('keeps each letter in its touch area below the full shell glow', () => {
    const world = theWorld();
    const letters = song3DLevel('learn-3').word!;
    for (const row of SONG3D_WINDOWS) {
      const layout = layoutOf(row, 3, 'word');
      world.update(frameOf(layout, { letters, shells: allLit(3) }));
      const marks = drawnPoints(world, named(world, 'symbols'));
      for (const [slot, { area }] of layout.shells.entries()) {
        const ring = drawnBox(world, named(world, `shell.${SONG3D_SHELLS[slot].id}.ring`));
        const points = marks.filter(p => p.x >= area.x && p.x <= area.x + area.width);
        expect(points.length, row.name).toBeGreaterThan(0);
        const letter = boxOf(points);
        expect(inside(letter, area), row.name).toBe(true);
        expect(letter.minY - ring.maxY, row.name).toBeGreaterThan(0.5);
      }
    }
  });

  it('draws each shell in SS1.02\'s exact lit, guide and unlit hex, and keeps the drawn lit-to-unlit luminance at least 3:1 under every Home sky and weather', () => {
    const world = theWorld();
    const layout = layoutOf(IPHONE);
    let lowest = { ratio: Infinity, at: '' };
    for (const timeOfDay of timesOfDay) for (const weather of weatherKinds) {
      const atmosphere: Atmosphere = { timeOfDay, weather };
      const drawn: Record<string, number[]> = {};
      for (const light of ['lit', 'guide', 'unlit'] as const) {
        world.update(frameOf(layout, { atmosphere, shells: Array.from({ length: 6 }, () => ({ light, since: 1 })) }));
        drawn[light] = SONG3D_SHELLS.map((s, slot) => {
          const mat = named(world, `shell.${s.id}.body`).material as Material & { color: { getHexString(): string } };
          expect(`#${mat.color.getHexString().toUpperCase()}`).toBe(s[light]);
          return drawnShellLuminance(world, slot);
        });
      }
      SONG3D_SHELLS.forEach((s, slot) => {
        const ratio = drawn.lit[slot] / drawn.unlit[slot];
        if (ratio < lowest.ratio) lowest = { ratio, at: `${s.id} ${timeOfDay} ${weather}` };
        expect(ratio, `${s.id} at ${timeOfDay} ${weather}`).toBeGreaterThanOrEqual(3);
        // The guide sits between them.
        expect(drawn.guide[slot]).toBeGreaterThan(drawn.unlit[slot]);
        expect(drawn.guide[slot]).toBeLessThan(drawn.lit[slot]);
      });
    }
    console.log('lowest drawn lit-to-unlit luminance:', lowest.ratio.toFixed(2), lowest.at);
  });

  it('recomputes every guide colour (lit × 0.57 in linear light) and keeps it at least ΔE 10 from its own unlit and lit colour under all four kinds of sight', () => {
    const world = theWorld();
    world.update(frameOf(layoutOf(IPHONE)));
    const hexOfMaterial = (slot: number, light: 'lit' | 'guide' | 'unlit') => {
      world.update(frameOf(layoutOf(IPHONE), { shells: one(6, slot, { light, since: 0 }) }));
      return `#${(named(world, `shell.${SONG3D_SHELLS[slot].id}.body`).material as Material & { color: { getHexString(): string } }).color.getHexString().toUpperCase()}`;
    };
    let lowest = { distance: Infinity, at: '' };
    SONG3D_SHELLS.forEach((s, slot) => {
      const lit = hexOfMaterial(slot, 'lit'), guide = hexOfMaterial(slot, 'guide'), unlit = hexOfMaterial(slot, 'unlit');
      // The levels themselves, from the lit colour: within one step of the shipped hex in each channel.
      const scaled = (k: number) => hexOf(rgb(lit).map(v => v * k) as unknown as Rgb).toUpperCase();
      const near = (a: string, b: string) => [1, 3, 5].every(i => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) <= 1);
      expect(near(scaled(0.57), guide), `${s.id} guide ${scaled(0.57)} vs ${guide}`).toBe(true);
      expect(near(scaled(0.25), unlit), `${s.id} unlit ${scaled(0.25)} vs ${unlit}`).toBe(true);
      for (const sight of SIGHT_NAMES) for (const [other, name] of [[unlit, 'unlit'], [lit, 'lit']] as const) {
        const distance = apart(rgb(guide), rgb(other), sight);
        if (distance < lowest.distance) lowest = { distance, at: `${s.id} guide/${name} ${sight}` };
        expect(distance, `${s.id} guide to ${name}, ${sight}`).toBeGreaterThanOrEqual(10);
      }
    });
    console.log('smallest guide ΔE:', lowest.distance.toFixed(2), lowest.at);
    // The spec's smallest figure: coral under protanopia, 10.2.
    expect(lowest.at).toMatch(/^coral .* protanopia$/);
    expect(lowest.distance).toBeCloseTo(10.2, 0);
  });

  it('draws the guide\'s sand ring on the guided shell alone, breathing every 1.2 s between 60% and 100%, and still at 100% under Reduce Motion', () => {
    const world = theWorld(), faults: string[] = [];
    for (const row of SONG3D_WINDOWS) for (const count of SONG3D_SHELL_COUNTS) {
      const layout = layoutOf(row, count);
      for (let slot = 0; slot < count; slot++) {
        const id = SONG3D_SHELLS[slot].id, ring = named(world, `shell.${id}.guide`), at = `${row.name} ${count} slot ${slot}`;
        // Where the ring is drawn: measured once for this shell, as nothing about its place changes over time.
        world.update(frameOf(layout, { shells: one(count, slot, { light: 'guide', since: 0 }) }));
        const b = drawnBox(world, ring), shell = drawnBox(world, named(world, `shell.${id}.body`));
        // The ring is on the guided shell: around its drawn middle, inside its own touch area.
        expect(b.minX < shell.cx && b.maxX > shell.cx && b.minY < shell.cy && b.maxY > shell.cy, at).toBe(true);
        expect(inside(b, layout.shells[slot].area), at).toBe(true);
        expect(b.maxX - b.minX, at).toBeCloseTo(2 * RING.outer * layout.size, 3);
        const placed = ring.matrixWorld.elements.join();
        // What changes over time: the ring's strength. It stays on this shell alone and never moves.
        const strengths: Record<string, number[]> = { moving: [], still: [] };
        for (const [key, reducedMotion] of [['moving', false], ['still', true]] as const) for (let since = 0; since <= 2.4; since += 0.1) {
          world.update(frameOf(layout, { shells: one(count, slot, { light: 'guide', since }), reducedMotion }));
          SONG3D_SHELLS.slice(0, count).forEach((s, i) => { if (named(world, `shell.${s.id}.guide`).visible !== (i === slot)) faults.push(`${at}: ring ${i} shown ${!(i === slot)}`); });
          ring.updateWorldMatrix(true, false);
          if (ring.matrixWorld.elements.join() !== placed) faults.push(`${at}: ring moved at ${since.toFixed(1)} s`);
          strengths[key].push((ring.material as Material).opacity);
        }
        expect(new Set(strengths.still), at).toEqual(new Set([1]));
        expect(Math.min(...strengths.moving), at).toBeCloseTo(0.6, 2);
        expect(Math.max(...strengths.moving), at).toBeCloseTo(1, 6);
      }
    }
    expect(faults).toEqual([]);
    // Once every 1.2 s.
    for (let t = 0; t < 3; t += 0.07) expect(guideRingStrength(t + SONG3D_GUIDE_BREATH_SECONDS, false)).toBeCloseTo(guideRingStrength(t, false), 9);
  });

  it('lifts a lit shell 4% of its size and grows its ring; under Reduce Motion only its light changes and the ring is full at once', () => {
    const world = theWorld();
    const layout = layoutOf(IPHONE);
    const rest = (slot: number) => { world.update(frameOf(layout)); return named(world, `shell.${SONG3D_SHELLS[slot].id}.body`).getWorldPosition(new Vector3()).y; };
    for (let slot = 0; slot < 6; slot++) {
      const id = SONG3D_SHELLS[slot].id, y0 = rest(slot);
      const at = (since: number, reducedMotion: boolean) => {
        world.update(frameOf(layout, { shells: one(6, slot, { light: 'lit', since }), reducedMotion }));
        const ring = named(world, `shell.${id}.ring`);
        return { lift: named(world, `shell.${id}.body`).getWorldPosition(new Vector3()).y - y0, ring: ring.visible ? ring.scale.x / layout.size : 0, glow: (named(world, `shell.${id}.body`).material as Material & { emissive: { r: number } }).emissive.r };
      };
      expect(at(0.5, false).lift).toBeCloseTo(SONG3D_LIFT * layout.size, 6);
      expect(at(0, false).ring).toBeLessThan(0.8);
      expect(at(1, false).ring).toBeCloseTo(1, 6);
      const still = [at(0, true), at(0.1, true), at(1, true)];
      for (const s of still) { expect(s.lift).toBe(0); expect(s.ring).toBe(1); }
      expect(still[0].glow).toBeGreaterThan(0);
      expect(still[0].glow).toBe(at(0.5, false).glow);
      world.update(frameOf(layout));
      expect(named(world, `shell.${id}.ring`).visible).toBe(false);
    }
  });

  it('plays the post-song wave from left to right under the shells, and as one 0.3 s fade under Reduce Motion', () => {
    for (const count of SONG3D_SHELL_COUNTS) {
      const peaks = Array.from({ length: count }, (_, slot) => { let best = 0, when = 0; for (let t = 0; t <= 1.2; t += 0.005) { const w = waveStrength(slot, count, t, false); if (w > best) { best = w; when = t; } } return when; });
      for (let i = 1; i < count; i++) expect(peaks[i]).toBeGreaterThan(peaks[i - 1]);
      for (let t = 0; t <= 0.5; t += 0.01) {
        const all = Array.from({ length: count }, (_, slot) => waveStrength(slot, count, t, true));
        expect(new Set(all.map(v => v.toFixed(9))).size).toBe(1);
        if (t >= SONG3D_WAVE_FADE_SECONDS) expect(all[0]).toBe(0);
      }
      expect(waveStrength(0, count, 0.15, true)).toBeCloseTo(1, 6);
    }
    const world = theWorld();
    const layout = layoutOf(IPHONE);
    world.update(frameOf(layout, { wave: 0.15, reducedMotion: true }));
    const rings = SONG3D_SHELLS.map(s => named(world, `shell.${s.id}.ring`));
    expect(rings.every(r => r.visible && Math.abs((r.material as Material).opacity - 0.85) < 1e-6)).toBe(true);
    expect(SONG3D_SHELLS.every(s => named(world, `shell.${s.id}.body`).parent!.position.y === 0)).toBe(true);
    world.update(frameOf(layout, { wave: 0.35, reducedMotion: true }));
    expect(rings.some(r => r.visible)).toBe(false);
  });
});

describe('Shell Song 3D: budget and disposal', () => {
  it('keeps the shore alone within 60 draw calls and 60,000 triangles at its heaviest, on every row', () => {
    let mostShore = { drawCalls: 0, triangles: 0 };
    let mostTotal = { drawCalls: 0, triangles: 0 };
    for (const atmosphere of [{ timeOfDay: 'day', weather: 'rain' }, { timeOfDay: 'night', weather: 'fireflies' }, { timeOfDay: 'sunset', weather: 'leaves' }] as Atmosphere[]) {
      const world = theWorld();
      const islHolder = world.scene.getObjectByName('islander.holder')!;
      const minaHolder = world.scene.getObjectByName('mina.holder')!;
      for (const row of SONG3D_WINDOWS) {
        // Every shell lit with its ring, one guided with its ring too, and the wave under them.
        const shells = allLit(6); shells[2] = { light: 'guide', since: 0.3 };
        world.update(frameOf(layoutOf(row), { atmosphere, shells, wave: 0.4, clock: 4 }));
        const total = world.measureFrameStats();
        mostTotal = { drawCalls: Math.max(mostTotal.drawCalls, total.drawCalls), triangles: Math.max(mostTotal.triangles, total.triangles) };
        expect(total.drawCalls, `${row.name} full stage`).toBeLessThanOrEqual(120);
        expect(total.triangles, `${row.name} full stage`).toBeLessThanOrEqual(120_000);

        // Shore-only budget ceiling (excluding the 3D Islander and Mina characters).
        islHolder.visible = false;
        minaHolder.visible = false;
        const shore = world.measureFrameStats();
        islHolder.visible = true;
        minaHolder.visible = true;
        mostShore = { drawCalls: Math.max(mostShore.drawCalls, shore.drawCalls), triangles: Math.max(mostShore.triangles, shore.triangles) };
        expect(shore.drawCalls, `${row.name} shore only`).toBeLessThanOrEqual(60);
        expect(shore.triangles, `${row.name} shore only`).toBeLessThanOrEqual(60_000);
      }
    }
    console.log('heaviest frame:', { shore: mostShore, total: mostTotal });
  });

  it('frees every geometry, material and texture on dispose, and grows nothing over rounds of changing windows, skies and shell counts', () => {
    const world = new ShoreWorld();
    const live = new Set<BufferGeometry>(), seen = new Set<BufferGeometry>();
    const watch = () => {
      const { geometries } = gpuResourcesOf(world.scene);
      for (const g of [...geometries, ...world.ownedResources().geometries]) if (!seen.has(g)) { seen.add(g); live.add(g); g.addEventListener('dispose', () => live.delete(g)); }
    };
    watch();
    const sizes: number[] = [];
    for (let round = 0; round < 12; round++) {
      const atmosphere: Atmosphere = { timeOfDay: timesOfDay[round % 3], weather: weatherKinds[round % weatherKinds.length] };
      world.update(frameOf(layoutOf(SONG3D_WINDOWS[round % SONG3D_WINDOWS.length], SONG3D_SHELL_COUNTS[round % 4]), { atmosphere, shells: allLit(6), clock: round }));
      watch();
      const held = new Set([...gpuResourcesOf(world.scene).geometries, ...world.ownedResources().geometries]);
      expect([...live].filter(g => !held.has(g))).toEqual([]);
      sizes.push(held.size);
    }
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(2);
    const texture = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    const extraMesh = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: texture }));
    world.islander.rig.head.add(extraMesh);
    watch();
    const { materials: graphMats, textures } = gpuResourcesOf(world.scene);
    const materials = new Set<Material>([...graphMats, ...world.ownedResources().materials]);
    expect(textures.has(texture)).toBe(true);
    const freed = new Set<unknown>();
    for (const r of [...materials, ...textures]) r.addEventListener('dispose', () => freed.add(r));
    world.dispose();
    expect(live.size).toBe(0);
    expect([...materials, ...textures].filter(r => !freed.has(r)).map(r => r.type)).toEqual([]);
  });
});

describe('Shell Song 3D: our own code, off until switched on', () => {
  const DIR = 'src/arcade/games/shell-song/scene';
  const MINE = [`${DIR}/shore.ts`, `${DIR}/shells3d.ts`, `${DIR}/mina3d.ts`, `${DIR}/islander3d.ts`, `${DIR}/sandLetters.ts`, `${DIR}/Stage3D.tsx`];

  it('builds on kit3d, islander look, and SS1.02/SS1.06 only: nothing from the 2D game, the levels, the screen or shared app files', () => {
    for (const file of MINE) {
      const allowed = (to: string, typeOnly: boolean) =>
        to.startsWith('src/arcade/kit3d/')
        || to.startsWith(`${DIR}/`)
        || to === 'src/arcade/games/shell-song/song/shells.ts'
        || to === 'src/arcade/games/shell-song/play/layout.ts'
        || to === 'src/atmosphere/palette.ts'
        || to === 'src/islander/look.ts'
        || (typeOnly && to === 'src/arcade/progress.ts');
      for (const e of edgesOf('.', file)) {
        if (e.to === undefined) expect(['three', 'react', 'react-native'], `${file} -> ${e.spec}`).toContain(e.spec);
        else expect(allowed(e.to, e.typeOnly), `${file} -> ${e.to} (typeOnly=${e.typeOnly})`).toBe(true);
      }
      // Nothing it loads reaches the 2D game.
      for (const f of closure('.', file)) expect(f, file).not.toMatch(/shell-song\/(engine|View|illustrated)\.tsx?$|shell-song\/song\/levels3d/);
      const src = readFileSync(file, 'utf8');
      for (const literal of src.match(/'#[^']*'/g) ?? []) expect(literal, file).toMatch(/^'#[0-9A-F]{6}'$/);
    }
  });

  it('is only imported by the gated board and lesson (including require and re-exports)', () => {
    // A module can only be named by a path ending in its own name: scene/ has no index file to name it by its folder.
    expect(readdirSync(DIR).filter(n => /^index\./.test(n))).toEqual([]);
    // So only a file whose text holds one of those names can import one (any spelling, `./shore` or an alias); each
    // such file's real import edges, as Metro resolves them, are then read.
    const names = /shore|shells3d|mina3d|islander3d|sandLetters|stage3d/i;
    const users = appFiles('.').filter(f => !MINE.includes(f) && names.test(readFileSync(f, 'utf8')) && edgesOf('.', f).some(e => e.to !== undefined && MINE.includes(e.to)));
    const lesson = 'src/arcade/games/shell-song/play/ShowMe.tsx';
    expect(users.filter(f => !SONG3D_BOARD_FILES.includes(f))).toEqual([lesson]);
    expect(edgesOf('.', lesson).filter(e => e.to && MINE.includes(e.to) && !e.typeOnly).map(e => e.to)).toEqual([`${DIR}/Stage3D.tsx`]);
  });
});

