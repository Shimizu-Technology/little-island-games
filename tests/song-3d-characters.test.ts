/**
 * SS1.11 (#610): the child's saved 3D Islander, 3D Mina in all four star outfits, stillness during
 * the 1.0 s rest and playback, real software-rasterized frame-diff (including zero PlayScene bleed),
 * max-load draw limits (<= 120 draw calls, <= 120,000 triangles), and recursive GPU disposal.
 */
import { afterAll, describe, expect, it, vi } from 'vitest';
import {
  AdditiveBlending,
  BackSide,
  DataTexture,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';
import {
  accessories,
  bottoms,
  brows,
  builds,
  cheeks,
  defaultLook,
  freckles,
  hairStyles,
  hats,
  lashes,
  outfits,
  presentations,
  shoes,
  tops,
  type IslanderLook,
} from '../src/islander/look';
import { outfitIds, type OutfitId } from '../src/arcade/progress';
import { buildIslander, islanderStyle } from '../src/arcade/kit3d/islander';
import { createMaterials } from '../src/arcade/kit3d/paint';
import { song3DLayout, type Song3DLayout, type Song3DRect, type Song3DScreen } from '../src/arcade/games/shell-song/play/layout';
import { MINA_COLOURS, MINA_OUTFIT_COLOURS } from '../src/arcade/games/shell-song/scene/mina3d';
import { COS_PITCH, SIN_PITCH } from '../src/arcade/games/shell-song/scene/shells3d';
import {
  gpuResourcesOf,
  ShoreWorld,
  type Song3DShellLook,
  type Song3DStageFrame,
  type ShoreFraming,
} from '../src/arcade/games/shell-song/scene/shore';
import { SONG3D_SHELL_COUNTS, SONG3D_WINDOWS } from './helpers/song-3d-windows';
import { hexOf, lightOn, type Rgb } from './helpers/crossing-colour';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const ALL_SCREENS: readonly Song3DScreen[] = ['world', 'free-parts', 'parts-open', 'word', 'picture'];
const IPHONE = SONG3D_WINDOWS.find(r => r.width === 390 && r.height === 844)!;
const layoutOf = (row: (typeof SONG3D_WINDOWS)[number], count = 6, screen: Song3DScreen = 'world') =>
  song3DLayout(row.width, row.height, row.insets, 1, count, screen);
const frameOf = (layout: Song3DLayout, extra: Partial<Song3DStageFrame> = {}): Song3DStageFrame => ({
  layout,
  clock: 1,
  reducedMotion: false,
  seatNearShells: true,
  ...extra,
});
const oneLit = (n: number, slot: number, since = 0.1): Song3DShellLook[] =>
  Array.from({ length: n }, (_, i) => (i === slot ? { light: 'lit', since } : { light: 'unlit' }));

let shared: ShoreWorld | null = null;
const theWorld = () => (shared ??= new ShoreWorld());

/** In rounds the character uses the scene, the forward band, or its own protected flank. */
function seatBounds(layout: Song3DLayout, f: ShoreFraming) {
  const bottom = f.seatAdvance > 0 ? Math.min(...layout.shells.map(shell => shell.area.y)) - 8 : f.sceneBottom;
  return { x: layout.arena.x, y: f.sceneTop, width: layout.arena.width, height: bottom - f.sceneTop };
}
function inFlank(box: Box, f: ShoreFraming, side: 'left' | 'right') {
  const flank = f.flanks?.[side];
  return !!flank && insideRect(box, flank);
}
afterAll(() => { shared?.dispose(); shared = null; });

type Box = { minX: number; maxX: number; minY: number; maxY: number; cx: number; cy: number };

/** Real camera's affine world->window projection rows (orthographic). */
function windowRows(world: ShoreWorld): { X: number[]; Y: number[]; D: number[] } {
  const c = world.camera, a = world.layout!.arena;
  c.updateMatrixWorld(true);
  const e = new Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).elements;
  const hw = a.width / 2, hh = a.height / 2;
  const dir = new Vector3();
  c.getWorldDirection(dir);
  const dotP = dir.dot(c.position);
  return {
    X: [e[0] * hw, e[4] * hw, e[8] * hw, a.x + (e[12] + 1) * hw],
    Y: [-e[1] * hh, -e[5] * hh, -e[9] * hh, a.y + (1 - e[13]) * hh],
    // Distance along camera look direction (larger = farther from camera).
    D: [dir.x, dir.y, dir.z, -dotP],
  };
}
const rowDot = (r: number[], x: number, y: number, z: number) => r[0] * x + r[1] * y + r[2] * z + r[3];
function throughMatrix(r: number[], m: Matrix4): number[] {
  const e = m.elements;
  return [0, 1, 2, 3].map(j => r[0] * e[j * 4] + r[1] * e[j * 4 + 1] + r[2] * e[j * 4 + 2] + r[3] * e[j * 4 + 3]);
}

/** Cached exact min/max of d · p over a position buffer (exact affine extreme, identical to looping every vertex). */
const extremeCache = new WeakMap<object, Map<string, [number, number]>>();
function extremeAlong(pos: { count: number; version?: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number }, d: number[]): [number, number] {
  const len = Math.hypot(d[0], d[1], d[2]);
  if (len === 0) return [0, 0];
  const u = [d[0] / len, d[1] / len, d[2] / len];
  const key = `${pos.version ?? 0}:${u[0].toFixed(9)},${u[1].toFixed(9)},${u[2].toFixed(9)}`;
  let byDir = extremeCache.get(pos);
  if (!byDir) { byDir = new Map(); extremeCache.set(pos, byDir); }
  let mm = byDir.get(key);
  if (!mm) {
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < pos.count; k++) {
      const v = u[0] * pos.getX(k) + u[1] * pos.getY(k) + u[2] * pos.getZ(k);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    mm = [lo, hi];
    byDir.set(key, mm);
  }
  return [mm[0] * len, mm[1] * len];
}

/** Exact projected screen box + camera depth range of every visible mesh under `root`, through the real camera. */
function projectedExtents(world: ShoreWorld, root: Object3D): Box & { nearD: number; farD: number; count: number } {
  root.updateWorldMatrix(true, true);
  const { X, Y, D } = windowRows(world);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, nearD = Infinity, farD = -Infinity, count = 0;
  root.traverseVisible(o => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) return;
    const x = throughMatrix(X, mesh.matrixWorld), y = throughMatrix(Y, mesh.matrixWorld), d = throughMatrix(D, mesh.matrixWorld);
    const [x0, x1] = extremeAlong(pos, x);
    const [y0, y1] = extremeAlong(pos, y);
    const [d0, d1] = extremeAlong(pos, d);
    if (x0 + x[3] < minX) minX = x0 + x[3];
    if (x1 + x[3] > maxX) maxX = x1 + x[3];
    if (y0 + y[3] < minY) minY = y0 + y[3];
    if (y1 + y[3] > maxY) maxY = y1 + y[3];
    if (d0 + d[3] < nearD) nearD = d0 + d[3];
    if (d1 + d[3] > farD) farD = d1 + d[3];
    count += pos.count;
  });
  return { minX, maxX, minY, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, nearD, farD, count };
}

/** Where the song dots sit in the bar's open middle (spec: 10 pt dots with 5 pt gaps, 1 or 2 rows). */
function dotsRectOf(layout: Song3DLayout): Song3DRect {
  const m = layout.middle;
  if (layout.hud.place === 'bar') {
    // HUD line (27 pt) + 4 pt + 10 pt dot row = 41 pt inside the 48 pt bar.
    return { x: m.x, y: m.y + m.height - 14, width: m.width, height: 10 };
  }
  // Two rows of 10 pt dots with 5 pt gap centred in the 48 pt bar.
  return { x: m.x, y: m.y + (m.height - 25) / 2, width: m.width, height: 25 };
}

const overlapsRect = (b: Box, r: Song3DRect) =>
  b.maxX > r.x + 1e-4 && b.minX < r.x + r.width - 1e-4 && b.maxY > r.y + 1e-4 && b.minY < r.y + r.height - 1e-4;
const overlapsBox = (a: Box, b: Box) =>
  a.maxX > b.minX + 1e-4 && a.minX < b.maxX - 1e-4 && a.maxY > b.minY + 1e-4 && a.minY < b.maxY - 1e-4;
const insideRect = (b: Box, r: Song3DRect, pad = 0) =>
  b.minX >= r.x + pad - 1e-4 && b.maxX <= r.x + r.width - pad + 1e-4 && b.minY >= r.y + pad - 1e-4 && b.maxY <= r.y + r.height - pad + 1e-4;

/** Exact projected screen boxes of the left and right palms (union of `palms.lit` and `palms.ink`). */
function palmBoxes(world: ShoreWorld): [Box, Box] {
  const { X, Y } = windowRows(world);
  const a = world.layout!.arena;
  const mid = a.x + a.width / 2;
  const make = () => ({ minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
  const left = make(), right = make();
  for (const name of ['palms.lit', 'palms.ink']) {
    const mesh = world.scene.getObjectByName(name) as Mesh | undefined;
    if (!mesh || !mesh.isMesh) continue;
    mesh.updateWorldMatrix(true, false);
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) continue;
    const rx = throughMatrix(X, mesh.matrixWorld), ry = throughMatrix(Y, mesh.matrixWorld);
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      const sx = rowDot(rx, px, py, pz), sy = rowDot(ry, px, py, pz);
      const dst = sx < mid ? left : right;
      if (sx < dst.minX) dst.minX = sx;
      if (sx > dst.maxX) dst.maxX = sx;
      if (sy < dst.minY) dst.minY = sy;
      if (sy > dst.maxY) dst.maxY = sy;
    }
  }
  const finish = (b: { minX: number; maxX: number; minY: number; maxY: number }): Box =>
    ({ ...b, cx: (b.minX + b.maxX) / 2, cy: (b.minY + b.maxY) / 2 });
  return [finish(left), finish(right)];
}

/** Möller–Trumbore ray-triangle hit distance (> 0 along `dir`), or null if missed. */
function rayTriHit(orig: Vector3, dir: Vector3, v0: Vector3, v1: Vector3, v2: Vector3): number | null {
  const e1 = v1.clone().sub(v0), e2 = v2.clone().sub(v0);
  const h = dir.clone().cross(e2);
  const a = e1.dot(h);
  if (Math.abs(a) < 1e-8) return null;
  const f = 1 / a;
  const s = orig.clone().sub(v0);
  const u = f * s.dot(h);
  if (u < 0 || u > 1) return null;
  const q = s.clone().cross(e1);
  const v = f * dir.dot(q);
  if (v < 0 || u + v > 1) return null;
  const t = f * e2.dot(q);
  return t > 0 ? t : null;
}

