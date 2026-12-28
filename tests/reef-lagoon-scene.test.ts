import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  DataTexture,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Raycaster,
  Triangle,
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
import { REEF_WORLDS, reef3DLevel } from '../src/arcade/games/reef-builder/play/levels3d';
import { createReef3D } from '../src/arcade/games/reef-builder/play/engine3d';
import { outfitIds, type OutfitId } from '../src/arcade/progress';
import { createMaterials } from '../src/arcade/kit3d/paint';
import { buildIslander } from '../src/arcade/kit3d/islander';
import { hiddenBelowRim } from '../src/arcade/games/reef-builder/three/stance';
import { CORALS, CORAL_COLORS, POLYP_INDEX, TRAY_SIZE, type CoralShape } from '../src/arcade/games/reef-builder/play/corals';
import {
  ANKLE_DEPTH,
  CAMERA_PITCH_DEG,
  CORAL_INK,
  CORAL_INK_MAX_PT,
  CORAL_TONES,
  coralInkFor,
  COS_PITCH,
  DIM_OPACITY,
  FRAME_INK_PT,
  frameReachPt,
  frameTopY,
  gpuResourcesOf,
  LAGOON_POOLS,
  LagoonWorld,
  PIP_COLOURS,
  PIP_OUTFIT_COLOURS,
  POLE_RADIUS_PT,
  poleRadiusPt,
  REEF_ACTORS,
  reefHorizonY,
  RIM_GAP_PT,
  reefStageLayout,
  resolveReefLook,
  SAND_SIZE,
  SCORE_LINE_PT,
  screenToGrid,
  SIN_PITCH,
  SLIM_POLE_RADIUS_PT,
  TRAY_SCALE,
  WATER_Y,
  type ReefSceneFrame,
  type ReefStageLayout,
  type ReefTraySlot,
} from '../src/arcade/games/reef-builder/three';
import { contrast, hexOf, laid, lightOn, lit, luminance, rgb, type Rgb } from './helpers/crossing-colour';
import { REEF3D_EVERY_WINDOW_ROWS } from './helpers/reef-3d-windows';
import { REEF3D_SPOT_DASH, REEF3D_SPOT_EDGE } from '../src/arcade/games/reef-builder/play/keys';

/** Rock spaces of the W4 to W6 layouts (play/levels3d.ts). */
const WORLD_ROCKS_FOR_TESTS = { w4: [18, 45], w5: [10, 26, 37, 53], w6: [9, 22, 33, 46, 49, 62] } as const;

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const DEVICES = [
  { label: 'iPhone 393x852', w: 393, h: 852, insets: { top: 59, bottom: 34, left: 0, right: 0 } },
  { label: 'iPad 1024x1366', w: 1024, h: 1366, insets: { top: 24, bottom: 20, left: 0, right: 0 } },
  { label: 'phone 320x568', w: 320, h: 568, insets: { top: 20, bottom: 0, left: 0, right: 0 } },
  { label: 'phone 390x844', w: 390, h: 844, insets: { top: 47, bottom: 34, left: 0, right: 0 } },
  { label: 'iPad mini 744x1133', w: 744, h: 1133, insets: { top: 24, bottom: 20, left: 0, right: 0 } },
  { label: 'sideways 844x390', w: 844, h: 390, insets: { top: 0, bottom: 21, left: 47, right: 47 } },
  { label: 'sideways iPad 1024x768', w: 1024, h: 768, insets: { top: 20, bottom: 0, left: 0, right: 0 } },
  { label: 'sideways iPad mini 1133x744', w: 1133, h: 744, insets: { top: 24, bottom: 20, left: 0, right: 0 } },
] as const;
type Device = (typeof DEVICES)[number];
const IPHONE = DEVICES[0];
const SIDEWAYS_PHONE = DEVICES[5];

type Batch = { mesh: InstancedMesh; capacity: number };
type Outlined = { lit: Batch; ink: Batch };
type Cluster = { cell: Outlined; bridge: Outlined; hub: Outlined };
type Internals = {
  sky: Mesh; lagoon: Mesh; islets: Mesh; waterLines: Mesh; frameLit: Mesh; frameInk: Mesh; railLit: Mesh; railInk: Mesh;
  sand: Batch; sandAlt: Batch; shadows: Batch; board: Outlined[]; pockets: Mesh<BufferGeometry, MeshBasicMaterial>[]; tray: Cluster[]; trayDim: Cluster[]; held: Cluster[];
  stones: Outlined; fish: Outlined; tops: Batch; topsDim: Batch; digits: Batch[]; digitsDim: Batch[];
  landing: Batch; halo: Batch; openPolyps: Batch; school: Outlined; wild: Outlined[]; weather: Batch;
  landingMat: MeshBasicMaterial; dimLit: Material & { opacity: number }; dimInk: Material & { opacity: number }; dimGlow: Material & { opacity: number };
  islanderHolder: Object3D; pipHolder: Object3D;
};
const inside = (w: LagoonWorld) => w as unknown as Internals;

const EMPTY = { board: Array(64).fill(0), appearance: Array(64).fill(-1) };
function frame(d: Device, extra: Partial<ReefSceneFrame> = {}): ReefSceneFrame {
  return { width: d.w, height: d.h, insets: d.insets, ...EMPTY, clock: 1, reducedMotion: true, ...extra };
}
/** A full reef: every space coral, the four colours in turn. */
function fullReef(rocks: readonly number[] = []) {
  const set = new Set(rocks);
  return {
    board: Array.from({ length: 64 }, (_, s): number => (set.has(s) ? 9 : 1)),
    appearance: Array.from({ length: 64 }, (_, s) => (set.has(s) ? -1 : (s * 7 + Math.floor(s / 8)) % 4)),
    rocks,
  };
}

/** Where the real camera draws a world point, in screen points. */
function toScreen(world: LagoonWorld, v: Vector3): { x: number; y: number } {
  const f = world.layout, p = v.clone().project(world.camera);
  return { x: ((p.x + 1) / 2) * f.width, y: ((1 - p.y) / 2) * f.height };
}

/** Vertex paint under a screen point on a self-lit mesh. */
function paintAt(world: LagoonWorld, mesh: Mesh, x: number, y: number, allowMiss = false): { rgb: Rgb; alpha: number } {
  const { width, height } = world.layout;
  const ray = new Raycaster();
  ray.setFromCamera(new Vector2(2 * x / width - 1, 1 - 2 * y / height), world.camera);
  const hit = ray.intersectObject(mesh, false)[0];
  if (!hit?.face) {
    if (allowMiss) return { rgb: [1, 1, 1], alpha: 0 };
    throw new Error(`No ${mesh.name} behind ${x}, ${y}`);
  }
  const { a, b, c } = hit.face;
  const position = mesh.geometry.getAttribute('position'), colour = mesh.geometry.getAttribute('color');
  const vertex = (i: number) => new Vector3().fromBufferAttribute(position, i);
  const weight = Triangle.getBarycoord(mesh.worldToLocal(hit.point), vertex(a), vertex(b), vertex(c), new Vector3())!;
  const channel = (i: number) => weight.x * colour.getComponent(a, i) + weight.y * colour.getComponent(b, i) + weight.z * colour.getComponent(c, i);
  return { rgb: [channel(0), channel(1), channel(2)], alpha: colour.itemSize === 4 ? channel(3) : 1 };
}

/** Screen box of instance `i` of a mesh (or of a whole mesh), read through the real camera. */
function drawnBox(world: LagoonWorld, mesh: Mesh | InstancedMesh, i = -1) {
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

/** Every visible vertex under an object: its screen point, world depth and world height. */
function visibleVertices(world: LagoonWorld, root: Object3D): { x: number; y: number; z: number; wy: number }[] {
  root.updateWorldMatrix(true, true);
  world.camera.updateMatrixWorld();
  // One matrix from world to clip space (orthographic, so no divide), applied after each mesh's own.
  const f = world.layout, viewProj = new Matrix4().multiplyMatrices(world.camera.projectionMatrix, world.camera.matrixWorldInverse).elements;
  const v = new Vector3(), out: { x: number; y: number; z: number; wy: number }[] = [];
  root.traverseVisible(o => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    const p = mesh.geometry.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k).applyMatrix4(mesh.matrixWorld);
      const cx = viewProj[0] * v.x + viewProj[4] * v.y + viewProj[8] * v.z + viewProj[12];
      const cy = viewProj[1] * v.x + viewProj[5] * v.y + viewProj[9] * v.z + viewProj[13];
      out.push({ x: ((cx + 1) / 2) * f.width, y: ((1 - cy) / 2) * f.height, z: v.z, wy: v.y });
    }
  });
  return out;
}

function boxOf(points: { x: number; y: number }[]) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of points) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
  return { minX, maxX, minY, maxY };
}

const overlaps = (a: { minX: number; maxX: number; minY: number; maxY: number }, r: { x: number; y: number; width: number; height: number }) =>
  a.maxX > r.x + 0.5 && a.minX < r.x + r.width - 0.5 && a.maxY > r.y + 0.5 && a.minY < r.y + r.height - 0.5;

function triangles(g: BufferGeometry): number {
  return (g.index ? g.index.count : g.getAttribute('position').count) / 3;
}

/** Tones of a geometry by triangle area facing `toward` (the camera by default), largest first. */
function facingTones(g: BufferGeometry, toward: [number, number, number] = [0, SIN_PITCH, COS_PITCH]): { hex: string; rgb: Rgb; share: number }[] {
  const p = g.getAttribute('position'), c = g.getAttribute('color'), idx = g.getIndex();
  const eye = new Vector3(...toward), a = new Vector3(), b = new Vector3(), d = new Vector3(), n = new Vector3();
  const tones = new Map<string, { rgb: Rgb; area: number }>();
  let total = 0;
  for (let t = 0; t < (idx ? idx.count : p.count); t += 3) {
    const [i, j, k] = [t, t + 1, t + 2].map(q => (idx ? idx.getX(q) : q));
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, j); d.fromBufferAttribute(p, k);
    n.subVectors(b, a).cross(d.clone().sub(a));
    const area = n.dot(eye) / 2;
    if (area <= 0) continue;
    const colour: Rgb = [c.getX(i), c.getY(i), c.getZ(i)];
    const key = colour.map(v => v.toFixed(4)).join();
    const tone = tones.get(key) ?? { rgb: colour, area: 0 };
    tone.area += area; tones.set(key, tone); total += area;
  }
  return [...tones.values()].map(t => ({ hex: hexOf(t.rgb), rgb: t.rgb, share: t.area / total })).sort((x, y) => y.share - x.share);
}

/**
 * Raster masks (`res` pixels a point) of where meshes cover the screen: every triangle of every instance
 * (or of a plain mesh) through the real camera. Used for outlines (the ink mask must ring the lit mask)
 * and for the sideways screen (it must hide what stands behind it).
 */
