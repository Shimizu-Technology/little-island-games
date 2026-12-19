/** This helper reads the colours of Beach Ball's pieces as its straight-down camera sees them. */
import { Vector3, type BufferGeometry } from 'three';
import { hexOf, rgb, type Rgb } from './crossing-colour';

/** This gives the tones of a geometry the straight-down camera sees most of: upward faces weighted by their area from above. */
export function topTones(g: BufferGeometry): { hex: string; share: number; rgb: Rgb }[] {
  const p = g.getAttribute('position'), c = g.getAttribute('color'), idx = g.getIndex();
  const area = new Map<string, number>();
  const n = idx ? idx.count : p.count;
  let total = 0;
  for (let k = 0; k < n; k += 3) {
    const [a, b, d] = idx ? [idx.getX(k), idx.getX(k + 1), idx.getX(k + 2)] : [k, k + 1, k + 2];
    const ax = p.getX(b) - p.getX(a), az = p.getZ(b) - p.getZ(a), bx = p.getX(d) - p.getX(a), bz = p.getZ(d) - p.getZ(a);
    const s = Math.abs(ax * bz - az * bx) / 2;
    const e1 = new Vector3().fromBufferAttribute(p, b).sub(new Vector3().fromBufferAttribute(p, a));
    const e2 = new Vector3().fromBufferAttribute(p, d).sub(new Vector3().fromBufferAttribute(p, a));
    if (e1.cross(e2).normalize().y < 0.3) continue;
    const hex = hexOf([c.getX(a), c.getY(a), c.getZ(a)]);
    area.set(hex, (area.get(hex) ?? 0) + s);
    total += s;
  }
  return [...area.entries()].sort((x, y) => y[1] - x[1]).map(([hex, s]) => ({ hex, share: s / total, rgb: rgb(hex) }));
}
