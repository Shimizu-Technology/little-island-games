import { BufferGeometry, Color } from 'three';
import { ball, cyl, merge } from '../../../kit3d/paint';
import type { FlightWorldLook, SkyMoodLook } from './look';
import {
  barkPatch,
  flatDisc,
  noise,
  radial,
  Sheet,
  softLeaf,
  TRUNK_LENGTH,
  TRUNK_OUTER_RADIUS,
  tube,
  verticalGradient,
  type P3,
} from './pieces';

/*
 * Scenery shapes for Worlds 2 to 6 (p2.07). Every world draws its own trees, ground, distant land,
 * clouds and one kind of decoration, so a child can tell the six worlds apart at a glance. The shapes
 * are original: Guam's own trees and land, drawn in the forest's flat-shaded style.
 *
 * Playfield trunks keep Sunset Forest's contract: one unit wide, the opening edge (a pale rim) exactly at
 * y = 0, the body running down to y = -TRUNK_LENGTH, and nothing reaching past TRUNK_OUTER_RADIUS, so the
 * shared ink outline is the counted edge. Crowns sit wholly above the play ceiling and close over the
 * trunk in front, so every tree ends in its leaves.
 *
 * Detail is spent where a child sees it (#465): with the raised look, the ride and Home's floating
 * leaves all in one frame, the widest screen must stay a few thousand triangles under 120,000, so the
 * trunks (drawn twice per tree) keep their outline and colours with fewer rings and sides, and small
 * flowers and floor leaves use fewer segments. Sunset Forest's own pieces (pieces.ts) are untouched.
 */

const BARK_R = 0.462;
const RIM_H = 0.09;
/** Cuff leaves hug the bark inside the counted width. */
const CUFF_IN = 0.474;
const CUFF_OUT = 0.484;

const shade = new Color();
const tone = (hex: string, dl: number) => `#${shade.set(hex).offsetHSL(0, 0, dl).getHexString()}`;

/** The pale rim: its flat face is the exact opening edge. */
const rim = (look: FlightWorldLook) => cyl(TRUNK_OUTER_RADIUS, TRUNK_OUTER_RADIUS, RIM_H, [0, -RIM_H / 2, 0], look.rim, 15);

/**
 * A trunk body of `strands` rounded strands, each `profile.length` sub-segments across (the first is the
 * groove), turning `twist` radians per unit, with an optional radius at each depth (`swell`).
 */
function barkBody(
  s: Sheet,
  colours: readonly string[],
  strands: number,
  profile: readonly number[],
  twist: number,
  ringH: number,
  swell: (depth: number, k: number) => number = () => 1,
): void {
  const seg = strands * profile.length;
  const angleAt = (i: number, y: number) => (i / seg) * Math.PI * 2 + y * twist;
  const r = (i: number, y: number) => {
    const k = ((i % seg) + seg) % seg;
    return Math.min(TRUNK_OUTER_RADIUS, BARK_R * profile[k % profile.length] * swell(-y, k));
  };
  const v = (i: number, y: number): P3 => radial(angleAt(i, y), r(i, y), y);
  const n = (i: number, y: number): P3 => radial(angleAt(i, y), 1, 0);
  const rings = Math.ceil((TRUNK_LENGTH - RIM_H) / ringH);
  for (let q = 0; q < rings; q++) {
    const y0 = -RIM_H - q * ringH;
    const y1 = Math.max(-TRUNK_LENGTH, y0 - ringH);
    for (let i = 0; i < seg; i++) {
      s.quad(v(i, y1), v(i + 1, y1), v(i + 1, y0), v(i, y0), colours[(i + q * seg) % colours.length], [n(i, y1), n(i + 1, y1), n(i + 1, y0), n(i, y0)]);
    }
  }
}

/** Colours across the strands: groove, then lighter and full tones of each strand's bark. */
function strandColours(look: FlightWorldLook, strands: number, perStrand: number, proud = -1): string[] {
  const out: string[] = [];
  for (let k = 0; k < strands; k++) {
    const base = k === proud ? look.barkProud : look.bark[k % look.bark.length];
    out.push(look.barkGroove);
    for (let j = 1; j < perStrand; j++) out.push(j === 1 ? tone(base, 0.05) : base);
  }
  return out;
}

/** Long pointed leaves hanging away from the opening, inside the counted width: `count` of them, `len` long, `width` radians wide. */
function hangingLeaves(s: Sheet, look: FlightWorldLook, count: number, len: readonly [number, number], width: number, turn = 0.18): void {
  for (let k = 0; k < count; k++) {
    const a = (k / count) * Math.PI * 2 + turn;
    const l = k % 2 ? len[0] : len[1];
    const c1 = k % 2 ? look.cuffLight : look.cuffDeep;
    const c2 = k % 2 ? look.cuffMid : look.cuffShade;
    const nb = radial(a, 1, 0);
    s.tri(radial(a - width, CUFF_IN, -RIM_H), radial(a, CUFF_IN, -RIM_H - l), radial(a, CUFF_OUT, -RIM_H), c1, [nb, nb, nb]);
    s.tri(radial(a, CUFF_OUT, -RIM_H), radial(a, CUFF_IN, -RIM_H - l), radial(a + width, CUFF_IN, -RIM_H), c2, [nb, nb, nb]);
  }
}

/* ------------------------------------------------------------------------------------------------
 * Moonlit Palms (w2): ringed coconut palms on a sandy shore.
 * ---------------------------------------------------------------------------------------------- */

const PALM_BAND = 0.76;

