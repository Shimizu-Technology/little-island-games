/**
 * Shapes for the raised forest (spec amendment 2, "The look"; issue #462). Every builder returns fresh
 * geometry that its owner frees. Nothing here uses a canvas or a texture, so the same shapes draw on the
 * web and on a phone: soft glows, haze and light shafts are see-through vertex colours (RGBA).
 *
 * Units follow the trunks (pieces.ts): a trunk half is one unit wide with its opening edge at y = 0 and its
 * body below. A fringe is built the same way and placed and turned with its trunk half.
 */
import { BufferGeometry, Color, Float32BufferAttribute } from 'three';
import { merge } from '../../../kit3d/paint';
import type { FlightWorldLook, RaisedForestLook, RaisedSkyLook } from './look';
import { noise, Sheet, softLeaf, TRUNK_LENGTH, TRUNK_OUTER_RADIUS, tube, type P3 } from './pieces';

/**
 * The fringe's reach past its trunk, for a trunk one unit wide. With the widest trunk (0.09 H) this is
 * 0.016 H, which leaves room inside the spec's 0.02 H for the perspective of leaves nearer the camera.
 */
export const FRINGE_REACH = 0.18;
/** Farthest any fringe part reaches from the trunk's axis (unit-wide trunk): sideways, forwards or back. */
export const FRINGE_RADIUS = TRUNK_OUTER_RADIUS + FRINGE_REACH;
/** How far the short leaf tips curl over the edge into the opening (world units, never scaled). */
export const FRINGE_TIP_RISE = 0.06;

