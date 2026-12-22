/**
 * Shared pieces for the 3D harbor tests: the screens the scene tests use, a frame builder, drawn
 * boxes through the real camera, the tones a model shows the camera, the heaviest Islander, and the
 * peak of CC1.09's effects.
 */
import { createHash } from 'node:crypto';
import { Matrix4, Vector3, type BufferGeometry, type InstancedMesh, type Mesh } from 'three';
import { accessories, bottoms, brows, builds, cheeks, defaultLook, freckles, hairStyles, hats, lashes, outfits, shoes, tops, type IslanderLook } from '../../src/islander/look';
import { cargoKinds, type CargoKind } from '../../src/arcade/games/canoe-cargo/cargo/bundles';
import { COS_PITCH, HARBOR_POOLS, HarborWorld, HOLD_COLS, HOLD_ROWS, ROW_STRETCH, SIN_PITCH, type HarborCell, type HarborSceneFrame } from '../../src/arcade/games/canoe-cargo/three';
import type { Rgb } from './crossing-colour';

/** The screens the harbor scene tests use: phones and the family iPad, both ways up. */
export const DEVICES = [
  { label: '375x667', w: 375, h: 667, insets: { top: 20, bottom: 0, left: 0, right: 0 }, overlayTop: 62 },
  { label: '390x844', w: 390, h: 844, insets: { top: 47, bottom: 34, left: 0, right: 0 }, overlayTop: 62 },
  { label: '430x932', w: 430, h: 932, insets: { top: 59, bottom: 34, left: 0, right: 0 }, overlayTop: 62 },
  { label: '744x1133', w: 744, h: 1133, insets: { top: 24, bottom: 20, left: 0, right: 0 }, overlayTop: 62 },
  { label: '1133x744', w: 1133, h: 744, insets: { top: 24, bottom: 20, left: 0, right: 0 }, overlayTop: 62 },
  { label: '844x390', w: 844, h: 390, insets: { top: 0, bottom: 21, left: 59, right: 59 }, overlayTop: 62 },
  { label: '667x375', w: 667, h: 375, insets: { top: 0, bottom: 0, left: 0, right: 0 }, overlayTop: 62 },
] as const;
export type Device = (typeof DEVICES)[number];

export function frame(d: Device, extra: Partial<HarborSceneFrame> = {}): HarborSceneFrame {
  return { width: d.w, height: d.h, insets: d.insets, overlayTop: d.overlayTop, board: [], clock: 1, reducedMotion: true, ...extra };
}

/** Every cell of the hold, one commodity (or stuck crates), with Number Voyage values. */
export function fullHold(kind: CargoKind | 'stuck'): HarborCell[] {
  const out: HarborCell[] = [];
  for (let row = 0; row < HOLD_ROWS; row++) for (let col = 0; col < HOLD_COLS; col++) out.push({ row, col, kind: kind === 'stuck' ? 'crate' : kind, stuck: kind === 'stuck', value: 1 + ((row + col) % 3) });
  return out;
}

export const triangles = (g: BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;

/** Where the real camera draws a world point, in screen points. */
function toScreen(world: HarborWorld, v: Vector3): { x: number; y: number } {
  const f = world.framing, p = v.clone().project(world.camera);
  return { x: ((p.x + 1) / 2) * f.width, y: ((1 - p.y) / 2) * f.height };
}

/** Screen box of instance `i` of a mesh (or of a whole mesh), read through the real camera; `part` keeps only the points at some screen heights. */
export function drawnBox(world: HarborWorld, mesh: Mesh | InstancedMesh, i = -1, part: (y: number) => boolean = () => true) {
  const m = new Matrix4(), v = new Vector3();
  mesh.updateWorldMatrix(true, true);
  if (i >= 0) (mesh as InstancedMesh).getMatrixAt(i, m); else m.identity();
  m.premultiply(mesh.matrixWorld);
  const p = mesh.geometry.getAttribute('position');
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let k = 0; k < p.count; k++) {
    const s = toScreen(world, v.fromBufferAttribute(p, k).applyMatrix4(m));
    if (!part(s.y)) continue;
    minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x); minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
  }
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, minX, maxX, minY, maxY };
}

/** Screen centre of instance `i` of an instanced model, from its own bounding box (cheap: eight corners). */
export function drawnCentre(world: HarborWorld, mesh: InstancedMesh, i: number): { x: number; y: number } {
  const g = mesh.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  const b = g.boundingBox!, m = new Matrix4();
  mesh.updateWorldMatrix(true, false);
  mesh.getMatrixAt(i, m);
  m.premultiply(mesh.matrixWorld);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
    const s = toScreen(world, new Vector3(x, y, z).applyMatrix4(m));
    minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x); minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
  }
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
}