/** A coconut palm trunk: smooth, stacked rings that narrow toward their lower edge, in two pale tones, with frond tips at the rim. */
export function palmTrunkGeometry(look: FlightWorldLook, variant = 0): BufferGeometry {
  const s = new Sheet();
  const seg = 10;
  const bands = Math.ceil((TRUNK_LENGTH - RIM_H) / PALM_BAND);
  const lean = variant ? 0.5 : 0;
  for (let b = 0; b < bands; b++) {
    const y0 = -RIM_H - b * PALM_BAND;
    const y1 = Math.max(-TRUNK_LENGTH, y0 - PALM_BAND);
    const ym = (y0 + y1) / 2;
    const c0 = look.bark[(b + variant) % look.bark.length];
    const c1 = tone(c0, -0.06);
    // Upper half of the ring at full width, lower half narrowing to its scar.
    const rows: [number, number, string][] = [
      [y0, BARK_R, c0],
      [ym, BARK_R * 0.97, c1],
      [y1, BARK_R * 0.86, look.barkGroove],
    ];
    for (let r = 0; r < rows.length - 1; r++) {
      const [ya, ra, ca] = rows[r];
      const [yb, rb] = rows[r + 1];
      for (let i = 0; i < seg; i++) {
        const a0 = (i / seg) * Math.PI * 2 + lean;
        const a1 = ((i + 1) / seg) * Math.PI * 2 + lean;
        s.quad(radial(a0, rb, yb), radial(a1, rb, yb), radial(a1, ra, ya), radial(a0, ra, ya), i % 2 ? ca : tone(ca, 0.03), [
          radial(a0, 1, 0),
          radial(a1, 1, 0),
          radial(a1, 1, 0),
          radial(a0, 1, 0),
        ]);
      }
    }
  }
  hangingLeaves(s, look, 12, [0.9, 1.25], 0.22, 0.1 + variant * 0.25);
  // Three coconuts tucked against the bark under the rim, inside the counted width.
  const nuts = [rim(look), s.geometry()];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + 0.6 + variant;
    const [x, , z] = radial(a, 0.4, 0);
    nuts.push(ball(0.075, [x, -RIM_H - 0.12 - (k % 2) * 0.06, z], look.knot, 5));
  }
  return merge(nuts);
}

/** Leaves of a frond: a curved midrib with paired leaflets, flat, both sides drawn. */
function frond(s: Sheet, from: P3, angle: number, length: number, droop: number, colour: string, shadeColour: string, z = 0, leaflets = 6): void {
  let [x, y] = from;
  let a = angle;
  const step = length / leaflets;
  for (let k = 0; k < leaflets; k++) {
    const nx = x + Math.cos(a) * step;
    const ny = y + Math.sin(a) * step;
    const w = 0.38 * (1 - k / leaflets) + 0.08;
    const ox = -Math.sin(a) * w;
    const oy = Math.cos(a) * w;
    s.twoSided([x, y, z], [nx, ny, z], [x + ox * 0.6 + (nx - x) * 0.9, y + oy * 0.6 + (ny - y) * 0.9 - w * 0.5, z + 0.02], colour);
    s.twoSided([x, y, z], [x - ox * 0.6 + (nx - x) * 0.9, y - oy * 0.6 + (ny - y) * 0.9 - w * 0.5, z - 0.02], [nx, ny, z], shadeColour);
    x = nx;
    y = ny;
    a -= droop * Math.sign(Math.cos(angle) || 1);
  }
}

/** The shaggy closers every crown keeps in front of the trunk, so a tree ends in its leaves on the tallest phone. */
function closers(colours: readonly [string, string, string], shape: readonly [number, number] = [1, 1]): BufferGeometry[] {
  const [a, b, c] = colours;
  const [sx, sy] = shape;
  return [
    ball(0.6, [0.1, 0.62, 0.55], c, 7, [1.3 * sx, 0.62 * sy, 0.6]),
    ball(0.8, [-0.2, 1.1, 1.5], c, 7, [1.35 * sx, 0.75 * sy, 0.5]),
    ball(0.85, [0.3, 1.85, 1.45], b, 7, [1.5 * sx, 0.85 * sy, 0.5]),
    ball(0.95, [-0.2, 2.75, 1.35], a, 7, [1.6 * sx, 0.9 * sy, 0.5]),
  ];
}

/** A palm's crown above the play ceiling: a burst of drooping fronds, a skirt of dry ones, and coconuts. */
export function palmCrownGeometry(look: FlightWorldLook): BufferGeometry {
  const s = new Sheet();
  const [c0, c1, c2, c3] = look.crown;
  for (let f = 0; f < 9; f++) {
    const ang = Math.PI * (0.08 + (f / 8) * 0.84);
    frond(s, [0, 1.15, 0.9 + (f % 3) * 0.25], ang, 2.6, 0.2, f % 2 ? c2 : c3, f % 2 ? c1 : c0, 0.9 + (f % 3) * 0.25, 5);
  }
  return merge([
    s.geometry(),
    ...closers([c1, c0, c2]),
    ball(0.16, [-0.22, 0.95, 1.9], look.knot, 5),
    ball(0.16, [0.2, 0.9, 1.95], look.knot, 5),
    ball(0.15, [0, 1.12, 2.0], tone(look.knot, 0.08), 5),
  ]);
}

/**
 * A floor's leaves, moved so their highest point is y = 0 (the soft leaf floor the rules count), on a
 * base filling the dark below them. Every world's floor ends here, so the y = 0 rule lives in one place.
 */
function floorBase(s: Sheet, deep: string): BufferGeometry[] {
  const g = s.geometry();
  g.computeBoundingBox();
  g.translate(0, -g.boundingBox!.max.y, 0);
  return [g, cyl(1.7, 1.7, 3.6, [0, -3.8, -0.5], deep, 6)];
}