/** Point on the kit3d Islander head ellipsoid (`HEAD_RX=0.2, HEAD_RY=0.204, HEAD_RZ=0.196, HEAD_CY=0.16`, facing -z). */
function islanderFaceLocal(x: number, y: number, out = 0.014): Vector3 {
  const RX = 0.2, RY = 0.204, RZ = 0.196, CY = 0.16;
  const dx = x / RX, dy = (y - CY) / RY;
  const z = -RZ * Math.sqrt(Math.max(0.02, 1 - dx * dx - dy * dy));
  const nx = x / (RX * RX), ny = (y - CY) / (RY * RY), nz = z / (RZ * RZ);
  const len = Math.hypot(nx, ny, nz) || 1;
  return new Vector3(x + (nx / len) * out, y + (ny / len) * out, z + (nz / len) * out);
}

/**
 * Software z-buffered RGBA rasterizer of the real `world.scene` and `world.camera` onto a pixel buffer
 * pre-filled with a mock animated `PlayScene` backdrop underneath. Renders opaque meshes first (with
 * depth test/write and Lambert lighting from the scene's real lights), then transparent meshes (alpha
 * or additive blending), using every mesh's actual world matrix, instances, culling side, colour,
 * emissive, opacity, and vertex colours. Does NOT clear the buffer with `scene.background`, so any
 * hole or transparency in the sky/sea/sand lets the moving `PlayScene` underneath bleed through!
 */
function rasterizeRealScene(
  world: ShoreWorld,
  playSceneClock: number,
  scale = 0.5,
): { rgba: Uint8ClampedArray; width: number; height: number; arena: Song3DRect; scale: number } {
  const arena = world.layout!.arena;
  const W = Math.max(1, Math.ceil(arena.width * scale));
  const H = Math.max(1, Math.ceil(arena.height * scale));
  const rgba = new Uint8ClampedArray(W * H * 4);
  const zbuf = new Float32Array(W * H).fill(Infinity);

  // Pre-fill with an animated mock PlayScene (night backdrop + moving bright fireflies that shift every frame).
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const i = (py * W + px) * 4;
      rgba[i] = 28; rgba[i + 1] = 36; rgba[i + 2] = 88; rgba[i + 3] = 255;
    }
  }
  for (let f = 0; f < 18; f++) {
    const fx = Math.floor((((f * 47 + playSceneClock * 73) % W) + W) % W);
    const fy = Math.floor((((f * 31 + playSceneClock * 53) % H) + H) % H);
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const x = fx + dx, y = fy + dy;
      if (x >= 0 && x < W && y >= 0 && y < H) {
        const i = (y * W + x) * 4;
        rgba[i] = 255; rgba[i + 1] = 240; rgba[i + 2] = 90; rgba[i + 3] = 255;
      }
    }
  }

  world.scene.updateMatrixWorld(true);
  const { X, Y, D } = windowRows(world);
  const toCam = world.camera.position.clone().normalize();

  type DrawItem = { mesh: Mesh; transparent: boolean; order: number };
  const items: DrawItem[] = [];
  world.scene.traverseVisible(o => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as Material;
    items.push({ mesh, transparent: !!mat.transparent, order: mesh.renderOrder });
  });
  // Opaque first (sorted by renderOrder), then transparent (sorted by renderOrder).
  items.sort((a, b) => (a.transparent === b.transparent ? a.order - b.order : a.transparent ? 1 : -1));

  const m = new Matrix4();
  const a3 = new Vector3(), b3 = new Vector3(), c3 = new Vector3(), n3 = new Vector3();
  const toByte = (lin: number) => {
    const clamped = Math.min(1, Math.max(0, lin));
    const srgb = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
    return Math.round(Math.min(1, Math.max(0, srgb)) * 255);
  };

  for (const { mesh, transparent } of items) {
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) continue;
    const idx = mesh.geometry.getIndex();
    const col = mesh.geometry.getAttribute('color');
    const mat = mesh.material as Material & {
      color?: { r: number; g: number; b: number };
      emissive?: { r: number; g: number; b: number };
      isMeshLambertMaterial?: boolean;
      vertexColors?: boolean;
    };
    const isLit = !!mat.isMeshLambertMaterial;
    const useVCol = !!mat.vertexColors && !!col;
    const colItemSize = col ? col.itemSize : 0;
    const baseR = mat.color ? mat.color.r : 1, baseG = mat.color ? mat.color.g : 1, baseB = mat.color ? mat.color.b : 1;
    const emR = mat.emissive ? mat.emissive.r : 0, emG = mat.emissive ? mat.emissive.g : 0, emB = mat.emissive ? mat.emissive.b : 0;
    const matOpacity = mat.opacity ?? 1;
    const additive = mat.blending === AdditiveBlending;
    const backSide = mat.side === BackSide;
    const depthWrite = mat.depthWrite !== false;

    const inst = mesh as unknown as InstancedMesh;
    const count = inst.isInstancedMesh ? inst.count : 1;
    const triCount = idx ? idx.count : pos.count;

    for (let ii = 0; ii < count; ii++) {
      if (inst.isInstancedMesh) { inst.getMatrixAt(ii, m); m.premultiply(mesh.matrixWorld); } else m.copy(mesh.matrixWorld);
      const rx = throughMatrix(X, m), ry = throughMatrix(Y, m), rd = throughMatrix(D, m);
      const e = m.elements;

      for (let t = 0; t < triCount; t += 3) {
        const i0 = idx ? idx.getX(t) : t;
        const i1 = idx ? idx.getX(t + 1) : t + 1;
        const i2 = idx ? idx.getX(t + 2) : t + 2;

        const p0x = pos.getX(i0), p0y = pos.getY(i0), p0z = pos.getZ(i0);
        const p1x = pos.getX(i1), p1y = pos.getY(i1), p1z = pos.getZ(i1);
        const p2x = pos.getX(i2), p2y = pos.getY(i2), p2z = pos.getZ(i2);

        const x0 = (rowDot(rx, p0x, p0y, p0z) - arena.x) * scale, y0 = (rowDot(ry, p0x, p0y, p0z) - arena.y) * scale, d0 = rowDot(rd, p0x, p0y, p0z);
        const x1 = (rowDot(rx, p1x, p1y, p1z) - arena.x) * scale, y1 = (rowDot(ry, p1x, p1y, p1z) - arena.y) * scale, d1 = rowDot(rd, p1x, p1y, p1z);
        const x2 = (rowDot(rx, p2x, p2y, p2z) - arena.x) * scale, y2 = (rowDot(ry, p2x, p2y, p2z) - arena.y) * scale, d2 = rowDot(rd, p2x, p2y, p2z);

        const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
        if (Math.abs(area) < 1e-6) continue;
        // Screen-space winding: y is down, so front-facing (CCW in clip space) has negative area here.
        const isFront = area < 0;
        if (backSide ? isFront : !isFront) continue;

        const minPx = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
        const maxPx = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
        const minPy = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
        const maxPy = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
        if (minPx > maxPx || minPy > maxPy) continue;

        // World normal for Lambert shading.
        let lR = 1, lG = 1, lB = 1;
        if (isLit) {
          a3.set(e[0] * p0x + e[4] * p0y + e[8] * p0z, e[1] * p0x + e[5] * p0y + e[9] * p0z, e[2] * p0x + e[6] * p0y + e[10] * p0z);
          b3.set(e[0] * p1x + e[4] * p1y + e[8] * p1z, e[1] * p1x + e[5] * p1y + e[9] * p1z, e[2] * p1x + e[6] * p1y + e[10] * p1z);
          c3.set(e[0] * p2x + e[4] * p2y + e[8] * p2z, e[1] * p2x + e[5] * p2y + e[9] * p2z, e[2] * p2x + e[6] * p2y + e[10] * p2z);
          n3.subVectors(b3, a3).cross(c3.sub(a3)).normalize();
          if (n3.dot(toCam) < 0) n3.negate();
          const light = lightOn(world.scene, [n3.x, n3.y, n3.z]);
          lR = light[0]; lG = light[1]; lB = light[2];
        }

        const c0r = useVCol ? col!.getX(i0) : 1, c0g = useVCol ? col!.getY(i0) : 1, c0b = useVCol ? col!.getZ(i0) : 1;
        const c1r = useVCol ? col!.getX(i1) : 1, c1g = useVCol ? col!.getY(i1) : 1, c1b = useVCol ? col!.getZ(i1) : 1;
        const c2r = useVCol ? col!.getX(i2) : 1, c2g = useVCol ? col!.getY(i2) : 1, c2b = useVCol ? col!.getZ(i2) : 1;
        const a0v = useVCol && colItemSize === 4 ? col!.getW(i0) : 1;
        const a1v = useVCol && colItemSize === 4 ? col!.getW(i1) : 1;
        const a2v = useVCol && colItemSize === 4 ? col!.getW(i2) : 1;
        const invArea = 1 / area;

        for (let py = minPy; py <= maxPy; py++) {
          const Yc = py + 0.5;
          for (let px = minPx; px <= maxPx; px++) {
            const Xc = px + 0.5;
            const w0 = ((x1 - Xc) * (y2 - Yc) - (x2 - Xc) * (y1 - Yc)) * invArea;
            const w1 = ((x2 - Xc) * (y0 - Yc) - (x0 - Xc) * (y2 - Yc)) * invArea;
            const w2 = 1 - w0 - w1;
            if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
            const depth = w0 * d0 + w1 * d1 + w2 * d2;
            const pi = py * W + px;
            if (depth > zbuf[pi] + 1e-4) continue;

            const vr = w0 * c0r + w1 * c1r + w2 * c2r;
            const vg = w0 * c0g + w1 * c1g + w2 * c2g;
            const vb = w0 * c0b + w1 * c1b + w2 * c2b;
            const sr = toByte(baseR * vr * lR + emR);
            const sg = toByte(baseG * vg * lG + emG);
            const sb = toByte(baseB * vb * lB + emB);
            const oi = pi * 4;

            if (!transparent) {
              rgba[oi] = sr; rgba[oi + 1] = sg; rgba[oi + 2] = sb; rgba[oi + 3] = 255;
              if (depthWrite) zbuf[pi] = depth;
            } else {
              const alpha = Math.min(1, Math.max(0, matOpacity * (w0 * a0v + w1 * a1v + w2 * a2v)));
              if (additive) {
                rgba[oi] = Math.min(255, Math.round(rgba[oi] + sr * alpha));
                rgba[oi + 1] = Math.min(255, Math.round(rgba[oi + 1] + sg * alpha));
                rgba[oi + 2] = Math.min(255, Math.round(rgba[oi + 2] + sb * alpha));
              } else {
                rgba[oi] = Math.round(rgba[oi] * (1 - alpha) + sr * alpha);
                rgba[oi + 1] = Math.round(rgba[oi + 1] * (1 - alpha) + sg * alpha);
                rgba[oi + 2] = Math.round(rgba[oi + 2] * (1 - alpha) + sb * alpha);
              }
            }
          }
        }
      }
    }
  }
  return { rgba, width: W, height: H, arena, scale };
}

