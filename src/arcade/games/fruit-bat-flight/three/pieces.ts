import { BufferGeometry, CircleGeometry, Color, Float32BufferAttribute, PlaneGeometry, Quaternion, Vector3 } from 'three';
import { ball, box, cyl, inflate, merge, paint, rbox } from '../../../kit3d/paint';
import type { FlightWorldLook, SkyMoodLook } from './look';

export type P3 = readonly [number, number, number];

/**
 * Cartoon ink thickness for foreground playfield items (trees, fruit). Trunk geometry keeps its outer
 * radius at `TRUNK_OUTER_RADIUS` so the inked silhouette sits on the counted width within a fraction of 1% of H.
 */
export const FLIGHT_INK_THICKNESS = 0.012;

/** Largest radius any trunk part reaches, for a trunk one unit wide (bark, proud root, rim, leaves, tufts). */
export const TRUNK_OUTER_RADIUS = 0.486;

/**
 * Length of every trunk half in world units. Trunks are moved, never stretched, so bark never slides
 * when an opening drifts or breathes. 10 units reaches past the leaves and past the top of every screen
 * from the highest lower edge and the lowest upper edge the rules allow.
 */
export const TRUNK_LENGTH = 10;

/** Trunk shapes per world: each is one instanced batch, so trees vary without a draw call per tree. */
export const TRUNK_VARIANTS = 2;

/**
 * Flat-shaded triangle sheet with per-vertex colours and optional per-vertex normals.
 * Used for the shapes the kit's primitives can't make: twisted roots, leaves, ribbons and silhouettes.
 */
export class Sheet {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly c = new Color();
  private readonly e1 = new Vector3();
  private readonly e2 = new Vector3();

  tri(a: P3, b: P3, d: P3, color: string | readonly [string, string, string], normals?: readonly [P3, P3, P3]): void {
    const pts = [a, b, d];
    let fn: P3 | null = null;
    if (!normals) {
      this.e1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      this.e2.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
      this.e1.cross(this.e2).normalize();
      fn = [this.e1.x, this.e1.y, this.e1.z];
    }
    for (let k = 0; k < 3; k++) {
      const p = pts[k];
      this.pos.push(p[0], p[1], p[2]);
      const n = normals ? normals[k] : fn!;
      this.nor.push(n[0], n[1], n[2]);
      this.c.set(typeof color === 'string' ? color : color[k]);
      this.col.push(this.c.r, this.c.g, this.c.b);
    }
  }

  /** Quad a-b-c-d, counter-clockwise as seen from the side it faces. */
  quad(a: P3, b: P3, c: P3, d: P3, color: string, normals?: readonly [P3, P3, P3, P3]): void {
    this.tri(a, b, c, color, normals && [normals[0], normals[1], normals[2]]);
    this.tri(a, c, d, color, normals && [normals[0], normals[2], normals[3]]);
  }

  /** One triangle wound to face the camera (+z), for flat unlit silhouettes. */
  front(a: P3, b: P3, d: P3, color: string): void {
    const z = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
    if (z >= 0) this.tri(a, b, d, color);
    else this.tri(a, d, b, color);
  }

  /** Both windings, for flat cut-outs seen from either side with a front-side material. */
  twoSided(a: P3, b: P3, d: P3, color: string | readonly [string, string, string]): void {
    this.tri(a, b, d, color);
    const flipped: string | readonly [string, string, string] = typeof color === 'string' ? color : [color[0], color[2], color[1]];
    this.tri(a, d, b, flipped);
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    return g;
  }
}

const _up = new Vector3(0, 1, 0);
const _dir = new Vector3();
const _q = new Quaternion();

/** A straight round rod from a to b (kit cylinder, turned to the segment). */
export function rod(a: P3, b: P3, r: number, color: string, seg = 6): BufferGeometry {
  _dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = _dir.length();
  const g = cyl(r, r, len, [0, 0, 0], color, seg);
  _q.setFromUnitVectors(_up, _dir.normalize());
  g.applyQuaternion(_q);
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return g;
}

/** An open tube along a polyline with smooth radial normals (one draw-call-friendly strip). */
export function tube(points: readonly P3[], r: number, color: string, seg = 5): BufferGeometry {
  const s = new Sheet();
  const t = new Vector3();
  const n = new Vector3();
  const b = new Vector3();
  const ref = new Vector3();
  const rings: P3[][] = [];
  const norms: P3[][] = [];
  for (let i = 0; i < points.length; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[Math.min(points.length - 1, i + 1)];
    t.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]).normalize();
    ref.set(0, 0, 1);
    if (Math.abs(t.dot(ref)) > 0.9) ref.set(1, 0, 0);
    n.crossVectors(t, ref).normalize();
    b.crossVectors(t, n).normalize();
    const ring: P3[] = [];
    const nr: P3[] = [];
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      const ox = n.x * Math.cos(a) + b.x * Math.sin(a);
      const oy = n.y * Math.cos(a) + b.y * Math.sin(a);
      const oz = n.z * Math.cos(a) + b.z * Math.sin(a);
      ring.push([points[i][0] + ox * r, points[i][1] + oy * r, points[i][2] + oz * r]);
      nr.push([ox, oy, oz]);
    }
    rings.push(ring);
    norms.push(nr);
  }
  for (let i = 0; i < rings.length - 1; i++) {
    for (let k = 0; k < seg; k++) {
      const k1 = (k + 1) % seg;
      s.quad(rings[i][k], rings[i][k1], rings[i + 1][k1], rings[i + 1][k], color, [norms[i][k], norms[i][k1], norms[i + 1][k1], norms[i + 1][k]]);
    }
  }
  // Outward winding: (b x t) = n, so every quad faces away from the polyline.
  return s.geometry();
}