function coverage(world: LagoonWorld, meshes: (Mesh | InstancedMesh)[], res: number, box: { minX: number; minY: number; maxX: number; maxY: number }) {
  const W = Math.ceil((box.maxX - box.minX) * res) + 2, H = Math.ceil((box.maxY - box.minY) * res) + 2;
  const mask = new Uint8Array(W * H), m = new Matrix4(), v = new Vector3();
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, true);
    const pos = mesh.geometry.getAttribute('position'), idx = mesh.geometry.getIndex();
    const instanced = (mesh as InstancedMesh).isInstancedMesh;
    for (let inst = 0; inst < (instanced ? (mesh as InstancedMesh).count : 1); inst++) {
      if (instanced) (mesh as InstancedMesh).getMatrixAt(inst, m); else m.identity();
      m.premultiply(mesh.matrixWorld);
      const pts: [number, number][] = [];
      for (let k = 0; k < pos.count; k++) {
        const s = toScreen(world, v.fromBufferAttribute(pos, k).applyMatrix4(m));
        pts.push([(s.x - box.minX) * res, (s.y - box.minY) * res]);
      }
      const n = idx ? idx.count : pos.count;
      for (let t = 0; t < n; t += 3) {
        const [a, b, c] = [t, t + 1, t + 2].map(q => pts[idx ? idx.getX(q) : q]);
        const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
        if (Math.abs(area) < 1e-9) continue;
        for (let py = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); py <= Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], c[1]))); py++) {
          for (let px = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); px <= Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0]))); px++) {
            const X = px + 0.5, Y = py + 0.5;
            const w0 = ((b[0] - X) * (c[1] - Y) - (c[0] - X) * (b[1] - Y)) / area, w1 = ((c[0] - X) * (a[1] - Y) - (a[0] - X) * (c[1] - Y)) / area;
            if (w0 >= 0 && w1 >= 0 && 1 - w0 - w1 >= 0) mask[py * W + px] = 1;
          }
        }
      }
    }
  }
  return { mask, W, H };
}

/** Screen triangles (x0, y0, x1, y1, x2, y2 in pt, one after another) of instance `i` of a mesh, or of a whole mesh, through the real camera. */
function screenTriangles(world: LagoonWorld, mesh: Mesh | InstancedMesh, i = -1): Float64Array {
  const m = new Matrix4(), v = new Vector3();
  mesh.updateWorldMatrix(true, true);
  if (i >= 0) (mesh as InstancedMesh).getMatrixAt(i, m); else m.identity();
  m.premultiply(mesh.matrixWorld);
  const pos = mesh.geometry.getAttribute('position'), idx = mesh.geometry.getIndex(), n = idx ? idx.count : pos.count;
  const out = new Float64Array(n * 2);
  for (let q = 0; q < n; q++) {
    const s = toScreen(world, v.fromBufferAttribute(pos, idx ? idx.getX(q) : q).applyMatrix4(m));
    out[q * 2] = s.x; out[q * 2 + 1] = s.y;
  }
  return out;
}

/** The shortest screen distance (pt) from a point to any of the triangles (0 inside one). */
function distanceToTriangles(p: { x: number; y: number }, tris: Float64Array): number {
  const seg = (ax: number, ay: number, bx: number, by: number) => {
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / l)) : 0;
    return Math.hypot(p.x - ax - t * dx, p.y - ay - t * dy);
  };
  let best = Infinity;
  for (let k = 0; k + 5 < tris.length; k += 6) {
    const [ax, ay, bx, by, cx, cy] = [tris[k], tris[k + 1], tris[k + 2], tris[k + 3], tris[k + 4], tris[k + 5]];
    const s1 = (bx - ax) * (p.y - ay) - (by - ay) * (p.x - ax), s2 = (cx - bx) * (p.y - by) - (cy - by) * (p.x - bx), s3 = (ax - cx) * (p.y - cy) - (ay - cy) * (p.x - cx);
    if ((s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0)) return 0;
    best = Math.min(best, seg(ax, ay, bx, by), seg(bx, by, cx, cy), seg(cx, cy, ax, ay));
  }
  return best;
}

type Raster = { mask: Uint8Array; W: number; H: number; x0: number; y0: number; res: number };
function raster(box: { minX: number; minY: number; maxX: number; maxY: number }, res: number): Raster {
  const W = Math.ceil((box.maxX - box.minX) * res) + 2, H = Math.ceil((box.maxY - box.minY) * res) + 2;
  return { mask: new Uint8Array(W * H), W, H, x0: box.minX, y0: box.minY, res };
}

/**
 * Calls `hit(index, px, py)` for every raster pixel whose centre a triangle covers; stops when it returns true.
 * `wanted(x0, y0, x1, y1)` may skip a triangle by its pixel box.
 */
function eachCovered(r: Raster, tris: Float64Array, hit: (i: number, px: number, py: number) => boolean | void, wanted?: (x0: number, y0: number, x1: number, y1: number) => boolean): boolean {
  for (let t = 0; t + 5 < tris.length; t += 6) {
    const ax = (tris[t] - r.x0) * r.res, ay = (tris[t + 1] - r.y0) * r.res, bx = (tris[t + 2] - r.x0) * r.res, by = (tris[t + 3] - r.y0) * r.res, cx = (tris[t + 4] - r.x0) * r.res, cy = (tris[t + 5] - r.y0) * r.res;
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) continue;
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(r.H - 1, Math.ceil(Math.max(ay, by, cy)));
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(r.W - 1, Math.ceil(Math.max(ax, bx, cx)));
    if (x0 > x1 || y0 > y1 || (wanted && !wanted(x0, y0, x1, y1))) continue;
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
      const X = px + 0.5, Y = py + 0.5;
      const w0 = ((bx - X) * (cy - Y) - (cx - X) * (by - Y)) / area, w1 = ((cx - X) * (ay - Y) - (ax - X) * (cy - Y)) / area;
      if (w0 >= 0 && w1 >= 0 && 1 - w0 - w1 >= 0 && hit(py * r.W + px, px, py)) return true;
    }
  }
  return false;
}

const fillTriangles = (r: Raster, tris: Float64Array) => { eachCovered(r, tris, i => { r.mask[i] = 1; }); };

const TILE = 16;
type Widened = Raster & { tiles: Uint8Array; TW: number };
/** The raster grown by one pixel all round (its 3 × 3 neighbourhood), with a map of the 16-pixel tiles it reaches. */
function widen(r: Raster): Widened {
  const mask = new Uint8Array(r.mask.length), TW = Math.ceil(r.W / TILE), tiles = new Uint8Array(TW * Math.ceil(r.H / TILE));
  for (let y = 0; y < r.H; y++) for (let x = 0; x < r.W; x++) {
    if (!r.mask[y * r.W + x]) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const X = x + dx, Y = y + dy;
      if (X >= 0 && Y >= 0 && X < r.W && Y < r.H) { mask[Y * r.W + X] = 1; tiles[Math.floor(Y / TILE) * TW + Math.floor(X / TILE)] = 1; }
    }
  }
  return { ...r, mask, tiles, TW };
}

/** The first screen point (pt) where the triangles cover the raster, or null. */
function touches(r: Widened, tris: Float64Array): { x: number; y: number } | null {
  let at: { x: number; y: number } | null = null;
  const wanted = (x0: number, y0: number, x1: number, y1: number) => {
    for (let ty = Math.floor(y0 / TILE); ty <= Math.floor(y1 / TILE); ty++) for (let tx = Math.floor(x0 / TILE); tx <= Math.floor(x1 / TILE); tx++) if (r.tiles[ty * r.TW + tx]) return true;
    return false;
  };
  eachCovered(r, tris, (i, px, py) => {
    if (!r.mask[i]) return false;
    at = { x: r.x0 + (px + 0.5) / r.res, y: r.y0 + (py + 0.5) / r.res };
    return true;
  }, wanted);
  return at;
}

/**
 * The outline rings the coral without a break: every pixel outside the coral within `widthPt` of its edge is
 * ink. Returns the share of such pixels that are ink (1 means unbroken all round, concave corners included).
 */
function outlineRing(world: LagoonWorld, lits: InstancedMesh[], inks: InstancedMesh[], widthPt: number, res = 3) {
  const all = [...lits, ...inks].filter(m => m.count > 0);
  const boxes = all.flatMap(m => Array.from({ length: m.count }, (_, i) => drawnBox(world, m, i)));
  const box = { minX: Math.min(...boxes.map(b => b.minX)) - 4, minY: Math.min(...boxes.map(b => b.minY)) - 4, maxX: Math.max(...boxes.map(b => b.maxX)) + 4, maxY: Math.max(...boxes.map(b => b.maxY)) + 4 };
  const coral = coverage(world, lits, res, box), ink = coverage(world, inks, res, box);
  const { W, H } = coral, r = widthPt * res - 1, r2 = r * r;
  let ring = 0, inked = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!coral.mask[i]) continue;
    const edge = (x > 0 && !coral.mask[i - 1]) || (x < W - 1 && !coral.mask[i + 1]) || (y > 0 && !coral.mask[i - W]) || (y < H - 1 && !coral.mask[i + W]);
    if (!edge) continue;
    for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
      if (dx * dx + dy * dy > r2) continue;
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const j = Y * W + X;
      if (coral.mask[j]) continue;
      ring++;
      if (ink.mask[j]) inked++;
    }
  }
  return { ring, inked, share: ring ? inked / ring : 0 };
}

const meshesOf = (c: Cluster) => ({ lit: [c.cell.lit.mesh, c.bridge.lit.mesh, c.hub.lit.mesh], ink: [c.cell.ink.mesh, c.bridge.ink.mesh, c.hub.ink.mesh] });

/** Sample the 3 pt exterior contour of the actual ink triangles, at four pixels per point. */
function pocketEdgeRows(world: LagoonWorld, device: Device, shapes: readonly CoralShape[], layout?: ReefStageLayout) {
  const w = inside(world), pocket = w.pockets[1]!, rows = new Map<number, { x: number; alpha: number; shape: string }>();
  for (const shape of shapes) {
    world.update(frame(device, { layout, tray: [null, { shape: shape.index, color: 0 }, null] }));
    world.scene.updateMatrixWorld(true);
    const inks = meshesOf(w.tray[0]!).ink;
    const boxes = inks.flatMap(m => Array.from({ length: m.count }, (_, i) => drawnBox(world, m, i)));
    const box = {
      minX: Math.floor(Math.min(...boxes.map(b => b.minX))) - 4,
      minY: Math.floor(Math.min(...boxes.map(b => b.minY))) - 4,
      maxX: Math.ceil(Math.max(...boxes.map(b => b.maxX))) + 4,
      maxY: Math.ceil(Math.max(...boxes.map(b => b.maxY))) + 4,
    };
    const res = 4, { mask, W, H } = coverage(world, inks, res, box);
    const distance = new Float32Array(mask.length).fill(Infinity);
    const inner = (2.85 * res) ** 2, outer = (3.15 * res) ** 2, reach = Math.ceil(Math.sqrt(outer));
    for (let y = reach; y < H - reach; y++) for (let x = reach; x < W - reach; x++) {
      const i = y * W + x;
      if (!mask[i] || (mask[i - 1] && mask[i + 1] && mask[i - W] && mask[i + W])) continue;
      for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
        const d = dx * dx + dy * dy, j = i + dy * W + dx;
        if (d <= outer && !mask[j] && d < distance[j]) distance[j] = d;
      }
    }
    let samples = 0;
    for (let i = 0; i < distance.length; i++) {
      if (distance[i] < inner || distance[i] > outer) continue;
      const x = box.minX + (i % W + 0.5) / res, y = box.minY + (Math.floor(i / W) + 0.5) / res;
      const alpha = paintAt(world, pocket, x, y, true).alpha * pocket.material.opacity;
      if (!rows.has(y) || alpha < rows.get(y)!.alpha) rows.set(y, { x, alpha, shape: shape.id });
      samples++;
    }
    expect(samples, `${device.label} ${shape.id} outline samples`).toBeGreaterThan(20);
  }
  return rows;
}

