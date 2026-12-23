/**
 * Measuring the ride as drawn (amendment 2, #461), without a screen: triangles of the drawn geometry are
 * projected through the scene's own camera to the screen and filled into a fine grid of cells, as the
 * prototype's raster method did. Shares and distances are read from the filled cells.
 */
import { Vector3, type BufferGeometry, type Camera, type Mesh, type Object3D } from 'three';

const _v = new Vector3();

/** A square grid of cells (px), centred where it is reset. */
export class Grid {
  readonly n: number;
  readonly cells: Uint8Array;
  x0 = 0;
  y0 = 0;
  constructor(readonly half: number, readonly cell: number) {
    this.n = Math.ceil((2 * half) / cell);
    this.cells = new Uint8Array(this.n * this.n);
  }
  reset(cx: number, cy: number) {
    this.cells.fill(0);
    this.x0 = cx - this.half;
    this.y0 = cy - this.half;
  }
  /** Centre of cell (i, j) in px. */
  at(i: number, j: number): [number, number] {
    return [this.x0 + (i + 0.5) * this.cell, this.y0 + (j + 0.5) * this.cell];
  }
  tri(ax: number, ay: number, bx: number, by: number, cx: number, cy: number) {
    const { cell, n, x0, y0 } = this;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-12) return;
    const s = area > 0 ? 1 : -1;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / cell)),
      i1 = Math.min(n - 1, Math.floor((Math.max(ax, bx, cx) - x0) / cell)),
      j0 = Math.max(0, Math.floor((Math.min(ay, by, cy) - y0) / cell)),
      j1 = Math.min(n - 1, Math.floor((Math.max(ay, by, cy) - y0) / cell));
    for (let j = j0; j <= j1; j++) {
      const py = y0 + (j + 0.5) * cell;
      for (let i = i0; i <= i1; i++) {
        const px = x0 + (i + 0.5) * cell;
        const w0 = s * ((bx - ax) * (py - ay) - (by - ay) * (px - ax));
        const w1 = s * ((cx - bx) * (py - by) - (cy - by) * (px - bx));
        const w2 = s * ((ax - cx) * (py - cy) - (ay - cy) * (px - cx));
        if (w0 >= 0 && w1 >= 0 && w2 >= 0) this.cells[j * n + i] = 1;
      }
    }
  }
}

/** Screen px of a world point through `camera` (matrices current) on a `w` by `h` screen. */
export function toScreen(camera: Camera, w: number, h: number, x: number, y: number, z: number, out: [number, number] = [0, 0]): [number, number] {
  _v.set(x, y, z).project(camera);
  out[0] = ((_v.x + 1) / 2) * w;
  out[1] = ((1 - _v.y) / 2) * h;
  return out;
}

let proj = new Float32Array(0);
/** Fill every triangle of `meshes` (world matrices current) into `grid`. */
export function fillMeshes(grid: Grid, meshes: readonly Mesh[], camera: Camera, w: number, h: number) {
  for (const m of meshes) {
    const geo: BufferGeometry = m.geometry,
      pos = geo.getAttribute('position'),
      index = geo.getIndex();
    if (proj.length < pos.count * 2) proj = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      _v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).project(camera);
      proj[i * 2] = ((_v.x + 1) / 2) * w;
      proj[i * 2 + 1] = ((1 - _v.y) / 2) * h;
    }
    const count = index ? index.count : pos.count;
    for (let k = 0; k + 2 < count; k += 3) {
      const a = index ? index.getX(k) : k,
        b = index ? index.getX(k + 1) : k + 1,
        c = index ? index.getX(k + 2) : k + 2;
      grid.tri(proj[a * 2], proj[a * 2 + 1], proj[b * 2], proj[b * 2 + 1], proj[c * 2], proj[c * 2 + 1]);
    }
  }
}

/** The meshes that are direct children of `groups` (their own lit and ink meshes, not their joints' parts). */
export function ownMeshes(groups: readonly Object3D[]): Mesh[] {
  const out: Mesh[] = [];
  for (const g of groups) for (const c of g.children) if ((c as Mesh).isMesh) out.push(c as Mesh);
  return out;
}

/** Every mesh under `roots`. */
export function allMeshes(roots: readonly Object3D[]): Mesh[] {
  const out: Mesh[] = [];
  for (const r of roots)
    r.traverse(o => {
      if ((o as Mesh).isMesh) out.push(o as Mesh);
    });
  return out;
}

/**
 * The filled cells against a circle (px): the share of filled cells outside it, and the farthest a filled
 * cell's centre lies past its edge (px, 0 when none).
 */
export function againstCircle(grid: Grid, cx: number, cy: number, r: number): { area: number; outside: number; past: number } {
  let area = 0,
    outside = 0,
    past = 0;
  const { n } = grid;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      if (!grid.cells[j * n + i]) continue;
      area++;
      const [x, y] = grid.at(i, j);
      const d = Math.hypot(x - cx, y - cy) - r;
      if (d > 0) {
        outside++;
        past = Math.max(past, d);
      }
    }
  return { area, outside: area ? outside / area : 0, past };
}

/** The share of a disc (px) that the filled cells cover. */
export function discCover(grid: Grid, cx: number, cy: number, r: number): number {
  let inDisc = 0,
    covered = 0;
  const { n } = grid;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const [x, y] = grid.at(i, j);
      if (Math.hypot(x - cx, y - cy) > r) continue;
      inDisc++;
      if (grid.cells[j * n + i]) covered++;
    }
  return inDisc ? covered / inDisc : 0;
}