type V3 = [number, number, number];
const sub = (a: P3, b: P3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * A pointed leaf between `base` and `tip`, `width` across, facing `facing` (roughly). Its midrib splits a lit
 * and a shaded half, and its normals dome a little so it shades like a cushion.
 */
function leaf(s: Sheet, base: P3, tip: P3, width: number, facing: P3, light: string, shade: string, n = 8): void {
  const axis = norm(sub(tip, base));
  const side = norm(cross(axis, [facing[0], facing[1], facing[2]]));
  const normal = norm(cross(side, axis));
  const len = Math.hypot(tip[0] - base[0], tip[1] - base[1], tip[2] - base[2]);
  const mid: P3 = [(base[0] + tip[0]) / 2 + normal[0] * 0.02, (base[1] + tip[1]) / 2 + normal[1] * 0.02, (base[2] + tip[2]) / 2 + normal[2] * 0.02];
  const rim: P3[] = [];
  const rimN: P3[] = [];
  for (let k = 0; k < n; k++) {
    const t = (k / n) * Math.PI * 2;
    const along = Math.cos(t) * (len / 2);
    // Narrow toward both ends, a little more toward the tip.
    const across = Math.sin(t) * (width / 2) * (Math.cos(t) > 0 ? 0.85 : 1);
    rim.push([
      mid[0] + axis[0] * along + side[0] * across - normal[0] * 0.02,
      mid[1] + axis[1] * along + side[1] * across - normal[1] * 0.02,
      mid[2] + axis[2] * along + side[2] * across - normal[2] * 0.02,
    ]);
    const d = norm([normal[0] + side[0] * Math.sin(t) * 0.5, normal[1] + side[1] * Math.sin(t) * 0.5, normal[2] + side[2] * Math.sin(t) * 0.5]);
    rimN.push(d);
  }
  for (let k = 0; k < n; k++) {
    const k1 = (k + 1) % n;
    // Wound to face along `normal` (side x axis), so the leaf's front faces out.
    s.tri(mid, rim[k1], rim[k], k < n / 2 ? light : shade, [normal, rimN[k1], rimN[k]]);
  }
}

const around = (a: number, r: number, y: number): P3 => [Math.sin(a) * r, y, Math.cos(a) * r];

/**
 * A leafy fringe round one opening edge of a trunk one unit wide: two rings of pointed leaves hugging the
 * trunk just below the edge, a few short tips curling over it, and two small flowers. Every part stays
 * within `FRINGE_RADIUS` of the trunk's axis, whichever way it turns, and at most `FRINGE_TIP_RISE` above
 * the edge, so a fringe never reaches more than 0.02 H past its trunk (tests/flight-raised-forest.test.ts).
 */
export function fringeGeometry(R: RaisedForestLook, seed: number): BufferGeometry {
  const s = new Sheet();
  const [light, mid, deep] = R.fringe;
  const ring = (count: number, top: number, drop: number, rBase: number, rTip: number, width: number, turn: number, tones: readonly [string, string]) => {
    for (let i = 0; i < count; i++) {
      const a = turn + (i / count) * Math.PI * 2 + (noise(seed + i * 3.3) - 0.5) * 0.3;
      const y0 = top - noise(seed + i * 1.9) * 0.05;
      const len = drop * (0.8 + noise(seed + i * 2.7) * 0.35);
      const base = around(a, rBase, y0);
      const tip = around(a + (noise(seed + i) - 0.5) * 0.25, rTip, y0 - len);
      leaf(s, base, tip, width, around(a, 1, 0.25), i % 2 ? tones[0] : tones[1], deep, 8);
    }
  };
  // From the lowest, darkest ring up to the lit ring just under the edge, each overlapping the one below.
  ring(10, -0.75, 0.55, 0.47, 0.52, 0.32, 0.5, [deep, mid]);
  ring(11, -0.4, 0.55, 0.49, 0.6, 0.34, 0.2, [mid, deep]);
  ring(13, -0.03, 0.5, 0.52, 0.66, 0.3, 0, [light, mid]);
  // Short tips curling over the edge, on the trunk's top, never past the fringe's radius.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.6;
    leaf(s, around(a, 0.3, 0), around(a + 0.2, 0.46, FRINGE_TIP_RISE), 0.12, [0, 1, 0], light, mid, 6);
  }
  const parts = [s.geometry()];
  // Two small flowers on the front of the ring.
  const flowers = new Sheet();
  for (const a of [-0.55, 0.7]) {
    const c = around(a, 0.56, -0.14);
    const n: P3 = [Math.sin(a), 0, Math.cos(a)];
    const side: P3 = [Math.cos(a), 0, -Math.sin(a)];
    for (let k = 0; k < 5; k++) {
      const t0 = (k / 5) * Math.PI * 2;
      const t1 = ((k + 0.5) / 5) * Math.PI * 2;
      const p = (t: number, r: number): P3 => [c[0] + side[0] * Math.cos(t) * r, c[1] + Math.sin(t) * r, c[2] + side[2] * Math.cos(t) * r];
      flowers.tri(c, p(t0, 0.075), p(t1, 0.045), R.fringeFlower, [n, n, n]);
      flowers.tri(c, p(t1, 0.045), p(t0 + (Math.PI * 2) / 5, 0.075), R.fringeFlower, [n, n, n]);
    }
    const core: P3 = [c[0] + n[0] * 0.01, c[1], c[2] + n[2] * 0.01];
    for (let k = 0; k < 4; k++) {
      const t0 = (k / 4) * Math.PI * 2,
        t1 = ((k + 1) / 4) * Math.PI * 2;
      flowers.tri(core, [core[0] + side[0] * Math.cos(t0) * 0.025, core[1] + Math.sin(t0) * 0.025, core[2] + side[2] * Math.cos(t0) * 0.025], [core[0] + side[0] * Math.cos(t1) * 0.025, core[1] + Math.sin(t1) * 0.025, core[2] + side[2] * Math.cos(t1) * 0.025], R.fringeFlowerCore, [n, n, n]);
    }
  }
  parts.push(flowers.geometry());
  return clampRadius(merge(parts), FRINGE_RADIUS);
}

/** Pulls any vertex that strays past `radius` from the y axis back onto it (leaf tips at their widest). */
function clampRadius(g: BufferGeometry, radius: number): BufferGeometry {
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i),
      r = Math.hypot(x, z);
    if (r > radius) pos.setXYZ(i, (x / r) * radius, pos.getY(i), (z / r) * radius);
  }
  pos.needsUpdate = true;
  g.computeBoundingSphere();
  return g;
}

/**
 * The fuller trunk's own extra (A2): a climbing vine with small leaves winding down the bark and two more
 * moss cushions, all inside the trunk's counted width, so its drawn edge is today's (within 1% of H).
 */
