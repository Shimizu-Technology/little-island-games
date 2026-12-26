/**
 * SS1.10: the 3D Shell Song shore and its six shells, read through the real camera, the real geometry,
 * materials and lights (spec: "The shore, the shells and the look", "Screen layout", "Sound, light and
 * access"; Testing Decisions, "Scene seam"). This file alone owns the guide's ΔE check (ruling I3) and the
 * drawn lit-to-unlit luminance check (ruling H7).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { InstancedMesh, Matrix4, OrthographicCamera, Vector3, type BufferGeometry, type Material, type Mesh, type Texture } from 'three';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';
import { song3DLayout, type Song3DLayout, type Song3DRect, type Song3DScreen } from '../src/arcade/games/shell-song/play/layout';
import { SONG3D_SHELLS } from '../src/arcade/games/shell-song/song/shells';
import {
  COS_PITCH,
  drawnBoxOf,
  guideRingStrength,
  RING,
  shellModel,
  SIN_PITCH,
  SONG3D_GUIDE_BREATH_SECONDS,
  SONG3D_LIFT,
  SONG3D_PITCH_DEG,
  SONG3D_WAVE_FADE_SECONDS,
  symbolShape,
  waveStrength,
} from '../src/arcade/games/shell-song/scene/shells3d';
import { ShoreWorld, shoreFraming, type Song3DShellLook, type Song3DStageFrame } from '../src/arcade/games/shell-song/scene/shore';
import { SONG3D_SHELL_COUNTS, SONG3D_WINDOWS } from './helpers/song-3d-windows';
import { apart, hexOf, lightOn, luminance, rgb, SIGHT_NAMES, type Rgb } from './helpers/crossing-colour';
import { appFiles, closure, edgesOf } from './helpers/import-graph';

const SCREENS: readonly Song3DScreen[] = ['world', 'free-parts', 'parts-open', 'word'];
const IPHONE = SONG3D_WINDOWS.find(r => r.width === 390 && r.height === 844)!;
const layoutOf = (row: (typeof SONG3D_WINDOWS)[number], count = 6, screen: Song3DScreen = 'world') => song3DLayout(row.width, row.height, row.insets, 1, count, screen);
const frameOf = (layout: Song3DLayout, extra: Partial<Song3DStageFrame> = {}): Song3DStageFrame => ({ layout, clock: 1, reducedMotion: false, ...extra });
const allLit = (n: number, since = 1): Song3DShellLook[] => Array.from({ length: n }, () => ({ light: 'lit', since }));
const one = (n: number, slot: number, look: Song3DShellLook): Song3DShellLook[] => Array.from({ length: n }, (_, i) => (i === slot ? look : { light: 'unlit' }));

type Box = { minX: number; maxX: number; minY: number; maxY: number };
/** Where the real camera draws a world point, in window points (the GL view covers the arena). */
function toWindow(world: ShoreWorld, v: Vector3): { x: number; y: number } {
  const a = world.layout!.arena, p = v.clone().project(world.camera);
  return { x: a.x + ((p.x + 1) / 2) * a.width, y: a.y + ((1 - p.y) / 2) * a.height };
}
/** Every drawn vertex of a mesh (each instance of an instanced one), in window points. */
function drawnPoints(world: ShoreWorld, mesh: Mesh): { x: number; y: number }[] {
  mesh.updateWorldMatrix(true, false);
  const pos = mesh.geometry.getAttribute('position'), out: { x: number; y: number }[] = [], m = new Matrix4(), v = new Vector3();
  if (!pos) return out;
  const inst = mesh as unknown as InstancedMesh, n = inst.isInstancedMesh ? inst.count : 1;
  for (let i = 0; i < n; i++) {
    if (inst.isInstancedMesh) { inst.getMatrixAt(i, m); m.premultiply(mesh.matrixWorld); } else m.copy(mesh.matrixWorld);
    for (let k = 0; k < pos.count; k++) out.push(toWindow(world, v.fromBufferAttribute(pos, k).applyMatrix4(m)));
  }
  return out;
}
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
  const W = Math.ceil(box.width * res), H = Math.ceil(box.height * res), mask = new Uint8Array(W * H), v = new Vector3();
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false);
    const pos = mesh.geometry.getAttribute('position'), idx = mesh.geometry.getIndex(), n = idx ? idx.count : pos.count;
    const pts = Array.from({ length: pos.count }, (_, k) => { const s = toWindow(world, v.fromBufferAttribute(pos, k).applyMatrix4(mesh.matrixWorld)); return [(s.x - box.x) * res, (s.y - box.y) * res]; });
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
  it('is orthographic, 45° down, framed on the arena (so the GL view covers it all, under the bar too), and never moves, zooms or shakes', () => {
    const world = new ShoreWorld();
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
    world.dispose();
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
    const world = new ShoreWorld();
    let worst = 0;
    for (const row of SONG3D_WINDOWS) for (const count of SONG3D_SHELL_COUNTS) for (const screen of SCREENS) {
      const layout = layoutOf(row, count, screen);
      for (const light of ['unlit', 'guide', 'lit'] as const) for (const reducedMotion of [false, true]) {
        world.update(frameOf(layout, { shells: Array.from({ length: count }, () => ({ light, since: 1 })), reducedMotion }));
        layout.shells.forEach((spot, slot) => {
          const drawn = boxOf(drawnPoints(world, named(world, `shell.${SONG3D_SHELLS[slot].id}.body`)));
          const c = centreOf(spot.area);
          // A lit shell lifts 4% of its size (never under Reduce Motion): measured from where it rests.
          const lift = light === 'lit' && !reducedMotion ? SONG3D_LIFT * layout.size * COS_PITCH : 0;
          const off = Math.hypot(drawn.cx - c.x, drawn.cy + lift - c.y);
          worst = Math.max(worst, off);
          expect(off, `${row.name} ${count} ${screen} ${light} slot ${slot}`).toBeLessThanOrEqual(2);
        });
      }
    }
    console.log('largest drawn-centre offset (pt):', worst.toFixed(4));
    world.dispose();
  });

  it('keeps each shell, its outline, its rings, its picture and its shadow inside its own touch area: never on another shell\'s area or the screen edge', () => {
    const world = new ShoreWorld();
    let tightest = Infinity;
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
          const pts = [...parts.flatMap(n => drawnPoints(world, named(world, n))), ...mine(symbols), ...mine(shadows)];
          const b = boxOf(pts);
          tightest = Math.min(tightest, b.minX - spot.area.x, spot.area.x + spot.area.width - b.maxX, b.minY - spot.area.y, spot.area.y + spot.area.height - b.maxY);
          expect(inside(b, spot.area), `${row.name} ${count} ${screen} ${light} ${id} ${JSON.stringify(b)} in ${JSON.stringify(spot.area)}`).toBe(true);
          for (const [other, o] of layout.shells.entries()) if (other !== slot) expect(overlaps(b, o.area)).toBe(false);
          expect(inside(b, layout.arena, 2)).toBe(true);
        });
        // Every picture and every shadow belongs to one shell's area: none falls between them or across another.
        for (const pts of [symbols, shadows]) {
          const homeless = pts.filter(p => !layout.shells.some(s => p.x >= s.area.x && p.x <= s.area.x + s.area.width && p.y >= s.area.y && p.y <= s.area.y + s.area.height));
          expect(homeless.length, `${row.name} ${count} ${screen}`).toBe(0);
        }
      }
    }
    console.log('tightest margin inside a touch area (pt):', tightest.toFixed(2));
    world.dispose();
  });
});