/** Soft sand: low rounded drifts in sand tones; `variant` 1 adds a beach morning-glory vine with pink flowers. */
export function sandFloorGeometry(look: FlightWorldLook, variant = 0): BufferGeometry {
  const s = new Sheet();
  const rows = look.floor;
  const layout: readonly [number, number, number, number][] = [
    [0, -0.3, 0.72, 4],
    [-0.4, -0.08, 0.8, 4],
    [-0.88, 0.12, 0.86, 3],
    [-1.42, 0.3, 0.9, 3],
    [-2.02, 0.46, 0.94, 3],
  ];
  for (let r = 0; r < layout.length; r++) {
    const [topY, z, size, count] = layout[r];
    const [light, dark] = rows[Math.min(rows.length - 1, r)];
    for (let i = 0; i < count; i++) {
      const seed = 401 + variant * 97 + r * 13 + i * 7;
      const x = -1.5 + (3 * (i + 0.5 + (r % 2) * 0.35 + (noise(seed) - 0.5) * 0.3)) / count;
      const rx = size * (0.95 + noise(seed + 3) * 0.25);
      const ry = rx * 0.36;
      // A drift is wide and low, its point turned down out of sight.
      softLeaf(s, x, topY - ry, z, rx, ry, Math.PI, light, dark, 9);
    }
  }
  const parts = floorBase(s, rows[rows.length - 1][1]);
  if (variant === 1) {
    const vine = new Sheet();
    for (let k = 0; k < 6; k++) {
      const x = -1.25 + k * 0.5;
      const y = -0.5 - (k % 2) * 0.32;
      softLeaf(vine, x, y, 0.8, 0.15, 0.14, Math.PI * (k % 2 ? 0.7 : 1.3), look.cuffMid, look.cuffShade, 8);
    }
    parts.push(vine.geometry());
    for (const [x, y] of [[-0.75, -0.62], [0.55, -0.9], [1.1, -0.5]] as const) {
      parts.push(flatDisc(0.12, 0.12, [x, y, 0.86], look.floorFlower, 10), flatDisc(0.045, 0.045, [x, y, 0.87], look.floorFlowerCore, 7));
    }
  }
  return merge(parts);
}

/**
 * A low island on the horizon: a long flat-topped rise. With `water`, a band of sea in front of it whose
 * surface sits at the layer's own height (y = 0 here), so it stays level however the island is scaled.
 */
export function isletGeometry(top: string, haze: string, width: number, height: number, variant = 0, water?: string): BufferGeometry {
  const s = new Sheet();
  const n = 18;
  const y = (t: number) => height * Math.min(1, Math.sin(Math.PI * t) * 1.6) * (0.55 + 0.45 * Math.exp(-(((t - (variant ? 0.35 : 0.62)) / 0.22) ** 2)));
  const X = (t: number) => (t - 0.5) * width;
  for (let i = 0; i < n; i++) {
    const a = i / n;
    const b = (i + 1) / n;
    s.quad([X(a), -9, 0], [X(b), -9, 0], [X(b), y(b), 0], [X(a), y(a), 0], top);
  }
  const land = verticalGradient(s.geometry(), top, haze, -1, height * 0.9);
  if (!water) return land;
  const sea = new Sheet();
  sea.quad([X(-0.3), -9, 0.3], [X(1.3), -9, 0.3], [X(1.3), 0, 0.3], [X(-0.3), 0, 0.3], water);
  return merge([land, sea.geometry()]);
}

/** Long, low bands of cloud. */
export function bandCloudGeometry(sky: SkyMoodLook, variant = 0): BufferGeometry {
  const w = variant ? 1.9 : 2.3;
  return merge([
    flatDisc(w, 0.24, [0, 0.12, 0], sky.cloudLit, 22),
    flatDisc(w * 0.6, 0.18, [variant ? -0.7 : 0.8, 0.3, 0.02], sky.cloudLit, 16),
    flatDisc(w * 0.95, 0.12, [0.1, -0.06, 0.04], sky.cloudShade, 22),
  ]);
}

/* ------------------------------------------------------------------------------------------------
 * Firefly Grove (w3): pandanus with spiralling leaf scars, sword-leaf crowns, a fern floor with glowing caps.
 * ---------------------------------------------------------------------------------------------- */

/** A pandanus trunk: smooth grey-violet bark ringed by spiralling leaf scars, sword leaves at the rim. */
export function pandanusTrunkGeometry(look: FlightWorldLook, variant = 0): BufferGeometry {
  const s = new Sheet();
  barkBody(s, strandColours(look, 6, 2, variant ? 2 : 4), 6, [0.96, 1], 0.1, 1.0);
  // Spiralling leaf scars: short pale-edged dark marks winding round the trunk.
  for (let k = 0; k < 13; k++) {
    const depth = 0.55 + k * 0.72;
    if (depth > TRUNK_LENGTH - 0.4) break;
    const a = k * 2.4 + variant * 1.1;
    barkPatch(s, a, -depth, 0.34, 0.05, BARK_R * 0.95, 0.47, look.knot, 6);
    barkPatch(s, a, -depth + 0.05, 0.3, 0.025, 0.468, 0.476, look.knotRing, 6);
  }
  hangingLeaves(s, look, 10, [1.05, 1.4], 0.14, 0.3 + variant * 0.3);
  // Slim prop roots running down the bark.
  const parts = [s.geometry(), rim(look)];
  for (const a0 of [0.4 + variant, 2.6 + variant, 4.6 + variant]) {
    const pts: P3[] = [];
    for (let k = 0; k <= 6; k++) {
      const y = -1.2 - (k / 6) * (TRUNK_LENGTH - 1.6);
      pts.push(radial(a0 + k * 0.12, 0.452, y));
    }
    parts.push(tube(pts, 0.03, look.barkRoot, 4));
  }
  return merge(parts);
}

/** A pandanus crown: a fan of long sword leaves, with closers in front. */
export function pandanusCrownGeometry(look: FlightWorldLook): BufferGeometry {
  const s = new Sheet();
  const [c0, c1, c2, c3] = look.crown;
  for (let k = 0; k < 13; k++) {
    const a = Math.PI * (0.05 + (k / 12) * 0.9);
    const len = 2.4 + (k % 3) * 0.35;
    const base: P3 = [0, 1.0, 0.6 + (k % 2) * 0.4];
    const tip: P3 = [Math.cos(a) * len, 1.0 + Math.sin(a) * len * 0.8, base[2]];
    const ox = -Math.sin(a) * 0.16;
    const oy = Math.cos(a) * 0.16;
    s.twoSided([base[0] + ox, base[1] + oy, base[2]], tip, [base[0] - ox, base[1] - oy, base[2]], k % 2 ? c2 : c3);
    s.twoSided([base[0], base[1], base[2] + 0.02], [tip[0] * 0.95, tip[1] * 0.95 + 0.05, base[2] + 0.02], [base[0] - ox * 0.4, base[1] - oy * 0.4, base[2] + 0.02], k % 2 ? c0 : c1);
  }
  return merge([s.geometry(), ...closers([c1, c0, c2], [0.9, 1])]);
}