/** Colour a geometry from `top` at `y1` down to `haze` at `y0` (authored atmospheric depth, no fog). */
export function verticalGradient(g: BufferGeometry, top: string, haze: string, y0: number, y1: number): BufferGeometry {
  const a = new Color(top);
  const h = new Color(haze);
  const c = new Color();
  const pos = g.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) - y0) / (y1 - y0)));
    c.copy(h).lerp(a, t);
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  return g;
}

/** A flat ellipse facing the camera (+z): for unlit layers a disc looks the same as a ball, for a tenth of the triangles. */
export function flatDisc(rx: number, ry: number, at: P3, color: string, seg = 16): BufferGeometry {
  return paint(new CircleGeometry(1, seg).scale(rx, ry, 1).translate(at[0], at[1], at[2]), color);
}

/* ------------------------------------------------------------------------------------------------
 * Playfield trees: a nunu (banyan) trunk of twisting root strands.
 * Unit diameter in x and z, rim face exactly at y = 0, body running down to y = -TRUNK_LENGTH.
 * The upper half of a tree is the same shape turned upside down.
 * ---------------------------------------------------------------------------------------------- */

const TRUNK_STRANDS = 5;
/** Sub-segments across one strand: a dark groove, then the strand's rounded face. */
const STRAND_SEGS = 3;
const TRUNK_SEGMENTS = TRUNK_STRANDS * STRAND_SEGS;
const TRUNK_RING_H = 0.8;
/** Radians the strands turn per world unit of trunk: a full turn about every 8 units. */
const TRUNK_TWIST = 0.78;
const BARK_R = 0.462;
/** Radius factor at each sub-segment start across a strand: groove, shoulder, crown. */
const STRAND_PROFILE = [0.8, 0.97, 1];
const RIM_H = 0.09;

type TrunkDetail = {
  /** Strand index that stands proud of the others. */
  readonly proud: number;
  /** Knots: angle around the trunk, depth below the rim, size. */
  readonly knots: readonly (readonly [number, number, number])[];
  /** Moss and fern tufts: angle, depth below the rim (always well away from the opening). */
  readonly tufts: readonly (readonly [number, number])[];
  /** Aerial root: start angle, start depth. */
  readonly root: readonly [number, number];
};

const TRUNK_DETAILS: readonly TrunkDetail[] = [
  { proud: 1, knots: [[0.3, 2.9, 1.4], [2.7, 6.2, 1.1]], tufts: [[-0.5, 4.8], [2.3, 7.9], [0.9, 9.2]], root: [-0.9, 1.1] },
  { proud: 3, knots: [[-0.2, 4.1, 1.3], [-2.9, 7.4, 1]], tufts: [[0.6, 2.7], [-2.4, 6.3], [1.7, 8.6]], root: [0.8, 1.4] },
];

export function radial(a: number, r: number, y: number): P3 {
  return [Math.sin(a) * r, y, Math.cos(a) * r];
}

/** Flattened patch on the trunk surface: a fan between `rIn` (rim) and `rOut` (bulge), within the counted width. */
export function barkPatch(s: Sheet, a: number, y: number, ha: number, hy: number, rIn: number, rOut: number, color: string, n = 8): void {
  const centre = radial(a, rOut, y);
  const cn = radial(a, 1, 0);
  for (let k = 0; k < n; k++) {
    const t0 = (k / n) * Math.PI * 2;
    const t1 = ((k + 1) / n) * Math.PI * 2;
    const p0 = radial(a + Math.cos(t0) * ha, rIn, y + Math.sin(t0) * hy);
    const p1 = radial(a + Math.cos(t1) * ha, rIn, y + Math.sin(t1) * hy);
    s.tri(centre, p0, p1, color, [cn, radial(a + Math.cos(t0) * ha, 1, 0), radial(a + Math.cos(t1) * ha, 1, 0)]);
  }
}

/**
 * One nunu trunk half, `variant` 0..TRUNK_VARIANTS-1. Grooved, twisting root strands with a pale cut-wood
 * rim flush at y = 0, pointed leaves hanging away from the opening inside the trunk's width, and per-variant
 * knots, a proud aerial root and small moss and fern tufts well away from the opening.
 */