describe('Shell Song 3D: one Guam tide-line beach', () => {
  it('fills the whole arena opaquely with its own sky, sea and sand, so the shared play scene never shows through', () => {
    const world = new ShoreWorld();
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
    world.dispose();
  });

  it('keeps the horizon, headland, palms and surf whole inside the arena, below the bar, and off every touch area, on all 17 rows', () => {
    const world = new ShoreWorld();
    for (const row of SONG3D_WINDOWS) for (const count of SONG3D_SHELL_COUNTS) for (const screen of SCREENS) {
      const layout = layoutOf(row, count, screen);
      world.update(frameOf(layout));
      const f = world.framing!, a = layout.arena;
      const below = { x: a.x, y: f.barBottom, width: a.width, height: a.y + a.height - f.barBottom };
      expect(f.horizon).toBeGreaterThan(f.barBottom);
      for (const name of ['palms.lit', 'palms.ink', 'headland.lit', 'headland.ink']) {
        const b = boxOf(drawnPoints(world, named(world, name)));
        expect(inside(b, below, 1), `${row.name} ${name} ${JSON.stringify(b)}`).toBe(true);
        for (const s of layout.shells) expect(overlaps(b, s.hit), `${row.name} ${count} ${screen} ${name}`).toBe(false);
      }
      // The headland stands on the horizon: its foot is at the waterline, never floating in the sky.
      const head = boxOf(drawnPoints(world, named(world, 'headland.lit')));
      expect(head.maxY).toBeGreaterThan(f.horizon);
      expect(head.maxY).toBeLessThan(f.horizon + 8);
      // Each palm stands on the sand behind the shells, not in the sea or the sky.
      const palms = drawnPoints(world, named(world, 'palms.lit'));
      for (const side of [-1, 1]) {
        const half = palms.filter(p => (side < 0 ? p.x < a.x + a.width / 2 : p.x >= a.x + a.width / 2));
        const b = boxOf(half);
        expect(b.maxY, `${row.name} palm ${side}`).toBeGreaterThan(f.shore);
        expect(b.maxY).toBeLessThanOrEqual(f.sceneBottom);
      }
      // The surf (the foam at the water's edge and the reef's breaking line) lies below the bar, above the shells.
      const foam = boxOf(drawnPoints(world, named(world, 'foam')));
      expect(foam.minY).toBeGreaterThan(f.barBottom);
      expect(foam.maxY).toBeLessThan(Math.min(...layout.shells.map(s => s.hit.y)));
      expect(f.horizon).toBeLessThan(f.reefEdge);
      expect(f.reefEdge).toBeLessThan(f.shore);
    }
    world.dispose();
  });

  it('is the same beach under every Home sky and weather: only colours, lights and the falling weather change', () => {
    const world = new ShoreWorld();
    const layout = layoutOf(IPHONE);
    const shape = () => ['sky', 'sea', 'sand', 'foam', 'palms.lit', 'headland.lit', 'symbols'].map(n => { const p = named(world, n).geometry.getAttribute('position'); return Array.from(p.array as Float32Array).map(v => v.toFixed(3)).join(); }).join('/');
    world.update(frameOf(layout));
    const first = shape(), skies = new Set<string>();
    for (const timeOfDay of timesOfDay) for (const weather of weatherKinds) {
      world.update(frameOf(layout, { atmosphere: { timeOfDay, weather } }));
      expect(shape(), `${timeOfDay} ${weather}`).toBe(first);
      skies.add(world.currentLook.skyTop);
      const w = world.scene.getObjectByName('weather') as InstancedMesh;
      expect(w.visible, weather).toBe(weather !== 'clear');
    }
    expect(skies.size).toBeGreaterThanOrEqual(timesOfDay.length);
    // The frame has no world, level or palette of its own to pass: the sky and weather are the only inputs.
    const src = readFileSync('src/arcade/games/shell-song/scene/shore.ts', 'utf8');
    expect(src).not.toMatch(/levels3d|WorldId|ArcadeLevel/);
    world.dispose();
  });

  it('lets the weather fall over the sea only, behind the palms, and holds it still under Reduce Motion', () => {
    const world = new ShoreWorld();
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
      // The particles are drawn behind the palms: farther from the camera than the trunk's base.
      const w = world.scene.getObjectByName('weather') as InstancedMesh, m = new Matrix4(), dir = new Vector3();
      world.camera.getWorldDirection(dir);
      w.getMatrixAt(0, m);
      const depth = new Vector3().setFromMatrixPosition(m).sub(world.camera.position).dot(dir);
      const palm = named(world, 'palms.lit'), pos = palm.geometry.getAttribute('position'), v = new Vector3();
      let nearest = Infinity;
      for (let k = 0; k < pos.count; k++) nearest = Math.min(nearest, v.fromBufferAttribute(pos, k).sub(world.camera.position).dot(dir));
      expect(depth).toBeGreaterThan(nearest);
    }
    world.dispose();
  });
});

