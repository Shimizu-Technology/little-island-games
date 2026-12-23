/**
 * Shapes for the raised forest (spec amendment 2, "The look"; issue #462). Every builder returns fresh
 * geometry that its owner frees. Nothing here uses a canvas or a texture, so the same shapes draw on the
 * web and on a phone: soft glows, haze and light shafts are see-through vertex colours (RGBA). Every flat
 * shape faces the camera (+z) with its front: the materials draw fronts only, and the tests check it as drawn.
 *
 * Units follow the trunks (pieces.ts): a trunk half is one unit wide with its opening edge at y = 0 and its
 * body below. A fringe is built the same way and placed and turned with its trunk half.
 */
import { BufferGeometry, Color, Float32BufferAttribute } from 'three';
import type { FlightWorldLook, RaisedForestLook, RaisedSkyLook } from './look';
import { noise, Sheet, softLeaf, TRUNK_LENGTH, TRUNK_OUTER_RADIUS, type P3 } from './pieces';

/**
 * The fringe's reach past its trunk, for a trunk one unit wide. With the widest trunk (0.09 H) this is
 * 0.016 H, which leaves room inside the spec's 0.02 H for the perspective of leaves nearer the camera.
 */
export const FRINGE_REACH = 0.18;
/** Farthest any fringe part reaches from the trunk's axis (unit-wide trunk): sideways, forwards or back. */
export const FRINGE_RADIUS = TRUNK_OUTER_RADIUS + FRINGE_REACH;
/** How far the short leaf tips curl over the edge into the opening (world units, never scaled). */
export const FRINGE_TIP_RISE = 0.06;
/** How far down its trunk (away from the opening) a fringe reaches, in world units: the band a rider must come near to flick it. */
export const FRINGE_DEPTH = 0.6;