/** Collect every facing vertex colour hex of a subtree (used to verify Mina's outfits). */
function litTonesOf(root: Object3D): Set<string> {
  const out = new Set<string>();
  root.traverseVisible(o => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as Material & { isMeshLambertMaterial?: boolean; color?: { getHexString(): string } };
    const col = mesh.geometry.getAttribute('color');
    if (mat.isMeshLambertMaterial && col) {
      for (let i = 0; i < col.count; i += 3) {
        out.add(hexOf([col.getX(i), col.getY(i), col.getZ(i)] as Rgb).toUpperCase());
      }
    } else if (mat.color && (mat as Material).transparent) {
      out.add(`#${mat.color.getHexString().toUpperCase()}`);
    }
  });
  return out;
}

/** Find the heaviest Islander look across every wardrobe category (for the max-load draw-limit test). */
function heaviestIslanderLook(): IslanderLook {
  const materials = createMaterials({ curved: false });
  const count = (look: IslanderLook) => {
    const rig = buildIslander(look, { face: true, materials });
    let tris = 0;
    rig.root.traverseVisible(o => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      const idx = m.geometry.getIndex(), pos = m.geometry.getAttribute('position');
      tris += Math.floor((idx ? idx.count : pos ? pos.count : 0) / 3);
    });
    rig.dispose();
    return tris;
  };
  let look: IslanderLook = { ...defaultLook };
  const pick = <K extends keyof IslanderLook>(key: K, options: readonly IslanderLook[K][]) => {
    let best = options[0], most = -1;
    for (const opt of options) {
      const t = count({ ...look, [key]: opt });
      if (t > most) { most = t; best = opt; }
    }
    look = { ...look, [key]: best };
  };
  pick('hairStyle', hairStyles);
  pick('hat', hats);
  pick('outfit', outfits);
  pick('accessory', accessories);
  pick('shoes', shoes);
  pick('brows', brows);
  pick('lashes', lashes);
  pick('freckles', freckles);
  pick('cheeks', cheeks);
  materials.dispose();
  return look;
}

/**
 * A part's mesh on screen: the vertices `keep` picks from the joint's own lit mesh, or with `outline` its ink outline
 * (the inflated hull drawn around the lit mesh, so the part's whole drawn silhouette), in the joint's metres,
 * projected through the real 45° camera, in window points.
 */
function projectPart(joint: Object3D, keep: (x: number, y: number, z: number) => boolean, outline = false): [number, number][] {
  const mesh = joint.children.filter((c): c is Mesh => (c as Mesh).isMesh)[outline ? 1 : 0];
  const pos = mesh!.geometry.getAttribute('position');
  const e = mesh!.matrixWorld.elements;
  const pts: [number, number][] = [];
  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i), ly = pos.getY(i), lz = pos.getZ(i);
    if (!keep(lx, ly, lz)) continue;
    const wx = e[0] * lx + e[4] * ly + e[8] * lz + e[12];
    const wy = e[1] * lx + e[5] * ly + e[9] * lz + e[13];
    const wz = e[2] * lx + e[6] * ly + e[10] * lz + e[14];
    pts.push([wx, wz * Math.SQRT1_2 - wy * Math.SQRT1_2]);
  }
  return pts;
}
/** A shoe's drawn mesh on screen: the shin's lit-mesh vertices below local y = -0.335. */
const projectShoeMesh = (shin: Object3D) => projectPart(shin, (_x, y) => y <= -0.335);
/** A shoulder's drawn silhouette on screen: the outlined top 7 cm of the upper arm, the sleeve's cap or the bare arm's. */
const projectShoulder = (arm: Object3D) => projectPart(arm, (_x, y) => y >= -0.07, true);
/** The shirt's drawn silhouette on screen: the outlined torso and hem on the spine, not a backpack worn behind it. */
const projectTorso = (spine: Object3D) => projectPart(spine, (_x, y, z) => y >= -0.03 && y <= 0.47 && Math.abs(z) <= 0.15, true);
/** The convex outline of a set of points, counter-clockwise (monotone chain). */
function hullOf(pts: readonly (readonly [number, number])[]): [number, number][] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: readonly number[], a: readonly number[], b: readonly number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [], upper: [number, number][] = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push([q[0], q[1]]); }
  for (const q of p.reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push([q[0], q[1]]); }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
/**
 * How deeply two drawn silhouettes overlap, in points, by the separating-axis test on their convex outlines: the
 * least overlap of their shadows along every edge normal of either outline. Negative when apart, by at least the gap.
 */
function silhouetteOverlap(a: readonly (readonly [number, number])[], b: readonly (readonly [number, number])[]): number {
  const ha = hullOf(a), hb = hullOf(b);
  let least = Infinity;
  for (const h of [ha, hb]) {
    for (let i = 0; i < h.length; i++) {
      const [x0, y0] = h[i], [x1, y1] = h[(i + 1) % h.length];
      const len = Math.hypot(x1 - x0, y1 - y0);
      if (len < 1e-9) continue;
      const nx = (y0 - y1) / len, ny = (x1 - x0) / len;
      let aMin = Infinity, aMax = -Infinity, bMin = Infinity, bMax = -Infinity;
      for (const [x, y] of ha) { const d = x * nx + y * ny; if (d < aMin) aMin = d; if (d > aMax) aMax = d; }
      for (const [x, y] of hb) { const d = x * nx + y * ny; if (d < bMin) bMin = d; if (d > bMax) bMax = d; }
      least = Math.min(least, Math.min(aMax, bMax) - Math.max(aMin, bMin));
    }
  }
  return least;
}
type Box2 = { x0: number; x1: number; y0: number; y1: number };
function boxOfPoints(pts: readonly (readonly [number, number])[]): Box2 {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return { x0, x1, y0, y1 };
}
/**
 * How far two drawn boxes overlap, in points: the smaller of their overlap across and down.
 * Negative when they are apart, by the gap in the axis that separates them.
 */