describe('Shell Song 3D: six distinct island shells', () => {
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
        for (let py = 0; py < R; py++) for (let px = 0; px < R; px++) {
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
    const world = new ShoreWorld();
    let smallest = Infinity;
    for (const row of SONG3D_WINDOWS) for (const count of SONG3D_SHELL_COUNTS) for (const screen of SCREENS) {
      const layout = layoutOf(row, count, screen);
      world.update(frameOf(layout));
      const pts = drawnPoints(world, named(world, 'symbols'));
      layout.shells.forEach((spot, slot) => {
        const id = SONG3D_SHELLS[slot].id;
        const shell = boxOf([...drawnPoints(world, named(world, `shell.${id}.body`)), ...drawnPoints(world, named(world, `shell.${id}.ink`))]);
        const mine = boxOf(pts.filter(p => p.x >= spot.area.x && p.x <= spot.area.x + spot.area.width && p.y >= spot.area.y && p.y <= spot.area.y + spot.area.height));
        expect(Math.abs(mine.cx - centreOf(spot.area).x)).toBeLessThan(0.1 * layout.size);
        expect(mine.minY - shell.maxY, `${row.name} ${count} ${screen} ${id}`).toBeGreaterThanOrEqual(1);
        smallest = Math.min(smallest, mine.maxY - mine.minY);
      });
    }
    // Still a readable picture at its smallest.
    expect(smallest).toBeGreaterThanOrEqual(12);
    console.log('smallest drawn sand picture (pt):', smallest.toFixed(1));
    world.dispose();
  });
});