type V3 = [number, number, number];
const sub = (a: P3, b: P3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * A pointed leaf between `base` and `tip`, `width` across, facing `facing` (roughly). Its midrib splits a lit
 * and a shaded half, its middle bows `bow` toward its front so it is never a flat blade, and its normals dome
 * so it shades like a cushion. `n` rim points: 4 to 6 keeps it cheap.
 */
function leaf(s: Sheet, base: P3, tip: P3, width: number, facing: P3, light: string, shade: string, n = 6, bow = 0.02): void {
  const axis = norm(sub(tip, base));
  const side = norm(cross(axis, [facing[0], facing[1], facing[2]]));
  const normal = norm(cross(side, axis));
  const len = Math.hypot(tip[0] - base[0], tip[1] - base[1], tip[2] - base[2]);
  const mid: P3 = [(base[0] + tip[0]) / 2 + normal[0] * bow, (base[1] + tip[1]) / 2 + normal[1] * bow, (base[2] + tip[2]) / 2 + normal[2] * bow];
  const rim: P3[] = [];
  const rimN: P3[] = [];
  for (let k = 0; k < n; k++) {
    const t = (k / n) * Math.PI * 2;
    const along = Math.cos(t) * (len / 2);
    // Broadest just behind the middle, pointed toward the tip.
    const across = Math.sin(t) * (width / 2) * (Math.cos(t) > 0 ? 0.7 : 1);
    rim.push([
      mid[0] + axis[0] * along + side[0] * across - normal[0] * bow,
      mid[1] + axis[1] * along + side[1] * across - normal[1] * bow,
      mid[2] + axis[2] * along + side[2] * across - normal[2] * bow,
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

/** How far round the trunk from its front (radians, either way) a fringe's leaves go: the back is never seen. */
export const FRINGE_SPAN = 2.0;

/**
 * A leafy fringe round one opening edge of a trunk one unit wide: a collar of broad leaves splayed out and
 * swept round the front of the trunk (`FRINGE_SPAN` either way; the forest turns a fringe only a little, so
 * its back is never seen) just under the edge, a darker ring under it, a few short tips softening the pale
 * cut-wood lip and one small flower. `upper` makes the collar flatter, for the edge above an opening: turned
 * over, it lies like a wreath instead of standing up in blades. Every part stays within `FRINGE_RADIUS` of the
 * trunk's axis, whichever way it turns, at most `FRINGE_TIP_RISE` above the edge and at most `FRINGE_DEPTH`
 * below it, so a fringe never reaches more than 0.02 H past its trunk (tests/flight-raised-forest.test.ts).
 */
export function fringeGeometry(R: RaisedForestLook, seed: number, upper = false): BufferGeometry {
  const s = new Sheet();
  const [light, mid, deep] = R.fringe;
  const ring = (count: number, top: number, drop: number, sweep: number, width: number, turn: number, n: number, tones: readonly [string, string]) => {
    for (let i = 0; i < count; i++) {
      const a = -FRINGE_SPAN + ((i + 0.5 + turn) / count) * 2 * FRINGE_SPAN + (noise(seed + i * 3.3) - 0.5) * 0.25;
      const y0 = top - noise(seed + i * 1.9) * 0.04;
      const len = drop * (0.8 + noise(seed + i * 2.7) * 0.25);
      // Each leaf splays out from the bark and sweeps round it, alternately, so the collar reads as
      // overlapping leaves rather than a row of blades.
      const lean = (i % 2 ? 1 : -1) * sweep * (0.7 + noise(seed + i) * 0.6);
      leaf(s, around(a, 0.42, y0), around(a + lean, 0.66, y0 - len), width, around(a, 1, 0.5), i % 2 ? tones[0] : tones[1], deep, n, 0.04);
    }
  };
  ring(6, -0.01, upper ? 0.2 : 0.3, 0.5, 0.38, 0, 5, [light, mid]);
  ring(5, upper ? -0.16 : -0.22, upper ? 0.24 : 0.32, 0.4, 0.34, 0.5, 4, [mid, deep]);
  // Short tips curling over the cut-wood lip, on the trunk's top.
  for (let i = 0; i < 3; i++) {
    const a = (i - 1) * 1.2 + 0.2;
    leaf(s, around(a, 0.28, 0), around(a + 0.3, 0.46, FRINGE_TIP_RISE), 0.16, [0, 1, 0], light, mid, 4, 0.0);
  }
  // One small flower on the front of the collar.
  const fa = upper ? 0.5 : -0.45;
  const c = around(fa, 0.6, -0.1);
  const n: P3 = [Math.sin(fa), 0, Math.cos(fa)];
  const side: P3 = [Math.cos(fa), 0, -Math.sin(fa)];
  const at = (t: number, r: number, lift = 0): P3 => [c[0] + side[0] * Math.cos(t) * r + n[0] * lift, c[1] + Math.sin(t) * r, c[2] + side[2] * Math.cos(t) * r + n[2] * lift];
  for (let k = 0; k < 5; k++) {
    const t = (k / 5) * Math.PI * 2;
    s.tri(c, at(t - 0.45, 0.08), at(t + 0.45, 0.08), R.fringeFlower, [n, n, n]);
  }
  for (let k = 0; k < 3; k++) s.tri(at(0, 0, 0.01), at((k / 3) * Math.PI * 2, 0.026, 0.01), at(((k + 1) / 3) * Math.PI * 2, 0.026, 0.01), R.fringeFlowerCore, [n, n, n]);
  return clampRadius(s.geometry(), FRINGE_RADIUS);
}

/**
 * How far a skirt reaches sideways past its trunk's side, in world units, at rest: 0.037 H, which leaves room
 * inside the 0.04 H limit for the perspective of leaves a little nearer the camera than the trunk's axis.
 */
export const SKIRT_REACH = 0.37;
/** How far a skirt's leaves hang down the trunk from the opening's edge, in world units. */
export const SKIRT_DEPTH = 0.6;
/** The highest any skirt leaf rises above the opening's edge, in world units (at rest). */
export const SKIRT_RISE = 0.04;

/**
 * One side of the leafy skirt at an opening's rim (A2, round 2): a spray of broad leaves splayed sideways from
 * the trunk's side and drooping away from the opening, like the prototype's. Built in world units (it is never
 * scaled with its trunk) with its root at the origin: the trunk's counted side at the opening's edge. `dir` is
 * the side it spreads to (+1 right, -1 left); the trunk's body is below (-y). Every point stays within
 * `SKIRT_REACH` sideways past the side and at most `SKIRT_RISE` above the edge, and its leaves stay close to
 * the trunk's depth (z within 0.15 of it), so as drawn it reaches at most 0.04 H sideways and 0.02 H into the
 * opening (tests/flight-raised-forest.test.ts).
 */
export function skirtGeometry(R: RaisedForestLook, seed: number, dir: 1 | -1): BufferGeometry {
  const s = new Sheet();
  const [light, mid, deep] = R.fringe;
  // [droop below level (radians), length, depth, width]: broad leaves from the nearly level top one to the
  // hanging lowest, alternately in front of and behind the trunk's axis, and a short one in front.
  const leaves: readonly (readonly [number, number, number, number])[] = [
    [0.05, 0.4, 0.06, 0.25],
    [0.2, 0.4, -0.08, 0.25],
    [0.38, 0.42, 0.03, 0.24],
    [0.58, 0.42, -0.12, 0.23],
    [0.8, 0.44, 0.08, 0.22],
    [1.02, 0.44, -0.04, 0.2],
    [1.25, 0.46, 0.05, 0.18],
    [0.3, 0.28, 0.12, 0.2],
  ];
  leaves.forEach(([droop, len, z, width], i) => {
    const d = droop + (noise(seed + i * 2.1) - 0.5) * 0.1;
    const l = (len + 0.04) * (0.9 + noise(seed + i * 3.7) * 0.15);
    const base: P3 = [dir * -0.08, -0.05 - i * 0.015, z];
    const tip: P3 = [base[0] + dir * Math.cos(d) * l, base[1] - Math.sin(d) * l, z + (noise(seed + i) - 0.5) * 0.06];
    leaf(s, base, tip, width, [0, 0.35, 1], i % 2 ? mid : light, deep, 5, 0.03);
  });
  // A small flower at the spray's root, in front.
  const c: P3 = [dir * 0.06, -0.1, 0.13];
  const n: P3 = [0, 0, 1];
  const at = (t: number, r: number, dz = 0): P3 => [c[0] + Math.cos(t) * r, c[1] + Math.sin(t) * r, c[2] + dz];
  for (let k = 0; k < 5; k++) {
    const t = (k / 5) * Math.PI * 2;
    s.tri(c, at(t - 0.45, 0.075), at(t + 0.45, 0.075), R.fringeFlower, [n, n, n]);
  }
  for (let k = 0; k < 3; k++) {
    const t = (k / 3) * Math.PI * 2;
    s.tri(at(0, 0, 0.01), at(t, 0.025, 0.01), at(t + (Math.PI * 2) / 3, 0.025, 0.01), R.fringeFlowerCore, [n, n, n]);
  }
  const g = s.geometry();
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const out = pos.getX(i) * dir;
    pos.setXYZ(i, dir * Math.min(out, SKIRT_REACH), Math.max(-SKIRT_DEPTH, Math.min(pos.getY(i), SKIRT_RISE)), Math.max(-0.15, Math.min(0.15, pos.getZ(i))));
  }
  pos.needsUpdate = true;
  g.computeBoundingSphere();
  return g;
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
 * The fuller trunk's own extra (A2): a climbing vine of overlapping leaves winding down the bark (the leaves
 * hide the stem, so none is drawn) and one more moss cushion, all inside the trunk's counted width, so
 * its drawn edge stays within 1% of H of the counted edge, as today's does.
 */
export function trunkVineGeometry(look: FlightWorldLook, variant: number): BufferGeometry {
  const R = look.raised;
  if (!R) return new BufferGeometry();
  const pts: P3[] = [];
  const start = variant ? 1.9 : 0.4;
  const turns = variant ? 1.1 : -1.3;
  const steps = 8;
  const span = TRUNK_LENGTH - 1.2;
  for (let k = 0; k <= steps; k++) {
    const u = k / steps;
    pts.push(around(start + turns * Math.PI * 2 * u, 0.452, -0.55 - u * span));
  }
  const s = new Sheet();
  for (let k = 1; k < steps; k++) {
    const p = pts[k];
    const a = Math.atan2(p[0], p[2]);
    const side = k % 2 ? 1 : -1;
    leaf(s, around(a, 0.488, p[1] + 0.15), around(a + side * 0.45, 0.492, p[1] - 0.55), 0.34, around(a, 1, 0), R.trunkVine[k % 2], R.trunkVine[1], 4);
  }
  // One more moss cushion, flat on the bark.
  for (const [a, depth] of variant ? [[2.2, 3.4]] : [[-2.1, 4.6]]) {
    const c = around(a, 0.478, -depth);
    const n = around(a, 1, 0);
    for (let k = 0; k < 5; k++) {
      const t0 = (k / 5) * Math.PI * 2,
        t1 = ((k + 1) / 5) * Math.PI * 2;
      s.tri(c, around(a + Math.cos(t0) * 0.3, 0.466, -depth + Math.sin(t0) * 0.16), around(a + Math.cos(t1) * 0.3, 0.466, -depth + Math.sin(t1) * 0.16), R.trunkMoss, [n, n, n]);
    }
  }
  // Just proud of the bark's strands so the leaves show, and still inside the counted width (radius 0.5).
  return clampRadius(s.geometry(), 0.497);
}

/**
 * One canopy clump: overlapping soft leaves, darker inside and lighter at the lit tips, trailing two short
 * vines. Its lowest point is at y = 0 and the clump grows up from there, so it is placed by its foot.
 */
export function canopyClumpGeometry(R: RaisedForestLook, seed: number): BufferGeometry {
  const s = new Sheet();
  const [deep, mid, light] = R.canopy;
  for (let i = 0; i < 10; i++) {
    const a = noise(seed + i * 3.1),
      b = noise(seed + i * 5.7);
    const x = (a - 0.5) * 3.0,
      y = 0.9 - b * 0.55 + Math.abs(a - 0.5) * 0.4;
    const tone = i < 3 ? deep : i < 7 ? mid : light;
    softLeaf(s, x, y, i * 0.012, 0.66 + b * 0.28, 0.43 + a * 0.17, Math.PI * (0.8 + 0.4 * noise(seed + i)), tone, deep, 6);
  }
  // Two short vines, their leaves overlapping all the way down.
  for (let v = 0; v < 2; v++) {
    const vx = (noise(seed + 40 + v) - 0.5) * 2.2,
      len = 0.3 + noise(seed + 50 + v) * 0.25;
    for (let k = 0; k < 3; k++) {
      const y = 0.35 - (k / 3) * len;
      softLeaf(s, vx + Math.sin(k * 1.7 + v) * 0.04, y, 0.3, 0.11, 0.07, Math.PI * (k % 2 ? 0.75 : 1.25), k % 2 ? R.vine : light, deep, 4);
    }
  }
  return footAtZero(s.geometry());
}

/** A fern fan for the foreground, fronds pointing up and out. Its top is at y = 0: it is placed by its top. */
export function fernGeometry(R: RaisedForestLook, seed: number): BufferGeometry {
  const s = new Sheet();
  const [light, deep] = R.fern;
  for (let f = 0; f < 5; f++) {
    const ang = (f / 4 - 0.5) * 1.9 + (noise(seed + f) - 0.5) * 0.2;
    const len = 1.0 + noise(seed + 10 + f) * 0.5;
    for (let k = 1; k <= 4; k++) {
      const u = k / 4;
      const x = Math.sin(ang) * len * u,
        y = Math.cos(ang) * len * u - u * u * 0.35;
      softLeaf(s, x, y, f * 0.01, 0.28 * (1.2 - u * 0.6), 0.14, ang + (k % 2 ? 0.9 : -0.9), k % 2 ? light : deep, deep, 4);
    }
  }
  return topAtZero(s.geometry());
}

/**
 * A low bush for the undergrowth: a dome of broad leaves, deep at its foot and lit at its crown. Its top is at
 * y = 0: it is placed by its top.
 */
export function bushGeometry(R: RaisedForestLook, seed: number): BufferGeometry {
  const s = new Sheet();
  const [deep, mid, light] = R.bush;
  for (let i = 0; i < 9; i++) {
    const a = noise(seed + i * 2.3),
      b = noise(seed + i * 4.1);
    const t = i / 8;
    const x = (a - 0.5) * 2.4 * (1 - t * 0.5),
      y = t * 0.8 + b * 0.12;
    softLeaf(s, x, y, i * 0.015, 0.46 + b * 0.18, 0.32 + a * 0.1, (a - 0.5) * 1.4, i < 3 ? deep : i < 6 ? mid : light, deep, 6);
  }
  return topAtZero(s.geometry());
}

function topAtZero(g: BufferGeometry): BufferGeometry {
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

/**
 * A soft round glow, one unit in radius: strongest in the middle, gone at the rim. White, so its material
 * tints it; drawn blended over the scene rather than added, so it stays golden and never clips to white.
 */
export function glowDiscGeometry(segments = 8): BufferGeometry {
  const pos: number[] = [];
  const al: number[] = [];
  const ring = (r: number, k: number) => [Math.cos((k / segments) * Math.PI * 2) * r, Math.sin((k / segments) * Math.PI * 2) * r, 0];
  for (let k = 0; k < segments; k++) {
    // Centre to the middle ring, then the middle ring out to the rim.
    pos.push(0, 0, 0, ...ring(0.4, k), ...ring(0.4, k + 1));
    al.push(0.9, 0.5, 0.5);
    pos.push(...ring(0.4, k), ...ring(1, k), ...ring(1, k + 1), ...ring(0.4, k), ...ring(1, k + 1), ...ring(0.4, k + 1));
    al.push(0.5, 0, 0, 0.5, 0, 0.5);
  }
  return rgba(pos, al);
}

/** A soft ring one unit across at its brightest, for puffs and dust: clear inside and outside. */
export function puffRingGeometry(segments = 10): BufferGeometry {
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

/**
 * A light shaft one unit wide and tall, centred: bright down its middle, soft at its sides, fading at its foot.
 * Each quad is wound counter-clockwise from its foot, so its front faces the camera (+z).
 */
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
      pos.push(x0, y1, 0, x1, y1, 0, x1, y0, 0, x0, y1, 0, x1, y0, 0, x0, y0, 0);
      al.push(e0 * f1, e1 * f1, e1 * f0, e0 * f1, e1 * f0, e0 * f0);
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