function drawnBoxOverlap(l: readonly (readonly [number, number])[], r: readonly (readonly [number, number])[]): number {
  const a = boxOfPoints(l), b = boxOfPoints(r);
  return Math.min(Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
}
/**
 * A shoulder's drawn silhouette overlaps the shirt's by at least this, in points (separating-axis depth of the two
 * outlined silhouettes), on every look and row, at rest and on the widest reaches both ways (#663 review, BLOCKER-1:
 * a sideways reach pushed the sleeve clear of the shirt, with sea showing between them).
 */
const SHOULDER_OVERLAP_MIN_PT = 1;
let shoulderOverlapMin = Infinity;
/**
 * The drawn shoe boxes overlap by at least this on every look and row. At the #654 head the smallest
 * overlap over every look, row and shell count is 3.2 pt across (5.6 pt down), and the largest pair box
 * is 59 × 34 pt (iPad mini upright).
 */
const SHOE_OVERLAP_MIN_PT = 1;
let shoeOverlapMin = Infinity;

/** Every saved wardrobe choice, one at a time over the default look, and the heaviest combinations. */
const ALL_LOOKS: readonly [string, IslanderLook][] = [
  ['default', defaultLook],
  ...hairStyles.map(v => [`hair:${v}`, { ...defaultLook, hairStyle: v }] as [string, IslanderLook]),
  ...hats.map(v => [`hat:${v}`, { ...defaultLook, hat: v }] as [string, IslanderLook]),
  ...outfits.map(v => [`outfit:${v}`, { ...defaultLook, outfit: v }] as [string, IslanderLook]),
  ...tops.map(v => [`mix-top:${v}`, { ...defaultLook, outfit: 'mix' as const, top: v, bottom: 'shorts' as const }] as [string, IslanderLook]),
  ...bottoms.map(v => [`mix-bottom:${v}`, { ...defaultLook, outfit: 'mix' as const, top: 'tee' as const, bottom: v }] as [string, IslanderLook]),
  ...accessories.map(v => [`acc:${v}`, { ...defaultLook, accessory: v }] as [string, IslanderLook]),
  ...builds.map(v => [`build:${v}`, { ...defaultLook, build: v }] as [string, IslanderLook]),
  ...presentations.map(v => [`pres:${v}`, { ...defaultLook, presentation: v }] as [string, IslanderLook]),
  ...brows.map(v => [`brows:${v}`, { ...defaultLook, brows: v }] as [string, IslanderLook]),
  ...lashes.map(v => [`lashes:${v}`, { ...defaultLook, lashes: v }] as [string, IslanderLook]),
  ...freckles.map(v => [`freckles:${v}`, { ...defaultLook, freckles: v }] as [string, IslanderLook]),
  ...cheeks.map(v => [`cheeks:${v}`, { ...defaultLook, cheeks: v }] as [string, IslanderLook]),
  ...shoes.map(v => [`shoes:${v}`, { ...defaultLook, shoes: v }] as [string, IslanderLook]),
  ['worst:widehat+curls+glasses+pack+boots', { ...defaultLook, hat: 'woven-sunhat', hairStyle: 'curls', accessory: 'glasses', shoes: 'boots', outfit: 'comet-gown', build: 'boy' }],
  ['worst:sunhat+afro-puffs+pack', { ...defaultLook, hat: 'sunhat', hairStyle: 'afro-puffs', accessory: 'backpack', shoes: 'rain-boots' }],
  ['worst:flower-crown+top-knot', { ...defaultLook, hat: 'flower-crown', hairStyle: 'top-knot', accessory: 'coder-headset' }],
];

describe('Shell Song 3D (SS1.11): child\'s saved Islander and 3D Mina placement & zero overlap on all 17 rows', () => {
  it('seats every saved Islander wardrobe choice cross-legged on the wet sand with face in view, never overlapping shells, touch areas, dots or Mina, and never costumed by star unlocks', () => {
    const world = theWorld();
    const looks = ALL_LOOKS;

    const faults: string[] = [];
    for (const [label, look] of looks) {
      world.setIslanderLook(look);
      // Verify front face mesh is built ({ face: true }).
      let headMeshes = 0;
      world.islander.rig.head.traverse(o => { if ((o as Mesh).isMesh) headMeshes++; });
      if (headMeshes < 3) faults.push(`${label}: missing front face mesh (headMeshes=${headMeshes})`);

      // Every wardrobe choice tested across ALL 17 layout rows.
      for (const row of SONG3D_WINDOWS) {
        for (const count of label === 'default' ? SONG3D_SHELL_COUNTS : [3, 6] as const) {
          const layout = layoutOf(row, count, 'world');
          world.update(frameOf(layout, { phase: 'turn', reducedMotion: false, reach: null }));
          const f = world.framing!;
          const strip = seatBounds(layout, f);
          const dots = dotsRectOf(layout);
          const islBox = projectedExtents(world, world.islander.rig.root);
          const minaBox = projectedExtents(world, world.mina.root);

          // Inside the scene strip (below bar, HUD & dots, above every shell).
          if (!insideRect(islBox, strip) && !inFlank(islBox, f, 'left')) faults.push(`${label} ${row.name} ${count}: Islander ${JSON.stringify(islBox)} outside scene strip ${JSON.stringify(strip)}`);
          if (islBox.minY <= f.barBottom || overlapsRect(islBox, layout.bar) || overlapsRect(islBox, dots) || overlapsRect(islBox, layout.hud.line)) {
            faults.push(`${label} ${row.name}: Islander crosses bar/HUD/dots (${islBox.minY.toFixed(1)} <= ${f.barBottom})`);
          }
          if (overlapsBox(islBox, minaBox)) faults.push(`${label} ${row.name}: Islander overlaps Mina`);
          const [palmL, palmR] = palmBoxes(world);
          if (overlapsBox(islBox, palmL) || overlapsBox(islBox, palmR)) faults.push(`${label} ${row.name}: Islander overlaps palm`);

          // Seated cross-legged on the wet sand: root base sits on sand (between shore and sceneBottom),
          // knees out wide and no higher than hips, shins within 30° of horizontal, soles angled down, toes low.
          const seatScreenY = world.islander.rig.root.parent!.position.z * Math.SQRT1_2;
          if (!inFlank(islBox, f, 'left') && !(seatScreenY > f.shore && seatScreenY <= strip.y + strip.height)) faults.push(`${label} ${row.name}: Islander seat ${seatScreenY.toFixed(1)} not on wet sand (${f.shore}..${f.sceneBottom})`);
          world.islander.rig.root.updateMatrixWorld(true);
          const hipL = new Vector3().setFromMatrixPosition(world.islander.rig.thighL.matrixWorld);
          const hipR = new Vector3().setFromMatrixPosition(world.islander.rig.thighR.matrixWorld);
          const kneeL = new Vector3().setFromMatrixPosition(world.islander.rig.shinL.matrixWorld);
          const kneeR = new Vector3().setFromMatrixPosition(world.islander.rig.shinR.matrixWorld);
          const shinDirL = new Vector3(0, -1, 0).transformDirection(world.islander.rig.shinL.matrixWorld);
          const shinDirR = new Vector3(0, -1, 0).transformDirection(world.islander.rig.shinR.matrixWorld);
          if (!(kneeL.y <= hipL.y + 1e-3 && kneeR.y <= hipR.y + 1e-3)) {
            faults.push(`${label}: knees (${kneeL.y.toFixed(2)}, ${kneeR.y.toFixed(2)}) above hips (${hipL.y.toFixed(2)}, ${hipR.y.toFixed(2)})`);
          }
          if (!(Math.abs(kneeL.x - kneeR.x) > 2 * Math.abs(hipL.x - hipR.x))) {
            faults.push(`${label}: knees not splayed wider than hips (${Math.abs(kneeL.x - kneeR.x).toFixed(2)} vs ${Math.abs(hipL.x - hipR.x).toFixed(2)})`);
          }
          if (!(Math.abs(shinDirL.y) <= 0.5 && Math.abs(shinDirR.y) <= 0.5)) {
            faults.push(`${label}: shins steeper than 30° from horizontal (y=${shinDirL.y.toFixed(2)}, ${shinDirR.y.toFixed(2)})`);
          }
          // Measure each shoe's actual drawn mesh on screen (shin lit-mesh vertices below local y = -0.335
          // projected through the real 45° camera) rather than only the toe direction vector:
          // - each shoe's drawn principal axis lies within 45° of horizontal (accepted soles-together feet
          //   measure 35.5°–43.2°; shin-roll upright block, round 2's bars, and review 1's "V" all exceed 48°);
          // - the drawn pair's combined long axis lies within 30° of horizontal and is at least 1.5× wider than tall.
          const pcaHorizDeg = (pts: readonly [number, number][]) => {
            let mx = 0, my = 0;
            for (const [x, y] of pts) { mx += x; my += y; }
            mx /= pts.length; my /= pts.length;
            let cxx = 0, cxy = 0, cyy = 0;
            for (const [x, y] of pts) { const dx = x - mx, dy = y - my; cxx += dx * dx; cxy += dx * dy; cyy += dy * dy; }
            const ang = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
            const deg = Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang))) * (180 / Math.PI);
            return deg > 90 ? 180 - deg : deg;
          };
          const shoePtsL = projectShoeMesh(world.islander.rig.shinL);
          const shoePtsR = projectShoeMesh(world.islander.rig.shinR);
          const shoeDegL = pcaHorizDeg(shoePtsL);
          const shoeDegR = pcaHorizDeg(shoePtsR);
          if (!(shoeDegL <= 45 && shoeDegR <= 45)) {
            faults.push(`${label} ${row.name}: drawn shoe stands upright on screen (L=${shoeDegL.toFixed(1)}°, R=${shoeDegR.toFixed(1)}°)`);
          }
          const hwOf = (pts: readonly [number, number][]) => {
            let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
            for (const [x, y] of pts) {
              if (x < x0) x0 = x; if (x > x1) x1 = x;
              if (y < y0) y0 = y; if (y > y1) y1 = y;
            }
            return (y1 - y0) / Math.max(1e-6, x1 - x0);
          };
          const hwL = hwOf(shoePtsL);
          const hwR = hwOf(shoePtsR);
          if (!(hwL <= 0.9 && hwR <= 0.9)) {
            faults.push(`${label} ${row.name}: drawn shoe box taller than 0.9x its width (L=${hwL.toFixed(2)}, R=${hwR.toFixed(2)})`);
          }
          const bothShoes = [...shoePtsL, ...shoePtsR];
          const pairDeg = pcaHorizDeg(bothShoes);
          let fMinX = Infinity, fMaxX = -Infinity, fMinY = Infinity, fMaxY = -Infinity;
          for (const [x, y] of bothShoes) {
            if (x < fMinX) fMinX = x; if (x > fMaxX) fMaxX = x;
            if (y < fMinY) fMinY = y; if (y > fMaxY) fMaxY = y;
          }
          const pairRatio = (fMaxX - fMinX) / Math.max(1e-6, fMaxY - fMinY);
          if (!(pairDeg <= 30 && pairRatio >= 1.5)) {
            faults.push(`${label} ${row.name}: drawn feet pair reads as an upright block (angle=${pairDeg.toFixed(1)}°, ratio=${pairRatio.toFixed(2)})`);
          }
          // SF-A (#654 review): the two drawn shoe boxes overlap, so the soles meet in the lap. A shin turned
          // unevenly, with one leg stuck out straight, pulls its shoe clear of the other and fails here.
          const shoeOverlap = drawnBoxOverlap(shoePtsL, shoePtsR);
          shoeOverlapMin = Math.min(shoeOverlapMin, shoeOverlap);
          if (!(shoeOverlap >= SHOE_OVERLAP_MIN_PT)) {
            faults.push(`${label} ${row.name} ${count}: drawn shoe boxes don't overlap (${shoeOverlap.toFixed(1)} pt < ${SHOE_OVERLAP_MIN_PT} pt; pair ${(fMaxX - fMinX).toFixed(1)} × ${(fMaxY - fMinY).toFixed(1)} pt)`);
          }
          // Every skirt and dress look in the wardrobe must read as a low seated lap (not a tall column).
          if (islanderStyle(look).skirt !== null) {
            const hipMeshes = world.islander.rig.hips.children.filter((c): c is Mesh => (c as Mesh).isMesh);
            let hipMinY = Infinity, hipMaxY = -Infinity;
            for (const hm of hipMeshes) {
              const hb = projectedExtents(world, hm);
              if (hb.minY < hipMinY) hipMinY = hb.minY;
              if (hb.maxY > hipMaxY) hipMaxY = hb.maxY;
            }
            const islH = islBox.maxY - islBox.minY;
            const hipH = hipMaxY - hipMinY;
            if (!(hipH <= 0.315 * islH)) {
              faults.push(`${label} ${row.name}: dress hip mesh reads as a tall column (${hipH.toFixed(1)} pt > 31.5% of ${islH.toFixed(1)} pt)`);
            }
          }

          // Face turned toward the camera and inside the strip.
          world.islander.rig.head.updateWorldMatrix(true, false);
          const facing = new Vector3(0, 0, -1).transformDirection(world.islander.rig.head.matrixWorld);
          if (!(facing.z > 0.8 && facing.y > 0.15)) faults.push(`${label} ${row.name}: face not angled toward 45° camera (${facing.toArray().map(n => n.toFixed(2))})`);

          // Zero overlap with every shell's drawn mesh, area, and hit rect.
          for (let slot = 0; slot < count; slot++) {
            const spot = layout.shells[slot];
            const shellBox = projectedExtents(world, world.shells[slot].group);
            if (overlapsRect(islBox, spot.area) || overlapsRect(islBox, spot.hit) || overlapsBox(islBox, shellBox)) {
              faults.push(`${label} ${row.name} ${count}: Islander overlaps shell ${slot}`);
            }
          }
        }
      }
    }
    expect(faults).toEqual([]);
    expect(shoeOverlapMin).toBeGreaterThanOrEqual(SHOE_OVERLAP_MIN_PT);

    // Never costume the Islander with star unlocks: changing Mina's outfit never changes a single Islander vertex or colour.
    world.setIslanderLook(defaultLook);
    world.update(frameOf(layoutOf(IPHONE), { outfit: 'island' }));
    const snapIslander = () => {
      const out: number[] = [];
      world.islander.rig.root.traverse(o => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        const p = m.geometry.getAttribute('position'), c = m.geometry.getAttribute('color');
        out.push(p.count, p.getX(0), p.getY(0), c ? c.getX(0) : -1);
      });
      return out;
    };
    const base = snapIslander();
    for (const outfit of outfitIds) {
      world.update(frameOf(layoutOf(IPHONE), { outfit }));
      expect(snapIslander(), `outfit ${outfit} must not touch Islander`).toEqual(base);
    }
  });

  it('SF-A: fails when a shin is turned unevenly so one leg sticks out straight and the shoes come apart', () => {
    // The planted break: the left shin unfolds part way and rolls out (2.47, 0.52, 1.39 → 2.90, 0.70, 1.45),
    // the right one stays as seated. On iPad mini upright the pair's box grows from 59 × 34 to about 70 × 43 pt,
    // still wide and low enough for the pair checks above, but the two shoes no longer touch.
    const world = theWorld();
    world.setIslanderLook(defaultLook);
    const row = SONG3D_WINDOWS.find(r => r.width === 744 && r.height === 1133)!;
    const layout = layoutOf(row, 6, 'world');
    world.update(frameOf(layout, { phase: 'turn', reducedMotion: false, reach: null }));
    world.scene.updateMatrixWorld(true);
    const seated = drawnBoxOverlap(projectShoeMesh(world.islander.rig.shinL), projectShoeMesh(world.islander.rig.shinR));
    expect(seated).toBeGreaterThanOrEqual(SHOE_OVERLAP_MIN_PT);
    const kept = world.islander.rig.shinL.rotation.clone();
    try {
      world.islander.rig.shinL.rotation.set(2.9, 0.7, 1.45);
      world.scene.updateMatrixWorld(true);
      const l = projectShoeMesh(world.islander.rig.shinL), r = projectShoeMesh(world.islander.rig.shinR);
      const pair = boxOfPoints([...l, ...r]);
      expect(pair.x1 - pair.x0).toBeGreaterThan(68);
      expect(pair.y1 - pair.y0).toBeGreaterThan(41);
      // The old pair-shape check alone would let it through: still at least 1.5× wider than tall.
      expect((pair.x1 - pair.x0) / (pair.y1 - pair.y0)).toBeGreaterThanOrEqual(1.5);
      expect(drawnBoxOverlap(l, r)).toBeLessThan(SHOE_OVERLAP_MIN_PT);
      expect(drawnBoxOverlap(l, r)).toBeLessThan(0);
    } finally {
      world.islander.rig.shinL.rotation.copy(kept);
    }
  });

  it('keeps each shoulder seated in the shirt on every look and row, at rest and on the widest reaches both ways', () => {
    // The widest reaches: the outer shells of each row, to the far left and the far right, with 3 and with 6 shells.
    const reachesOf = (count: 3 | 6) => (count === 3 ? [0, 2] : [0, 2, 3, 5]);
    const world = theWorld();
    const faults: string[] = [];
    for (const [label, look] of ALL_LOOKS) {
      world.setIslanderLook(look);
      for (const row of SONG3D_WINDOWS) {
        for (const count of [3, 6] as const) {
          const layout = layoutOf(row, count, 'world');
          const poses: [string, Song3DStageFrame['reach']][] = [
            ...(count === 6 ? [['rest', null] as [string, Song3DStageFrame['reach']]] : []),
            ...reachesOf(count).map(slot => [`reach ${slot}`, { slot, strength: 1 }] as [string, Song3DStageFrame['reach']]),
          ];
          for (const [pose, reach] of poses) {
            world.update(frameOf(layout, { phase: 'turn', reducedMotion: false, reach }));
            world.scene.updateMatrixWorld(true);
            const rig = world.islander.rig;
            const torso = projectTorso(rig.spine);
            for (const [side, arm] of [['left', rig.armL], ['right', rig.armR]] as const) {
              const overlap = silhouetteOverlap(projectShoulder(arm), torso);
              shoulderOverlapMin = Math.min(shoulderOverlapMin, overlap);
              if (!(overlap >= SHOULDER_OVERLAP_MIN_PT)) {
                faults.push(`${label} ${row.name} ${count} ${pose}: ${side} shoulder comes off the shirt (${overlap.toFixed(1)} pt < ${SHOULDER_OVERLAP_MIN_PT} pt)`);
              }
            }
          }
        }
      }
    }
    expect(faults.slice(0, 12)).toEqual([]);
    expect(faults.length).toBe(0);
    expect(shoulderOverlapMin).toBeGreaterThanOrEqual(SHOULDER_OVERLAP_MIN_PT);
  });

  it('BLOCKER-1: fails when a sideways reach pushes the shoulder out of the shirt, as the first board showed', () => {
    // The planted break: on the widest reach to the far right on a turned phone, the reaching shoulder goes back to
    // where SS1.11 put it: its rest place plus 0.14 rig units along the whole reach direction in spine space, sideways
    // included (about 0.13 out, #663 review), with no inward pull and the joint, not the shoulder's round cap, held.
    const world = theWorld();
    world.setIslanderLook(defaultLook);
    const row = SONG3D_WINDOWS.find(r => r.width === 844 && r.height === 390)!;
    const layout = layoutOf(row, 6, 'world');
    world.update(frameOf(layout, { phase: 'turn', reducedMotion: false, reach: { slot: 5, strength: 1 } }));
    world.scene.updateMatrixWorld(true);
    const rig = world.islander.rig;
    const seated = silhouetteOverlap(projectShoulder(rig.armL), projectTorso(rig.spine));
    expect(seated).toBeGreaterThanOrEqual(SHOULDER_OVERLAP_MIN_PT);
    const kept = rig.armL.position.clone();
    try {
      // At full reach the arm points straight along the reach: its -y axis, in spine space.
      const along = new Vector3(0, -1, 0).applyQuaternion(rig.armL.quaternion);
      rig.armL.position.fromArray(world.islander.armLRest).addScaledVector(along, 0.14);
      world.scene.updateMatrixWorld(true);
      expect(silhouetteOverlap(projectShoulder(rig.armL), projectTorso(rig.spine))).toBeLessThan(0);
    } finally {
      rig.armL.position.copy(kept);
    }
  });

  it('reaches the Islander\'s nearer hand toward every tapped shell on the child\'s turn without covering it or drawing in front of it, and drops reach under Reduce Motion', () => {
    const world = theWorld();
    world.setIslanderLook({ ...defaultLook, hat: 'woven-sunhat' });
    const faults: string[] = [];

    for (const row of SONG3D_WINDOWS) {
      for (const count of [3, 6] as const) {
        const layout = layoutOf(row, count, 'world');
        world.update(frameOf(layout, { phase: 'turn', reducedMotion: false, reach: null }));
        const restIsl = projectedExtents(world, world.islander.rig.root);
        const restIslH = restIsl.maxY - restIsl.minY;
        const { X: rx0, Y: ry0 } = windowRows(world);
        const handTipOf = (fore: Object3D): [number, number] => {
          fore.updateWorldMatrix(true, false);
          const p = new Vector3(0, -0.28, 0).applyMatrix4(fore.matrixWorld);
          return [rowDot(rx0, p.x, p.y, p.z), rowDot(ry0, p.x, p.y, p.z)];
        };
        const restTipL = handTipOf(world.islander.rig.foreL);
        const restTipR = handTipOf(world.islander.rig.foreR);
        const slotTips: [number, number][] = [];

        for (let slot = 0; slot < count; slot++) {
          world.update(frameOf(layout, { phase: 'turn', reducedMotion: false, reach: { slot, strength: 1 } }));
          const f = world.framing!;
          const strip = seatBounds(layout, f);
          const islBox = projectedExtents(world, world.islander.rig.root);
          const handL = projectedExtents(world, world.islander.rig.foreL);
          const handR = projectedExtents(world, world.islander.rig.foreR);
          const tipL = handTipOf(world.islander.rig.foreL);
          const tipR = handTipOf(world.islander.rig.foreR);
          const shellBox = projectedExtents(world, world.shells[slot].group);
          const spot = layout.shells[slot];

          // Measure visible on-screen travel of the reaching hand tip (>= 25% of Islander's drawn height,
          // moving within 45° of the screen line from the resting hand toward the tapped shell).
          const movedL = Math.hypot(tipL[0] - restTipL[0], tipL[1] - restTipL[1]);
          const movedR = Math.hypot(tipR[0] - restTipR[0], tipR[1] - restTipR[1]);
          const shellCx = spot.area.x + spot.area.width / 2;
          const shellCy = spot.area.y + spot.area.height / 2;
          const dxShell = shellCx - restIsl.cx;
          const wantLeft = dxShell < 0; // armR/foreR is viewer-left (-x), armL/foreL is viewer-right (+x)
          const activeTip = wantLeft ? tipR : tipL;
          const activeRest = wantLeft ? restTipR : restTipL;
          const activeMoved = wantLeft ? movedR : movedL;
          const otherMoved = wantLeft ? movedL : movedR;
          slotTips.push(activeTip);

          if (!(activeMoved >= 0.25 * restIslH)) {
            faults.push(`${row.name} ${count} slot ${slot}: reaching hand travelled only ${activeMoved.toFixed(1)} pt (< 25% of ${restIslH.toFixed(1)} pt)`);
          }
          const mvX = activeTip[0] - activeRest[0], mvY = activeTip[1] - activeRest[1];
          const toX = shellCx - activeRest[0], toY = shellCy - activeRest[1];
          const toLen = Math.hypot(toX, toY) || 1;
          const cosAng = (mvX * toX + mvY * toY) / ((activeMoved || 1) * toLen);
          const angDeg = (Math.acos(Math.min(1, Math.max(-1, cosAng))) * 180) / Math.PI;
          if (!(angDeg < 45)) {
            faults.push(`${row.name} ${count} slot ${slot}: reach angle ${angDeg.toFixed(1)}° >= 45° toward shell`);
          }
          if (Math.abs(dxShell) > 12) {
            if (!(activeMoved > otherMoved + 2)) {
              faults.push(`${row.name} ${count} slot ${slot}: wrong hand reached (dxShell=${dxShell.toFixed(1)}, movedR=${movedR.toFixed(1)}, movedL=${movedL.toFixed(1)})`);
            }
            const distBefore = Math.hypot(activeRest[0] - shellCx, activeRest[1] - shellCy);
            const distAfter = Math.hypot(activeTip[0] - shellCx, activeTip[1] - shellCy);
            if (!(distAfter < distBefore)) {
              faults.push(`${row.name} ${count} slot ${slot}: reaching hand ended farther from shell (${distAfter.toFixed(1)} >= ${distBefore.toFixed(1)})`);
            }
          }

          // Reach never leaves the scene strip, never covers ANY shell/touch area, and never overlaps Mina or a palm.
          if (!insideRect(islBox, strip) && !inFlank(islBox, f, 'left')) faults.push(`${row.name} ${count} slot ${slot}: reaching Islander outside scene strip`);
          if (overlapsRect(islBox, spot.area) || overlapsRect(islBox, spot.hit) || overlapsBox(islBox, shellBox)) {
            faults.push(`${row.name} ${count} slot ${slot}: reach covers tapped shell`);
          }
          // Every vertex of both forearms stays strictly BEHIND the tapped shell along camera depth (never drawn in front of it).
          if (!inFlank(islBox, f, 'left') && !(handL.nearD > shellBox.farD && handR.nearD > shellBox.farD)) {
            faults.push(`${row.name} ${count} slot ${slot}: reaching hand drawn in front of shell (hand nearD=${Math.min(handL.nearD, handR.nearD).toFixed(1)} vs shell farD=${shellBox.farD.toFixed(1)})`);
          }
          const minaBox = projectedExtents(world, world.mina.root);
          if (overlapsBox(islBox, minaBox)) faults.push(`${row.name} ${count} slot ${slot}: reaching Islander overlaps Mina`);
          const [palmL, palmR] = palmBoxes(world);
          if (overlapsBox(islBox, palmL) || overlapsBox(islBox, palmR)) faults.push(`${row.name} ${count} slot ${slot}: reaching Islander overlaps palm`);
        }

        // On two-row 6-shell layouts, reaching for row 2 aims differently from row 1 directly above it.
        if (count === 6 && layout.rows === 2) {
          const dRow = Math.hypot(slotTips[2][0] - slotTips[5][0], slotTips[2][1] - slotTips[5][1]);
          if (!(dRow > 0.5)) faults.push(`${row.name}: row-1 and row-2 reaches were identical`);
        }

        // Under Reduce Motion, reach is dropped completely.
        world.update(frameOf(layout, { phase: 'turn', reducedMotion: true, reach: null }));
        const rmRest = projectedExtents(world, world.islander.rig.root);
        world.update(frameOf(layout, { phase: 'turn', reducedMotion: true, reach: { slot: 0, strength: 1 } }));
        const rmAfter = projectedExtents(world, world.islander.rig.root);
        if (Math.abs(rmAfter.minX - rmRest.minX) > 1e-6 || Math.abs(rmAfter.maxY - rmRest.maxY) > 1e-6) {
          faults.push(`${row.name}: reach was not dropped under Reduce Motion`);
        }
      }
    }
    expect(faults).toEqual([]);
  });

  it('draws 3D Mina in all four distinct star outfits on all 17 rows and all poses, with zero overlap, still singing before rest, head tilt on slip, and cheer only on cheer', () => {
    const world = theWorld();
    world.setIslanderLook(defaultLook);
    const faults: string[] = [];
    const outfitSignatures = new Set<string>();

    for (const outfit of outfitIds) {
      world.setOutfit(outfit);
      // Verify Mina's smooth purple shell, top-left spire, pink right lip, and outfit's signature colours are present.
      const tones = litTonesOf(world.mina.root);
      expect(tones.has(MINA_COLOURS.shell), `${outfit} has Mina purple shell`).toBe(true);
      expect(tones.has(MINA_COLOURS.lip), `${outfit} has Mina pink lip`).toBe(true);
      const required: Record<OutfitId, string[]> = {
        island: [MINA_COLOURS.shell, MINA_COLOURS.lip],
        sunhat: [MINA_OUTFIT_COLOURS.straw, MINA_OUTFIT_COLOURS.brim, MINA_OUTFIT_COLOURS.ribbon],
        explorer: [MINA_OUTFIT_COLOURS.maskRim, MINA_OUTFIT_COLOURS.maskLens, MINA_OUTFIT_COLOURS.snorkel],
        starlight: [MINA_OUTFIT_COLOURS.crownGold, MINA_OUTFIT_COLOURS.star, MINA_OUTFIT_COLOURS.starEdge],
      };
      for (const hex of required[outfit]) expect(tones.has(hex), `${outfit} wears ${hex}`).toBe(true);
      outfitSignatures.add([...tones].sort().join(','));

      for (const row of SONG3D_WINDOWS) {
        for (const screen of ALL_SCREENS) {
          const layout = layoutOf(row, screen === 'word' || screen === 'picture' ? 3 : 6, screen);
          for (const [phase, cheerTime, reducedMotion] of [
            ['rest', 0, false],
            ['playback', 0, false],
            ['turn', 0, false],
            ['slip', 0, false],
            ['cheer', 0.11, false],
            ['cheer', 0.35, true],
          ] as const) {
            world.update(frameOf(layout, { outfit, phase, cheerTime, reducedMotion }));
            const f = world.framing!;
            const strip = seatBounds(layout, f);
            const dots = dotsRectOf(layout);
            const minaBox = projectedExtents(world, world.mina.root);
            const islBox = projectedExtents(world, world.islander.rig.root);

            if (!insideRect(minaBox, strip) && !inFlank(minaBox, f, 'right')) faults.push(`${outfit} ${row.name} ${screen} ${phase}: Mina outside scene strip`);
            if (minaBox.minY <= f.barBottom || overlapsRect(minaBox, layout.bar) || overlapsRect(minaBox, dots) || overlapsRect(minaBox, layout.hud.line)) {
              faults.push(`${outfit} ${row.name}: Mina overlaps bar/HUD/dots`);
            }
            if (overlapsBox(minaBox, islBox)) faults.push(`${outfit} ${row.name} ${phase}: Mina overlaps Islander`);
            const [palmL, palmR] = palmBoxes(world);
            if (overlapsBox(minaBox, palmL) || overlapsBox(minaBox, palmR)) faults.push(`${outfit} ${row.name} ${phase}: Mina overlaps palm`);
            for (let slot = 0; slot < layout.shells.length; slot++) {
              const spot = layout.shells[slot];
              const shellBox = projectedExtents(world, world.shells[slot].group);
              if (overlapsRect(minaBox, spot.area) || overlapsRect(minaBox, spot.hit) || overlapsBox(minaBox, shellBox)) {
                faults.push(`${outfit} ${row.name} ${screen} ${phase}: Mina overlaps shell ${slot}`);
              }
            }
            if (layout.picture) {
              for (const pic of layout.picture.pictures) {
                if (overlapsRect(minaBox, pic) || overlapsRect(islBox, pic)) {
                  faults.push(`${outfit} ${row.name} picture: character overlaps picture rect`);
                }
              }
            }
          }
        }
      }
    }
    expect(outfitSignatures.size).toBe(4);
    expect(faults).toEqual([]);

    // Pose distinctions: sing (rest + playback) vs turn (idle) vs slip (head tilt) vs cheer (hop / still RM).
    const layout = layoutOf(IPHONE);
    world.update(frameOf(layout, { phase: 'turn' }));
    expect(world.mina.eyes.open.visible).toBe(true);
    expect(world.mina.eyes.cheer.visible).toBe(false);
    expect(world.mina.mouths.idle.visible).toBe(true);
    expect(world.mina.mouths.sing.visible).toBe(false);
    expect(world.mina.body.position.y).toBe(0);

    world.update(frameOf(layout, { phase: 'rest' }));
    expect(world.mina.eyes.open.visible).toBe(true);
    expect(world.mina.mouths.sing.visible).toBe(true);
    const restRotX = world.mina.body.rotation.x;
    world.update(frameOf(layout, { phase: 'playback' }));
    expect(world.mina.mouths.sing.visible).toBe(true);
    expect(world.mina.body.rotation.x).toBe(restRotX);
    const singMouthBox = projectedExtents(world, world.mina.mouths.sing);
    const singMouthW = singMouthBox.maxX - singMouthBox.minX;

    world.update(frameOf(layout, { phase: 'slip' }));
    expect(world.mina.eyes.open.visible).toBe(true);
    expect(world.mina.mouths.slip.visible).toBe(true);
    expect(Math.abs(world.mina.body.rotation.z)).toBeGreaterThan(0.2);

    world.update(frameOf(layout, { phase: 'cheer', cheerTime: 0.11, reducedMotion: false }));
    expect(world.mina.eyes.open.visible).toBe(false);
    expect(world.mina.eyes.cheer.visible).toBe(true);
    expect(world.mina.mouths.cheer.visible).toBe(true);
    // Cheer mouth must read as a wide beaming "D" smile (clearly wider than tall and wider than sing's "o").
    const cheerMouthBox = projectedExtents(world, world.mina.mouths.cheer);
    const cheerMouthW = cheerMouthBox.maxX - cheerMouthBox.minX;
    const cheerMouthH = cheerMouthBox.maxY - cheerMouthBox.minY;
    expect(cheerMouthW).toBeGreaterThan(cheerMouthH * 1.75);
    expect(cheerMouthW).toBeGreaterThan(singMouthW * 1.75);
    const hopA = world.mina.body.position.y;
    expect(hopA).toBeGreaterThan(0.05);
    world.update(frameOf(layout, { phase: 'cheer', cheerTime: 0.23, reducedMotion: false }));
    expect(world.mina.body.position.y).not.toBeCloseTo(hopA, 2);

    // Under Reduce Motion, cheer is a still celebratory pose (no bounce as cheerTime advances).
    world.update(frameOf(layout, { phase: 'cheer', cheerTime: 0.05, reducedMotion: true }));
    const rmCheerPos = world.mina.body.position.clone(), rmCheerRot = world.mina.body.rotation.clone();
    world.update(frameOf(layout, { phase: 'cheer', cheerTime: 0.5, reducedMotion: true }));
    expect(world.mina.body.position.toArray()).toEqual(rmCheerPos.toArray());
    expect(world.mina.body.rotation.toArray()).toEqual(rmCheerRot.toArray());
  });

  it('keeps the Islander and Mina at the exact same position and size between Sound a Word shells and its picture screen on all 17 rows', () => {
    const world = theWorld();
    const faults: string[] = [];
    for (const row of SONG3D_WINDOWS) {
      const wordLayout = layoutOf(row, 3, 'word');
      const picLayout = layoutOf(row, 3, 'picture');
      // Sound a Word keeps its lesson framing across the transition, separate from the scored board.
      const lesson = { reducedMotion: true, seatNearShells: false } as const;
      world.update(frameOf(wordLayout, { ...lesson, phase: 'turn' }));
      const islWord = projectedExtents(world, world.islander.rig.root);
      const minaWord = projectedExtents(world, world.mina.root);

      world.update(frameOf(picLayout, { ...lesson, phase: 'picture' }));
      const islPic = projectedExtents(world, world.islander.rig.root);
      const minaPic = projectedExtents(world, world.mina.root);
      // Picture screen replaces the shell field: shells, rings, sand symbols and shell shadows stay hidden.
      if (world.shells.some(s => s.group.visible || s.litRing.visible || s.guideRing.visible)) {
        faults.push(`${row.name}: shells remained visible on Sound a Word picture screen`);
      }
      if (world.scene.getObjectByName('symbols')?.visible || world.scene.getObjectByName('shadows')?.visible) {
        faults.push(`${row.name}: shell symbols/shadows remained visible on Sound a Word picture screen`);
      }

      for (const [label, a, b] of [['Islander', islWord, islPic], ['Mina', minaWord, minaPic]] as const) {
        if (Math.hypot(a.cx - b.cx, a.cy - b.cy) > 1e-4 || Math.abs((a.maxY - a.minY) - (b.maxY - b.minY)) > 1e-4) {
          faults.push(`${row.name} ${label} moved between word and picture screens`);
        }
      }
    }
    expect(faults).toEqual([]);
  });

  it('uses spare scene space in portrait and on a sideways tablet while keeping lesson framing', () => {
    const world = theWorld();
    try {
      const bounds = () => [world.islander.rig.root, world.mina.root].map(model => projectedExtents(world, model));
      for (const [width, height] of [[393, 852], [820, 1180], [320, 568], [1180, 820]]) {
        const layout = song3DLayout(width, height, { top: 0, bottom: 0, left: 0, right: 0 }, 1, 3, 'world');
        world.update(frameOf(layout, { reducedMotion: true, seatNearShells: false }));
        expect(world.framing!.seatAdvance).toBe(0);
        const before = bounds();
        world.update(frameOf(layout, { reducedMotion: true, seatNearShells: true }));
        const advance = world.framing!.seatAdvance;
        if (width === 393) expect(advance).toBeGreaterThan(100);
        if (width === 1180) expect(advance).toBeGreaterThan(80);
        for (const [index, after] of bounds().entries()) {
          const previous = before[index];
          expect(after.maxY - previous.maxY).toBeCloseTo(advance, 3);
          expect(after.minY - previous.minY).toBeCloseTo(advance, 3);
          expect(after.maxY).toBeLessThan(layout.shells[0].area.y - 8);
        }
      }
    } finally {
      world.dispose();
    }
  });

  const sidewaysWindows = [
    { name: '852×393 web', width: 852, height: 393, insets: { top: 0, bottom: 0, left: 0, right: 0 } },
    { name: '852×393 iPhone', width: 852, height: 393, insets: { top: 0, bottom: 21, left: 59, right: 59 } },
    SONG3D_WINDOWS.find(row => row.width === 844 && row.height === 390)!,
  ];
  const otherSidewaysPhones = SONG3D_WINDOWS.filter(row =>
    row.rows === 1 && row.name.startsWith('Phone sideways') && row.width !== 844,
  );
  it.each([
    ...sidewaysWindows.flatMap(window => SONG3D_SHELL_COUNTS.map(count => ({ ...window, count }))),
    ...otherSidewaysPhones.flatMap(window => [5, 6].map(count => ({ ...window, count }))),
  ])(
    'fits both figures beside or above $count shells on $name through the real poses',
    ({ width, height, insets, count }) => {
      const world = theWorld();
      world.setIslanderLook(defaultLook);
      world.setOutfit('island');
      const layout = song3DLayout(width, height, insets, 1, count, 'world');
      world.update(frameOf(layout, { phase: 'rest', seatNearShells: false }));
      const models = [world.islander.rig.root, world.mina.root] as const;
      const drawnHeight = (box: Box) => box.maxY - box.minY;
      const before = models.map(model => drawnHeight(projectedExtents(world, model)));
      const dots = dotsRectOf(layout);
      let usesFlanks = false;
      for (const phase of ['rest', 'playback', 'turn', 'slip', 'cheer'] as const) {
        world.update(frameOf(layout, { phase, cheerTime: 0.11, reach: phase === 'turn' ? { slot: 0 } : null }));
        const f = world.framing!;
        const [isl, mina] = models.map(model => projectedExtents(world, model));
        const pairs = [inFlank(isl, f, 'left'), inFlank(mina, f, 'right')];
        if (phase === 'rest') {
          usesFlanks = pairs[0];
          if (width === 852 && count <= 4) expect(usesFlanks).toBe(true);
          if (width === 852 && insets.bottom === 21 && count === 6) expect(usesFlanks).toBe(false);
          const gain = usesFlanks ? 1.1 : 1.08;
          expect(drawnHeight(isl)).toBeGreaterThanOrEqual(gain * before[0] - 1e-6);
          expect(drawnHeight(mina)).toBeGreaterThanOrEqual(gain * before[1] - 1e-6);
          if (usesFlanks) expect(drawnHeight(mina)).toBeLessThanOrEqual(0.8 * drawnHeight(isl) + 1e-6);
        }
        expect(pairs, phase).toEqual([usesFlanks, usesFlanks]);
        expect(overlapsBox(isl, mina)).toBe(false);
        for (const box of [isl, mina]) {
          if (!usesFlanks) expect(insideRect(box, seatBounds(layout, f))).toBe(true);
          expect(overlapsRect(box, dots)).toBe(false);
          expect(overlapsRect(box, layout.controls)).toBe(false);
          for (const shell of layout.shells) {
            expect(overlapsRect(box, shell.area)).toBe(false);
            expect(overlapsRect(box, shell.hit)).toBe(false);
          }
          for (const palm of palmBoxes(world)) expect(overlapsBox(box, palm)).toBe(false);
        }
      }
    },
  );

  it('sizes the Islander around 135–145 pt on the 393×852 upright phone (Mina ~0.65×) with zero palm overlap across all 17 rows', () => {
    const world = theWorld();
    world.setIslanderLook(defaultLook);
    world.setOutfit('island');

    const iphone15 = song3DLayout(393, 852, { top: 59, bottom: 34, left: 0, right: 0 }, 1, 6, 'world');
    world.update(frameOf(iphone15, { phase: 'turn', reducedMotion: true }));
    const isl393 = projectedExtents(world, world.islander.rig.root);
    const mina393 = projectedExtents(world, world.mina.root);
    const islH = isl393.maxY - isl393.minY;
    const minaH = mina393.maxY - mina393.minY;
    const ratio = minaH / islH;
    console.log('393x852 character sizes (pt):', { islH: Number(islH.toFixed(1)), minaH: Number(minaH.toFixed(1)), ratio: Number(ratio.toFixed(3)) });
    expect(islH).toBeGreaterThanOrEqual(135);
    expect(islH).toBeLessThanOrEqual(145);
    expect(ratio).toBeGreaterThanOrEqual(0.58);
    expect(ratio).toBeLessThanOrEqual(0.72);

    // Every row has clear separation from both palms for both characters (with widest hat & tallest outfit),
    // and neither palm is ever shorter than the seated child on any of the 17 rows.
    const faults: string[] = [];
    for (const row of SONG3D_WINDOWS) {
      world.setIslanderLook(defaultLook);
      world.setOutfit('island');
      world.update(frameOf(layoutOf(row, 6, 'world'), { phase: 'turn', reducedMotion: true }));
      const [palmL0, palmR0] = palmBoxes(world);
      const isl0 = projectedExtents(world, world.islander.rig.root);
      const islH0 = isl0.maxY - isl0.minY;
      const pLH = palmL0.maxY - palmL0.minY;
      const pRH = palmR0.maxY - palmR0.minY;
      if (!inFlank(isl0, world.framing!, 'left') && !(palmL0.minY <= isl0.minY && pLH >= islH0)) {
        faults.push(`${row.name}: left palm shorter than seated child (crown diff ${(isl0.minY - palmL0.minY).toFixed(1)} pt, height diff ${(pLH - islH0).toFixed(1)} pt)`);
      }
      if (!inFlank(isl0, world.framing!, 'left') && !(palmR0.minY <= isl0.minY && pRH >= islH0)) {
        faults.push(`${row.name}: right palm shorter than seated child (crown diff ${(isl0.minY - palmR0.minY).toFixed(1)} pt, height diff ${(pRH - islH0).toFixed(1)} pt)`);
      }

      world.setIslanderLook({ ...defaultLook, hat: 'woven-sunhat', hairStyle: 'curls' });
      world.setOutfit('starlight');
      world.update(frameOf(layoutOf(row, 6, 'world'), { phase: 'cheer', cheerTime: 0.11, reducedMotion: false }));
      const [palmL, palmR] = palmBoxes(world);
      const islBox = projectedExtents(world, world.islander.rig.root);
      const minaBox = projectedExtents(world, world.mina.root);
      if (overlapsBox(islBox, palmL) || overlapsBox(islBox, palmR)) faults.push(`${row.name}: Islander overlaps palm`);
      if (overlapsBox(minaBox, palmL) || overlapsBox(minaBox, palmR)) faults.push(`${row.name}: Mina overlaps palm`);
    }
    expect(faults).toEqual([]);
  });

  it('keeps both eyes and the smile unobstructed by every hat brim from the 45° camera', () => {
    const world = theWorld();
    const layout = layoutOf(IPHONE, 6, 'world');
    const toCamera = new Vector3(0, SIN_PITCH, COS_PITCH).normalize();
    const v0 = new Vector3(), v1 = new Vector3(), v2 = new Vector3();
    const faults: string[] = [];

    for (const hat of hats) {
      world.setIslanderLook({ ...defaultLook, hat, hairStyle: 'curls' });
      world.update(frameOf(layout, { phase: 'rest', reducedMotion: false }));
      world.scene.updateMatrixWorld(true);
      const head = world.islander.rig.head;
      // head.children[0] is the lit head+hair+hat mesh; head.children[1] is its ink hull; head.children[2] is the face mesh.
      const occluders = head.children.slice(0, 2).filter((o): o is Mesh => (o as Mesh).isMesh);
      const landmarks: [string, Vector3][] = [
        ['leftEye', islanderFaceLocal(-0.072, 0.148, 0.018).applyMatrix4(head.matrixWorld)],
        ['rightEye', islanderFaceLocal(0.072, 0.148, 0.018).applyMatrix4(head.matrixWorld)],
        ['smile', islanderFaceLocal(0, 0.07, 0.016).applyMatrix4(head.matrixWorld)],
      ];
      for (const [mark, orig] of landmarks) {
        for (const mesh of occluders) {
          const pos = mesh.geometry.getAttribute('position');
          const idx = mesh.geometry.getIndex();
          const n = idx ? idx.count : pos.count;
          for (let i = 0; i < n; i += 3) {
            const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2;
            v0.fromBufferAttribute(pos, i0).applyMatrix4(mesh.matrixWorld);
            v1.fromBufferAttribute(pos, i1).applyMatrix4(mesh.matrixWorld);
            v2.fromBufferAttribute(pos, i2).applyMatrix4(mesh.matrixWorld);
            const hit = rayTriHit(orig, toCamera, v0, v1, v2);
            if (hit !== null && hit > 0.5) {
              faults.push(`hat:${hat} occludes ${mark} at distance ${hit.toFixed(2)} pt toward camera`);
              break;
            }
          }
        }
      }
    }
    expect(faults).toEqual([]);
  });

  it('resumes surf and weather continuously from where they froze after rest and playback with no jump, and skips look-key churn on identical references', () => {
    const world = new ShoreWorld({
      atmosphere: { timeOfDay: 'day', weather: 'rain' },
      islanderLook: defaultLook,
      outfit: 'island',
    });
    const layout = layoutOf(IPHONE, 4, 'world');
    const foam = world.scene.getObjectByName('foam') as Mesh;
    const weather = world.scene.getObjectByName('weather') as InstancedMesh;
    const dropPos = () => {
      const m = new Matrix4(), p = new Vector3();
      weather.getMatrixAt(0, m);
      return p.setFromMatrixPosition(m);
    };

    // Running turn up to t = 2.0, enter rest at t = 2.0, then hold across 1.0 s rest + 4.0 s playback (t = 2.0 -> 7.0).
    world.update(frameOf(layout, { atmosphere: { timeOfDay: 'day', weather: 'rain' }, phase: 'turn', clock: 2.0 }));
    const frozenFoamX = foam.position.x, frozenFoamZ = foam.position.z;
    const frozenDrop = dropPos();

    world.update(frameOf(layout, { atmosphere: { timeOfDay: 'day', weather: 'rain' }, phase: 'rest', clock: 2.0 }));
    world.update(frameOf(layout, { atmosphere: { timeOfDay: 'day', weather: 'rain' }, phase: 'rest', clock: 2.5 }));
    world.update(frameOf(layout, { atmosphere: { timeOfDay: 'day', weather: 'rain' }, phase: 'playback', clock: 7.0 }));
    expect(foam.position.x).toBe(frozenFoamX);
    expect(foam.position.z).toBe(frozenFoamZ);
    expect(dropPos().distanceTo(frozenDrop)).toBe(0);

    // First frame back on the child's turn (t = 7.016): surf and rain resume from where they froze, with zero jump!
    world.update(frameOf(layout, { atmosphere: { timeOfDay: 'day', weather: 'rain' }, phase: 'turn', clock: 7.016 }));
    expect(Math.abs(foam.position.x - frozenFoamX)).toBeLessThan(0.05);
    expect(Math.abs(foam.position.z - frozenFoamZ)).toBeLessThan(0.05);
    expect(dropPos().distanceTo(frozenDrop)).toBeLessThan(0.05);

    // Next frame (t = 7.032): advances smoothly by one 16 ms step, not 5 s.
    world.update(frameOf(layout, { atmosphere: { timeOfDay: 'day', weather: 'rain' }, phase: 'turn', clock: 7.032 }));
    const stepDist = dropPos().distanceTo(frozenDrop);
    expect(stepDist).toBeGreaterThan(0.5);
    expect(stepDist).toBeLessThan(8);

    // Reference-equality fast path: passing the same IslanderLook reference never rebuilds the rig.
    const sameRig = world.islander;
    for (let i = 0; i < 10; i++) world.update(frameOf(layout, { islanderLook: defaultLook, phase: 'turn', clock: 7.1 + i * 0.016 }));
    expect(world.islander).toBe(sameRig);

    world.dispose();
  });
});