export function nunuTrunkGeometry(look: FlightWorldLook, variant = 0): BufferGeometry {
  const d = TRUNK_DETAILS[variant % TRUNK_DETAILS.length];
  const s = new Sheet();
  const seg = TRUNK_SEGMENTS;
  const L = TRUNK_LENGTH;
  const shade = new Color();
  const tone = (hex: string, dl: number) => `#${shade.set(hex).offsetHSL(0, 0, dl).getHexString()}`;
  const radiusAt = (i: number, y: number) => {
    const k = ((i % seg) + seg) % seg;
    const strand = Math.floor(k / STRAND_SEGS);
    const base = BARK_R * STRAND_PROFILE[k % STRAND_SEGS];
    if (strand !== d.proud || k % STRAND_SEGS === 0) return base;
    // The proud strand swells out to the counted width between 1.4 and L - 0.6 below the rim.
    const depth = -y;
    const t = Math.min(1, Math.max(0, (depth - 1.4) / 0.8), Math.max(0, (L - 0.6 - depth) / 0.8));
    return base + (TRUNK_OUTER_RADIUS * STRAND_PROFILE[k % STRAND_SEGS] - base) * t;
  };
  const angleAt = (i: number, y: number) => (i / seg) * Math.PI * 2 + y * TRUNK_TWIST;
  const vtx = (i: number, y: number): P3 => radial(angleAt(i, y), radiusAt(i, y), y);
  const nrm = (i: number, y: number): P3 => radial(angleAt(i, y), 1, 0);
  const colours: string[] = [];
  for (let strand = 0; strand < TRUNK_STRANDS; strand++) {
    const base = strand === d.proud ? look.barkProud : look.bark[strand % look.bark.length];
    colours.push(look.barkGroove, tone(base, 0.05), base);
  }
  const rings = Math.ceil((L - RIM_H) / TRUNK_RING_H);
  for (let r = 0; r < rings; r++) {
    const y0 = -RIM_H - r * TRUNK_RING_H;
    const y1 = Math.max(-L, y0 - TRUNK_RING_H);
    for (let i = 0; i < seg; i++) {
      s.quad(vtx(i, y1), vtx(i + 1, y1), vtx(i + 1, y0), vtx(i, y0), colours[i], [nrm(i, y1), nrm(i + 1, y1), nrm(i + 1, y0), nrm(i, y0)]);
    }
  }

  // Knots: a dark ring with a pale heart, sunk into the bark.
  for (const [a, depth, size] of d.knots) {
    barkPatch(s, a, -depth, 0.24 * size, 0.17 * size, BARK_R * 0.9, 0.47, look.knot);
    barkPatch(s, a, -depth, 0.15 * size, 0.1 * size, 0.468, 0.478, look.knotRing, 7);
    barkPatch(s, a, -depth, 0.07 * size, 0.045 * size, 0.477, 0.484, look.knotCore, 6);
  }

  // Moss cushions with two small fern fronds each, well away from the opening.
  for (const [a, depth] of d.tufts) {
    barkPatch(s, a, -depth, 0.36, 0.17, BARK_R * 0.9, 0.482, look.moss, 8);
    for (const side of [-1, 1]) {
      const base = radial(a + side * 0.08, 0.476, -depth - 0.05);
      const tip = radial(a + side * 0.5, 0.48, -depth - 0.48);
      const mid = radial(a + side * 0.34, 0.484, -depth - 0.16);
      s.tri(base, side > 0 ? tip : mid, side > 0 ? mid : tip, look.fern, [radial(a, 1, 0), radial(a + side * 0.36, 1, 0), radial(a + side * 0.24, 1, 0)]);
    }
  }

  const parts: BufferGeometry[] = [s.geometry()];

  // Aerial root: a thin pale root running down over the bark, crossing the twist.
  const [ra, rd] = d.root;
  for (const [off, lean] of [[0, -0.2], [2.6, 0.16]] as const) {
    const rootPts: P3[] = [];
    for (let k = 0; k <= 8; k++) {
      const y = -rd - off * 0.4 - (k / 8) * (L - rd - off * 0.4 - 0.3);
      rootPts.push(radial(ra + off - y * lean, 0.45, y));
    }
    parts.push(tube(rootPts, 0.034, look.barkRoot, 4));
  }

  // Pale cut-wood rim: its flat face is the exact opening edge.
  parts.push(cyl(TRUNK_OUTER_RADIUS, TRUNK_OUTER_RADIUS, RIM_H, [0, -RIM_H / 2, 0], look.rim, 15));

  // Leaf cuff: pointed leaves hanging away from the opening, hugging the bark inside the counted width.
  const leaves = new Sheet();
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2 + 0.18;
    const w = 0.4;
    const len = k % 2 ? 0.58 : 0.78;
    const c1 = k % 2 ? look.cuffLight : look.cuffDeep;
    const c2 = k % 2 ? look.cuffMid : look.cuffShade;
    const nb = radial(a, 1, 0);
    leaves.tri(radial(a - w, 0.476, -RIM_H), radial(a, 0.476, -RIM_H - len), radial(a, 0.484, -RIM_H), c1, [nb, nb, nb]);
    leaves.tri(radial(a, 0.484, -RIM_H), radial(a, 0.476, -RIM_H - len), radial(a + w, 0.476, -RIM_H), c2, [nb, nb, nb]);
  }
  parts.push(leaves.geometry());
  return merge(parts);
}

/**
 * Ink outline for a trunk half: a plain closed cylinder at the counted width, pushed out by the ink
 * thickness. The bark inside never reaches past it, so the outline is the counted edge.
 */
export function nunuTrunkInkGeometry(): BufferGeometry {
  return inflate(cyl(TRUNK_OUTER_RADIUS, TRUNK_OUTER_RADIUS, TRUNK_LENGTH, [0, -TRUNK_LENGTH / 2, 0], '#000000', 16), FLIGHT_INK_THICKNESS);
}

/**
 * Leafy crown the upper roots hang from. Lives wholly above the play ceiling (y >= 0.2 here, placed at
 * y = 1 H), so nothing leafy ever reaches into an opening. The front leaves close over the trunk up to the
 * top of the tallest phone, so a tree ends in its leaves and never pokes out above them.
 */