export function trunkVineGeometry(look: FlightWorldLook, variant: number): BufferGeometry {
  const R = look.raised;
  if (!R) return new BufferGeometry();
  const pts: P3[] = [];
  const start = variant ? 1.9 : 0.4;
  const turns = variant ? 1.1 : -1.3;
  const steps = 14;
  const span = TRUNK_LENGTH - 1.2;
  for (let k = 0; k <= steps; k++) {
    const u = k / steps;
    pts.push(around(start + turns * Math.PI * 2 * u, 0.452, -0.55 - u * span));
  }
  const s = new Sheet();
  for (let k = 1; k < steps; k++) {
    const p = pts[k];
    const a = Math.atan2(p[0], p[2]);
    for (const side of [-1, 1]) {
      const tip = around(a + side * 0.5, 0.476, p[1] - 0.3);
      leaf(s, around(a, 0.47, p[1]), tip, 0.2, around(a, 1, 0), k % 2 ? R.trunkVine[0] : R.trunkVine[1], R.trunkVine[1], 6);
    }
  }
  // Two more moss cushions, flat on the bark.
  for (const [a, depth] of variant ? [[2.2, 3.4], [-1.4, 6.8]] : [[-2.1, 2.6], [1.2, 5.6]]) {
    const c = around(a, 0.478, -depth);
    const n = around(a, 1, 0);
    for (let k = 0; k < 7; k++) {
      const t0 = (k / 7) * Math.PI * 2,
        t1 = ((k + 1) / 7) * Math.PI * 2;
      s.tri(c, around(a + Math.cos(t0) * 0.3, 0.466, -depth + Math.sin(t0) * 0.16), around(a + Math.cos(t1) * 0.3, 0.466, -depth + Math.sin(t1) * 0.16), R.trunkMoss, [n, n, n]);
    }
  }
  return clampRadius(merge([tube(pts, 0.022, R.vine, 4), s.geometry()]), TRUNK_OUTER_RADIUS - 0.004);
}

/**
 * One canopy clump: overlapping soft leaves, darker inside and lighter at the lit tips, trailing two short
 * vines. Its lowest point is at y = 0 and the clump grows up from there, so it is placed by its foot.
 */
export function canopyClumpGeometry(R: RaisedForestLook, seed: number): BufferGeometry {
  const s = new Sheet();
  const [deep, mid, light] = R.canopy;
  for (let i = 0; i < 20; i++) {
    const a = noise(seed + i * 3.1),
      b = noise(seed + i * 5.7);
    const x = (a - 0.5) * 3.0,
      y = 0.9 - b * 0.55 + Math.abs(a - 0.5) * 0.4;
    const tone = i < 7 ? deep : i < 14 ? mid : light;
    softLeaf(s, x, y, i * 0.012, 0.5 + b * 0.22, 0.32 + a * 0.14, Math.PI * (0.8 + 0.4 * noise(seed + i)), tone, deep, 9);
  }
  // Two short vines, their leaves overlapping all the way down.
  for (let v = 0; v < 2; v++) {
    const vx = (noise(seed + 40 + v) - 0.5) * 2.2,
      len = 0.3 + noise(seed + 50 + v) * 0.25;
    for (let k = 0; k < 5; k++) {
      const y = 0.35 - (k / 5) * len;
      softLeaf(s, vx + Math.sin(k * 1.7 + v) * 0.04, y, 0.3, 0.1, 0.065, Math.PI * (k % 2 ? 0.75 : 1.25), k % 2 ? R.vine : light, deep, 6);
    }
  }
  return footAtZero(s.geometry());
}

/** A fern fan for the foreground, fronds pointing up and out. Its top is at y = 0: it is placed by its top. */
export function fernGeometry(R: RaisedForestLook, seed: number): BufferGeometry {
  const s = new Sheet();
  const [light, deep] = R.fern;
  for (let f = 0; f < 6; f++) {
    const ang = (f / 5 - 0.5) * 1.9 + (noise(seed + f) - 0.5) * 0.2;
    const len = 1.0 + noise(seed + 10 + f) * 0.5;
    for (let k = 1; k <= 5; k++) {
      const u = k / 5;
      const x = Math.sin(ang) * len * u,
        y = Math.cos(ang) * len * u - u * u * 0.35;
      softLeaf(s, x, y, f * 0.01, 0.24 * (1.2 - u * 0.6), 0.12, ang + (k % 2 ? 0.9 : -0.9), k % 2 ? light : deep, deep, 7);
    }
  }
  const g = s.geometry();
  g.computeBoundingBox();
  g.translate(0, -g.boundingBox!.max.y, 0);
  g.computeBoundingBox();
  return g;
}

function footAtZero(g: BufferGeometry): BufferGeometry {
  g.computeBoundingBox();
  g.translate(0, -g.boundingBox!.min.y, 0);
  g.computeBoundingBox();
  return g;
}

/** RGBA vertex colours for a see-through shape (alpha per vertex), tinted later by its material. */
function rgba(positions: number[], alphas: number[], color = '#FFFFFF'): BufferGeometry {
  const g = new BufferGeometry();
  const c = new Color(color);
  const col: number[] = [];
  for (const a of alphas) col.push(c.r, c.g, c.b, a);
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 4));
  g.computeBoundingSphere();
  return g;
}