describe('Shell Song 3D (SS1.11): real frame-diff stillness during rest and playback (zero PlayScene bleed)', () => {
  it('renders zero changed pixels across the entire arena during the 1.0 s rest, even with running clock, active rain/leaves, and animated PlayScene behind', () => {
    const world = new ShoreWorld({
      atmosphere: { timeOfDay: 'day', weather: 'rain' },
      islanderLook: { ...defaultLook, hat: 'sunhat', hairStyle: 'curls' },
      outfit: 'starlight',
    });
    const layout = layoutOf(IPHONE, 4, 'world');

    // Enter rest at t = 2.0 (as if transitioning from turn); clock advances through 1.0 s rest, PlayScene moves every frame.
    world.update(frameOf(layout, { atmosphere: { timeOfDay: 'day', weather: 'rain' }, phase: 'rest', clock: 2.0, reach: { slot: 1, strength: 1 } }));
    const base = rasterizeRealScene(world, 0.0, 0.5);

    for (const dt of [0.25, 0.5, 0.75, 1.0]) {
      world.update(frameOf(layout, { atmosphere: { timeOfDay: 'day', weather: 'rain' }, phase: 'rest', clock: 2.0 + dt, reach: { slot: 2, strength: 1 } }));
      const next = rasterizeRealScene(world, dt * 3, 0.5);
      let changed = 0;
      for (let i = 0; i < base.rgba.length; i += 4) {
        if (base.rgba[i] !== next.rgba[i] || base.rgba[i + 1] !== next.rgba[i + 1] || base.rgba[i + 2] !== next.rgba[i + 2]) changed++;
      }
      expect(changed, `rest +${dt}s must have zero changed pixels`).toBe(0);
    }

    // Same check with falling leaves on a night sky (verifying opaque GL coverage prevents PlayScene fireflies bleeding through).
    world.update(frameOf(layout, { atmosphere: { timeOfDay: 'night', weather: 'leaves' }, phase: 'rest', clock: 5.0 }));
    const night0 = rasterizeRealScene(world, 1.0, 0.5);
    world.update(frameOf(layout, { atmosphere: { timeOfDay: 'night', weather: 'leaves' }, phase: 'rest', clock: 6.0 }));
    const night1 = rasterizeRealScene(world, 9.7, 0.5);
    let nightChanged = 0;
    for (let i = 0; i < night0.rgba.length; i += 4) {
      if (night0.rgba[i] !== night1.rgba[i] || night0.rgba[i + 1] !== night1.rgba[i + 1] || night0.rgba[i + 2] !== night1.rgba[i + 2]) nightChanged++;
    }
    expect(nightChanged).toBe(0);
    world.dispose();
  });

  it('renders zero changed pixels outside the lit shell during playback across notes, while the lit shell itself visibly changes', () => {
    const world = new ShoreWorld({
      atmosphere: { timeOfDay: 'sunset', weather: 'rain' },
      islanderLook: { ...defaultLook, hat: 'cap', hairStyle: 'long-wavy' },
      outfit: 'explorer',
    });
    const layout = layoutOf(IPHONE, 6, 'world');

    // Frame 0: end of 1.0 s rest (all shells unlit, Mina already in still singing pose).
    world.update(frameOf(layout, { atmosphere: { timeOfDay: 'sunset', weather: 'rain' }, phase: 'rest', clock: 3.0 }));
    const restFrame = rasterizeRealScene(world, 0, 0.5);

    // Playback note on slot 0 (growing lit ring), then note on slot 4, with advancing clock and moving PlayScene.
    for (const [slot, since, clock] of [[0, 0.05, 3.05], [0, 0.35, 3.35], [4, 0.25, 3.95]] as const) {
      world.update(frameOf(layout, {
        atmosphere: { timeOfDay: 'sunset', weather: 'rain' },
        phase: 'playback',
        clock,
        shells: oneLit(6, slot, since),
      }));
      const playFrame = rasterizeRealScene(world, clock * 5, 0.5);
      const area = layout.shells[slot].area;
      // Compute pixel box of the lit shell's touch area (1 px safety pad for raster rounding).
      const x0 = Math.floor((area.x - playFrame.arena.x) * playFrame.scale) - 1;
      const x1 = Math.ceil((area.x + area.width - playFrame.arena.x) * playFrame.scale) + 1;
      const y0 = Math.floor((area.y - playFrame.arena.y) * playFrame.scale) - 1;
      const y1 = Math.ceil((area.y + area.height - playFrame.arena.y) * playFrame.scale) + 1;

      let outsideChanged = 0, insideChanged = 0;
      for (let py = 0; py < playFrame.height; py++) {
        for (let px = 0; px < playFrame.width; px++) {
          const i = (py * playFrame.width + px) * 4;
          const diff = restFrame.rgba[i] !== playFrame.rgba[i]
            || restFrame.rgba[i + 1] !== playFrame.rgba[i + 1]
            || restFrame.rgba[i + 2] !== playFrame.rgba[i + 2];
          if (!diff) continue;
          if (px >= x0 && px <= x1 && py >= y0 && py <= y1) insideChanged++;
          else outsideChanged++;
        }
      }
      expect(outsideChanged, `playback slot ${slot} since ${since}: zero changed pixels outside lit shell`).toBe(0);
      expect(insideChanged, `playback slot ${slot} since ${since}: lit shell visibly changed`).toBeGreaterThan(200);
    }

    world.dispose();
  });
});