/** A fern frond lying on the floor: a midrib with narrow leaflets. */
function floorFrond(s: Sheet, x: number, y: number, z: number, len: number, angle: number, light: string, dark: string): void {
  const n = 7;
  for (let k = 0; k < n; k++) {
    const t0 = k / n;
    const t1 = (k + 1) / n;
    const px = x + Math.cos(angle) * len * t0;
    const py = y + Math.sin(angle) * len * t0;
    const qx = x + Math.cos(angle) * len * t1;
    const qy = y + Math.sin(angle) * len * t1;
    const w = 0.22 * (1 - t0 * 0.8);
    const ox = -Math.sin(angle) * w;
    const oy = Math.cos(angle) * w;
    s.front([px, py, z], [qx, qy, z], [px + ox + (qx - px) * 0.6, py + oy + (qy - py) * 0.6, z], light);
    s.front([px, py, z], [px - ox + (qx - px) * 0.6, py - oy + (qy - py) * 0.6, z], [qx, qy, z], dark);
  }
}

/** A fern floor over dark moss; `variant` 1 adds glowing mushroom caps. */
export function fernFloorGeometry(look: FlightWorldLook, variant = 0): BufferGeometry {
  const s = new Sheet();
  const rows = look.floor;
  // The rows stand forward of a trunk's front face (z 0.51), so no sliver of trunk shows through a gap.
  const layout: readonly [number, number, number][] = [
    [0, -0.12, 5],
    [-0.45, 0.1, 5],
    [-0.95, 0.3, 4],
    [-1.5, 0.48, 4],
    [-2.1, 0.64, 4],
  ];
  for (let r = 0; r < layout.length; r++) {
    const [topY, z, count] = layout[r];
    const [light, dark] = rows[Math.min(rows.length - 1, r)];
    // A mossy mound under each row of fronds.
    softLeaf(s, 0, topY - 0.35, z - 0.04, 1.7, 0.35, Math.PI, dark, tone(dark, -0.04), 14);
    for (let i = 0; i < count; i++) {
      const seed = 811 + variant * 59 + r * 17 + i * 5;
      const x = -1.4 + (2.8 * (i + 0.5 + (noise(seed) - 0.5) * 0.4)) / count;
      const len = 0.75 + noise(seed + 1) * 0.3;
      const side = noise(seed + 2) < 0.5 ? -1 : 1;
      floorFrond(s, x, topY - 0.25, z + 0.02, len, Math.PI / 2 + side * (0.5 + noise(seed + 3) * 0.5), light, dark);
    }
  }
  const parts = floorBase(s, rows[rows.length - 1][1]);
  if (variant === 1) {
    for (const [x, y] of [[-0.9, -0.7], [-0.62, -0.82], [0.75, -1.05], [1.0, -0.92]] as const) {
      parts.push(
        cyl(0.025, 0.03, 0.14, [x, y - 0.08, 0.84], look.floorFlowerCore, 5),
        flatDisc(0.1, 0.055, [x, y, 0.86], look.floorFlower, 10),
        flatDisc(0.05, 0.022, [x, y + 0.01, 0.87], look.floorFlowerCore, 8),
      );
    }
  }
  return merge(parts);
}

/** A distant pandanus: a short trunk on splayed prop roots, under a spiky head. */
export function farPandanusGeometry(top: string, haze: string, variant = 0): BufferGeometry {
  const s = new Sheet();
  const lean = variant ? -0.35 : 0.3;
  s.front([-0.2, -1.2, 0], [0.2, -1.2, 0], [0.16 + lean, 2.6, 0], top);
  s.front([-0.2, -1.2, 0], [0.16 + lean, 2.6, 0], [-0.16 + lean, 2.6, 0], top);
  for (const dx of [-1.1, -0.5, 0.5, 1.1]) s.front([dx, -4.6, 0], [dx + 0.18, -4.6, 0], [0, -0.6, 0], top);
  for (let k = 0; k < 11; k++) {
    const a = Math.PI * (0.02 + (k / 10) * 0.96);
    const len = 1.5 + (k % 2) * 0.4;
    const ox = -Math.sin(a) * 0.12;
    const oy = Math.cos(a) * 0.12;
    s.front([lean + ox, 2.6 + oy, 0.05], [lean + Math.cos(a) * len, 2.6 + Math.sin(a) * len, 0.05], [lean - ox, 2.6 - oy, 0.05], top);
  }
  return verticalGradient(s.geometry(), top, haze, -3, 4.5);
}

/** Thin, wispy evening clouds. */
export function wispCloudGeometry(sky: SkyMoodLook, variant = 0): BufferGeometry {
  return merge([
    flatDisc(1.5, 0.16, [0, 0.1, 0], sky.cloudLit, 18),
    flatDisc(0.9, 0.12, [variant ? 0.9 : -0.8, 0.26, 0.02], sky.cloudLit, 14),
    flatDisc(0.7, 0.1, [variant ? -1.0 : 1.1, -0.04, 0.03], sky.cloudShade, 14),
  ]);
}

/* ------------------------------------------------------------------------------------------------
 * Trade Wind Ridge (w4): furrowed ironwood (gagu) with needle tassels, sword grass, jagged ridges.
 * ---------------------------------------------------------------------------------------------- */

