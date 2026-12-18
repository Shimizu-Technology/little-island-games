/**
 * The tones a built Palm Patrol model shows the camera (PP1.14's contrast check over every world, sky and weather).
 * The same raster as `palm-grove-scene.test.ts` uses, kept here so a new check reads the very same measure.
 */
import type { BufferGeometry } from 'three';
import { COS_EL, SIN_EL } from '../../src/arcade/games/palm-patrol/three/view';

/**
 * The tones a built model shows the camera and how much of its drawn area each covers: its
 * triangles rasterised straight down the 70° view at a quarter unit, nearest face winning.
 */
export function visibleTones(g: BufferGeometry): { rgb: [number, number, number]; share: number }[] {
  const geo = g.index ? g.toNonIndexed() : g;
  const p = geo.getAttribute('position'), c = geo.getAttribute('color'), res = 4;
  const pts: [number, number, number][] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    pts.push([x * res, (z * SIN_EL - y * COS_EL) * res, y * SIN_EL + z * COS_EL]);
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
  const tones = new Map<string, { rgb: [number, number, number]; n: number }>();
  let total = 0;
  for (const i of owner) {
    if (i < 0) continue;
    const rgb: [number, number, number] = [c.getX(i), c.getY(i), c.getZ(i)];
    const key = rgb.map(v => v.toFixed(5)).join();
    const t = tones.get(key) ?? { rgb, n: 0 };
    t.n++; tones.set(key, t); total++;
  }
  if (geo !== g) geo.dispose();
  return [...tones.values()].map(t => ({ rgb: t.rgb, share: t.n / total })).sort((a, b) => b.share - a.share);
}