describe('Shell Song 3D: lit, guide and unlit (rulings H7 and I3)', () => {
  it('draws each shell in SS1.02\'s exact lit, guide and unlit hex, and keeps the drawn lit-to-unlit luminance at least 3:1 under every Home sky and weather', () => {
    const world = new ShoreWorld();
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
    world.dispose();
  });

  it('recomputes every guide colour (lit × 0.57 in linear light) and keeps it at least ΔE 10 from its own unlit and lit colour under all four kinds of sight', () => {
    const world = new ShoreWorld();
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
    world.dispose();
  });

  it('draws the guide\'s sand ring on the guided shell alone, breathing every 1.2 s between 60% and 100%, and still at 100% under Reduce Motion', () => {
    const world = new ShoreWorld();
    for (const row of SONG3D_WINDOWS) for (const count of SONG3D_SHELL_COUNTS) {
      const layout = layoutOf(row, count);
      for (let slot = 0; slot < count; slot++) {
        const strengths: Record<string, number[]> = { moving: [], still: [] };
        for (const [key, reducedMotion] of [['moving', false], ['still', true]] as const) for (let since = 0; since <= 2.4; since += 0.1) {
          world.update(frameOf(layout, { shells: one(count, slot, { light: 'guide', since }), reducedMotion }));
          SONG3D_SHELLS.slice(0, count).forEach((s, i) => expect(named(world, `shell.${s.id}.guide`).visible, `${row.name} ${slot}/${i}`).toBe(i === slot));
          const ring = named(world, `shell.${SONG3D_SHELLS[slot].id}.guide`);
          // The ring is on the guided shell: around its drawn middle, inside its own touch area.
          const b = boxOf(drawnPoints(world, ring)), shell = boxOf(drawnPoints(world, named(world, `shell.${SONG3D_SHELLS[slot].id}.body`)));
          expect(b.minX < shell.cx && b.maxX > shell.cx && b.minY < shell.cy && b.maxY > shell.cy).toBe(true);
          expect(inside(b, layout.shells[slot].area)).toBe(true);
          expect(b.maxX - b.minX).toBeCloseTo(2 * RING.outer * layout.size, 3);
          strengths[key].push((ring.material as Material).opacity);
        }
        expect(new Set(strengths.still)).toEqual(new Set([1]));
        expect(Math.min(...strengths.moving)).toBeCloseTo(0.6, 2);
        expect(Math.max(...strengths.moving)).toBeCloseTo(1, 6);
      }
    }
    // Once every 1.2 s.
    for (let t = 0; t < 3; t += 0.07) expect(guideRingStrength(t + SONG3D_GUIDE_BREATH_SECONDS, false)).toBeCloseTo(guideRingStrength(t, false), 9);
    world.dispose();
  });

  it('lifts a lit shell 4% of its size and grows its ring; under Reduce Motion only its light changes and the ring is full at once', () => {
    const world = new ShoreWorld();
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
    world.dispose();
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
    const world = new ShoreWorld();
    const layout = layoutOf(IPHONE);
    world.update(frameOf(layout, { wave: 0.15, reducedMotion: true }));
    const rings = SONG3D_SHELLS.map(s => named(world, `shell.${s.id}.ring`));
    expect(rings.every(r => r.visible && Math.abs((r.material as Material).opacity - 0.85) < 1e-6)).toBe(true);
    expect(SONG3D_SHELLS.every(s => named(world, `shell.${s.id}.body`).parent!.position.y === 0)).toBe(true);
    world.update(frameOf(layout, { wave: 0.35, reducedMotion: true }));
    expect(rings.some(r => r.visible)).toBe(false);
    world.dispose();
  });
});