/** An ironwood trunk: many narrow, deeply furrowed strands running almost straight, with drooping needle tassels. */
export function ironwoodTrunkGeometry(look: FlightWorldLook, variant = 0): BufferGeometry {
  const s = new Sheet();
  barkBody(s, strandColours(look, 9, 3, variant ? 5 : 2), 9, [0.82, 0.98, 1], variant ? -0.12 : 0.12, 0.9);
  for (const [a, depth] of variant ? [[1.2, 3.4], [4.1, 7.2]] : [[0.4, 5.1], [3.3, 2.6]]) {
    barkPatch(s, a, -depth, 0.2, 0.16, BARK_R * 0.9, 0.47, look.knot, 7);
    barkPatch(s, a, -depth, 0.1, 0.08, 0.468, 0.478, look.knotCore, 6);
  }
  // Needle tassels: many thin strands hanging from the rim.
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2 + variant * 0.2;
    const len = 0.55 + noise(k + variant * 31) * 0.4;
    const nb = radial(a, 1, 0);
    const c = k % 3 === 0 ? look.cuffShade : k % 2 ? look.cuffLight : look.cuffMid;
    s.tri(radial(a - 0.09, CUFF_IN, -RIM_H), radial(a + 0.02, CUFF_IN, -RIM_H - len), radial(a + 0.09, CUFF_OUT, -RIM_H), c, [nb, nb, nb]);
  }
  return merge([s.geometry(), rim(look)]);
}

/** Ironwood crown: wispy needle clumps blown to one side, with closers in front. */
export function ironwoodCrownGeometry(look: FlightWorldLook): BufferGeometry {
  const [c0, c1, c2, c3] = look.crown;
  return merge([
    ball(0.9, [0.9, 1.3, -0.1], c0, 7, [1.9, 0.45, 0.7]),
    ball(0.8, [1.6, 2.0, 0.1], c1, 7, [1.7, 0.4, 0.6]),
    ball(0.7, [0.5, 2.6, 0.2], c2, 7, [1.6, 0.42, 0.6]),
    ball(0.6, [-0.6, 1.6, 0.0], c1, 7, [1.4, 0.4, 0.6]),
    ...closers([c2, c1, c3]),
  ]);
}

/** Sword grass in clumps over olive ground; `variant` 1 adds small yellow wildflowers. */
export function grassFloorGeometry(look: FlightWorldLook, variant = 0): BufferGeometry {
  const s = new Sheet();
  const rows = look.floor;
  const layout: readonly [number, number, number, number][] = [
    [0, -0.3, 0.7, 9],
    [-0.4, -0.08, 0.78, 8],
    [-0.88, 0.12, 0.86, 8],
    [-1.42, 0.3, 0.92, 7],
    [-2.02, 0.46, 0.98, 7],
  ];
  for (let r = 0; r < layout.length; r++) {
    const [topY, z, h, count] = layout[r];
    const [light, dark] = rows[Math.min(rows.length - 1, r)];
    softLeaf(s, 0, topY - h * 0.75, z - 0.05, 1.75, h * 0.5, Math.PI, dark, tone(dark, -0.05), 14);
    for (let i = 0; i < count; i++) {
      const seed = 1201 + variant * 41 + r * 19 + i * 3;
      const x = -1.5 + (3 * (i + 0.5 + (noise(seed) - 0.5) * 0.5)) / count;
      const lean = (noise(seed + 1) - 0.3) * 0.35;
      const tall = h * (0.75 + noise(seed + 2) * 0.25);
      s.front([x - 0.07, topY - h, z], [x + 0.07, topY - h, z], [x + lean, topY - h + tall, z], i % 2 ? light : dark);
      s.front([x + 0.02, topY - h, z + 0.01], [x + 0.13, topY - h, z + 0.01], [x + lean + 0.2, topY - h + tall * 0.8, z + 0.01], light);
    }
  }
  const parts = floorBase(s, rows[rows.length - 1][1]);
  if (variant === 1) {
    for (const [x, y] of [[-0.95, -0.45], [-0.2, -0.8], [0.9, -0.55]] as const) {
      parts.push(flatDisc(0.08, 0.08, [x, y, 0.86], look.floorFlower, 8), flatDisc(0.03, 0.03, [x, y, 0.87], look.floorFlowerCore, 6));
    }
  }
  return merge(parts);
}

/** A jagged mountain ridge: sharp peaks and saddles. */
export function ridgeGeometry(top: string, haze: string, width: number, height: number, variant = 0): BufferGeometry {
  const s = new Sheet();
  const peaks = variant ? [0, 0.55, 0.3, 1, 0.45, 0.8, 0.25, 0] : [0, 0.4, 0.9, 0.5, 0.7, 0.35, 0.6, 0];
  const X = (t: number) => (t - 0.5) * width;
  for (let i = 0; i < peaks.length - 1; i++) {
    const a = i / (peaks.length - 1);
    const b = (i + 1) / (peaks.length - 1);
    const ya = height * (0.25 + 0.75 * peaks[i]);
    const yb = height * (0.25 + 0.75 * peaks[i + 1]);
    s.quad([X(a), -9, 0], [X(b), -9, 0], [X(b), yb, 0], [X(a), ya, 0], top);
  }
  return verticalGradient(s.geometry(), top, haze, -1, height * 0.95);
}

/** A distant ironwood bent by the trade winds: a leaning trunk under flat, wind-combed tiers. */
export function farWindTreeGeometry(top: string, haze: string, variant = 0): BufferGeometry {
  const s = new Sheet();
  const lean = variant ? 1.3 : 0.9;
  s.front([-0.22, -4.4, 0], [0.22, -4.4, 0], [lean + 0.1, 2.6, 0], top);
  s.front([-0.22, -4.4, 0], [lean + 0.1, 2.6, 0], [lean - 0.1, 2.6, 0], top);
  const parts = [s.geometry()];
  for (const [x, y, rx] of [[lean + 0.5, 3.1, 1.9], [lean + 0.2, 2.2, 1.5], [lean + 0.9, 3.8, 1.2]] as const) parts.push(flatDisc(rx, 0.38, [x, y, 0.02], top, 12));
  return verticalGradient(merge(parts), top, haze, -3, 4.5);
}

/** Long streaks of cloud combed by the wind. */
export function streakCloudGeometry(sky: SkyMoodLook, variant = 0): BufferGeometry {
  return merge([
    flatDisc(2.0, 0.2, [0, 0.1, 0], sky.cloudLit, 18),
    flatDisc(1.3, 0.14, [variant ? 1.1 : -1.0, 0.34, 0.02], sky.cloudLit, 14),
    flatDisc(1.6, 0.1, [variant ? -0.6 : 0.7, -0.08, 0.04], sky.cloudShade, 16),
  ]);
}