export function nunuCrownGeometry(look: FlightWorldLook): BufferGeometry {
  return merge([
    ball(1, [0, 0.95, -0.2], look.crown[1], 8, [1.75, 0.72, 0.8]),
    ball(0.8, [-1.15, 0.85, 0.1], look.crown[2], 7, [1.2, 0.7, 0.8]),
    ball(0.85, [1.1, 0.9, 0], look.crown[0], 7, [1.2, 0.72, 0.8]),
    ball(0.6, [0.1, 0.62, 0.55], look.crown[3], 7, [1.3, 0.62, 0.6]),
    ball(0.8, [-0.2, 1.1, 1.5], look.crown[3], 7, [1.35, 0.75, 0.5]),
    ball(0.85, [0.3, 1.85, 1.45], look.crown[2], 7, [1.5, 0.85, 0.5]),
    ball(0.95, [-0.2, 2.75, 1.35], look.crown[1], 7, [1.6, 0.9, 0.5]),
    // Thin aerial roots hanging from the crown, stopping above the play ceiling.
    cyl(0.03, 0.03, 0.4, [-1.25, 0.5, 0.25], look.barkRoot, 4),
    cyl(0.028, 0.028, 0.34, [1.3, 0.55, 0.2], look.barkRoot, 4),
  ]);
}

/* ------------------------------------------------------------------------------------------------
 * Leaf floor: broad, soft, overlapping rounded leaves (leaf tops kiss y = 0).
 * ---------------------------------------------------------------------------------------------- */

/** Deterministic 0..1 noise for authored geometry (no Math.random). */
export function noise(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * One soft, broad leaf seen face-on: a rounded oval with a gently pointed tip toward `tipAngle`
 * (radians, 0 = up, PI = hanging down), domed normals so it shades like a cushion, and a lit upper half
 * and a shaded lower half split along its midrib.
 */
export function softLeaf(s: Sheet, cx: number, cy: number, z: number, rx: number, ry: number, tipAngle: number, light: string, shade: string, n = 12): void {
  const centre: P3 = [cx, cy, z + 0.08 * Math.min(rx, ry)];
  const up: P3 = [0, 0, 1];
  const tipX = -Math.sin(tipAngle);
  const tipY = Math.cos(tipAngle);
  const rim: P3[] = [];
  const rimN: P3[] = [];
  for (let k = 0; k < n; k++) {
    const t = (k / n) * Math.PI * 2;
    const ox = Math.cos(t);
    const oy = Math.sin(t);
    // A soft point where the outline faces the tip; elsewhere a plain round oval.
    const toward = Math.max(0, ox * tipX + oy * tipY);
    const r = 1 + 0.32 * toward ** 6;
    rim.push([cx + ox * rx * r, cy + oy * ry * r, z]);
    const nl = Math.hypot(ox * 0.55, oy * 0.55, 1);
    rimN.push([(ox * 0.55) / nl, (oy * 0.55) / nl, 1 / nl]);
  }
  for (let k = 0; k < n; k++) {
    const k1 = (k + 1) % n;
    const mx = (rim[k][0] + rim[k1][0]) / 2 - cx;
    const my = (rim[k][1] + rim[k1][1]) / 2 - cy;
    // Midrib runs along the tip direction; the side facing up and away from the tip is the lit half.
    const sideOfRib = mx * -tipY + my * tipX;
    const lit = tipX >= 0 ? sideOfRib > 0 : sideOfRib < 0;
    s.tri(centre, rim[k], rim[k1], lit ? light : shade, [up, rimN[k], rimN[k1]]);
  }
}

/** A cluster of the soft leaf floor about 3 units wide; `variant` 1 adds two hibiscus flowers. */
export function leafFloorGeometry(look: FlightWorldLook, variant = 0): BufferGeometry {
  const s = new Sheet();
  const rows = look.floor;
  // Back rows first; each row lower, darker and a little nearer the camera, overlapping the one behind.
  const layout: readonly [number, number, number, number][] = [
    // [row top y, z, leaf size, count]
    [0, -0.3, 0.5, 5],
    [-0.42, -0.08, 0.56, 5],
    [-0.9, 0.12, 0.62, 4],
    [-1.45, 0.3, 0.66, 4],
    [-2.05, 0.46, 0.7, 4],
  ];
  for (let r = 0; r < layout.length; r++) {
    const [topY, z, size, count] = layout[r];
    const [light, shade] = rows[Math.min(rows.length - 1, r)];
    for (let i = 0; i < count; i++) {
      const seed = variant * 97 + r * 13 + i * 7;
      const x = -1.5 + (3 * (i + 0.5 + (r % 2) * 0.4 + (noise(seed) - 0.5) * 0.35)) / count;
      const rx = size * (0.95 + noise(seed + 3) * 0.3);
      const ry = rx * (0.62 + noise(seed + 4) * 0.12);
      // Leaves droop: tips hang down and to one side, so the top line is the rounded backs of leaves.
      const side = noise(seed + 1) < 0.5 ? -1 : 1;
      const tip = Math.PI - side * (0.5 + noise(seed + 2) * 0.7);
      const cy = topY - ry - noise(seed + 5) * 0.06;
      softLeaf(s, x, cy, z + noise(seed + 6) * 0.06, rx, ry, tip, light, shade);
    }
  }
  const g = s.geometry();
  g.computeBoundingBox();
  // Soft safe boundary: the highest leaf exactly kisses y = 0.
  g.translate(0, -g.boundingBox!.max.y, 0);
  const parts: BufferGeometry[] = [g, box(3.2, 3.6, 0.6, [0, -3.6, -0.5], rows[rows.length - 1][1])];
  if (variant === 1) {
    for (const [x, y] of [[-0.55, -0.7], [0.72, -1.05]] as const) {
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + Math.PI / 2;
        parts.push(flatDisc(0.09, 0.09, [x + Math.cos(a) * 0.1, y + Math.sin(a) * 0.1, 0.84 + k * 0.002], look.floorFlower, 7));
      }
      parts.push(flatDisc(0.05, 0.05, [x, y, 0.86], look.floorFlowerCore, 7));
    }
  }
  return merge(parts);
}