/** The heaviest Islander a child can choose, one category at a time. */
function heaviestLook(): IslanderLook {
  const materials = createMaterials({ curved: false });
  const count = (look: IslanderLook) => {
    // The rig as the lagoon draws it: what stands below the rim is hidden.
    const rig = buildIslander(look, { face: true, materials });
    for (const o of hiddenBelowRim(rig)) o.visible = false;
    let t = 0;
    rig.root.traverseVisible(o => { const m = o as Mesh; if (m.isMesh) t += triangles(m.geometry); });
    rig.root.traverse(o => { const m = o as Mesh; if (m.isMesh) m.geometry.dispose(); });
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
  materials.dispose();
  return look;
}

describe('Reef Builder 3D: the fixed Little Lagoon camera', () => {
  it('is a fixed ~10° pitch-corrected orthographic camera: every space an exact square, framed where the layout puts the reef', () => {
    const world = new LagoonWorld(defaultLook);
    const w = inside(world);
    expect(world.camera).toBeInstanceOf(OrthographicCamera);
    for (const d of DEVICES) {
      world.update(frame(d));
      const f = world.layout;
      expect(f).toEqual(reefStageLayout(d.w, d.h, d.insets));
      const dir = new Vector3();
      world.camera.getWorldDirection(dir);
      expect((Math.asin(-dir.y) * 180) / Math.PI).toBeCloseTo(CAMERA_PITCH_DEG, 6);
      expect(Math.abs(dir.x)).toBeLessThan(1e-9);
      expect(world.camera.zoom).toBe(1);
      // Every sand square is drawn square, on its space, the same size everywhere on the reef.
      const sizes = new Set<string>();
      for (const batch of [w.sand, w.sandAlt]) for (let i = 0; i < batch.mesh.count; i++) {
        const b = drawnBox(world, batch.mesh, i);
        const across = b.maxX - b.minX, down = b.maxY - b.minY;
        // The square's face plus its 0.06-deep sides seen at 10°: its face alone is exactly SAND_SIZE spaces.
        expect(across / f.cell, d.label).toBeCloseTo(SAND_SIZE, 5);
        expect((down - 0.06 * SIN_PITCH * f.cell) / f.cell, d.label).toBeCloseTo(SAND_SIZE, 5);
        sizes.add(across.toFixed(4));
        const g = screenToGrid(f, b.cx, b.cy + (0.03 * SIN_PITCH * f.cell));
        expect(Math.abs(g.row - Math.round(g.row))).toBeLessThan(0.02);
        expect(Math.abs(g.col - Math.round(g.col))).toBeLessThan(0.02);
      }
      expect(w.sand.mesh.count + w.sandAlt.mesh.count).toBe(64);
      expect(sizes.size).toBe(1);
    }
    world.dispose();
  });

  it('never pans, zooms or shakes, whatever the frame holds', () => {
    const world = new LagoonWorld(defaultLook);
    const pose = () => [...world.camera.matrixWorld.elements, ...world.camera.projectionMatrix.elements].map(v => v.toFixed(9)).join();
    world.update(frame(IPHONE));
    const rest = pose();
    const busy: Partial<ReefSceneFrame>[] = [
      { ...fullReef(), fish: [1, 9, 20], preview: { spaces: [0, 1, 2, 3, 4, 5, 6, 7], glow: 1 }, landing: [56, 57] },
      { held: { shape: 13, color: 2, left: 30, top: 300 }, tray: [{ shape: 13, color: 0 }, { shape: 12, color: 1, dim: true }, null], school: 0.5 },
      { atmosphere: { timeOfDay: 'night', weather: 'rain' }, outfit: 'starlight', clock: 7.3, reducedMotion: false, islander: { look: 1 } },
    ];
    for (const extra of busy) {
      world.update(frame(IPHONE, extra));
      expect(pose()).toBe(rest);
    }
    world.dispose();
  });
});

describe('Reef Builder 3D: the Little Lagoon scene', () => {
  it('draws a lashed bamboo nursery frame in shallow lagoon water, 64 pale sand spaces with thin water lines, and wild reef outside', () => {
    const world = new LagoonWorld(defaultLook);
    const w = inside(world);
    for (const d of DEVICES) {
      world.update(frame(d));
      const f = world.layout, board = f.board;
      // The frame's poles stand around the reef (clear of it: see the next test), and its legs run down into the lagoon.
      const fb = drawnBox(world, w.frameLit);
      expect(fb.minX).toBeLessThan(board.x);
      expect(fb.maxX).toBeGreaterThan(board.x + board.width);
      expect(fb.minY).toBeLessThan(board.y);
      w.frameLit.updateWorldMatrix(true, true);
      w.frameLit.geometry.computeBoundingBox();
      expect(w.frameLit.geometry.boundingBox!.min.y + w.frameLit.position.y, d.label).toBeLessThan(WATER_Y);
      // Its far rim is only as tall as the band allows.
      expect(world.standing.rimY, d.label).toBeLessThan(f.orientation === 'upright' ? board.y : f.band.y + f.band.height);
      // The water lines: lagoon blue behind sand squares narrower than a space.
      expect(SAND_SIZE).toBeLessThan(1);
      expect(SAND_SIZE).toBeGreaterThan(0.85);
      const lines = drawnBox(world, w.waterLines);
      expect(lines.minX).toBeLessThanOrEqual(board.x);
      expect(lines.maxX).toBeGreaterThanOrEqual(board.x + board.width);
      // The lagoon runs from the screen's bottom to the horizon, under the sky.
      const lagoon = drawnBox(world, w.lagoon);
      expect(lagoon.maxY).toBeGreaterThanOrEqual(f.height);
      expect(lagoon.minY).toBeLessThan(f.band.y + SCORE_LINE_PT);
      const sky = drawnBox(world, w.sky);
      expect(sky.minX).toBeLessThanOrEqual(0); expect(sky.maxX).toBeGreaterThanOrEqual(f.width);
      expect(sky.minY).toBeLessThanOrEqual(0); expect(sky.maxY).toBeGreaterThanOrEqual(f.height);
      // Wild reef on the lagoon outside the frame: never on the reef, the tray or the band.
      let clumps = 0;
      for (const pool of w.wild) for (let i = 0; i < pool.lit.mesh.count; i++) {
        const b = drawnBox(world, pool.lit.mesh, i);
        clumps++;
        for (const [name, r] of [['reef', board], ['tray', f.tray], ['band', f.band]] as const) expect(overlaps(b, r), `${d.label} wild reef over the ${name}`).toBe(false);
      }
      expect(clumps, d.label).toBeGreaterThan(2);
    }
    // Pale sand and lagoon-blue lines: never a dark navy grid.
    for (const sand of [REEF_ACTORS.sand, REEF_ACTORS.sandAlt]) expect(luminance(rgb(sand))).toBeGreaterThan(0.7);
    const line = rgb(REEF_ACTORS.waterLine);
    expect(luminance(line)).toBeGreaterThan(0.2);
    expect(line[1]).toBeGreaterThan(line[0]);
    world.dispose();
  });

  it('keeps everything in the reef clear of the frame on every screen: the sand, coral and its outline, halos, the landing light, stones, Make Ten tops', () => {
    const world = new LagoonWorld(defaultLook);
    const w = inside(world);
    const all = Array.from({ length: 64 }, (_, s) => s);
    const edge = all.filter(s => [0, 7].includes(Math.floor(s / 8)) || [0, 7].includes(s % 8));
    // Everything drawn on a space, each layer by its pool name.
    const reefMeshes = (): InstancedMesh[] => [
      w.sand.mesh, w.sandAlt.mesh, ...w.board.flatMap(p => [p.lit.mesh, p.ink.mesh]), w.shadows.mesh, w.halo.mesh, w.landing.mesh, w.openPolyps.mesh,
      w.stones.lit.mesh, w.stones.ink.mesh, w.fish.lit.mesh, w.fish.ink.mesh, w.tops.mesh, ...w.digits.map(d => d.mesh),
    ];
    // Four pixels a point: a reef pixel on or beside a rail's pixel (a gap under about a quarter point) touches it.
    const RES = 4;
    const faults: string[] = [];
    for (const d of DEVICES) {
      world.update(frame(d));
      const f = world.layout;
      // The frame as drawn (bamboo, lashings and their ink), widened by one pixel all round: touching is a fault too.
      const box = { minX: f.board.x - 40, minY: f.board.y - 40, maxX: f.board.x + f.board.width + 40, maxY: f.board.y + f.board.height + 40 };
      const rails = raster(box, RES);
      for (const mesh of [w.frameLit, w.frameInk]) fillTriangles(rails, screenTriangles(world, mesh));
      const near = widen(rails);
      // The corner lashings keep the same gap as the rails: each corner sand square's outer corner is at
      // least RIM_GAP_PT from the frame as drawn (bamboo, rope and ink).
      const frameTris = [screenTriangles(world, w.frameLit), screenTriangles(world, w.frameInk)];
      for (const mesh of [w.sand.mesh, w.sandAlt.mesh]) for (let i = 0; i < mesh.count; i++) {
        const b = drawnBox(world, mesh, i), g = screenToGrid(f, b.cx, b.cy), row = Math.round(g.row), col = Math.round(g.col);
        if (!((row === 0 || row === 7) && (col === 0 || col === 7))) continue;
        const corner = { x: col === 0 ? b.minX : b.maxX, y: row === 0 ? b.minY : b.maxY };
        const gap = Math.min(...frameTris.map(t => distanceToTriangles(corner, t)));
        expect(gap, `${d.label} sand corner, row ${row} col ${col}, to the frame`).toBeGreaterThanOrEqual(RIM_GAP_PT - 0.02);
      }
      // The coral ink follows the space size: 0.06 of a space on a phone, never past CORAL_INK_MAX_PT.
      w.board[0].ink.mesh.geometry.computeBoundingBox();
      const inkBox = w.board[0].ink.mesh.geometry.boundingBox!;
      expect((inkBox.max.x - inkBox.min.x) / 2, d.label).toBeCloseTo(0.43 + coralInkFor(f.cell), 3);
      expect(coralInkFor(f.cell) * f.cell, d.label).toBeLessThanOrEqual(CORAL_INK_MAX_PT + 1e-9);
      if (f.cell * CORAL_INK <= CORAL_INK_MAX_PT) expect(coralInkFor(f.cell), d.label).toBe(CORAL_INK);
      const scenes: [string, Partial<ReefSceneFrame>][] = [
        ['Make Ten reef, halo on every space', { board: all.map(s => 1 + (s % 9)), appearance: all.map(s => s % 4), makeTen: true, preview: { spaces: all, glow: 1 }, fish: edge }],
        ['reef in every colour, halo on every space', { board: all.map(() => 1), appearance: all.map(s => (s * 7 + Math.floor(s / 8)) % 4), preview: { spaces: all, glow: 1 } }],
        ['stones, halo on every space', { board: all.map(() => 9), appearance: all.map(() => -1), rocks: all, preview: { spaces: all, glow: 1 } }],
        // The landing light lights at most one coral's six spaces at a time.
        ...Array.from({ length: Math.ceil(edge.length / 6) }, (_, i): [string, Partial<ReefSceneFrame>] => ['landing light', { landing: edge.slice(i * 6, i * 6 + 6) }]),
      ];
      for (const [name, extra] of scenes) {
        world.update(frame(d, extra));
        for (const mesh of reefMeshes()) for (let i = 0; i < mesh.count; i++) {
          const b = drawnBox(world, mesh, i), g = screenToGrid(f, b.cx, b.cy), row = Math.round(g.row), col = Math.round(g.col);
          if (!edge.includes(row * 8 + col)) continue;
          const hit = touches(near, screenTriangles(world, mesh, i));
          if (hit) faults.push(`${d.label}, ${name}: ${mesh.name} on row ${row} col ${col} reaches the frame at (${hit.x.toFixed(1)}, ${hit.y.toFixed(1)})`);
        }
      }
    }
    expect(faults.slice(0, 12), `${faults.length} faults`).toEqual([]);
    world.dispose();
  });

  it('keeps the horizon above the frame\'s top rail and both islets whole on screen, clear of the frame, on every screen', () => {
    const world = new LagoonWorld(defaultLook);
    const w = inside(world);
    for (const d of DEVICES) {
      world.update(frame(d));
      const f = world.layout, fb = drawnBox(world, w.frameLit);
      const horizon = toScreen(world, new Vector3(0, WATER_Y, world.depths.horizon));
      expect(horizon.y, `${d.label} horizon above the rim`).toBeLessThan(fb.minY);
      expect(horizon.y, d.label).toBeGreaterThan(0);
      // What stands above the lagoon's surface (their lower halves are under the water, hidden by it).
      const pts = visibleVertices(world, w.islets).filter(p => p.wy >= WATER_Y - 1e-6);
      const isle = boxOf(pts);
      expect(isle.minX, `${d.label} left islet`).toBeGreaterThanOrEqual(2);
      expect(isle.maxX, `${d.label} right islet`).toBeLessThanOrEqual(f.width - 2);
      expect(isle.minY, d.label).toBeGreaterThanOrEqual(0);
      // The islets, sand rings included, never reach the frame (its lashings and ink) or the reef.
      const ink = drawnBox(world, w.frameInk);
      expect(isle.maxY, `${d.label} islets touch the frame`).toBeLessThan(Math.min(fb.minY, ink.minY) - 1);
      expect(overlaps(isle, f.board), d.label).toBe(false);
      // Two islets, one near each edge of the screen.
      expect(pts.some(p => p.x < f.width / 3) && pts.some(p => p.x > (2 * f.width) / 3), d.label).toBe(true);
    }
    world.dispose();
  });

  it('draws the frame\'s ink exactly as far out as frameReach.ts says, on every window', () => {
    const world = new LagoonWorld(defaultLook);
    const w = inside(world);
    // The scene's screens and every window of the spec, so the layout test's frame is the one drawn.
    const windows = [
      ...DEVICES.map(d => ({ label: d.label, d })),
      ...REEF3D_EVERY_WINDOW_ROWS.map(r => ({ label: r.name, d: { label: r.name, w: r.width, h: r.height, insets: r.insets } as unknown as Device })),
    ];
    for (const { label, d } of windows) {
      world.update(frame(d));
      const f = world.layout, ink = drawnBox(world, w.frameInk), reach = frameReachPt(f);
      // Never past the helper, and never more than half a point short of it. Measured: the top 0.09 to 0.14 pt
      // inside it; the sides at most 0.1 pt past it on the thinner poles, where a corner lashing seen square on
      // reaches a little farther than the side pole's overhang.
      const top = ink.minY - frameTopY(f), left = ink.minX - (f.board.x - reach), right = f.board.x + f.board.width + reach - ink.maxX;
      expect(top, `${label} frame top past the helper`).toBeGreaterThanOrEqual(-0.05);
      expect(top, `${label} frame top short of the helper`).toBeLessThanOrEqual(0.5);
      for (const [side, gap] of [['left', left], ['right', right]] as const) {
        expect(gap, `${label} frame ${side} past the helper`).toBeGreaterThanOrEqual(-0.15);
        expect(gap, `${label} frame ${side} short of the helper`).toBeLessThanOrEqual(0.5);
      }
    }
    world.dispose();
  });

  it('builds only our own corals: 14 rounded polyp clusters, at most 4 long and 6 cells, never a 5-long bar or a 3x3 square', () => {
    expect(CORALS).toHaveLength(14);
    expect(Math.max(...CORALS.map(c => c.cols))).toBe(4);
    expect(Math.max(...CORALS.map(c => c.size))).toBe(6);
    expect(CORALS.some(c => c.rows >= 3 && c.cols >= 3)).toBe(false);
    const world = new LagoonWorld(defaultLook);
    const w = inside(world);
    // A one-space coral is a round mound, not a bevelled block: it fills about π/4 of its square.
    world.update(frame(IPHONE, { held: { shape: 0, color: 1, left: 100, top: 300 } }));
    const cell = w.held[1].cell;
    const b = drawnBox(world, cell.lit.mesh, 0), f = world.layout;
    const area = coverage(world, [cell.lit.mesh], 3, b);
    const filled = area.mask.reduce((s, v) => s + v, 0) / (area.W * area.H);
    expect(filled).toBeGreaterThan(0.7);
    expect(filled).toBeLessThan(0.85);
    expect((b.maxX - b.minX) / f.cell).toBeLessThan(0.9);
    world.dispose();
  });
});

describe('Reef Builder 3D: coral on the grid, batched by colour', () => {
  it('renders the exact rock spaces from the played levels in Worlds 4–6 within 0.02 space', () => {
    const world = new LagoonWorld(defaultLook);
    try {
      for (const [scenery, expected] of Object.entries(WORLD_ROCKS_FOR_TESTS)) {
        const level = reef3DLevel(`${scenery}-1`)!;
        const round = createReef3D(level.id, 42, false);
        for (const device of DEVICES) {
          world.update(frame(device, { board: round.board, appearance: round.appearance, rocks: round.rules.rocks }));
          const { lit, ink } = inside(world).stones;
          for (const batch of [lit, ink]) {
            expect(batch.mesh.count, `${level.id} ${device.label}`).toBe(expected.length);
            expected.forEach((space, i) => {
              const { cx, cy } = drawnBox(world, batch.mesh, i);
              const { row, col } = screenToGrid(world.layout, cx, cy);
              expect(Math.abs(row - Math.floor(space / 8)), `${level.id} rock ${space} row`).toBeLessThanOrEqual(0.02);
              expect(Math.abs(col - space % 8), `${level.id} rock ${space} column`).toBeLessThanOrEqual(0.02);
            });
          }
        }
      }
    } finally { world.dispose(); }
  });

  it('draws every coral, reef stone and Make Ten top within 0.02 of a space of its grid coordinates', () => {
    const world = new LagoonWorld(defaultLook);
    const w = inside(world);
    for (const d of DEVICES) {
      for (const makeTen of [false, true]) {
        const reef = fullReef(makeTen ? [] : WORLD_ROCKS_FOR_TESTS.w6);
        const board = makeTen ? reef.board.map((v, s) => (v ? 1 + (s % 9) : 0)) : reef.board;
        world.update(frame(d, { ...reef, board, makeTen }));
        const f = world.layout;
        const check = (mesh: InstancedMesh, name: string) => {
          for (let i = 0; i < mesh.count; i++) {
            const b = drawnBox(world, mesh, i), g = screenToGrid(f, b.cx, b.cy);
            expect(Math.abs(g.row - Math.round(g.row)), `${d.label} ${name} ${i} row ${g.row}`).toBeLessThanOrEqual(0.02);
            expect(Math.abs(g.col - Math.round(g.col)), `${d.label} ${name} ${i} col ${g.col}`).toBeLessThanOrEqual(0.02);
          }
        };
        for (const pool of w.board) check(pool.lit.mesh, 'coral');
        check(w.stones.lit.mesh, 'stone');
        if (makeTen) { check(w.tops.mesh, 'top'); for (const dg of w.digits) check(dg.mesh, 'numeral'); }
        const corals = w.board.reduce((s, p) => s + p.lit.mesh.count, 0);
        expect(corals + w.stones.lit.mesh.count).toBe(64);
        expect(w.stones.lit.mesh.count).toBe(makeTen ? 0 : 6);
        expect(w.tops.mesh.count).toBe(makeTen ? 64 : 0);
      }
    }
    world.dispose();
  });

  it('draws a full reef of all four colours in four coral batches (and their four ink hulls), each its own colour', () => {
    const world = new LagoonWorld(defaultLook);
    const w = inside(world);
    world.update(frame(IPHONE, fullReef()));
    const visible = w.board.filter(p => p.lit.mesh.visible);
    expect(visible).toHaveLength(4);
    expect(w.board.map(p => p.lit.mesh.count)).toEqual([16, 16, 16, 16]);
    w.board.forEach((pool, c) => {
      expect(pool.lit.mesh.name).toBe(`coral.${CORAL_COLORS[c]}.lit`);
      // The colour the camera sees most of is the coral colour itself.
      expect(facingTones(pool.lit.mesh.geometry)[0].hex).toBe(CORAL_COLORS[c].toLowerCase());
      expect(pool.ink.mesh.visible).toBe(true);
    });
    world.dispose();
  });

  it('keeps a soft pocket centred beneath each slot during a lift and scales it with the Make Ten tray', () => {
    const world = new LagoonWorld(defaultLook), w = inside(world);
    const tray = [7, POLYP_INDEX, 13].map((shape, color) => ({ shape, color }));
    world.update(frame(IPHONE, { tray }));
    expect(w.pockets.filter(p => p.visible)).toHaveLength(TRAY_SIZE);
    expect(w.pockets.every(p => p.material.map === null)).toBe(true);
    const pocketAt = (slot: number) => drawnBox(world, w.pockets[slot]!);
    const pockets = tray.map((_, i) => pocketAt(i));
    const { tray: bounds } = world.layout;
    pockets.forEach((box, slot) => {
      const centre = toScreen(world, w.pockets[slot]!.position);
      expect(centre.x).toBeCloseTo(bounds.x + (slot + 0.5) * bounds.width / TRAY_SIZE);
      expect(centre.y).toBeCloseTo(bounds.y + bounds.height / 2);
      const mesh = w.pockets[slot]!;
      const radius = (box.maxX - box.minX) / 2;
      if (slot === 1) expect(paintAt(world, mesh, centre.x + radius * 0.94, centre.y).alpha).toBeLessThan(paintAt(world, mesh, centre.x, centre.y).alpha);
    });
    world.update(frame(IPHONE, { tray: [null, tray[1], tray[2]], trayShapes: tray.map(piece => piece.shape), held: { ...tray[0]!, left: 55, top: 300 } }));
    expect(tray.map((_, i) => pocketAt(i))).toEqual(pockets);

    const atStandardScale = pockets[1]!.maxX - pockets[1]!.minX;
    const layout = { ...world.layout, trayScale: 0.8 };
    world.update(frame(IPHONE, { layout, tray: [{ shape: POLYP_INDEX, color: 1, value: 6 }], makeTen: true }));
    const larger = pocketAt(0);
    expect(larger.maxX - larger.minX).toBeGreaterThan(atStandardScale);
    const polyp = drawnBox(world, w.tray[1]!.cell.ink.mesh, 0);
    expect(larger.minX).toBeLessThan(polyp.minX);
    expect(larger.maxX).toBeGreaterThan(polyp.maxX);
    expect(larger.minY).toBeLessThan(polyp.minY);
    expect(larger.maxY).toBeGreaterThan(polyp.maxY);
    world.dispose();
  });

  it('rings all 14 clusters in every colour with an unbroken outline at least 2 pt wide on an iPhone: on the reef, in the tray, dimmed and in hand', () => {
    const world = new LagoonWorld(defaultLook);
    const w = inside(world);
    world.update(frame(IPHONE));
    const f = world.layout;
    // The ink is wide enough at every scale it is drawn (393 pt-wide phone: 43.7 pt spaces).
    expect(CORAL_INK * f.cell).toBeGreaterThanOrEqual(2.5);
    // Every colour draws the same coral and ink shapes: only the paint differs.
    const positions = (m: InstancedMesh) => m.geometry.getAttribute('position').array;
    for (const pools of [w.held, w.tray, w.trayDim]) for (let color = 1; color < 4; color++) {
      for (const part of ['cell', 'bridge', 'hub'] as const) {
        expect(positions(pools[color][part].lit.mesh)).toEqual(positions(pools[0][part].lit.mesh));
        expect(positions(pools[color][part].ink.mesh)).toEqual(positions(pools[0][part].ink.mesh));
      }
    }
    // So each shape's ring is rasterized once, in the first colour, and the others must place the very same parts.
    const placed = (c: Cluster) => (['cell', 'bridge', 'hub'] as const).map(part => {
      const mesh = c[part].lit.mesh, m = new Matrix4();
      return Array.from({ length: mesh.count }, (_, i) => { mesh.getMatrixAt(i, m); return m.elements.map(v => v.toFixed(5)).join(); }).join('|');
    });
    for (const shape of CORALS) {
      // In hand, full size.
      world.update(frame(IPHONE, { held: { shape: shape.index, color: 0, left: 60, top: 300 } }));
      const held = meshesOf(w.held[0]), heldAt = placed(w.held[0]);
      expect(outlineRing(world, held.lit, held.ink, 2).share, `${shape.id} in hand`).toBe(1);
      for (let color = 1; color < 4; color++) {
        world.update(frame(IPHONE, { held: { shape: shape.index, color, left: 60, top: 300 } }));
        expect(placed(w.held[color]), `${shape.id} in hand, colour ${color}`).toEqual(heldAt);
      }
      // In the tray at 0.45, and dimmed.
      for (const dim of [false, true]) {
        const pools = dim ? w.trayDim : w.tray;
        world.update(frame(IPHONE, { tray: [null, { shape: shape.index, color: 0, dim }, null] }));
        const t = meshesOf(pools[0]), trayAt = placed(pools[0]);
        expect(outlineRing(world, t.lit, t.ink, 2).share, `${shape.id} in the tray${dim ? ', dimmed' : ''}`).toBe(1);
        for (let color = 1; color < 4; color++) {
          world.update(frame(IPHONE, { tray: [null, { shape: shape.index, color, dim }, null] }));
          expect(placed(pools[color]), `${shape.id} in the tray${dim ? ', dimmed' : ''}, colour ${color}`).toEqual(trayAt);
        }
      }
    }
    // On the reef, every placed space has its own ring.
    world.update(frame(IPHONE, fullReef()));
    for (const pool of w.board) expect(outlineRing(world, [pool.lit.mesh], [pool.ink.mesh], 2).share).toBe(1);
    // On an iPad the ink is capped in points, and still rings coral unbroken, at least 2 pt wide: on the
    // reef, in hand, and in the tray (dimmed too), the L's concave corner included.
    const IPAD = DEVICES[1], L = CORALS.findIndex(c => c.size === 3 && c.rows === 2 && c.cols === 2);
    expect(L).toBeGreaterThanOrEqual(0);
    world.update(frame(IPAD, fullReef()));
    expect(coralInkFor(world.layout.cell) * world.layout.cell).toBe(CORAL_INK_MAX_PT);
    expect(outlineRing(world, [w.board[0].lit.mesh], [w.board[0].ink.mesh], 2, 2).share, 'iPad reef').toBe(1);
    world.update(frame(IPAD, { held: { shape: L, color: 0, left: 200, top: 400 }, tray: [{ shape: L, color: 0 }, { shape: L, color: 0, dim: true }, null] }));
    for (const [name, c] of [['in hand', w.held[0]], ['in the tray', w.tray[0]], ['dimmed in the tray', w.trayDim[0]]] as const) {
      const m = meshesOf(c);
      expect(outlineRing(world, m.lit, m.ink, 2, 2).share, `iPad ${name}`).toBe(1);
    }
    // A dimmed coral keeps its outline, at the same 0.45 opacity as its body and numbers.
    expect(w.dimLit.opacity).toBe(DIM_OPACITY);
    expect(w.dimInk.opacity).toBe(DIM_OPACITY);
    expect(w.dimGlow.opacity).toBe(DIM_OPACITY);
    expect(DIM_OPACITY).toBe(0.45);
    world.dispose();
  });
});

describe('Reef Builder 3D: every Home sky and weather', () => {
  it('keeps coral readable at its boundary (outline 3:1 on lit sand, coral 3:1 on its outline) and Make Ten numbers at 4.5:1 under every sky', () => {
    const world = new LagoonWorld(defaultLook);
    const w = inside(world);
    const ink = () => rgb(`#${world.materials.ink.color.getHexString()}`);
    const topTones = facingTones(w.tops.mesh.geometry), digitTone = facingTones(w.digits[7].mesh.geometry)[0].rgb;
    const disc = topTones.find(t => t.hex === REEF_ACTORS.top.toLowerCase())!;
    expect(disc).toBeDefined();
    // The tones the meshes really carry: the sand squares' faces (seen from straight above) and each coral's body.
    const sandTones = [w.sand, w.sandAlt].map(b => facingTones(b.mesh.geometry, [0, 0, 1])[0].hex);
    expect(sandTones).toEqual([REEF_ACTORS.sand.toLowerCase(), REEF_ACTORS.sandAlt.toLowerCase()]);
    const coralTones = w.board.map(pool => facingTones(pool.lit.mesh.geometry)[0].hex);
    expect(coralTones).toEqual(CORAL_TONES.map(t => t.body.toLowerCase()));
    const report: Record<string, number> = {};
    const note = (key: string, c: number) => { report[key] = Math.min(report[key] ?? Infinity, Math.round(c * 100) / 100); };
    const skies = new Set<string>();
    const palettes = new Map<string, Set<string>>();
    for (const scenery of REEF_WORLDS) {
      for (const timeOfDay of timesOfDay) {
        for (const weather of weatherKinds) {
          const atmosphere: Atmosphere = { timeOfDay, weather };
          // With motion on: Reduce Motion takes Home's rain, snow and leaves away (RB1.14, tests/reef-3d-celebrations.test.ts).
          world.update(frame(IPHONE, { atmosphere, ...fullReef(), scenery, makeTen: false, reducedMotion: false }));
          expect(world.currentLook).toEqual(resolveReefLook(atmosphere, scenery));
          expect(w.weather.mesh.visible, `${scenery} ${timeOfDay} ${weather}`).toBe(weather !== 'clear');
          skies.add(world.currentLook.skyTop);
          const at = `${timeOfDay}/${weather}`;
          const shown = palettes.get(at) ?? new Set<string>();
          // Read the actual vertex colours, including both ends of the gradients and the painted islets.
          const signature = [w.sky, w.lagoon, w.islets].map(mesh => Array.from(mesh.geometry.getAttribute('color').array).join(',')).join('|');
          expect(shown.has(signature), `${scenery} ${at} repeats a backdrop`).toBe(false);
          shown.add(signature);
          palettes.set(at, shown);
          // The score strip is translucent cream. Sample the actual painted sky behind its upper half.
          world.scene.updateMatrixWorld(true);
          const { width, tray } = world.layout;
          const skyPaint = paintAt(world, w.sky, width / 2, reefHorizonY(world.layout) - 5).rgb;
          const scoreStrip = laid(rgb('#FFF8E4'), skyPaint, 217 / 255);
          const scoreContrast = contrast(rgb('#24414A'), scoreStrip);
          note(`${scenery} ${at} score on its strip over sky`, scoreContrast);
          expect(scoreContrast, `${scenery} ${at} score over sky`).toBeGreaterThanOrEqual(4.5);
          // Colours as the scene's own lights show them: the sand's flat face at its own normal (straight
          // up out of the reef's plane), the coral on the faces turned to the camera.
          const onSand = lightOn(world.scene, [0, 0, 1]), onCoral = lightOn(world.scene, [0, SIN_PITCH, COS_PITCH]);
          const slotWidth = tray.width / TRAY_SIZE, cy = tray.y + tray.height / 2;
          const water = paintAt(world, w.lagoon, tray.x + slotWidth, cy).rgb;
          const { lagoonNear, lagoonFar } = world.currentLook.sky;
          const near = rgb(lagoonNear), far = rgb(lagoonFar);
          // Open water between slots still lies on the palette gradient, with no foreground darkening.
          water.forEach((channel, i) => {
            expect(channel + 1e-5, `${scenery} ${at} lagoon channel ${i}`).toBeGreaterThanOrEqual(Math.min(near[i], far[i]));
            expect(channel - 1e-5, `${scenery} ${at} lagoon channel ${i}`).toBeLessThanOrEqual(Math.max(near[i], far[i]));
          });
          if (scenery === 'w3' && at === 'night/clear') {
            console.log('W3 night outline on the rendered water between tray pockets (informational):', contrast(ink(), water).toFixed(2));
          }
          for (const sand of sandTones) {
            const c = contrast(ink(), lit(sand, onSand));
            note(`${scenery} ${timeOfDay}/${weather} outline on sand`, c);
            expect(c, `outline on ${sand} at ${scenery} ${timeOfDay} ${weather}`).toBeGreaterThanOrEqual(3);
            // RB1.16's keyboard no-fit outline (drawn over the reef, unlit): its dark edge or its light dash stands
            // 3:1 off the lit sand under every sky, so the mark always reads (review 1 on #673).
            const edge = contrast(rgb(REEF3D_SPOT_EDGE), lit(sand, onSand)), dash = contrast(rgb(REEF3D_SPOT_DASH), lit(sand, onSand));
            note(`${scenery} ${timeOfDay}/${weather} key outline on sand`, Math.max(edge, dash));
            expect(Math.max(edge, dash), `key outline on ${sand} at ${scenery} ${timeOfDay} ${weather}`).toBeGreaterThanOrEqual(3);
          }
          coralTones.forEach((tone, i) => {
            const c = contrast(lit(tone, onCoral), ink());
            note(`${scenery} ${timeOfDay}/${weather} ${CORAL_COLORS[i]} on outline`, c);
            expect(c, `${tone} on its outline at ${scenery} ${timeOfDay} ${weather}`).toBeGreaterThanOrEqual(3);
          });
          // The tops and numerals are self-lit, so the sky never dims them.
          const n = contrast(digitTone, disc.rgb);
          note(`${scenery} ${timeOfDay}/${weather} number on top`, n);
          expect(n).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
    // The tops and numerals use the self-lit material (not dimmed by night or rain).
    expect(w.tops.mesh.material).toBe(world.materials.glow);
    for (const d of w.digits) expect(d.mesh.material).toBe(world.materials.glow);
    expect(hexOf(digitTone)).toBe(REEF_ACTORS.digit.toLowerCase());
    expect(skies.size).toBeGreaterThanOrEqual(timesOfDay.length);
    // The outline's two tones stand apart from each other, so the dash reads on its own edge.
    expect(contrast(rgb(REEF3D_SPOT_EDGE), rgb(REEF3D_SPOT_DASH))).toBeGreaterThanOrEqual(4.5);
    console.log('lowest boundary and number contrasts:', Object.entries(report).sort((a, b) => a[1] - b[1]).slice(0, 6));
    world.dispose();
  });

  it('keeps every tray fill at 3:1 against its pocket, 3 pt beyond the actual outline, including the 0.8-scale Make Ten Polyp', () => {
    const world = new LagoonWorld(defaultLook), w = inside(world);
    try {
      const trayTones = w.tray.map(pool => facingTones(pool.cell.lit.mesh.geometry)[0].hex);
      expect(trayTones).toEqual(CORAL_TONES.map(t => t.body.toLowerCase()));
      const { r, g, b } = w.pockets[1]!.material.color;
      const pocketColour: Rgb = [r, g, b];
      for (const [device, scale] of [[IPHONE, undefined], [SIDEWAYS_PHONE, undefined], [IPHONE, 0.8]] as const) {
        const layout = scale === undefined ? undefined : { ...reefStageLayout(device.w, device.h, device.insets), trayScale: scale };
        const rows = pocketEdgeRows(world, device, layout ? [CORALS[POLYP_INDEX]!] : CORALS, layout);
        expect(world.layout.orientation).toBe(device === IPHONE ? 'upright' : 'sideways');
        if (layout) expect(world.layout.trayScale).toBe(scale);
        let lowest = { pair: '', ratio: Infinity };
        for (const scenery of REEF_WORLDS) for (const timeOfDay of timesOfDay) for (const weather of weatherKinds) {
          world.update(frame(device, { layout, atmosphere: { timeOfDay, weather }, scenery }));
          world.scene.updateMatrixWorld(true);
          const light = lightOn(world.scene, [0, SIN_PITCH, COS_PITCH]);
          // The water is constant across each row. Its lightest backing is where the pocket is most transparent.
          const backing = [...rows].map(([y, { x, alpha, shape }]) => {
            const under = paintAt(world, w.lagoon, x, y).rgb;
            return { shape, colour: laid(pocketColour, under, alpha) };
          });
          for (const tone of trayTones) {
            const fill = lit(tone, light);
            for (const { shape, colour } of backing) {
              const ratio = contrast(fill, colour);
              const pair = `${scenery} ${timeOfDay}/${weather} ${tone} tray fill at the ${shape} pocket edge, ${device.label}${layout ? ' at 0.8 scale' : ''}`;
              if (ratio < lowest.ratio) lowest = { pair, ratio };
            }
          }
        }
        console.log('lowest tray edge contrast:', lowest);
        expect(lowest.ratio, lowest.pair).toBeGreaterThanOrEqual(3);
      }
    } finally {
      world.dispose();
    }
  });

  it('lets the weather fall only into the far lagoon, behind the Islander and Pip', () => {
    const world = new LagoonWorld(defaultLook);
    const w = inside(world);
    for (const d of DEVICES) for (const weather of ['rain', 'snow', 'leaves', 'fireflies'] as const) {
      world.update(frame(d, { atmosphere: { timeOfDay: 'day', weather }, clock: 3, reducedMotion: false }));
      const depths = world.depths;
      expect(depths.weather).toBeLessThan(world.depths.islander);
      expect(depths.weather).toBeLessThan(w.pipHolder.position.z);
      expect(depths.weather).toBeGreaterThan(depths.horizon);
      expect(w.weather.mesh.count).toBeGreaterThan(0);
    }
    world.dispose();
  });
});

describe('Reef Builder 3D: stones, trapped fish, numbers, the landing light and the clear preview', () => {
  it('draws weathered grey stones, small striped trapped fish (never Pip) and numbered tops only where asked', () => {
    const world = new LagoonWorld(defaultLook);
    const w = inside(world);
    const stone = facingTones(w.stones.lit.mesh.geometry).map(t => t.hex);
    expect(stone[0]).toBe(REEF_ACTORS.rock.toLowerCase());
    for (const t of stone.slice(0, 3)) { const [r, g, b] = rgb(t); expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(0.08); }
    // The fish's own colours (anything bigger than an eye's glint) are never Pip's.
    const fish = facingTones(w.fish.lit.mesh.geometry).filter(t => t.share > 0.02).map(t => t.hex);
    expect(fish).toContain(REEF_ACTORS.fish.toLowerCase());
    expect(fish).toContain(REEF_ACTORS.fishStripe.toLowerCase());
    const pip = new Set(Object.values(PIP_COLOURS).map(c => c.toLowerCase()));
    expect(fish.filter(t => pip.has(t))).toEqual([]);
    w.fish.lit.mesh.geometry.computeBoundingBox();
    const fb = w.fish.lit.mesh.geometry.boundingBox!;
    expect(fb.max.x - fb.min.x).toBeLessThan(0.6);
    // Fish only on coral; numbers only in Make Ten.
    const reef = fullReef([18, 45]);
    world.update(frame(IPHONE, { ...reef, fish: [3, 18, 40] }));
    expect(w.fish.lit.mesh.count).toBe(3 - 1 + 0);
    expect(w.tops.mesh.count).toBe(0);
    world.update(frame(IPHONE, { board: Array.from({ length: 64 }, (_, s) => (s < 9 ? s + 1 : 0)), appearance: Array.from({ length: 64 }, (_, s) => (s < 9 ? s % 4 : -1)), makeTen: true }));
    expect(w.tops.mesh.count).toBe(9);
    expect(w.digits.map(d => d.mesh.count)).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1]);
    // Nine different numerals.
    const shapes = new Set(w.digits.map(d => Array.from(d.mesh.geometry.getAttribute('position').array.slice(0, 60)).map(v => v.toFixed(3)).join()));
    expect(shapes.size).toBe(9);
    world.dispose();
  });

  it('lights the exact landing spaces with a filled sunlit glow and opens gold polyps on coral in lines that would clear', () => {
    const world = new LagoonWorld(defaultLook);
    const w = inside(world);
    const reef = fullReef();
    reef.board[3] = 0; reef.appearance[3] = -1;
    const landing = [3, 11, 12], previewed = [0, 1, 2, 4, 5, 6, 7];
    for (const d of DEVICES) {
      world.update(frame(d, { ...reef, landing, preview: { spaces: previewed, glow: 0.7 } }));
      const f = world.layout;
      expect(w.landing.mesh.count).toBe(3);
      for (let i = 0; i < 3; i++) {
        const b = drawnBox(world, w.landing.mesh, i), g = screenToGrid(f, b.cx, b.cy);
        expect(Math.abs(g.row - Math.floor(landing[i] / 8))).toBeLessThanOrEqual(0.02);
        expect(Math.abs(g.col - (landing[i] % 8))).toBeLessThanOrEqual(0.02);
      }
      expect(w.halo.mesh.count).toBe(7);
      expect(w.openPolyps.mesh.count).toBe(7);
      for (let i = 0; i < 7; i++) {
        const b = drawnBox(world, w.openPolyps.mesh, i), g = screenToGrid(f, b.cx, b.cy);
        expect(Math.abs(g.col - previewed[i])).toBeLessThanOrEqual(0.03);
      }
    }
    // A filled glow, warm gold with a pale core, no outline.
    const tones = facingTones(w.landing.mesh.geometry).map(t => t.hex);
    expect(tones).toEqual(expect.arrayContaining([REEF_ACTORS.landing.toLowerCase(), REEF_ACTORS.landingCore.toLowerCase()]));
    expect(w.landingMat.transparent).toBe(true);
    // Polyps open only on coral: a line that would clear lights its empty spaces and stones, but opens nothing there.
    const rocky = fullReef(WORLD_ROCKS_FOR_TESTS.w4);
    rocky.board[20] = 0; rocky.appearance[20] = -1;
    const line = [16, 17, 18, 19, 20, 21, 22, 23, 5, 13, 29, 37, 45, 53, 61];
    const coral = line.filter(s => rocky.board[s] === 1);
    expect(coral.length).toBe(line.length - 3);
    for (const makeTen of [false, true]) {
      const reef = makeTen ? { board: rocky.board.map((v, s) => (v === 1 ? 1 + (s % 9) : 0)), appearance: rocky.appearance, rocks: [], makeTen } : rocky;
      world.update(frame(IPHONE, { ...reef, preview: { spaces: line, glow: 1 } }));
      const f = world.layout;
      expect(w.halo.mesh.count).toBe(line.length);
      expect(w.openPolyps.mesh.count, makeTen ? 'Make Ten' : 'reef').toBe(coral.length);
      const opened = Array.from({ length: w.openPolyps.mesh.count }, (_, i) => {
        const b = drawnBox(world, w.openPolyps.mesh, i), g = screenToGrid(f, b.cx, b.cy);
        return Math.round(g.row) * 8 + Math.round(g.col);
      });
      expect(opened.sort((a, b) => a - b)).toEqual([...coral].sort((a, b) => a - b));
    }
    world.update(frame(IPHONE));
    expect(w.landing.mesh.visible || w.halo.mesh.visible || w.openPolyps.mesh.visible).toBe(false);
    world.dispose();
  });

  it('disposes the tray outline it rebuilds when the tray scale changes, and keeps only the new one (review 1 on #673)', () => {
    const world = new LagoonWorld(defaultLook);
    const w = inside(world);
    const SIDEWAYS = DEVICES.find(d => d.label === 'sideways 844x390')!;
    const trayInk = () => [...new Set([...w.tray, ...w.trayDim].flatMap(c => meshesOf(c).ink.map(m => m.geometry)))];
    world.update(frame(SIDEWAYS));
    expect(world.layout.trayScale).toBeCloseTo(0.7, 9);
    const before = trayInk(), gone = new Set<BufferGeometry>();
    for (const g of before) g.addEventListener('dispose', () => { gone.add(g); });
    // A turn back to portrait: the tray draws at 0.45 again, so its outline is rebuilt at the new width.
    world.update(frame(IPHONE));
    expect(world.layout.trayScale ?? TRAY_SCALE).toBeCloseTo(TRAY_SCALE, 9);
    const after = trayInk();
    for (const g of after) expect(before, 'a new tray outline').not.toContain(g);
    expect([...gone].sort((a, b) => a.id - b.id), 'every old tray outline disposed').toEqual([...before].sort((a, b) => a.id - b.id));
    const owned = new Set(world.ownedResources().geometries);
    for (const g of before) expect(owned.has(g), 'old outline no longer owned').toBe(false);
    for (const g of after) expect(owned.has(g), 'new outline owned').toBe(true);
    // And back to sideways: the same again, once.
    const second = new Set<BufferGeometry>();
    for (const g of after) g.addEventListener('dispose', () => { second.add(g); });
    world.update(frame(SIDEWAYS));
    expect(second.size).toBe(after.length);
    world.dispose();
  });

  it('draws the tray at 0.45 of a space in three slots (0.7 on a phone held sideways), and the coral in hand at full size above the band, Islander, Pip and tray', () => {
    const world = new LagoonWorld(defaultLook);
    const w = inside(world);
    for (const d of DEVICES) {
      const tray: ReefTraySlot[] = [{ shape: 13, color: 0 }, { shape: 7, color: 1, dim: true }, { shape: 12, color: 2, value: 6 }];
      world.update(frame(d, { tray, held: { shape: 13, color: 3, left: 20, top: 60 } }));
      const f = world.layout, slotW = f.tray.width / 3;
      tray.forEach((piece, i) => {
        const pools = meshesOf((piece.dim ? w.trayDim : w.tray)[piece.color]);
        const shape = CORALS[piece.shape];
        const box = boxOf(pools.lit.flatMap(m => Array.from({ length: m.count }, (_, k) => drawnBox(world, m, k))).flatMap(b => [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.maxY }]));
        expect((box.minX + box.maxX) / 2, `${d.label} slot ${i}`).toBeCloseTo(f.tray.x + slotW * (i + 0.5), 0);
        // The lead's 28 Dec decision: a phone held sideways (the 844 × 390 phone here) draws its tray corals at 0.7.
        const scale = d.label === 'sideways 844x390' ? 0.7 : TRAY_SCALE;
        expect(f.trayScale ?? TRAY_SCALE, d.label).toBeCloseTo(scale, 9);
        expect(box.maxX - box.minX, `${d.label} slot ${i}`).toBeLessThan((shape.cols + 0.2) * scale * f.cell);
        expect(box.maxX - box.minX, `${d.label} slot ${i}`).toBeGreaterThan((shape.cols - 0.2) * scale * f.cell);
        expect(box.minX).toBeGreaterThan(f.tray.x + slotW * i);
        expect(box.maxX).toBeLessThan(f.tray.x + slotW * (i + 1));
        expect(box.minY, `${d.label} slot ${i} top`).toBeGreaterThan(f.tray.y);
        expect(box.maxY, `${d.label} slot ${i} bottom`).toBeLessThan(f.tray.y + f.tray.height);
        expect(overlaps(box, f.board)).toBe(false);
      });
      // The dimmed slot is drawn with the 0.45 materials, outline included.
      expect(w.trayDim[1].cell.lit.mesh.material).toBe(w.dimLit);
      expect(w.trayDim[1].cell.ink.mesh.material).toBe(w.dimInk);
      expect(w.topsDim.mesh.count).toBe(0);
      // The numbered slot shows its value on every polyp of the coral.
      expect(w.tops.mesh.count).toBe(CORALS[12].size);
      // In hand: full size, in front of everything else in the scene.
      const held = meshesOf(w.held[3]);
      const heldBox = drawnBox(world, held.lit[0], 0);
      expect((heldBox.maxX - heldBox.minX) / f.cell).toBeGreaterThan(0.85);
      const m = new Matrix4(), at = new Vector3();
      held.lit[0].getMatrixAt(0, m); at.setFromMatrixPosition(m);
      let front = -Infinity;
      world.scene.traverseVisible(o => {
        const mesh = o as Mesh;
        if (!mesh.isMesh || held.lit.includes(mesh as InstancedMesh) || held.ink.includes(mesh as InstancedMesh)) return;
        if (mesh === w.lagoon || mesh === w.sky) return;
        const inst = mesh as InstancedMesh;
        if (inst.isInstancedMesh) for (let i = 0; i < inst.count; i++) { inst.getMatrixAt(i, m); front = Math.max(front, new Vector3().setFromMatrixPosition(m).z + 1); }
        else { mesh.geometry.computeBoundingBox(); const b = mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld); front = Math.max(front, b.max.z); }
      });
      expect(at.z - 0.3, d.label).toBeGreaterThan(front);
      // And in front of the lagoon's surface wherever it is drawn on screen.
      expect(at.z).toBeGreaterThan(waterDepthAtScreenBottom(world));
    }
    world.dispose();
  });
});