/* ------------------------------------------------------------------------------------------------
 * Rainforest Falls (w5): mossy trunks wound with lianas, taro leaves, cliffs with waterfalls.
 * ---------------------------------------------------------------------------------------------- */

/** A rainforest trunk: broad strands thick with moss, a liana winding round it, ferns and orchids at the rim. */
export function mossyTrunkGeometry(look: FlightWorldLook, variant = 0): BufferGeometry {
  const s = new Sheet();
  barkBody(s, strandColours(look, 4, 3, variant), 4, [0.84, 0.98, 1], 0.42, 1.0);
  for (let k = 0; k < 9; k++) {
    const a = k * 2.1 + variant * 0.9;
    const depth = 1.0 + k * 1.0 + noise(k + variant * 7) * 0.4;
    if (depth > TRUNK_LENGTH - 0.5) break;
    barkPatch(s, a, -depth, 0.55, 0.32, BARK_R * 0.9, 0.48, k % 2 ? look.moss : tone(look.moss, -0.07), 9);
  }
  hangingLeaves(s, look, 11, [0.6, 0.85], 0.36, 0.2 + variant * 0.4);
  const parts = [s.geometry(), rim(look)];
  // A liana spiralling down the bark.
  const pts: P3[] = [];
  for (let k = 0; k <= 12; k++) {
    const y = -0.6 - (k / 12) * (TRUNK_LENGTH - 1.0);
    pts.push(radial(variant * 2 + k * 1.1, 0.462, y));
  }
  parts.push(tube(pts, 0.026, look.barkRoot, 4));
  // Two small orchids on the bark, inside the counted width.
  for (const [a, d] of [[0.7 + variant, 1.3], [3.6 + variant, 2.1]] as const) {
    const [x, y, z] = radial(a, 0.47, -d);
    parts.push(ball(0.045, [x, y, z], look.floorFlower, 5));
  }
  return merge(parts);
}

/** A dense layered rainforest canopy with hanging vines, closers in front. */
export function rainforestCrownGeometry(look: FlightWorldLook): BufferGeometry {
  const [c0, c1, c2, c3] = look.crown;
  const parts: BufferGeometry[] = [
    ball(1.1, [0, 1.0, -0.3], c0, 8, [1.9, 0.62, 0.8]),
    ball(0.85, [-1.3, 0.9, 0.0], c1, 7, [1.3, 0.62, 0.8]),
    ball(0.9, [1.25, 0.85, 0.0], c2, 7, [1.3, 0.62, 0.8]),
    ...closers([c1, c2, c3], [1.05, 1]),
  ];
  for (const [x, len] of [[-1.5, 0.55], [-0.9, 0.7], [1.0, 0.6], [1.55, 0.5]] as const) parts.push(cyl(0.025, 0.025, len, [x, 0.55 - len / 2 + 0.2, 0.3], look.barkRoot, 4));
  return merge(parts);
}

/** Big heart-shaped taro leaves over the forest floor; `variant` 1 adds pink orchids. */
export function taroFloorGeometry(look: FlightWorldLook, variant = 0): BufferGeometry {
  const s = new Sheet();
  const rows = look.floor;
  const layout: readonly [number, number, number, number][] = [
    [0, -0.3, 0.62, 4],
    [-0.5, -0.08, 0.7, 4],
    [-1.02, 0.12, 0.76, 3],
    [-1.6, 0.3, 0.8, 3],
    [-2.2, 0.46, 0.84, 3],
  ];
  for (let r = 0; r < layout.length; r++) {
    const [topY, z, size, count] = layout[r];
    const [light, dark] = rows[Math.min(rows.length - 1, r)];
    for (let i = 0; i < count; i++) {
      const seed = 1601 + variant * 37 + r * 11 + i * 13;
      const x = -1.5 + (3 * (i + 0.5 + (r % 2) * 0.3 + (noise(seed) - 0.5) * 0.3)) / count;
      const rx = size * (0.9 + noise(seed + 1) * 0.25);
      const ry = rx * 0.9;
      // Taro leaves point down; their tops are two rounded lobes.
      softLeaf(s, x - rx * 0.32, topY - ry, z, rx * 0.62, ry * 0.95, Math.PI + 0.35, light, dark, 10);
      softLeaf(s, x + rx * 0.32, topY - ry, z + 0.01, rx * 0.62, ry * 0.95, Math.PI - 0.35, light, dark, 10);
    }
  }
  const parts = floorBase(s, rows[rows.length - 1][1]);
  if (variant === 1) {
    for (const [x, y] of [[-0.6, -0.95], [0.8, -0.7]] as const) {
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        parts.push(flatDisc(0.08, 0.05, [x + Math.cos(a) * 0.08, y + Math.sin(a) * 0.08, 0.86 + k * 0.002], look.floorFlower, 7));
      }
      parts.push(flatDisc(0.04, 0.04, [x, y, 0.88], look.floorFlowerCore, 6));
    }
  }
  return merge(parts);
}

/** A tall cliff with a waterfall down its face. */
export function cliffFallsGeometry(top: string, haze: string, water: string, width: number, height: number, variant = 0): BufferGeometry {
  const s = new Sheet();
  const n = 14;
  const X = (t: number) => (t - 0.5) * width;
  const y = (t: number) => height * (0.35 + 0.65 * Math.min(1, Math.sin(Math.PI * t) * 2.2) * (0.86 + 0.14 * Math.sin(t * 9 + variant * 2)));
  for (let i = 0; i < n; i++) {
    const a = i / n;
    const b = (i + 1) / n;
    s.quad([X(a), -9, 0], [X(b), -9, 0], [X(b), y(b), 0], [X(a), y(a), 0], top);
  }
  const cliff = verticalGradient(s.geometry(), top, haze, -1, height * 0.95);
  const falls = new Sheet();
  const fx = variant ? 0.62 : 0.4;
  const fall = (cx: number, w: number) => {
    const yt = y(cx) - 0.15;
    falls.quad([X(cx) - w, -9, 0.05], [X(cx) + w, -9, 0.05], [X(cx) + w * 0.7, yt, 0.05], [X(cx) - w * 0.7, yt, 0.05], water);
  };
  // One slim fall a cliff: a few soft threads of water across a wide screen, never a row of pale columns.
  fall(fx, width * 0.016);
  // The water fades down into the same mist as its cliff, so it reads as far-off spray, never as a trunk.
  return merge([cliff, verticalGradient(falls.geometry(), water, haze, -1, height * 0.9)]);
}