/**
 * The tones a built model shows the camera and how much of its drawn area each covers: its triangles
 * rasterised along the 8° view (instances are scaled by ROW_STRETCH vertically), nearest face winning.
 */
export function visibleTones(g: BufferGeometry): { rgb: Rgb; share: number }[] {
  // Worlds and skies share most models. The answer depends only on these numbers, so the same ones are drawn once.
  // They are read as drawTones reads them, however the model stores them.
  const p = g.getAttribute('position'), c = g.getAttribute('color'), read: number[] = [g.index ? g.index.count : -1];
  for (let i = 0; i < p.count; i++) read.push(p.getX(i), p.getY(i), p.getZ(i), c.getX(i), c.getY(i), c.getZ(i));
  if (g.index) for (let i = 0; i < g.index.count; i++) read.push(g.index.getX(i));
  const key = createHash('sha1').update(Float64Array.from(read)).digest('hex'), known = drawnTones.get(key);
  const tones = known ?? drawTones(g);
  if (!known) drawnTones.set(key, tones);
  return tones.map(t => ({ rgb: [...t.rgb], share: t.share }));
}
const drawnTones = new Map<string, { rgb: Rgb; share: number }[]>();
function drawTones(g: BufferGeometry): { rgb: Rgb; share: number }[] {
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
export function heaviestLook(): IslanderLook {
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

/**
 * CC1.09's effects all at their peak at once (PR #337): a Full Voyage's gold flash on four rows, the
 * lantern glow and the sunset spotlight, the amber gunwale, the hull moving, Poko cheering, and a full
 * pool of spray drops. With them on top of the spec's maximum load, the budget test measures the true
 * combined peak.
 */
export const CC109_PEAK = {
  flash: { rows: [10, 11, 12, 13], sweep: 1, glow: 1 },
  lanternGlow: 1,
  spotlight: 1,
  amber: 0.8,
  hull: 0.05,
  poko: { cheer: 1, wave: 1 },
  spray: Array.from({ length: 32 }, (_, i) => ({ row: (i * 5) % 14 - 2, col: i % 9, size: 1.2 })),
} satisfies Partial<HarborSceneFrame>;

/** Every canoe the harbor can draw at once, two whole convoys, in the open on both sides of the hold. */
export const PEAK_CANOES = Array.from({ length: HARBOR_POOLS.canoes }, (_, i) => ({ row: 2 + 3 * (i % 4), col: i % 2 ? 11 + i : -3 - i, lane: 11 - 2.9 * i }));

/**
 * The spec's maximum load: a full hold plus a bundle in the ceiling rows, its landing light, every canoe,
 * the drop column, high water and the rescue wave. Every parcel shows a 3, Number Voyage's heaviest
 * numeral, and Helper's golden shimmer lights a four-cell spot; both are drawn in Number Voyage only.
 */
export function maxLoad(board: readonly HarborCell[], kind: CargoKind): Partial<HarborSceneFrame> {
  return {
    board: board.map(c => ({ ...c, value: 3 })), clock: 6, reducedMotion: false,
    active: [{ row: -3, col: 3, kind, value: 3 }, { row: -2, col: 3, kind, value: 3 }, { row: -1, col: 3, kind, value: 3 }, { row: -1, col: 4, kind, value: 3 }],
    landing: [{ row: 0, col: 3 }, { row: 1, col: 3 }, { row: 2, col: 3 }, { row: 2, col: 4 }],
    hint: { cells: [{ row: 4, col: 0 }, { row: 4, col: 1 }, { row: 5, col: 0 }, { row: 5, col: 1 }], glow: 1 },
    canoes: PEAK_CANOES,
    dropColumn: { col: 3, width: 2, fromRow: -3, toRow: 3 },
    highWater: true, rescue: { row: 3 }, islander: { wave: 1, steer: 0.5, lift: 0.5 },
    ...CC109_PEAK,
  };
}

/** The heaviest of the four commodities, by its own model's triangles. */
export function heaviestKind(): CargoKind {
  const world = new HarborWorld(defaultLook);
  const parcels = (world as unknown as { parcels: Record<CargoKind, { lit: { mesh: Mesh } }> }).parcels;
  const kind = [...cargoKinds].sort((a, b) => triangles(parcels[b].lit.mesh.geometry) - triangles(parcels[a].lit.mesh.geometry))[0];
  world.dispose();
  return kind;
}