function waterDepthAtScreenBottom(world: LagoonWorld) {
  const f = world.layout, by = f.board.y + f.board.height / 2;
  return (WATER_Y * COS_PITCH - (by - f.height) / f.cell) / SIN_PITCH;
}

describe('Reef Builder 3D: the child\'s Islander and Pip in the band', () => {
  /** Where the sideways band rail really covers the screen: its own triangles rasterized through the camera. */
  function railMask(world: LagoonWorld) {
    const rail = inside(world).railLit, res = 2, box = drawnBox(world, rail);
    const { mask, W, H } = coverage(world, [rail], res, box);
    const at = (x: number, y: number) => {
      const px = Math.floor((x - box.minX) * res), py = Math.floor((y - box.minY) * res);
      return px >= 0 && py >= 0 && px < W && py < H && mask[py * W + px] === 1;
    };
    // Covered within half a point (the raster samples pixel centres), never across a gap.
    return (x: number, y: number) => at(x, y) || at(x - 0.5, y) || at(x + 0.5, y) || at(x, y - 0.5) || at(x, y + 0.5);
  }

  /**
   * Every vertex the camera can see is inside the band's room, or hidden: upright behind the frame, sideways
   * behind the band's rail or under the lagoon's opaque surface.
   */
  function checkIslander(world: LagoonWorld, label: string) {
    const f = world.layout, st = world.standing, pts = visibleVertices(world, world.rig.root);
    const bandRight = f.band.x + f.band.width, bottom = f.orientation === 'upright' ? f.board.y : f.band.y + f.band.height;
    const covered = f.orientation === 'upright' ? null : railMask(world);
    const hidden = (p: { x: number; y: number; z: number; wy: number }) => {
      if (!covered) return p.y >= st.rimY && p.x > f.board.x && p.x < f.board.x + f.board.width && p.z < 0;
      return p.wy < WATER_Y || (p.z < st.rail!.z && covered(p.x, p.y));
    };
    const floor = Math.min(bottom, st.rimY), ceiling = f.band.y + SCORE_LINE_PT;
    const outside = pts.filter(p => !hidden(p) && (p.x < f.band.x || p.x > bandRight || p.y < ceiling || p.y > floor));
    expect(outside.slice(0, 3), `${label}: drawn outside the band's room`).toEqual([]);
    // Head, shoulders and both hands above the rim; the face turned to the camera.
    // (Long hair may fall behind the rim; the head itself, chin included, never does.)
    const head = boxOf(visibleVertices(world, world.rig.head));
    world.rig.head.updateWorldMatrix(true, false);
    for (const y of [0.36, -0.04]) expect(toScreen(world, new Vector3(0, y, 0).applyMatrix4(world.rig.head.matrixWorld)).y, `${label} head`).toBeLessThan(st.rimY);
    for (const arm of [world.rig.foreL, world.rig.foreR]) {
      arm.updateWorldMatrix(true, false);
      const hand = toScreen(world, new Vector3(0, -0.28, 0).applyMatrix4(arm.matrixWorld));
      expect(hand.y, `${label} hand`).toBeLessThan(st.rimY);
    }
    world.rig.head.updateWorldMatrix(true, false);
    const facing = new Vector3(0, 0, -1).transformDirection(world.rig.head.matrixWorld);
    expect(facing.z, `${label} face`).toBeGreaterThan(0.85);
    // Nothing is drawn in front of the face: the frame is below it, Pip beside it, the school and weather behind.
    const pip = boxOf(visibleVertices(world, world.pip.root));
    expect(pip.minX, `${label} Pip beside`).toBeGreaterThan(head.maxX);
    const root = new Vector3().setFromMatrixPosition(world.rig.root.matrixWorld), s = world.rig.root.matrixWorld.getMaxScaleOnAxis();
    expect(root.y, `${label} soles under water`).toBeLessThan(WATER_Y + 1e-6);
    if (f.orientation === 'upright') {
      // Ankle-deep in the lagoon.
      expect(root.y + 2 * ANKLE_DEPTH * s, `${label} ankle-deep`).toBeGreaterThan(WATER_Y);
    } else {
      // Waded out until the lagoon meets them behind the rail: the waterline at their depth is inside the rail.
      const water = toScreen(world, new Vector3(root.x, WATER_Y, root.z)).y, rail = st.rail!.rect;
      expect(water, `${label} waterline behind the rail`).toBeGreaterThan(rail.y + 1);
      expect(water, `${label} waterline behind the rail`).toBeLessThan(rail.y + rail.height - 1);
    }
  }

  it('stands every saved Islander (face on; every hairstyle, hat, outfit and accessory) ankle-deep behind the far rim, inside the band', () => {
    const world = new LagoonWorld(defaultLook);
    let faceMeshes = 0;
    world.rig.head.traverse(o => { if ((o as Mesh).isMesh) faceMeshes++; });
    expect(faceMeshes).toBeGreaterThan(2);
    const looks: [string, IslanderLook][] = [
      ['default', defaultLook],
      ...hairStyles.map(v => [`hair ${v}`, { ...defaultLook, hairStyle: v }] as [string, IslanderLook]),
      ...hats.map(v => [`hat ${v}`, { ...defaultLook, hat: v }] as [string, IslanderLook]),
      ...outfits.map(v => [`outfit ${v}`, { ...defaultLook, outfit: v }] as [string, IslanderLook]),
      ...accessories.map(v => [`accessory ${v}`, { ...defaultLook, accessory: v }] as [string, IslanderLook]),
    ];
    for (const [name, look] of looks) {
      world.setIslanderLook(look);
      // Every look on the three framings (phone, the iPad's short band, sideways); the default on every screen.
      for (const d of name === 'default' ? DEVICES : [DEVICES[0], DEVICES[1], DEVICES[5]]) {
        world.update(frame(d, { reducedMotion: true }));
        checkIslander(world, `${name} ${d.label}`);
      }
    }
    world.dispose();
  });

  it('ends the sideways band in one slim bamboo rail at its lower edge, with no screen or fence below it', () => {
    const world = new LagoonWorld(defaultLook);
    for (const d of DEVICES) {
      world.update(frame(d));
      const f = world.layout, st = world.standing, w = inside(world);
      if (f.orientation === 'upright') {
        expect(st.rail, d.label).toBeNull();
        expect(w.railLit.visible || w.railInk.visible, d.label).toBe(false);
        continue;
      }
      const bandBottom = f.band.y + f.band.height;
      const box = drawnBox(world, w.railInk), pole = poleRadiusPt(f);
      // Inside the band, at its lower edge: no taller than one slim pole and its ink.
      expect(box.minX, d.label).toBeGreaterThanOrEqual(f.band.x);
      expect(box.maxX, d.label).toBeLessThanOrEqual(f.band.x + f.band.width);
      expect(box.maxY, d.label).toBeLessThanOrEqual(bandBottom);
      expect(box.maxY, d.label).toBeGreaterThan(bandBottom - 3);
      expect(box.maxY - box.minY, d.label).toBeLessThanOrEqual(2 * pole + 2 * FRAME_INK_PT + 1);
      // The sideways pole grows with the space size from the slim one, never past the full one.
      expect(pole, d.label).toBeGreaterThanOrEqual(SLIM_POLE_RADIUS_PT);
      expect(pole, d.label).toBeLessThanOrEqual(POLE_RADIUS_PT);
      // So a sideways iPad's 69 to 80 pt spaces get bamboo over 4 pt thick, not the phone's 3.5 pt.
      if (f.cell >= 60) expect(pole, d.label).toBeGreaterThan(4.2);
      // Across the Islander's spot and Pip's whole line, so the rail is what the waterline hides behind.
      const covered = railMask(world), mid = st.rimY + pole;
      for (const x of [f.islanderX - 20, f.islanderX, f.islanderX + 20, f.pipFrom, f.pipTo]) expect(covered(x, mid), `${d.label} rail at ${x}`).toBe(true);
    }
    world.dispose();
  });

  it('stands the Islander about 30% bigger on the iPad than before, and no smaller on a phone', () => {
    const world = new LagoonWorld(defaultLook);
    // The head's height on screen, chin to crown (before this round: 21.2 pt on the iPad, 36.1 pt on phones).
    const head = (d: Device) => {
      world.update(frame(d));
      world.rig.root.updateWorldMatrix(true, true);
      const m = world.rig.head.matrixWorld;
      return toScreen(world, new Vector3(0, -0.04, 0).applyMatrix4(m)).y - toScreen(world, new Vector3(0, 0.36, 0).applyMatrix4(m)).y;
    };
    expect(head(DEVICES[1]) / 21.16).toBeGreaterThan(1.25);
    expect(head(DEVICES[1]) / 21.16).toBeLessThan(1.4);
    for (const d of [DEVICES[0], DEVICES[3], DEVICES[4], DEVICES[5]]) expect(head(d), d.label).toBeGreaterThanOrEqual(36.1);
    expect(head(DEVICES[2])).toBeGreaterThanOrEqual(21.16);
    world.dispose();
  });

  it('turns the Islander\'s eyes and lean toward the landing light\'s column, still inside the band', () => {
    const world = new LagoonWorld({ ...defaultLook, hat: hats[hats.length - 1] });
    const headX = (look: number) => {
      world.update(frame(IPHONE, { islander: { look }, reducedMotion: false, clock: 2 }));
      world.rig.root.updateWorldMatrix(true, true);
      return new Vector3(0, 0, -1).transformDirection(world.rig.head.matrixWorld).x;
    };
    expect(headX(1)).toBeGreaterThan(0.1);
    expect(headX(-1)).toBeLessThan(-0.1);
    for (const d of [DEVICES[0], DEVICES[1], DEVICES[2], DEVICES[5]]) for (const look of [-1, 1]) for (const clock of [0.4, 2.2, 5.9]) {
      world.update(frame(d, { islander: { look }, reducedMotion: false, clock }));
      checkIslander(world, `look ${look} ${d.label} ${clock}`);
    }
    world.dispose();
  });

  it('swims 3D Pip along the far rim beside the Islander in all four outfits, never into the reef or the tray', () => {
    const world = new LagoonWorld(defaultLook);
    const looks = new Set<string>();
    for (const outfit of outfitIds) {
      for (const d of DEVICES) {
        for (const at of [0, 0.5, 1]) for (const clock of [0, 1.7, 4.2]) {
          world.update(frame(d, { outfit, pip: { at }, clock, reducedMotion: clock === 0 }));
          const f = world.layout, st = world.standing, box = boxOf(visibleVertices(world, world.pip.root));
          const label = `${outfit} ${d.label} at ${at} clock ${clock}`;
          expect(box.minX, label).toBeGreaterThanOrEqual(f.band.x);
          expect(box.maxX, label).toBeLessThanOrEqual(f.band.x + f.band.width);
          expect(box.minY, label).toBeGreaterThanOrEqual(st.standTop);
          expect(box.maxY, label).toBeLessThanOrEqual(st.rimY);
          expect(overlaps(box, f.board), label).toBe(false);
          expect(overlaps(box, f.tray), label).toBe(false);
          const isl = boxOf(visibleVertices(world, world.rig.head));
          expect(box.minX, label).toBeGreaterThan(isl.maxX);
          // Floating whole on the lagoon: no part of Pip (ink included) goes under the opaque water by more
          // than a hair, and at rest its lowest point is right on the surface, never up in the air.
          const low = Math.min(...visibleVertices(world, world.pip.root).map(v => v.wy)), hair = 0.25 / f.cell;
          expect(low, `${label} under the water`).toBeGreaterThanOrEqual(WATER_Y - hair);
          if (clock === 0) expect(low, `${label} in the air`).toBeLessThan(WATER_Y + 2 / f.cell);
        }
      }
      expect(world.outfit).toBe(outfit);
      const tones = new Set<string>();
      world.pip.root.traverse(o => { const m = o as Mesh; if (m.isMesh && m.material === world.materials.lit) facingTones(m.geometry).forEach(t => tones.add(t.hex)); });
      expect(tones.has(PIP_COLOURS.body.toLowerCase()), outfit).toBe(true);
      const wear = { island: [], sunhat: [PIP_OUTFIT_COLOURS.straw], explorer: [PIP_OUTFIT_COLOURS.lens, PIP_OUTFIT_COLOURS.snorkel], starlight: [PIP_OUTFIT_COLOURS.star] }[outfit as OutfitId];
      for (const c of wear) expect(tones.has(c.toLowerCase()), `${outfit} wears ${c}`).toBe(true);
      looks.add([...tones].sort().join());
    }
    expect(looks.size).toBe(4);
    world.dispose();
  });

  it('sweeps the Clean Reef school across the band only, behind the Islander and Pip', () => {
    const world = new LagoonWorld(defaultLook);
    const w = inside(world);
    for (const d of DEVICES) {
      let seen = 0;
      for (let t = 0; t <= 1; t += 0.1) {
        world.update(frame(d, { school: t, clock: t * 3, reducedMotion: false }));
        const f = world.layout, st = world.standing;
        for (let i = 0; i < w.school.lit.mesh.count; i++) {
          const b = drawnBox(world, w.school.lit.mesh, i);
          expect(b.minX).toBeGreaterThanOrEqual(f.band.x);
          expect(b.maxX).toBeLessThanOrEqual(f.band.x + f.band.width);
          expect(b.minY).toBeGreaterThanOrEqual(st.standTop);
          expect(b.maxY).toBeLessThanOrEqual(st.rimY);
          const m = new Matrix4(); w.school.lit.mesh.getMatrixAt(i, m);
          expect(new Vector3().setFromMatrixPosition(m).z).toBeLessThan(world.depths.islander);
          seen++;
        }
      }
      expect(seen, d.label).toBeGreaterThan(10);
      world.update(frame(d, { school: null }));
      expect(w.school.lit.mesh.visible).toBe(false);
    }
    world.dispose();
  });
});