/** A distant tree fern: a slim trunk under an umbrella of arching fronds. */
export function farTreeFernGeometry(top: string, haze: string, variant = 0): BufferGeometry {
  const s = new Sheet();
  s.front([-0.14, -4.4, 0], [0.14, -4.4, 0], [0.1, 2.8, 0], top);
  s.front([-0.14, -4.4, 0], [0.1, 2.8, 0], [-0.1, 2.8, 0], top);
  for (let k = 0; k < 8; k++) {
    const a = Math.PI * (0.05 + (k / 7) * 0.9) + (variant ? 0.05 : -0.05);
    let px = 0;
    let py = 2.8;
    let ang = a;
    for (let j = 0; j < 3; j++) {
      const nx = px + Math.cos(ang) * 0.6;
      const ny = py + Math.sin(ang) * 0.6;
      const w = 0.2 * (1 - j / 3) + 0.05;
      s.front([px - Math.sin(ang) * w, py + Math.cos(ang) * w, 0.05], [nx, ny, 0.05], [px + Math.sin(ang) * w, py - Math.cos(ang) * w, 0.05], top);
      px = nx;
      py = ny;
      ang -= Math.sign(Math.cos(a) || 1) * 0.45;
    }
  }
  return verticalGradient(s.geometry(), top, haze, -3, 4.5);
}

/** Low banks of mist. */
export function mistCloudGeometry(sky: SkyMoodLook, variant = 0): BufferGeometry {
  return merge([
    flatDisc(2.2, 0.36, [0, 0.12, 0], sky.cloudLit, 20),
    flatDisc(1.4, 0.3, [variant ? -1.0 : 1.0, 0.22, 0.02], sky.cloudLit, 16),
    flatDisc(2.0, 0.2, [0, -0.12, 0.04], sky.cloudShade, 20),
  ]);
}

/* ------------------------------------------------------------------------------------------------
 * Dawn Canopy (w6): smooth flame trees in scarlet bloom, umbrella crowns, a floor of fallen blossoms.
 * ---------------------------------------------------------------------------------------------- */

/** A flame tree trunk: smooth pale bark in a few broad buttress strands, scarlet blossoms at the rim. */
export function flameTrunkGeometry(look: FlightWorldLook, variant = 0): BufferGeometry {
  const s = new Sheet();
  barkBody(s, strandColours(look, 4, 4, variant ? 3 : 1), 4, [0.9, 0.98, 1, 0.98], 0.22, 1.25);
  // Pale lenticel marks: short horizontal dashes.
  for (let k = 0; k < 10; k++) {
    const a = k * 1.7 + variant;
    const depth = 0.8 + k * 0.9;
    if (depth > TRUNK_LENGTH - 0.4) break;
    barkPatch(s, a, -depth, 0.22, 0.03, BARK_R * 0.97, 0.472, look.knotCore, 6);
  }
  hangingLeaves(s, look, 8, [0.45, 0.6], 0.3, 0.35 + variant * 0.4);
  const parts = [s.geometry(), rim(look)];
  // A ring of blossoms just under the rim.
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + variant * 0.4;
    const [x, , z] = radial(a, 0.43, 0);
    parts.push(ball(0.06, [x, -RIM_H - 0.08 - (k % 2) * 0.1, z], k % 2 ? look.floorFlower : look.cuffDeep, 4));
  }
  return merge(parts);
}

/** A flame tree's wide, flat umbrella crown dotted with scarlet flowers, closers in front. */
export function flameCrownGeometry(look: FlightWorldLook): BufferGeometry {
  const [c0, c1, c2, c3] = look.crown;
  const parts: BufferGeometry[] = [
    ball(1.2, [0, 1.25, -0.3], c0, 8, [2.4, 0.42, 0.8]),
    ball(0.9, [-1.6, 1.05, 0.0], c1, 7, [1.6, 0.4, 0.7]),
    ball(0.9, [1.6, 1.1, 0.0], c2, 7, [1.6, 0.4, 0.7]),
    ...closers([c1, c2, c3], [1.1, 0.9]),
  ];
  // Flowers sit in the front of the umbrella, never above it.
  for (let k = 0; k < 7; k++) {
    const x = -2.2 + k * 0.733;
    const y = 1.0 + noise(k * 3) * 0.35;
    parts.push(ball(0.17, [x, y, 0.75 + (k % 3) * 0.2], k % 2 ? look.floorFlower : look.cuffLight, 4, [1, 0.8, 0.6]));
  }
  return merge(parts);
}

