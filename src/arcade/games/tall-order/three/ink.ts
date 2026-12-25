/**
 * The beach's ink outlines (order p1.17). An outline is the back faces of a copy of a piece pushed out a little all round,
 * drawn in one dark colour. The pieces are flat-shaded on purpose (three/pieces.ts `fit` lights each face on its own), so
 * every corner of a piece is held by several copies of one point, one for each face that meets there, each with its own
 * face's normal. Pushing each copy out along its own face's normal (kit3d `inflate`) moves the copies of one corner to
 * different places: the faces come apart, and the outline breaks into loose slivers with sky between them.
 *
 * `inkShell` pushes every copy of a point the same way instead: along the average of the normals of all the faces that
 * meet there, each counted by its corner's angle, so a face split into two triangles counts once. The shell stays as
 * closed as the piece it outlines. Each point moves far enough that every face round it moves out by the full thickness
 * (a cube's corner moves √3 times as far as a flat face), up to MITRE_MOST times, so sharp tips don't spike. Hidden
 * caps where two merged parts sit flush, facing exactly opposite ways at one place, are left out (order p1.17 review),
 * so a seam inside a piece never flares its outline.
 *
 * Pure: it reads positions only and returns a new geometry.
 */
import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';

/** The farthest a point moves, as a share of the thickness, at a sharp corner. */
export const MITRE_MOST = 2.5;
/** Points closer than this, in H, are one point. Copies of one corner are exactly equal; this only absorbs rounding. */
export const WELD = 1e-6;

const key = (x: number, y: number, z: number) => `${Math.round(x / WELD)},${Math.round(y / WELD)},${Math.round(z / WELD)}`;

/** Every point of `g` (non-indexed or indexed) grouped with the other copies of the same place: a group number per point. */
export function weldGroups(g: BufferGeometry): { group: Int32Array; groups: number } {
  const p = g.getAttribute('position'), seen = new Map<string, number>(), group = new Int32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const k = key(p.getX(i), p.getY(i), p.getZ(i));
    let n = seen.get(k);
    if (n === undefined) { n = seen.size; seen.set(k, n); }
    group[i] = n;
  }
  return { group, groups: seen.size };
}

/** The triangles of `g` as triples of point indices. */
export function triangles(g: BufferGeometry): Uint32Array {
  if (g.index) return Uint32Array.from(g.index.array as ArrayLike<number>);
  const n = g.getAttribute('position').count, out = new Uint32Array(n - (n % 3));
  for (let i = 0; i < out.length; i++) out[i] = i;
  return out;
}

/** A copy of `g` pushed out by `d` along each place's angle-weighted average normal: one closed outline shell. */
export function inkShell(g: BufferGeometry, d: number): BufferGeometry {
  const p = g.getAttribute('position'), { group, groups } = weldGroups(g), tri = triangles(g);
  // Each place's faces, by normal: an angle-weighted normal per distinct face direction meeting there.
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), e1 = new Vector3(), e2 = new Vector3(), n = new Vector3();
  const around: { x: number; y: number; z: number; w: number }[][] = Array.from({ length: groups }, () => []);
  for (let t = 0; t < tri.length; t += 3) {
    a.fromBufferAttribute(p, tri[t]); b.fromBufferAttribute(p, tri[t + 1]); c.fromBufferAttribute(p, tri[t + 2]);
    n.subVectors(c, b).cross(e1.subVectors(a, b));
    if (n.lengthSq() < 1e-30) continue;
    n.normalize();
    // Each corner adds the face's normal times the angle the face makes at that corner.
    const corners = [[a, b, c], [b, c, a], [c, a, b]] as const;
    for (let k = 0; k < 3; k++) {
      const [at, u, v] = corners[k];
      e1.subVectors(u, at); e2.subVectors(v, at);
      const angle = e1.angleTo(e2);
      if (!Number.isFinite(angle)) continue;
      const list = around[group[tri[t + k]]], same = list.find(f => f.x * n.x + f.y * n.y + f.z * n.z > 1 - 1e-6);
      if (same) same.w += angle; else list.push({ x: n.x, y: n.y, z: n.z, w: angle });
    }
  }
  // Two faces meeting at a place but facing exactly opposite ways are the hidden caps where two merged parts sit flush
  // (the tray's rim on its body, the cloth's squares side by side): inside the piece, never on its outline. They are left
  // out, so they neither tilt the push nor call for a sharp corner's mitre.
  const sum = new Float32Array(groups * 3), least = new Float32Array(groups).fill(1);
  for (let gi = 0; gi < groups; gi++) {
    const list = around[gi], kept = list.filter(f => !list.some(o => o !== f && f.x * o.x + f.y * o.y + f.z * o.z < -1 + 1e-6));
    const use = kept.length ? kept : list;
    for (const f of use) { sum[gi * 3] += f.x * f.w; sum[gi * 3 + 1] += f.y * f.w; sum[gi * 3 + 2] += f.z * f.w; }
    const l = Math.hypot(sum[gi * 3], sum[gi * 3 + 1], sum[gi * 3 + 2]);
    if (l > 0) { sum[gi * 3] /= l; sum[gi * 3 + 1] /= l; sum[gi * 3 + 2] /= l; }
    // How far it moves: far enough that the kept face leaning most away from its push still moves out by d.
    for (const f of use) least[gi] = Math.min(least[gi], sum[gi * 3] * f.x + sum[gi * 3 + 1] * f.y + sum[gi * 3 + 2] * f.z);
  }
  const out = new Float32Array(p.count * 3), normals = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const gi = group[i], push = d * Math.min(MITRE_MOST, 1 / Math.max(least[gi], 1 / MITRE_MOST));
    for (let k = 0; k < 3; k++) {
      out[i * 3 + k] = p.array[i * 3 + k] + sum[gi * 3 + k] * push;
      normals[i * 3 + k] = sum[gi * 3 + k];
    }
  }
  const shell = new BufferGeometry();
  shell.setAttribute('position', new Float32BufferAttribute(out, 3));
  shell.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  if (g.index) shell.setIndex(g.index.clone());
  shell.computeBoundingSphere();
  return shell;
}