/* ------------------------------------------------------------------------------------------------
 * Distant layers: unlit (`glowFlat`), each painted from its own top colour down to its haze colour.
 * ---------------------------------------------------------------------------------------------- */

/** Distant hill ridge: a flat silhouette with two rounded peaks. */
export function hillGeometry(top: string, haze: string, width: number, height: number, variant = 0): BufferGeometry {
  const s = new Sheet();
  const n = 20;
  const p1 = variant ? 0.62 : 0.4;
  const p2 = variant ? 0.28 : 0.74;
  const y = (t: number) =>
    height * (0.3 + 0.62 * Math.exp(-(((t - p1) / 0.17) ** 2)) + 0.42 * Math.exp(-(((t - p2) / 0.13) ** 2))) * Math.min(1, Math.sin(Math.PI * t) * 2.6);
  const X = (t: number) => (t - 0.5) * width;
  for (let i = 0; i < n; i++) {
    const a = i / n;
    const b = (i + 1) / n;
    s.quad([X(a), -9, 0], [X(b), -9, 0], [X(b), y(b), 0], [X(a), y(a), 0], top);
  }
  return verticalGradient(s.geometry(), top, haze, -1, height * 0.95);
}

/** Far coconut palm: a leaning, segmented trunk with drooping fronds. */
export function farPalmGeometry(top: string, haze: string, lean = 1): BufferGeometry {
  const s = new Sheet();
  // Segmented trunk curving into its lean, flat toward the camera.
  for (let i = 0; i < 6; i++) {
    const x0 = lean * 0.0315 * i * i;
    const x1 = lean * 0.0315 * (i + 1) * (i + 1);
    const y0 = -4.6 + i * 1.55;
    const y1 = y0 + 1.62;
    const r0 = 0.22 - 0.016 * i;
    const r1 = 0.2 - 0.016 * i;
    s.front([x0 - r0, y0, 0], [x0 + r0, y0, 0], [x1 + r1, y1, 0], top);
    s.front([x0 - r0, y0, 0], [x1 + r1, y1, 0], [x1 - r1, y1, 0], top);
  }
  const X = lean * (0.0315 * 25 + 0.12);
  const Y = 4.75;
  for (let f = 0; f < 7; f++) {
    const dir = -1.25 + f * (2.5 / 6);
    let px = X;
    let py = Y;
    let ang = Math.PI / 2 - dir * 1.02;
    const steps = 4;
    const L = 2;
    for (let k = 0; k < steps; k++) {
      const l = L / steps;
      const nx = px + Math.cos(ang) * l;
      const ny = py + Math.sin(ang) * l;
      const w0 = 0.26 * (1 - k / steps) + 0.04;
      const w1 = 0.26 * (1 - (k + 1) / steps);
      const ox = -Math.sin(ang);
      const oy = Math.cos(ang);
      const a: P3 = [px - ox * w0, py - oy * w0, 0.1];
      const b: P3 = [nx - ox * w1, ny - oy * w1, 0.1];
      const c: P3 = [nx + ox * w1, ny + oy * w1, 0.1];
      const d: P3 = [px + ox * w0, py + oy * w0, 0.1];
      s.front(a, b, c, top);
      s.front(a, c, d, top);
      px = nx;
      py = ny;
      // Fronds droop: each step bends further down, away from the crown.
      ang -= Math.sign(dir || 0.01) * (0.42 + 0.1 * k);
    }
  }
  return verticalGradient(s.geometry(), top, haze, -3, 5);
}

/** Far round-crowned breadfruit tree silhouette (flat: it is unlit and seen only as a shape). */
export function farRoundTreeGeometry(top: string, haze: string): BufferGeometry {
  const trunk = new Sheet();
  trunk.quad([-0.4, -4.4, 0], [0.4, -4.4, 0], [0.22, 3.2, 0], [-0.22, 3.2, 0], top);
  return verticalGradient(
    merge([
      trunk.geometry(),
      flatDisc(1.95, 1.04, [0, 3.6, 0.02], top, 18),
      flatDisc(1.2, 0.75, [-1.2, 3, 0.04], top, 14),
      flatDisc(1.2, 0.75, [1.2, 3.1, 0.03], top, 14),
    ]),
    top,
    haze,
    -3,
    4.5,
  );
}