/** Green leaves strewn with fallen flame-tree petals; `variant` 1 adds two whole blossoms. */
export function petalFloorGeometry(look: FlightWorldLook, variant = 0): BufferGeometry {
  const s = new Sheet();
  const rows = look.floor;
  const layout: readonly [number, number, number, number][] = [
    [0, -0.3, 0.55, 5],
    [-0.42, -0.08, 0.6, 5],
    [-0.9, 0.12, 0.66, 4],
    [-1.45, 0.3, 0.7, 4],
    [-2.05, 0.46, 0.74, 4],
  ];
  for (let r = 0; r < layout.length; r++) {
    const [topY, z, size, count] = layout[r];
    const [light, dark] = rows[Math.min(rows.length - 1, r)];
    for (let i = 0; i < count; i++) {
      const seed = 2101 + variant * 53 + r * 7 + i * 11;
      const x = -1.5 + (3 * (i + 0.5 + (r % 2) * 0.4 + (noise(seed) - 0.5) * 0.35)) / count;
      const rx = size * (0.9 + noise(seed + 1) * 0.3);
      const ry = rx * 0.5;
      softLeaf(s, x, topY - ry, z, rx, ry, Math.PI / 2 + (noise(seed + 2) - 0.5) * 1.2, light, dark, 8);
    }
  }
  const parts = floorBase(s, rows[rows.length - 1][1]);
  for (let k = 0; k < 9; k++) {
    const x = -1.4 + k * 0.35 + (noise(k + variant * 9) - 0.5) * 0.2;
    const y = -0.3 - noise(k * 5 + variant) * 1.2;
    parts.push(flatDisc(0.07, 0.04, [x, y, 0.86], k % 2 ? look.floorFlower : look.cuffDeep, 6));
  }
  if (variant === 1) {
    for (const [x, y] of [[-0.7, -0.6], [0.65, -0.95]] as const) {
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + 0.3;
        parts.push(flatDisc(0.1, 0.07, [x + Math.cos(a) * 0.1, y + Math.sin(a) * 0.1, 0.87 + k * 0.002], look.floorFlower, 7));
      }
      parts.push(flatDisc(0.045, 0.045, [x, y, 0.89], look.floorFlowerCore, 6));
    }
  }
  return merge(parts);
}

/** Soft, flat-topped mesas, layered. */
export function mesaGeometry(top: string, haze: string, width: number, height: number, variant = 0): BufferGeometry {
  const s = new Sheet();
  const n = 20;
  const X = (t: number) => (t - 0.5) * width;
  const c = variant ? 0.62 : 0.38;
  const y = (t: number) => height * (0.3 + 0.62 / (1 + Math.exp(-((0.16 - Math.abs(t - c)) / 0.03)))) * Math.min(1, Math.sin(Math.PI * t) * 2.4);
  for (let i = 0; i < n; i++) {
    const a = i / n;
    const b = (i + 1) / n;
    s.quad([X(a), -9, 0], [X(b), -9, 0], [X(b), y(b), 0], [X(a), y(a), 0], top);
  }
  return verticalGradient(s.geometry(), top, haze, -1, height * 0.95);
}

/** A distant flame tree: a short trunk under a broad, flat umbrella. */
export function farUmbrellaTreeGeometry(top: string, haze: string, variant = 0): BufferGeometry {
  const s = new Sheet();
  s.front([-0.3, -4.4, 0], [0.3, -4.4, 0], [0.16, 2.4, 0], top);
  s.front([-0.3, -4.4, 0], [0.16, 2.4, 0], [-0.16, 2.4, 0], top);
  s.front([0.05, 1.6, 0], [0.12, 1.75, 0], [1.2, 2.6, 0], top);
  s.front([-0.05, 1.4, 0], [-1.1, 2.5, 0], [-0.12, 1.55, 0], top);
  return verticalGradient(
    merge([s.geometry(), flatDisc(variant ? 2.6 : 2.3, 0.62, [0, 2.9, 0.02], top, 18), flatDisc(1.5, 0.45, [variant ? 1.0 : -0.9, 3.3, 0.03], top, 14)]),
    top,
    haze,
    -3,
    4.5,
  );
}

/** Round, soft dawn clouds. */
export function roundCloudGeometry(sky: SkyMoodLook, variant = 0): BufferGeometry {
  return merge([
    flatDisc(0.8, 0.62, [0, 0.3, 0], sky.cloudLit, 18),
    flatDisc(0.6, 0.48, [variant ? -0.75 : 0.75, 0.12, 0.02], sky.cloudLit, 16),
    flatDisc(0.5, 0.4, [variant ? 0.7 : -0.7, 0.1, 0.03], sky.cloudLit, 14),
    flatDisc(1.3, 0.2, [0, -0.12, 0.05], sky.cloudShade, 18),
  ]);
}

/* ------------------------------------------------------------------------------------------------
 * Decoration: one small shape per world, drawn far behind the playfield (FlightWorld places it).
 * ---------------------------------------------------------------------------------------------- */

/** A small four-point glint: sun or moon on the far water (Moonlit Palms). */
export function glintGeometry(core: string, glow: string): BufferGeometry {
  const s = new Sheet();
  for (let k = 0; k < 8; k++) {
    const a0 = (k / 8) * Math.PI * 2;
    const a1 = ((k + 1) / 8) * Math.PI * 2;
    const r0 = k % 2 === 0 ? 0.32 : 0.08;
    const r1 = k % 2 === 0 ? 0.08 : 0.32;
    s.tri([0, 0, 0], [Math.cos(a0) * r0, Math.sin(a0) * r0, 0], [Math.cos(a1) * r1, Math.sin(a1) * r1, 0], k % 2 ? core : glow);
  }
  return s.geometry();
}

/** A glowing firefly, far off in the grove. */
export function fireflyDecorGeometry(core: string, glow: string): BufferGeometry {
  return merge([flatDisc(0.07, 0.07, [0, 0, 0.01], core, 8), flatDisc(0.16, 0.16, [0, 0, 0], glow, 10)]);
}

/** A tuft of grass seed fluff, blown by the trade wind. */
export function seedDecorGeometry(fluff: string, stem: string): BufferGeometry {
  const s = new Sheet();
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    s.twoSided([0, 0, 0], [Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0], [Math.cos(a + 0.3) * 0.13, Math.sin(a + 0.3) * 0.13, 0], fluff);
  }
  s.twoSided([0, 0, 0], [0.02, -0.18, 0], [-0.02, -0.18, 0], stem);
  return s.geometry();
}

/** A falling water drop from the falls. */
export function dropDecorGeometry(water: string): BufferGeometry {
  return merge([flatDisc(0.04, 0.09, [0, 0, 0], water, 8)]);
}

/** A drifting flame-tree petal. */
export function petalDecorGeometry(petal: string, edge: string): BufferGeometry {
  const s = new Sheet();
  s.twoSided([0, -0.1, 0], [0.09, 0.04, 0], [0, 0.1, 0], petal);
  s.twoSided([0, -0.1, 0], [0, 0.1, 0], [-0.09, 0.04, 0], edge);
  return s.geometry();
}