describe('Shell Song 3D: budget and disposal', () => {
  it('stays within 60 draw calls and 60,000 triangles at its heaviest, on every row', () => {
    let most = { drawCalls: 0, triangles: 0 };
    for (const atmosphere of [{ timeOfDay: 'day', weather: 'rain' }, { timeOfDay: 'night', weather: 'fireflies' }, { timeOfDay: 'sunset', weather: 'leaves' }] as Atmosphere[]) {
      const world = new ShoreWorld(atmosphere);
      for (const row of SONG3D_WINDOWS) {
        // Every shell lit with its ring, one guided with its ring too, and the wave under them.
        const shells = allLit(6); shells[2] = { light: 'guide', since: 0.3 };
        world.update(frameOf(layoutOf(row), { atmosphere, shells, wave: 0.4, clock: 4 }));
        const st = world.measureFrameStats();
        most = { drawCalls: Math.max(most.drawCalls, st.drawCalls), triangles: Math.max(most.triangles, st.triangles) };
        expect(st.drawCalls, row.name).toBeLessThanOrEqual(60);
        expect(st.triangles, row.name).toBeLessThanOrEqual(60_000);
      }
      world.dispose();
    }
    console.log('heaviest frame:', most);
  });

  it('frees every geometry, material and texture on dispose, and grows nothing over rounds of changing windows, skies and shell counts', () => {
    const world = new ShoreWorld();
    const live = new Set<BufferGeometry>(), seen = new Set<BufferGeometry>();
    const graph = () => { const g = new Set<BufferGeometry>(), m = new Set<Material>(); world.scene.traverse(o => { const mesh = o as Mesh; if (mesh.isMesh) { g.add(mesh.geometry); for (const x of [mesh.material].flat()) m.add(x); } }); return { g, m }; };
    const watch = () => { for (const g of [...graph().g, ...world.ownedResources().geometries]) if (!seen.has(g)) { seen.add(g); live.add(g); g.addEventListener('dispose', () => live.delete(g)); } };
    watch();
    const sizes: number[] = [];
    for (let round = 0; round < 12; round++) {
      const atmosphere: Atmosphere = { timeOfDay: timesOfDay[round % 3], weather: weatherKinds[round % weatherKinds.length] };
      world.update(frameOf(layoutOf(SONG3D_WINDOWS[round % SONG3D_WINDOWS.length], SONG3D_SHELL_COUNTS[round % 4]), { atmosphere, shells: allLit(6), clock: round }));
      watch();
      const held = new Set([...graph().g, ...world.ownedResources().geometries]);
      expect([...live].filter(g => !held.has(g))).toEqual([]);
      sizes.push(held.size);
    }
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(2);
    const { m } = graph();
    const materials = new Set<Material>([...m, ...world.ownedResources().materials]);
    const textures = new Set<Texture>();
    for (const mat of materials) for (const v of Object.values(mat)) if (v && (v as Texture).isTexture) textures.add(v as Texture);
    const freed = new Set<unknown>();
    for (const r of [...materials, ...textures]) r.addEventListener('dispose', () => freed.add(r));
    world.dispose();
    expect(live.size).toBe(0);
    expect([...materials, ...textures].filter(r => !freed.has(r)).map(r => r.type)).toEqual([]);
  });
});

describe('Shell Song 3D: our own code, off until switched on', () => {
  const DIR = 'src/arcade/games/shell-song/scene';
  const MINE = [`${DIR}/shore.ts`, `${DIR}/shells3d.ts`, `${DIR}/Stage3D.tsx`];

  it('builds on kit3d and SS1.02/SS1.06 only: nothing from the 2D game, the levels, the screen or shared app files', () => {
    for (const file of MINE) {
      const allowed = (to: string) => to.startsWith('src/arcade/kit3d/') || to.startsWith(`${DIR}/`) || to === 'src/arcade/games/shell-song/song/shells.ts' || to === 'src/arcade/games/shell-song/play/layout.ts' || to === 'src/atmosphere/palette.ts';
      for (const e of edgesOf('.', file)) {
        if (e.to === undefined) expect(['three', 'react', 'react-native'], `${file} -> ${e.spec}`).toContain(e.spec);
        else expect(allowed(e.to), `${file} -> ${e.to}`).toBe(true);
      }
      // Nothing it loads reaches the 2D game.
      for (const f of closure('.', file)) expect(f, file).not.toMatch(/shell-song\/(engine|View|illustrated)\.tsx?$|shell-song\/song\/levels3d/);
      const src = readFileSync(file, 'utf8');
      for (const literal of src.match(/'#[^']*'/g) ?? []) expect(literal, file).toMatch(/^'#[0-9A-F]{6}'$/);
    }
  });

  it('is not imported by any app file yet', () => {
    const users = appFiles('.').filter(f => !MINE.includes(f) && /scene\/(shore|shells3d|Stage3D)/.test(readFileSync(f, 'utf8')));
    expect(users).toEqual([]);
  });
});