/** Soft upper cumulus cloud cluster (unlit, flat discs at staggered depths; sits along the soft sky at y >= 1 H). */
export function cloudPuffGeometry(sky: SkyMoodLook, variant = 0): BufferGeometry {
  const lit = sky.cloudLit;
  const shade = sky.cloudShade;
  if (variant === 1) {
    return merge([
      flatDisc(1.14, 0.52, [0, 0.18, 0], lit, 20),
      flatDisc(0.78, 0.36, [-0.88, 0.06, 0.04], lit, 16),
      flatDisc(0.87, 0.4, [0.92, 0.08, 0.02], lit, 16),
      flatDisc(1.19, 0.29, [0.1, -0.08, 0.08], shade, 20),
    ]);
  }
  return merge([
    flatDisc(1.22, 0.6, [0, 0.22, 0], lit, 20),
    flatDisc(0.83, 0.4, [-0.95, 0.08, 0.03], lit, 16),
    flatDisc(0.92, 0.44, [0.98, 0.12, 0.02], lit, 16),
    flatDisc(0.65, 0.37, [-0.35, 0.36, 0.01], lit, 14),
    flatDisc(1.37, 0.32, [0, -0.09, 0.08], shade, 20),
  ]);
}

/**
 * Unlit 3-band gradient sky wall placed far behind the hills. Maps the three sky stops across the
 * visible sky band so every orientation shows the zenith -> mid -> warm horizon gradient.
 */
export function skyGradientPlane(sky: SkyMoodLook, width = 260, height = 76): BufferGeometry {
  const g = new PlaneGeometry(width, height, 1, 20);
  const pos = g.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const top = new Color(sky.skyTop);
  const mid = new Color(sky.skyMid);
  const hor = new Color(sky.skyHorizon);
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) + 12) / 30));
    if (t < 0.42) c.copy(hor).lerp(mid, t / 0.42);
    else c.copy(mid).lerp(top, (t - 0.42) / 0.58);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  g.deleteAttribute('uv');
  return g;
}

/** Radius of the sun or moon core for a unit-scale orb; FlightWorld scales it to its on-screen size. */
export const ORB_CORE_RADIUS = 1;
export const ORB_HALO_RATIO = 1.5;

/** Round sun (or moon with two soft craters) with a flat halo; unlit, unfogged, unit core radius. */
export function celestialOrbGeometry(sky: SkyMoodLook): BufferGeometry {
  const disc = (r: number, x: number, y: number, z: number, color: string, seg = 40) =>
    paint(new CircleGeometry(r, seg).translate(x, y, z), color);
  const parts = [
    disc(ORB_CORE_RADIUS * ORB_HALO_RATIO, 0, 0, -0.02, sky.orbHalo),
    disc(ORB_CORE_RADIUS, 0, 0, 0, sky.orbCore),
  ];
  if (sky.isMoon) {
    parts.push(disc(0.2, -0.32, 0.28, 0.01, sky.orbCrater, 16), disc(0.13, 0.36, -0.2, 0.01, sky.orbCrater, 12));
  }
  return merge(parts);
}

/** Four-point star for the Home Night sky (unlit, flat). */
export function nightStarGeometry(): BufferGeometry {
  const st = new Sheet();
  const c: P3 = [0, 0, 0];
  for (let k = 0; k < 8; k++) {
    const a0 = (k / 8) * Math.PI * 2 + Math.PI / 2;
    const a1 = ((k + 1) / 8) * Math.PI * 2 + Math.PI / 2;
    const r0 = k % 2 === 0 ? 0.45 : 0.12;
    const r1 = k % 2 === 0 ? 0.12 : 0.45;
    st.tri(c, [Math.cos(a0) * r0, Math.sin(a0) * r0, 0], [Math.cos(a1) * r1, Math.sin(a1) * r1, 0], '#FFF7CF');
  }
  return st.geometry();
}

/* ------------------------------------------------------------------------------------------------
 * Fruit
 * ---------------------------------------------------------------------------------------------- */

/** Golden fruit: a plump golden mango with a short stem and one leaf (about 300 triangles). */
export function goldenFruitGeometry(): BufferGeometry {
  const leaf = new Sheet();
  const b: P3 = [0.02, 0.22, 0.02];
  const tip: P3 = [0.21, 0.27, 0.05];
  leaf.twoSided(b, [0.11, 0.3, 0.06], tip, '#5BC463');
  leaf.twoSided(b, tip, [0.12, 0.2, 0.0], '#3E9E4E');
  return merge([
    ball(0.19, [0, -0.03, 0], '#FFD54F', 10, [0.92, 1.15, 0.88]),
    ball(0.145, [0.035, -0.08, 0.02], '#FFB338', 8, [0.95, 1, 0.85]),
    ball(0.085, [-0.04, 0.04, 0.12], '#FFF3A8', 6, [0.9, 1.1, 0.45]),
    cyl(0.018, 0.022, 0.09, [0, 0.21, 0], '#6B4628', 4, [0, 0, -0.18]),
    leaf.geometry(),
  ]);
}

/**
 * Trail fruit (3 to 5 small fruit guiding the path between trees): a plump five-pointed coral star berry
 * with a cream heart, different from the golden mango in shape and colour. Normals point out from the
 * centre so its ink outline has no cracks.
 */