describe('Reef Builder 3D: budget and disposal', () => {
  it('stays within 120 draw calls and 120,000 triangles at maximum load, on every screen, with the heaviest Islander', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const look = heaviestLook();
    type Peak = { value: number; at: string };
    const most = { drawCalls: { value: 0, at: '' } as Peak, triangles: { value: 0, at: '' } as Peak };
    // Make Ten at its heaviest: every numeral 1 to 9 on the reef, so all nine digit batches draw.
    const makeTen = { board: Array.from({ length: 64 }, (_, s) => 1 + (s % 9)), appearance: Array.from({ length: 64 }, (_, s) => s % 4), makeTen: true };
    const reefs = [
      ...REEF_WORLDS.map(world => [world, fullReef(reef3DLevel(`${world}-1`)!.rocks)] as const),
      ['Make Ten', makeTen] as const,
    ];
    // The largest clear preview: two rows and three columns at once (34 spaces).
    const cross = [...new Set([...Array.from({ length: 16 }, (_, i) => 16 + i), ...Array.from({ length: 24 }, (_, i) => Math.floor(i / 3) * 8 + 2 + (i % 3))])];
    expect(cross).toHaveLength(34);
    for (const atmosphere of [{ timeOfDay: 'night', weather: 'fireflies' }, { timeOfDay: 'day', weather: 'rain' }, { timeOfDay: 'sunset', weather: 'leaves' }] as Atmosphere[]) {
      for (const outfit of outfitIds) {
        const world = new LagoonWorld(look, { outfit, atmosphere });
        for (const d of DEVICES) {
          for (const [label, reef] of reefs) {
            // Make Ten deals only the Polyp, each with its number (the dimmed one draws the dim digit batch).
            const tray: ReefTraySlot[] = 'makeTen' in reef
              ? [{ shape: POLYP_INDEX, color: 0, value: 7 }, { shape: POLYP_INDEX, color: 1, dim: true, value: 3 }, { shape: POLYP_INDEX, color: 2, value: 9 }]
              : [{ shape: 13, color: 0 }, { shape: 13, color: 1, dim: true }, { shape: 12, color: 2 }];
            const held = 'makeTen' in reef ? { shape: POLYP_INDEX, color: 3, left: 40, top: 300, value: 5 } : { shape: 13, color: 3, left: 40, top: 300 };
            world.update(frame(d, {
              ...reef, scenery: label === 'Make Ten' ? 'w1' : label, atmosphere, outfit, clock: 6, reducedMotion: false,
              fish: [0, 9, 18, 27, 36, 44, 53, 62],
              landing: [1, 2, 3, 10, 11, 12], preview: { spaces: cross, glow: 1 },
              tray, held, school: 0.5, islander: { look: 0.6 },
            }));
            if ('makeTen' in reef) {
              expect(inside(world).digits.every(b => b.mesh.count > 0), 'all nine numerals').toBe(true);
              expect(inside(world).digitsDim.some(b => b.mesh.count > 0), 'a dimmed numeral').toBe(true);
            }
            const st = world.measureFrameStats();
            const at = `${d.label} ${label} ${atmosphere.weather} ${outfit}`;
            if (st.drawCalls > most.drawCalls.value) most.drawCalls = { value: st.drawCalls, at };
            if (st.triangles > most.triangles.value) most.triangles = { value: st.triangles, at };
            expect(st.drawCalls, `${at} draw calls`).toBeLessThanOrEqual(120);
            expect(st.triangles, `${at} triangles`).toBeLessThanOrEqual(120_000);
          }
        }
        world.dispose();
      }
    }
    console.log('heaviest look', look, 'peaks at maximum load', most);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('frees every geometry, material and texture, recursively, on dispose', () => {
    const world = new LagoonWorld(defaultLook, { outfit: 'starlight', atmosphere: { timeOfDay: 'night', weather: 'snow' } });
    world.update(frame(DEVICES[6], { ...fullReef([18, 45]), fish: [1], landing: [], preview: { spaces: [0, 1], glow: 1 }, tray: [{ shape: 5, color: 1, dim: true }, null, { shape: 2, color: 0 }], held: { shape: 4, color: 2, left: 30, top: 200 }, school: 0.4, atmosphere: { timeOfDay: 'night', weather: 'snow' } }));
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
    expect(geometries.size).toBeGreaterThan(40);
  });

  it('frees what it replaces and grows nothing over ten rounds of changing screens, skies, outfits and looks', () => {
    const world = new LagoonWorld(defaultLook);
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
      const tray = [{ shape: round, color: 0 }, { shape: 13 - round, color: 1 }, null];
      world.update(frame(DEVICES[round % DEVICES.length], { ...fullReef(), atmosphere, tray, outfit: outfitIds[round % 4], clock: round, school: round % 2 ? 0.5 : null }));
      world.setIslanderLook({ ...defaultLook, hairStyle: hairStyles[round % hairStyles.length] });
      watch();
      const held = new Set([...gpuResourcesOf(world.scene).geometries, ...world.ownedResources().geometries]);
      expect([...live].filter(g => !held.has(g))).toEqual([]);
      sizes.push(held.size);
    }
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(6);
    world.dispose();
    expect(live.size).toBe(0);
  });

  it('keeps its pools big enough for the maximum load', () => {
    expect(LAGOON_POOLS.board).toBe(64);
    expect(LAGOON_POOLS.trayCells).toBeGreaterThanOrEqual(18);
  });
});

describe('Reef Builder 3D: our own code, off until switched on', () => {
  const ROOT = join(__dirname, '..');
  const DIR = join(ROOT, 'src/arcade/games/reef-builder/three');
  const walk = (dir: string): string[] => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });

  it('imports nothing from the 2D game, the screen or the shared app files, and writes every colour as #RRGGBB', () => {
    const files = readdirSync(DIR).filter(f => /\.tsx?$/.test(f));
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      const src = readFileSync(join(DIR, file), 'utf8');
      for (const pattern of [/from\s+'\.\.\/(?:engine|View|geometry|illustrated)'/, /ArcadeScreen|plays'|registry'|play\/choose|\/state\//]) expect(src, `${file} ${pattern}`).not.toMatch(pattern);
      for (const literal of src.match(/'#[^']*'/g) ?? []) expect(literal, file).toMatch(/^'#[0-9A-F]{6}'$/);
    }
  });

  it('is not imported by any app file yet', () => {
    for (const file of walk(join(ROOT, 'src')).filter(f => !f.startsWith(DIR) && /\.tsx?$/.test(f))) {
      expect(readFileSync(file, 'utf8'), relative(ROOT, file)).not.toMatch(/reef-builder\/three/);
    }
  });
});