describe('Shell Song 3D (SS1.11): max-load draw limits and recursive GPU disposal', () => {
  it('stays within 120 draw calls and 120,000 triangles at maximum load (6 shells, heaviest Islander, Mina in all 4 outfits, full shore + weather) across all 17 rows', () => {
    const heavy = heaviestIslanderLook();
    let peakCalls = { count: 0, at: '' };
    let peakTris = { count: 0, at: '' };
    const atmospheres: readonly Atmosphere[] = [
      { timeOfDay: 'day', weather: 'rain' },
      { timeOfDay: 'sunset', weather: 'leaves' },
      { timeOfDay: 'night', weather: 'fireflies' },
      { timeOfDay: 'day', weather: 'snow' },
    ];

    for (const outfit of outfitIds) {
      const world = new ShoreWorld({ islanderLook: heavy, outfit, atmosphere: atmospheres[0] });
      for (const atmosphere of atmospheres) {
        for (const row of SONG3D_WINDOWS) {
          const layout = layoutOf(row, 6, 'world');
          const shells: Song3DShellLook[] = Array.from({ length: 6 }, (_, i) => (i === 2 ? { light: 'guide', since: 0.3 } : { light: 'lit', since: 0.5 }));
          world.update(frameOf(layout, {
            atmosphere,
            outfit,
            islanderLook: heavy,
            shells,
            wave: 0.4,
            phase: 'turn',
            reach: { slot: 3, strength: 1 },
            clock: 4.2,
          }));
          const st = world.measureFrameStats();
          const at = `${row.name} ${outfit} ${atmosphere.timeOfDay}/${atmosphere.weather}`;
          if (st.drawCalls > peakCalls.count) peakCalls = { count: st.drawCalls, at };
          if (st.triangles > peakTris.count) peakTris = { count: st.triangles, at };
          expect(st.drawCalls, `${at} draw calls`).toBeLessThanOrEqual(120);
          expect(st.triangles, `${at} triangles`).toBeLessThanOrEqual(120_000);
        }
      }
      world.dispose();
    }
    console.log('SS1.11 max-load peaks:', { heavyLook: heavy, peakCalls, peakTris });
  });

  it('recursively frees every geometry, material and texture on dispose, with zero leaks across 12 rounds of changing looks, outfits, skies and windows', () => {
    const world = new ShoreWorld({ islanderLook: defaultLook, outfit: 'explorer', atmosphere: { timeOfDay: 'night', weather: 'snow' } });
    const live = new Set<BufferGeometry>(), seen = new Set<BufferGeometry>();
    const liveMats = new Set<Material>(), seenMats = new Set<Material>();
    const watch = () => {
      const { geometries, materials } = gpuResourcesOf(world.scene);
      const owned = world.ownedResources();
      for (const g of [...geometries, ...owned.geometries]) {
        if (!seen.has(g)) { seen.add(g); live.add(g); g.addEventListener('dispose', () => live.delete(g)); }
      }
      for (const m of [...materials, ...owned.materials]) {
        if (!seenMats.has(m)) { seenMats.add(m); liveMats.add(m); m.addEventListener('dispose', () => liveMats.delete(m)); }
      }
    };
    watch();
    const counts: number[] = [];
    for (let r = 0; r < 12; r++) {
      const atmosphere: Atmosphere = { timeOfDay: timesOfDay[r % 3], weather: weatherKinds[r % weatherKinds.length] };
      const outfit = outfitIds[r % outfitIds.length];
      const look: IslanderLook = { ...defaultLook, hairStyle: hairStyles[r % hairStyles.length], hat: hats[r % hats.length] };
      world.update(frameOf(layoutOf(SONG3D_WINDOWS[r % SONG3D_WINDOWS.length], SONG3D_SHELL_COUNTS[r % 4]), {
        atmosphere,
        outfit,
        islanderLook: look,
        shells: oneLit(SONG3D_SHELL_COUNTS[r % 4], 0, 0.2),
        phase: r % 2 === 0 ? 'rest' : 'turn',
        clock: r * 0.7,
      }));
      watch();
      const held = new Set([...gpuResourcesOf(world.scene).geometries, ...world.ownedResources().geometries]);
      expect([...live].filter(g => !held.has(g)), `round ${r}: leaked geometry`).toEqual([]);
      counts.push(held.size);
    }
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(4);

    // Attach real textures to scene materials (and scene.background) to prove recursive texture disposal.
    const texA = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    const texB = new DataTexture(new Uint8Array([128, 200, 255, 255]), 1, 1);
    world.islander.rig.head.add(new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: texA })));
    world.mina.body.add(new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: texB })));
    watch();

    const { textures } = gpuResourcesOf(world.scene);
    expect(textures.has(texA)).toBe(true);
    expect(textures.has(texB)).toBe(true);
    const freedTextures = new Set<Texture>();
    for (const t of textures) t.addEventListener('dispose', () => freedTextures.add(t));

    world.dispose();
    expect(live.size, 'undisposed geometries').toBe(0);
    expect(liveMats.size, 'undisposed materials').toBe(0);
    expect([...textures].filter(t => !freedTextures.has(t)), 'undisposed textures').toEqual([]);
  });
});