export function trailFruitGeometry(): BufferGeometry {
  const s = new Sheet();
  const n = 10;
  const depth = 0.07;
  const outline: P3[] = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + Math.PI / 2;
    const r = k % 2 === 0 ? 0.2 : 0.095;
    outline.push([Math.cos(a) * r, Math.sin(a) * r, 0]);
  }
  const front: P3 = [0, 0, depth];
  const back: P3 = [0, 0, -depth];
  // Side normals are mitred edge normals (longer at sharp corners), so the ink is equally thick along every edge.
  const edgeNormal = (a: P3, b: P3): [number, number] => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy);
    return [dy / l, -dx / l];
  };
  const miter: P3[] = outline.map((p, k) => {
    const n1 = edgeNormal(outline[(k + n - 1) % n], p);
    const n2 = edgeNormal(p, outline[(k + 1) % n]);
    const mx = n1[0] + n2[0];
    const my = n1[1] + n2[1];
    const ml = Math.hypot(mx, my);
    const len = 1 / Math.max(0.6, (mx / ml) * n1[0] + (my / ml) * n1[1]);
    return [(mx / ml) * len, (my / ml) * len, 0];
  });
  // Face normals lean toward the camera so the berry stays bright.
  const face = (p: P3, sign: number): P3 => {
    const l = Math.hypot(p[0] * 1.6, p[1] * 1.6, 1);
    return [(p[0] * 1.6) / l, (p[1] * 1.6) / l, sign / l];
  };
  const tipColour = (k: number) => (k % 2 === 0 ? '#FF3F6C' : '#FF6F8F');
  for (let k = 0; k < n; k++) {
    const a = outline[k];
    const b = outline[(k + 1) % n];
    const af: P3 = [a[0], a[1], depth * 0.35];
    const bf: P3 = [b[0], b[1], depth * 0.35];
    const ab: P3 = [a[0], a[1], -depth * 0.35];
    const bb: P3 = [b[0], b[1], -depth * 0.35];
    s.tri(front, af, bf, ['#FFF6CC', tipColour(k), tipColour(k + 1)], [face(front, 1), face(af, 1), face(bf, 1)]);
    const ma = miter[k];
    const mb = miter[(k + 1) % n];
    // The back cap's rim spreads sideways when inked: seen head-on, it is what draws the outline.
    s.tri(back, bb, ab, ['#E8466A', '#E8466A', '#E8466A'], [[0, 0, -1], [mb[0], mb[1], -0.4], [ma[0], ma[1], -0.4]]);
    s.quad(ab, bb, bf, af, tipColour(k), [ma, mb, mb, ma]);
  }
  return s.geometry();
}

/* ------------------------------------------------------------------------------------------------
 * Wind and weather
 * ---------------------------------------------------------------------------------------------- */

/**
 * The gust's ink, the same in every world and under every sky: a royal indigo body with a deep indigo
 * outline. It stands clear of every sky, far land, cloud and leaf floor the six worlds draw (CIE76 at least
 * 50), and is a cool colour far from every fruit, so a warning never looks like something to catch: the
 * golden fruit's yellows and its brown outline, and the coral trail fruit. The outline keeps the shape crisp
 * over snow, rain, fireflies and the palest clouds. The tailwind never uses either.
 */
export const GUST_INK = '#5B4BFF';
export const GUST_EDGE = '#241C50';
/** The gust ribbon's body width and the outline on each side of it (world units, before an instance's scale). */
export const GUST_STROKE = 0.09;
export const GUST_OUTLINE = 0.022;
/** The outline sits just behind the body. */
const GUST_EDGE_Z = -0.012;

/** A flat stroke along a polyline, `width(i)` wide at point i, both sides drawn; `cap` lengthens both ends. */
function strokePath(s: Sheet, pts: readonly (readonly [number, number])[], width: (i: number) => number, colour: string, z: number, cap = 0): void {
  const n = pts.length;
  const at = (i: number): [number, number] => {
    if (cap === 0 || (i > 0 && i < n - 1)) return [pts[i][0], pts[i][1]];
    const [a, b] = i === 0 ? [pts[1], pts[0]] : [pts[n - 2], pts[n - 1]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [b[0] + ((b[0] - a[0]) / l) * cap, b[1] + ((b[1] - a[1]) / l) * cap];
  };
  const side = (i: number, sgn: number): P3 => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [nx, ny] = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    const [x, y] = at(i);
    const w = width(i) * 0.5 * sgn;
    return [x + nx * w, y + ny * w, z];
  };
  for (let i = 0; i < n - 1; i++) {
    s.twoSided(side(i, -1), side(i + 1, -1), side(i + 1, 1), colour);
    s.twoSided(side(i, -1), side(i + 1, 1), side(i, 1), colour);
  }
}

/**
 * Gust streak: a gently waving stroke of wind rising along +y from a thin tail to an open arrowhead, so a
 * single still frame shows which way the gust will push. Turned by PI around z for a downward gust. Indigo
 * with a deep outline (GUST_INK, GUST_EDGE), both sides drawn, unlit.
 */