/** A soft round glow, one unit in radius: bright in the middle, gone at the rim. */
export function glowDiscGeometry(segments = 20): BufferGeometry {
  const pos: number[] = [];
  const al: number[] = [];
  const ring = (r: number, k: number) => [Math.cos((k / segments) * Math.PI * 2) * r, Math.sin((k / segments) * Math.PI * 2) * r, 0];
  for (let k = 0; k < segments; k++) {
    // Centre to the middle ring, then the middle ring out to the rim.
    pos.push(0, 0, 0, ...ring(0.38, k), ...ring(0.38, k + 1));
    al.push(1, 0.45, 0.45);
    pos.push(...ring(0.38, k), ...ring(1, k), ...ring(1, k + 1), ...ring(0.38, k), ...ring(1, k + 1), ...ring(0.38, k + 1));
    al.push(0.45, 0, 0, 0.45, 0, 0.45);
  }
  return rgba(pos, al);
}

/** A soft ring one unit across at its brightest, for puffs and dust: clear inside and outside. */
export function puffRingGeometry(segments = 24): BufferGeometry {
  const pos: number[] = [];
  const al: number[] = [];
  const at = (r: number, k: number) => [Math.cos((k / segments) * Math.PI * 2) * r, Math.sin((k / segments) * Math.PI * 2) * r, 0];
  const bands: readonly [number, number, number, number][] = [
    [0.62, 0, 1, 0.9],
    [1, 0.9, 1.25, 0],
  ];
  for (const [r0, a0, r1, a1] of bands) {
    for (let k = 0; k < segments; k++) {
      pos.push(...at(r0, k), ...at(r1, k), ...at(r1, k + 1), ...at(r0, k), ...at(r1, k + 1), ...at(r0, k + 1));
      al.push(a0, a1, a1, a0, a1, a0);
    }
  }
  return rgba(pos, al);
}

/**
 * Haze for one Home sky: three see-through veils between the distance layers, clear at the top and the
 * haze colour toward the foot. 400 units wide, centred on x = 0 (the world moves it with the camera).
 */
export function hazeVeilsGeometry(sky: RaisedSkyLook): BufferGeometry {
  const pos: number[] = [];
  const al: number[] = [];
  const veils: readonly [number, number, number, number][] = [
    // [z, foot y, top y, strength]
    [-40, -8, 18, sky.hazeStrength[0]],
    [-20, -6.5, 11.5, sky.hazeStrength[1]],
    [-7, -4.5, 5.5, sky.hazeStrength[2]],
  ];
  const w = 200;
  for (const [z, foot, top, a] of veils) {
    const mid = (foot + top) / 2;
    // Foot to middle, middle to top: the haze thins upward.
    for (const [y0, a0, y1, a1] of [[foot, a, mid, a * 0.5], [mid, a * 0.5, top, 0]] as const) {
      pos.push(-w, y0, z, w, y0, z, w, y1, z, -w, y0, z, w, y1, z, -w, y1, z);
      al.push(a0, a0, a1, a0, a1, a1);
    }
  }
  return rgba(pos, al, sky.haze);
}

/** A light shaft one unit wide and tall, centred: bright down its middle, soft at its sides, fading at its foot. */
export function shaftGeometry(): BufferGeometry {
  const pos: number[] = [];
  const al: number[] = [];
  const rows = 4;
  for (let r = 0; r < rows; r++) {
    const y0 = 0.5 - r / rows,
      y1 = 0.5 - (r + 1) / rows;
    const f0 = Math.pow(1 - r / rows, 1.4),
      f1 = Math.pow(1 - (r + 1) / rows, 1.4);
    for (const [x0, e0, x1, e1] of [[-0.5, 0, 0, 1], [0, 1, 0.5, 0]] as const) {
      pos.push(x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y0, 0, x1, y1, 0, x0, y1, 0);
      al.push(e0 * f0, e1 * f0, e1 * f1, e0 * f0, e1 * f1, e0 * f1);
    }
  }
  return rgba(pos, al);
}

/** A four-pointed sparkle, flat, about 0.44 units across, for twinkles and bursts. */
export function sparkleGeometry(color: string): BufferGeometry {
  const s = new Sheet();
  const pts = 8;
  const n: P3 = [0, 0, 1];
  for (let k = 0; k < pts; k++) {
    const a0 = (k / pts) * Math.PI * 2,
      a1 = ((k + 1) / pts) * Math.PI * 2;
    const r0 = k % 2 ? 0.07 : 0.22,
      r1 = (k + 1) % 2 ? 0.07 : 0.22;
    s.tri([0, 0, 0], [Math.cos(a0) * r0, Math.sin(a0) * r0, 0], [Math.cos(a1) * r1, Math.sin(a1) * r1, 0], color, [n, n, n]);
  }
  return s.geometry();
}