export function windRibbonGeometry(variant = 0): BufferGeometry {
  const s = new Sheet();
  const bend = variant ? -1 : 1;
  const stem: [number, number][] = [];
  for (let k = 0; k <= 16; k++) {
    const t = k / 16;
    stem.push([bend * 0.07 * Math.sin(Math.PI * t * 1.2), -0.62 + 0.98 * t]);
  }
  const [ex, ey] = stem[stem.length - 1];
  const tip: [number, number] = [ex, ey + 0.1];
  stem.push(tip);
  const arms: [number, number][][] = [
    [[ex - 0.17, ey - 0.1], tip],
    [[ex + 0.17, ey - 0.1], tip],
  ];
  const last = stem.length - 1;
  // Full width from a third of the way up; the tail starts at a third of it.
  const stemWidth = (i: number) => GUST_STROKE * (0.32 + 0.68 * Math.min(1, i / last / 0.34));
  const armWidth = () => GUST_STROKE * 0.92;
  for (const [colour, grow, z, cap] of [[GUST_EDGE, 2 * GUST_OUTLINE, GUST_EDGE_Z, GUST_OUTLINE], [GUST_INK, 0, 0, 0]] as const) {
    strokePath(s, stem, i => stemWidth(i) + grow, colour, z, cap);
    for (const arm of arms) strokePath(s, arm, () => armWidth() + grow, colour, z, cap || GUST_STROKE * 0.3);
  }
  return s.geometry();
}

/** The still arrow's body, tail to tip (its outline reaches a little past it: view.ts STILL_ARROW_DRAWN). */
export const STILL_ARROW_BODY = 0.9;
/**
 * Still arrow for Reduce Motion gusts (pointing +y; turned by PI for -1): a flat indigo shaft and head on a
 * deep outline, so it reads over any leaf floor. Spec: "wind streaks become a still arrow".
 */
export function windStillArrowGeometry(): BufferGeometry {
  const s = new Sheet();
  const shape = (grow: number, colour: string, z: number) => {
    const hw = 0.08 + grow;
    s.twoSided([-hw, -STILL_ARROW_BODY / 2 - grow, z], [hw, -STILL_ARROW_BODY / 2 - grow, z], [hw, 0.06, z], colour);
    s.twoSided([-hw, -STILL_ARROW_BODY / 2 - grow, z], [hw, 0.06, z], [-hw, 0.06, z], colour);
    s.twoSided([-0.24 - grow * 1.7, 0.02 - grow, z], [0.24 + grow * 1.7, 0.02 - grow, z], [0, STILL_ARROW_BODY / 2 + grow * 1.2, z], colour);
  };
  shape(GUST_OUTLINE * 1.6, GUST_EDGE, -0.02);
  shape(0, GUST_INK, 0);
  return s.geometry();
}

/**
 * Dawn Canopy's tailwind, never a gust: a soft, flat breeze dash lying forward (x from -0.5 to 0.5), fuller
 * toward its head, with no curl and in one quiet tint. Drawn see-through, behind the trees.
 */
export function tailwindDashGeometry(tint: string): BufferGeometry {
  const s = new Sheet();
  const n = 10;
  const half = (t: number) => 0.034 * Math.sin(Math.PI * Math.pow(t, 0.75));
  for (let k = 0; k < n; k++) {
    const a = k / n;
    const b = (k + 1) / n;
    s.twoSided([a - 0.5, -half(a), 0], [b - 0.5, -half(b), 0], [b - 0.5, half(b), 0], tint);
    s.twoSided([a - 0.5, -half(a), 0], [b - 0.5, half(b), 0], [a - 0.5, half(a), 0], tint);
  }
  return s.geometry();
}

/**
 * The tailwind's still sign under Reduce Motion: a soft forward chevron in the tailwind's own tint, with no
 * shaft and no cone, and (given `edge`) a soft outline of its own just behind it.
 */
export function tailwindChevronGeometry(tint: string, edge?: string): BufferGeometry {
  const s = new Sheet();
  const arms = (stroke: number, colour: string, z: number) => {
    for (const sy of [1, -1]) {
      // One arm, from the back corner (-0.18, +-0.2) to the point (0.18, 0).
      const [ax, ay, bx, by] = [-0.18, 0.2 * sy, 0.18, 0];
      const l = Math.hypot(bx - ax, by - ay);
      const [nx, ny] = [(-(by - ay) / l) * stroke, ((bx - ax) / l) * stroke];
      const [ex, ey] = [((bx - ax) / l) * (stroke - 0.075), ((by - ay) / l) * (stroke - 0.075)];
      s.twoSided([ax - nx - ex, ay - ny - ey, z], [bx - nx + ex, by - ny + ey, z], [bx + nx + ex, by + ny + ey, z], colour);
      s.twoSided([ax - nx - ex, ay - ny - ey, z], [bx + nx + ex, by + ny + ey, z], [ax + nx - ex, ay + ny - ey, z], colour);
    }
  };
  if (edge) arms(0.075 + 0.03, edge, -0.01);
  arms(0.075, tint, 0);
  return s.geometry();
}

/** Home weather particles: drifting leaf, snowflake, rain streak, and glowing firefly. */
export function weatherLeafGeometry(): BufferGeometry {
  return merge([
    rbox(0.22, 0.04, 0.11, [0, 0, 0], '#76C968', 0.015),
    box(0.24, 0.02, 0.02, [0, 0.015, 0], '#E4C26B'),
  ]);
}

export function weatherSnowGeometry(): BufferGeometry {
  return ball(0.075, [0, 0, 0], '#F4FAFF', 6);
}

export function weatherRainGeometry(): BufferGeometry {
  return box(0.026, 0.42, 0.026, [0, 0, 0], '#CBE6F8', [0, 0, -0.22]);
}

export function weatherFireflyGeometry(): BufferGeometry {
  return merge([ball(0.065, [0, 0, 0], '#FFF39E', 6), ball(0.11, [0, 0, -0.02], '#FFD25A', 6, [1, 1, 0.35])]);
}
