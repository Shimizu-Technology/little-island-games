/**
 * The 3D beach's models, in H (order p1.09). Every one is our own low-poly drawing, built from the shared kit's painted
 * primitives (kit3d/paint.ts), with flat vertex colours so each kind of piece draws in one call.
 *
 * Each fruit is exactly FRUIT_SIZE tall (and FRUIT_SIZE across, but the upright lime narrower), centred on its middle, so where a fruit is drawn is where
 * the engine has it. It is shallower front to back (FRUIT_DEPTH), so it sits inside the tray's depth and well in front
 * of the Islander. Each kind has its own shape as well as its own colour, so the kinds can be told apart without colour.
 */
import { BufferGeometry, CircleGeometry, Color, CylinderGeometry, Float32BufferAttribute, PlaneGeometry, SphereGeometry } from 'three';
import { ball, box, capsule, cone, cyl, merge, paint } from '../../../kit3d/paint';
import type { FruitKind } from '../order/levels';
import { STARFRUIT_LOOK } from '../play/cardLook';
import { FRUIT_SIZE, STEP_HEIGHT } from '../order/tuning';
import { WEATHER_LOOKS, type WeatherShape } from './sky';
import { TRAY_DESIGNS, type TrayDesign } from './trayLook';
import { SAND_FAR, SAND_NEAR, SAND_WIDE, SEA_FROM } from './view';

/**
 * Each kind's colour. Hex only (patches/three+0.187.0.patch). The three greens are told apart by colour and shape
 * (order p1.18): the starfruit, the dull olive breadfruit with its bumps and the bright, fresh lime are each at least 15
 * apart (CIEDE2000) in day light, and the lime stays light (tests/order-alive.test.ts). The starfruit is a clear golden
 * yellow on its lit and its shaded facets under every sky (order p1.23, tests/order-sky.test.ts); it sits between the
 * banana's yellow and the mango's orange, nearer in colour than the other kinds are, and its star tells it apart.
 */
export const FRUIT_COLOURS: Record<FruitKind, string> = {
  mango: '#F29B30', banana: '#FBEE4E', papaya: '#E8643C', starfruit: '#FFBE0B', breadfruit: '#7F8C38', lime: '#6FCF45',
};
const LEAF = '#2F7A3A', STEM = '#6B4A2B';

/** A fruit's depth, front to back, in H: shallower than it is wide, so it stays inside the tray and far from the Islander. */
export const FRUIT_DEPTH = 0.06;
/** The ink outline's thickness on fruit and tray, in H. */
export const INK = 0.004;

/** Scales a geometry so its box is exactly w × h × d, centred on the origin, and lights its faces again. */
function fit(g: BufferGeometry, w: number, h: number, d: number): BufferGeometry {
  g.computeBoundingBox();
  const b = g.boundingBox!;
  g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -(b.min.z + b.max.z) / 2);
  g.scale(w / (b.max.x - b.min.x), h / (b.max.y - b.min.y), d / (b.max.z - b.min.z));
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/**
 * How far the starfruit's front leans toward the sun, in radians (order p1.23), before it is fitted to FRUIT_DEPTH.
 * Its facets then all catch some sun, so its shaded side stays golden rather than brown under every sky
 * (tests/order-sky.test.ts). The sun is the beach's (kit3d/scene.ts `addLights`): up and to the left, seen end on.
 */
export const STAR_LEAN = (25 * Math.PI) / 180;
const SUN_SIDE = [-7 / Math.hypot(7, 9), 9 / Math.hypot(7, 9)] as const;
/** Every point of `pos` moved straight back or forward so the piece's front leans `lean` toward the sun: its outline end on stays as it was. */
function leanToSun(pos: number[] | Float32Array, lean: number) {
  const t = Math.tan(lean);
  for (let i = 0; i < pos.length; i += 3) pos[i + 2] -= t * (SUN_SIDE[0] * pos[i] + SUN_SIDE[1] * pos[i + 1]);
}

/**
 * The starfruit (order p1.27a). A child took the old crisp star for the app's reward star, so the starfruit now reads
 * as a fruit, in one of two looks (play/cardLook.ts `STARFRUIT_LOOK`, the card following the same one): a cut slice,
 * pale inside with seeds, or a whole fruit with soft ridges, a stem and a leaf. Both are golden, and both fill the same
 * FRUIT_SIZE square as before, so nothing about catching changes.
 *
 * The slice's rim (`sliceReach`): five broad, fleshy lobes, each rounded at its end, with soft notches between them that
 * reach in only to 1 − SLICE_LOBE_DEPTH of a lobe's reach. A reward star's points are narrow and its notches deep (about
 * 0.43 of its reach in, tests/order-fruit-read.test.ts); the slice's lobes are as broad as they are long.
 */
export const SLICE_LOBE_DEPTH = 0.3;
/** How sharp the slice's notches are against its lobes: under 1 the notch is narrower than the lobe's round end. */
const SLICE_NOTCH = 0.7;
/** The slice's rim reach at angle `a` (radians, 0 along +x), its first lobe straight up: 1 at a lobe's end. */
export const sliceReach = (a: number) => 1 - SLICE_LOBE_DEPTH * Math.pow(Math.sin((5 * (a - Math.PI / 2)) / 2) ** 2, SLICE_NOTCH);
/** The slice's face, a paler gold than its rind; the seeds; and how far in the face runs, as a share of the rim's reach. */
export const SLICE_FACE = '#FFF0A0', SLICE_SEED = '#6E4524', SLICE_FACE_REACH = 0.8;
/** Points round the slice's rim: seven a lobe. */
const SLICE_RIM = 35;

/** A list of triangles (corner triples) and a colour for each, as a painted, non-indexed geometry. */
function painted(tris: readonly (readonly [readonly number[], readonly number[], readonly number[], string])[]): BufferGeometry {
  const pos: number[] = [], col: number[] = [], tint = new Color();
  for (const [a, b, c, colour] of tris) {
    pos.push(...a, ...b, ...c);
    tint.set(colour);
    for (let k = 0; k < 3; k++) col.push(tint.r, tint.g, tint.b);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * A cut starfruit slice, face on: a thick golden slab whose rim is `sliceReach`, its front a low dome with a paler face
 * inside a golden band of rind, and five dark seeds, one toward each lobe. Each triangle is wound to face out of the
 * slab, and the whole slice leans toward the sun (STAR_LEAN) as the old star did, so every facet stays golden.
 */
export function starfruitSlice(color: string): BufferGeometry {
  const rim = Array.from({ length: SLICE_RIM }, (_, i) => {
    const a = Math.PI / 2 + (i * 2 * Math.PI) / SLICE_RIM, r = sliceReach(a);
    return [Math.cos(a) * r, Math.sin(a) * r] as const;
  });
  const half = 0.3, dome = half + 0.04, face = half + 0.02, k = SLICE_FACE_REACH, tris: [number[], number[], number[], string][] = [];
  // Wound so the normal points away from `out`'s side of the slab.
  const tri = (a: number[], b: number[], c: number[], out: readonly number[], colour: string) => {
    const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
    tris.push(n[0] * out[0] + n[1] * out[1] + n[2] * out[2] >= 0 ? [a, b, c, colour] : [a, c, b, colour]);
  };
  for (let i = 0; i < SLICE_RIM; i++) {
    const [x0, y0] = rim[i], [x1, y1] = rim[(i + 1) % SLICE_RIM], out = [(x0 + x1) / 2, (y0 + y1) / 2, 0];
    const f0 = [x0, y0, half], f1 = [x1, y1, half], i0 = [x0 * k, y0 * k, face], i1 = [x1 * k, y1 * k, face];
    // The pale face, a low dome, and the golden rind round it.
    tri([0, 0, dome], i0, i1, [0, 0, 1], SLICE_FACE);
    tri(i0, f0, f1, [0, 0, 1], color);
    tri(i0, f1, i1, [0, 0, 1], color);
    // The flat back and the rind's sides.
    tri([0, 0, -half], [x1, y1, -half], [x0, y0, -half], [0, 0, -1], color);
    tri(f0, [x0, y0, -half], [x1, y1, -half], out, color);
    tri(f0, [x1, y1, -half], f1, out, color);
  }
  const slab = painted(tris);
  // The seeds: small flat drops pointing out toward their lobes, each a closed piece of its own, sunk into the face so
  // only their tops show: their own outline lies under the face, never round them as a ring of ink.
  const seeds = Array.from({ length: 5 }, (_, i) => {
    const a = Math.PI / 2 + (i * 2 * Math.PI) / 5, at = 0.42, surface = face + (dome - face) * (1 - at / (k * sliceReach(a)));
    return paint(new SphereGeometry(1, 4, 2).scale(0.085, 0.19, 0.06).rotateZ(a - Math.PI / 2).translate(Math.cos(a) * at, Math.sin(a) * at, surface - 0.025), SLICE_SEED);
  });
  const g = merge([slab, ...seeds]);
  leanToSun(g.getAttribute('position').array as Float32Array, STAR_LEAN);
  return g;
}

/**
 * The whole starfruit, seen from its side and lying corner to corner: a long body tapering softly to each end, with five
 * soft ridges along it (its cross-section the slice's rim, `sliceReach`), a short stem and a leaf at its upper end.
 */
export const WHOLE_RIDGES = 10, WHOLE_RINGS = 9;
export function starfruitWhole(color: string): BufferGeometry {
  const pos: number[] = [], idx: number[] = [], length = 1.25, wide = 0.62;
  // The body's half-width along its length, t from −1 to 1: full in the middle, softly pointed at the ends.
  const girth = (t: number) => Math.pow(Math.max(0, 1 - t * t), 0.55);
  for (let j = 0; j < WHOLE_RINGS; j++) {
    const t = -1 + (2 * (j + 1)) / (WHOLE_RINGS + 1), g = girth(t) * wide;
    for (let k = 0; k < WHOLE_RIDGES; k++) {
      // Turned a tenth so a ridge, not a groove, runs along each side of its outline.
      const a = ((k + 0.5) * 2 * Math.PI) / WHOLE_RIDGES, r = sliceReach(a) * g;
      pos.push(Math.cos(a) * r, t * length, Math.sin(a) * r);
    }
  }
  for (let j = 0; j + 1 < WHOLE_RINGS; j++) for (let k = 0; k < WHOLE_RIDGES; k++) {
    const a = j * WHOLE_RIDGES + k, b = j * WHOLE_RIDGES + ((k + 1) % WHOLE_RIDGES), c = a + WHOLE_RIDGES, d = b + WHOLE_RIDGES;
    idx.push(a, c, b, b, c, d);
  }
  for (const [end, ring, y] of [[0, 0, -length], [1, (WHOLE_RINGS - 1) * WHOLE_RIDGES, length]] as const) {
    const tip = pos.length / 3;
    pos.push(0, y, 0);
    for (let k = 0; k < WHOLE_RIDGES; k++) {
      const a = ring + k, b = ring + ((k + 1) % WHOLE_RIDGES);
      if (end === 0) idx.push(tip, a, b); else idx.push(tip, b, a);
    }
  }
  const body = new BufferGeometry();
  body.setAttribute('position', new Float32BufferAttribute(pos, 3));
  body.setIndex(idx);
  body.computeVertexNormals();
  const stem = cyl(0.05, 0.07, 0.26, [0, length + 0.1, 0], STEM, 5);
  const leaf = capsule(0.11, 0.36, [0.2, length + 0.1, 0], LEAF, [0, 0, -1.1], 5);
  // Lying corner to corner, its stem to the upper right.
  const g = merge([paint(body, color), stem, leaf]).rotateZ(-Math.PI / 4);
  leanToSun(g.getAttribute('position').array as Float32Array, STAR_LEAN);
  return g;
}

/**
 * The mango's body (order p1.17): one smooth closed shape whose outline is the order card's mango (play/cardLook.ts), in
 * its 40-unit box with y turned up. The card draws a big oval and a smaller one at its foot, both leaning 22° to the
 * right; here the two are joined softly into one kidney, its left side running straight down and its right side curved
 * in above the rounded foot. A ball's every point is pushed out along its direction from the middle to that outline, so
 * the body stays one closed piece with no seam for the ink to show.
 */
const MANGO_LOBES: readonly { x: number; y: number; a: number; b: number }[] = [{ x: 2, y: 1.5, a: 12.5, b: 13 }, { x: -3, y: -8.5, a: 7.5, b: 9.5 }];
const MANGO_LEAN = (-22 * Math.PI) / 180, MANGO_MIDDLE: readonly [number, number] = [-0.5, -3.5];
function mangoOutline(x: number, y: number): number {
  const c = Math.cos(MANGO_LEAN), sn = Math.sin(MANGO_LEAN), k = 0.12;
  const f = MANGO_LOBES.map(l => { const dx = x - l.x, dy = y - l.y, u = c * dx + sn * dy, v = -sn * dx + c * dy; return Math.hypot(u / l.a, v / l.b) - 1; });
  return -k * Math.log(f.reduce((sum, d) => sum + Math.exp(-d / k), 0));
}
function kidney(color: string): BufferGeometry {
  const g = ball(1, [0, 0, 0], color, 12);
  const p = g.getAttribute('position');
  const reach = (t: number) => {
    let lo = 0, hi = 40;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (mangoOutline(MANGO_MIDDLE[0] + Math.cos(t) * m, MANGO_MIDDLE[1] + Math.sin(t) * m) < 0) lo = m; else hi = m; }
    return lo;
  };
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, y), R = r > 1e-9 ? reach(Math.atan2(y, x)) : 0;
    p.setXYZ(i, MANGO_MIDDLE[0] + (r > 1e-9 ? (x / r) * R * r : 0), MANGO_MIDDLE[1] + (r > 1e-9 ? (y / r) * R * r : 0), z * 9);
  }
  return g;
}

/** The breadfruit's knobs round its edge, as many as its card picture's (play/cardLook.ts), and how far each stands out. */
export const BREADFRUIT_KNOBS = 9, BREADFRUIT_KNOB = 0.07;
/**
 * The breadfruit (order p1.27a): a round, plump body with BREADFRUIT_KNOBS soft knobs all round its edge, as its card's
 * bumpy round, never angular. A ball turned to face the camera, so its outline is its many-pointed middle ring; each
 * point is pushed out along its own direction across the face, so its outline stays round its middle with no undercut.
 * The face carries a few low bumps of its own, so the light picks out a knobbly skin.
 */
function knobbly(color: string): BufferGeometry {
  const g = new SphereGeometry(1, BREADFRUIT_KNOBS * 4, 4).rotateX(Math.PI / 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(y, x), across = Math.hypot(x, y);
    const k = 1 + BREADFRUIT_KNOB * Math.cos(BREADFRUIT_KNOBS * (a - Math.PI / 2)) * across ** 4;
    p.setXYZ(i, x * k, y * k, z);
  }
  return paint(g, color);
}

/**
 * The papaya (order p1.27a): its card's tall pear, standing taller than it is wide (PAPAYA_WIDE), a narrower top over a
 * fuller bottom, as one smooth body with no waist seam, and a short stem. A ball whose width at each height follows
 * `papayaGirth`.
 */
export const papayaGirth = (y: number) => {
  // y from −1 (the foot) to 1 (the top): the ball's full width below, drawing in smoothly to PAPAYA_TOP above.
  const u = Math.min(1, Math.max(0, ((y + 1) / 2 - 0.3) / 0.48)), smooth = u * u * (3 - 2 * u);
  return 1 - (1 - PAPAYA_TOP) * smooth;
};
/** The papaya's top, as a share of its bottom's width at the same reach from its middle. */
const PAPAYA_TOP = 0.6;
function pear(color: string): BufferGeometry {
  const g = new SphereGeometry(1, 12, 9);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), w = papayaGirth(y);
    p.setXYZ(i, x * w, y, z * w);
  }
  return paint(g, color);
}

/**
 * A closed tube along a run of points in the xy plane at depth `z` (order p1.17 review): `sides` round, `r` thick, with
 * a low rounded point at each end. One piece with no seams, so its outline is one unbroken shell, and light: a ring of
 * `sides` points at each point of the run.
 */
function tube(run: readonly (readonly [number, number])[], r: number, z: number, colour: string, sides = 6): BufferGeometry {
  const pos: number[] = [], idx: number[] = [], n = run.length;
  const along = (i: number) => {
    const [x0, y0] = run[Math.max(0, i - 1)], [x1, y1] = run[Math.min(n - 1, i + 1)], l = Math.hypot(x1 - x0, y1 - y0);
    return [(x1 - x0) / l, (y1 - y0) / l] as const;
  };
  for (let i = 0; i < n; i++) {
    const [tx, ty] = along(i), [x, y] = run[i];
    for (let k = 0; k < sides; k++) {
      const a = (k * 2 * Math.PI) / sides, side = Math.cos(a) * r, depth = Math.sin(a) * r;
      pos.push(x - ty * side, y + tx * side, z + depth);
    }
  }
  for (let i = 0; i + 1 < n; i++) for (let k = 0; k < sides; k++) {
    const a = i * sides + k, b = i * sides + ((k + 1) % sides), c = a + sides, d = b + sides;
    idx.push(a, b, c, b, d, c);
  }
  // Each end closes on a point a little past the run's end, so the tube's ends are softly rounded, not cut flat.
  for (const [end, ring, flip] of [[0, 0, true], [n - 1, (n - 1) * sides, false]] as const) {
    const [tx, ty] = along(end), out = flip ? -0.7 * r : 0.7 * r, tip = pos.length / 3;
    pos.push(run[end][0] + tx * out, run[end][1] + ty * out, z);
    for (let k = 0; k < sides; k++) {
      const a = ring + k, b = ring + ((k + 1) % sides);
      if (flip) idx.push(tip, b, a); else idx.push(tip, a, b);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return paint(g, colour);
}

/**
 * The banana bunch (order p1.17), traced from the order card's picture (play/cardLook.ts) in its 40-unit box, y turned
 * up: three fingers, each one curved tube along an arc round the card's (38, 5), from their tops at the upper left
 * down and round to their tips at the lower right. The stem runs up and to the left from inside the outer finger's top,
 * so it is part of the bunch; the bunch's crown joins the three fingers' tops. Every part is centred on one depth
 * (order p1.17 review), so no part's outline ever lies in front of another's face: where fingers cross there is no
 * dashed ink, only the bunch's outline round them all, as on the card.
 */
/**
 * How far the bunch's front leans toward the sun, in radians (order p1.27a), as the starfruit's does: its fingers'
 * lower sides then still catch some sun, so the bunch reads a clean banana yellow, never mustard.
 */
export const BANANA_LEAN = (20 * Math.PI) / 180;
/**
 * The bunch's undersides, a paler yellow (order p1.27a): the beach's ground light is a warm brown, so a finger's
 * downward facets in the bunch's own yellow read mustard; in this paler yellow they read as the same clean banana.
 */
export const BANANA_UNDERSIDE = '#FFF27A';
/** Every facet of a painted piece that faces down (its normal more than a fifth downward) repainted `colour`. */
function liftUnderside(g: BufferGeometry, colour: string): BufferGeometry {
  const p = g.getAttribute('position'), c = g.getAttribute('color'), tint = new Color(colour);
  for (let t = 0; t + 2 < p.count; t += 3) {
    const ax = p.getX(t), ay = p.getY(t), az = p.getZ(t);
    const ux = p.getX(t + 1) - ax, uy = p.getY(t + 1) - ay, uz = p.getZ(t + 1) - az, vx = p.getX(t + 2) - ax, vy = p.getY(t + 2) - ay, vz = p.getZ(t + 2) - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    if (l > 0 && ny / l < -0.2) for (let k = 0; k < 3; k++) c.setXYZ(t + k, tint.r, tint.g, tint.b);
  }
  return g;
}
export function bananaParts(c: string): BufferGeometry[] {
  const at = (u: number, v: number) => [u - 20, 20 - v] as const;
  const finger = (R: number, a0: number, a1: number, thick: number, z: number, steps = 4) => tube(Array.from({ length: steps + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / steps) * Math.PI) / 180;
    return at(38 + R * Math.cos(a), 5 + R * Math.sin(a));
  }), thick / 2, z, c);
  return [
    tube([at(6.5, 4.3), at(12, 10)], 2.2, 0, STEM, 5),
    tube([at(10.5, 11), at(23.5, 7.6)], 2.6, 0, c),
    finger(29, 165, 100, 8, 0), finger(21.5, 172, 108, 7.5, 0), finger(14, 170, 118, 7, 0, 3),
  ];
}

/**
 * The lime's width (order p1.17): it stands upright, FRUIT_SIZE tall as every fruit is, so its bottom and its top (the
 * catch line on a tower) are drawn where the engine has them, and narrower than the others, about 1.5 times as tall as
 * it is wide. Catches go by the fruit's middle, so its width changes nothing in the rules.
 */
export const LIME_WIDE = 0.07;
/**
 * The papaya's width (order p1.27a): FRUIT_SIZE tall as every fruit is, and narrower, so it stands taller than it is
 * wide, as its card's pear does. As with the lime, catches go by the fruit's middle, so its width changes nothing in the rules.
 */
export const PAPAYA_WIDE = 0.08;
/** How wide a kind's fruit is drawn, in H: FRUIT_SIZE, but the upright lime LIME_WIDE and the papaya PAPAYA_WIDE. */
export const fruitWidth = (kind: FruitKind) => (kind === 'lime' ? LIME_WIDE : kind === 'papaya' ? PAPAYA_WIDE : FRUIT_SIZE);
/** One fruit of a kind, FRUIT_SIZE tall and fruitWidth(kind) across, FRUIT_DEPTH deep, centred on its middle. */
export function fruitGeometry(kind: FruitKind): BufferGeometry {
  const c = FRUIT_COLOURS[kind];
  let parts: BufferGeometry[];
  switch (kind) {
    // A leaning kidney, as the card's (order p1.17): one smooth body curved in along its right side, with a rounded foot
    // down to the left, and its stem and leaf at the top. No point anywhere.
    case 'mango': parts = [kidney(c), cyl(1.1, 1.3, 4, [5.2, 14.2, 0], STEM, 5, [0, 0, -0.38]), capsule(2.4, 6.5, [9.5, 14.2, 0], LEAF, [0, 0, (28 * Math.PI) / 180 - Math.PI / 2], 5)]; break;
    // Three curved fingers held at a short stem: a bunch, traced from the order card's picture (bananaParts).
    case 'banana': parts = bananaParts(c).map((q, i) => { leanToSun(q.getAttribute('position').array as Float32Array, BANANA_LEAN); return i === 0 ? q : liftUnderside(q, BANANA_UNDERSIDE); }); break;
    // The card's tall pear: a narrower top over a fuller bottom, one smooth body, and a short stem.
    case 'papaya': parts = [pear(c), cyl(0.07, 0.09, 0.3, [0, 1.12, 0], STEM, 6)]; break;
    // A cut slice or the whole fruit, as STARFRUIT_LOOK says (the card shows the same one).
    case 'starfruit': parts = [STARFRUIT_LOOK === 'slice' ? starfruitSlice(c) : starfruitWhole(c)]; break;
    // A plump round, knobbly all round its edge, with a short stalk.
    case 'breadfruit': parts = [knobbly(c), cyl(0.08, 0.1, 0.28, [0, 1.1, 0], STEM, 6)]; break;
    // A smooth oval standing on its end, with a small rounded nub at its top and its foot (order p1.17): LIME_WIDE across.
    case 'lime': parts = [ball(1, [0, 0, 0], c, 10, [1, 1.3, 0.9]), ball(0.16, [0, 1.3, 0], c, 6), ball(0.13, [0, -1.3, 0], c, 6)]; break;
  }
  return fit(merge(parts), fruitWidth(kind), FRUIT_SIZE, FRUIT_DEPTH);
}

/** The tray's depth front to back, and how deep it is below its line. Its front and back stay close to the fruit plane. */
export const TRAY_DEPTH = 0.06;
export const TRAY_DROP = 0.05;
/**
 * The woven tray, `width` H across: its top is the tray's line (y = 0), centred on its middle. A design (three/trayLook.ts)
 * changes only its colours: every design has the same pieces in the same places, so none widens the tray.
 */
export function trayGeometry(width: number, design: TrayDesign = TRAY_DESIGNS.island): BufferGeometry {
  const parts: BufferGeometry[] = [box(width, TRAY_DROP * 0.7, TRAY_DEPTH, [0, -TRAY_DROP * 0.35 - TRAY_DROP * 0.3, 0], design.body)];
  // The weave: a light rim at the top and the design's strands down the front.
  parts.push(box(width, TRAY_DROP * 0.3, TRAY_DEPTH, [0, -TRAY_DROP * 0.15, 0], design.rim));
  const strands = Math.max(3, Math.round(width / 0.03));
  for (let i = 0; i < strands; i++) {
    const x = -width / 2 + ((i + 0.5) * width) / strands;
    parts.push(box(width / strands * 0.45, TRAY_DROP * 0.62, 0.004, [x, -TRAY_DROP * 0.62, TRAY_DEPTH / 2 + 0.001], design.strands[(i + 1) % design.strands.length]));
  }
  return merge(parts);
}

/** The ribbon's band: how far it stands out from a fruit's side and front, and how tall it is, in H. */
export const RIBBON_CLEAR = 0.004, RIBBON_HIGH = 0.012;
/**
 * The leaf ribbon tied round the tower at an order's end, centred on its height (order p1.17): a leaf-green band
 * wrapped round the fruit, hugging the tower just outside a fruit's width and depth, tied at the front with a knot and
 * two short leaf tails hanging inside the tower's width. Nothing of it reaches past the tower's sides. It is built for a
 * FRUIT_SIZE-wide fruit; round a narrower one it is drawn narrower by `ribbonSpan` (order p1.17 review), so it hugs the
 * upright lime as closely as it hugs the others.
 */
export function ribbonGeometry(): BufferGeometry {
  const rx = FRUIT_SIZE / 2 + RIBBON_CLEAR, rz = FRUIT_DEPTH / 2 + RIBBON_CLEAR;
  // The knot sits on the band's front and the tails a little in front of it, so no ink line shows between them.
  const band = paint(new CylinderGeometry(1, 1, RIBBON_HIGH, 16, 1).scale(rx, 1, rz), '#3C8D3A');
  return merge([
    band,
    ball(0.007, [0, 0, rz + 0.002], '#4FA645', 6, [1.3, 1, 0.6]),
    ball(0.011, [0, 0, 0], '#5DB34F', 6, [0.5, 1.2, 0.45]).rotateZ(0.55).translate(-0.009, -0.011, rz + 0.003),
    ball(0.011, [0, 0, 0], '#5DB34F', 6, [0.5, 1.2, 0.45]).rotateZ(-0.55).translate(0.009, -0.011, rz + 0.003),
  ]);
}

/**
 * How far below the middle of an order's last fruit its ribbon is tied (order p1.18): low enough that the band's top
 * stays under the lowest point of the next fruit caught above it, which nestles into that last fruit, so a ribbon never
 * cuts through the fruit above it.
 */
export const RIBBON_BELOW = 0.016;
/** The ribbon's middle for an order finished at `h` fruit: round its last fruit (fruit h − 1), RIBBON_BELOW under its middle. */
export const ribbonHeight = (h: number) => h * STEP_HEIGHT - FRUIT_SIZE / 2 - RIBBON_BELOW;

/** How much narrower than built a ribbon tied round a fruit of `kind` is drawn: its band just outside that fruit's width. */
export const ribbonSpan = (kind: FruitKind) => (fruitWidth(kind) / 2 + RIBBON_CLEAR) / (FRUIT_SIZE / 2 + RIBBON_CLEAR);

/** The merged column below the top kept fruit: a plain column this wide. */
export const COLUMN_WIDTH = 0.1;
/** The colour of a fruit far down the tower whose kind the engine no longer keeps, only its count. */
export const COLUMN_UNKNOWN = '#C9A86A';

/**
 * The merged column (spec-tall-order L119): one piece for every fruit below the top kept ones, each in its kind's
 * colour, with each order's ribbon drawn as a band at its height. Runs of one kind are one segment. `kinds[j]` is fruit
 * j's kind from the bottom, or null where only the count is kept; `ribbons` are the tower's heights in fruit.
 */
export function columnGeometry(kinds: readonly (FruitKind | null)[], ribbons: readonly number[]): BufferGeometry {
  const pos: number[] = [], col: number[] = [];
  const SIDES = 8, tint = new Color();
  const band = (y0: number, y1: number, r: number, hex: string) => {
    // As paint() colours every other piece, so the column's colours match the fruit's.
    const { r: cr, g: cg, b: cb } = tint.set(hex);
    for (let s = 0; s < SIDES; s++) {
      const a0 = (s / SIDES) * Math.PI * 2, a1 = ((s + 1) / SIDES) * Math.PI * 2;
      const x0 = Math.sin(a0) * r, z0 = Math.cos(a0) * r * (FRUIT_DEPTH / FRUIT_SIZE), x1 = Math.sin(a1) * r, z1 = Math.cos(a1) * r * (FRUIT_DEPTH / FRUIT_SIZE);
      pos.push(x0, y0, z0, x1, y0, z1, x1, y1, z1, x0, y0, z0, x1, y1, z1, x0, y1, z0);
      for (let k = 0; k < 6; k++) col.push(cr, cg, cb);
    }
  };
  for (let j = 0; j < kinds.length;) {
    let e = j + 1;
    while (e < kinds.length && kinds[e] === kinds[j]) e++;
    band(j * STEP_HEIGHT, e * STEP_HEIGHT, COLUMN_WIDTH / 2, kinds[j] ? FRUIT_COLOURS[kinds[j] as FruitKind] : COLUMN_UNKNOWN);
    j = e;
  }
  for (const r of ribbons) if (r <= kinds.length) band(ribbonHeight(r) - 0.006, ribbonHeight(r) + 0.006, COLUMN_WIDTH * 0.62, COLUMN_RIBBON_COLOUR);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/**
 * One fruit's piece of the merged column, white, for an instanced mesh to colour (order p1.19 rework): the column's own
 * band, a fruit tall (STEP_HEIGHT) from y 0, as wide and as deep as the column. A zoomed-out end view draws the far
 * part of a tall tower's kept fruit with these, each at its own bent place, so the whole tower can be in view within
 * the triangle budget; a ribbon is the same piece, flattened and widened to the column's ribbon band.
 */
export const COLUMN_PIECE_SIDES = 8;
export function columnPieceGeometry(): BufferGeometry {
  const pos: number[] = [], r = COLUMN_WIDTH / 2, deep = FRUIT_DEPTH / FRUIT_SIZE, SIDES = COLUMN_PIECE_SIDES;
  for (let s = 0; s < SIDES; s++) {
    const a0 = (s / SIDES) * Math.PI * 2, a1 = ((s + 1) / SIDES) * Math.PI * 2;
    const x0 = Math.sin(a0) * r, z0 = Math.cos(a0) * r * deep, x1 = Math.sin(a1) * r, z1 = Math.cos(a1) * r * deep;
    pos.push(x0, 0, z0, x1, 0, z1, x1, STEP_HEIGHT, z1, x0, 0, z0, x1, STEP_HEIGHT, z1, x0, STEP_HEIGHT, z0);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(pos.map(() => 1), 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
/** A ribbon's band on the column, against a fruit's piece: as tall as columnGeometry's band, and 1.24 times as wide. */
export const COLUMN_RIBBON_SCALE = { high: 0.012 / STEP_HEIGHT, wide: 0.62 / 0.5 } as const;
export const COLUMN_RIBBON_COLOUR = '#3C8D3A';

/** Half the tray shadow's height. */
export const SHADOW_HALF = 0.016;
/** How far the shadow's bottom sits above the playfield's bottom (the engine's line), so it keeps a margin over the floor. */
export const SHADOW_LIFT = 0.002;
/**
 * How far behind the fruit plane the shadow lies (order p1.17): behind the tower's fruit and the whole Islander, in front
 * of the weather, so it draws under all of them and never over a face, a fruit or the tower. The scene draws it there at
 * its fruit-plane place and size through the camera.
 */
export const SHADOW_Z = -0.3;
/** The shadow's rings, from its middle out: each ring's share of the oval's reach and its darkness there. The edge fades to nothing. */
const SHADOW_RINGS: readonly (readonly [number, number])[] = [[0, 1], [0.5, 0.9], [0.75, 0.55], [0.9, 0.2], [1, 0]];
/**
 * The tray's shadow at the playfield's bottom once the camera climbs (order p1.17): a soft oval 1 H wide and
 * 2 × SHADOW_HALF tall, facing the camera, dark in the middle and feathered to nothing at its edge. Its colour carries
 * that darkness as alpha (four numbers a point), so one transparent draw makes the whole soft edge.
 */
export function shadowGeometry(): BufferGeometry {
  const SIDES = 32, pos: number[] = [], col: number[] = [], tint = new Color('#24414A');
  const point = (ring: number, s: number) => {
    const [reach, dark] = SHADOW_RINGS[ring], a = (s / SIDES) * Math.PI * 2;
    pos.push(Math.cos(a) * 0.5 * reach, Math.sin(a) * SHADOW_HALF * reach, 0);
    col.push(tint.r, tint.g, tint.b, dark);
  };
  for (let ring = 0; ring + 1 < SHADOW_RINGS.length; ring++) for (let s = 0; s < SIDES; s++) {
    point(ring, s); point(ring + 1, s); point(ring + 1, s + 1);
    if (ring > 0) { point(ring, s); point(ring + 1, s + 1); point(ring, s + 1); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 4));
  g.computeBoundingSphere();
  return g;
}

/** The sand, from in front of the camera to the sea, wide enough to reach every screen's edges (three/view.ts). */
export { SAND_NEAR, SAND_FAR, SAND_WIDE, SEA_FROM } from './view';
/**
 * The ground is cut into tiles at most this wide and deep (order p1.19). As two triangles 40 H wide, the sand's corners
 * sat about 95 half-widths out from the middle of an upright iPhone view (66 on an iPad mini), and the iOS Simulator's
 * GL drew the iPhone's ground as a tilted wedge; tiles keep every triangle near the view's own size, so the horizon
 * stays level on every screen and renderer.
 */
export const GROUND_TILE = 0.5;
const tiles = (length: number) => Math.max(1, Math.ceil(length / GROUND_TILE - 1e-9));
const groundPlane = (wide: number, deep: number) => new PlaneGeometry(wide, deep, tiles(wide), tiles(deep));
export function sandGeometry(): BufferGeometry {
  const sand = paint(groundPlane(SAND_WIDE, SAND_NEAR - SEA_FROM).rotateX(-Math.PI / 2).translate(0, 0, (SAND_NEAR + SEA_FROM) / 2), '#EBD7A3');
  const sea = paint(groundPlane(SAND_WIDE, SEA_FROM - SAND_FAR).rotateX(-Math.PI / 2).translate(0, 0.001, (SEA_FROM + SAND_FAR) / 2), '#4FB3C9');
  const foam = paint(groundPlane(SAND_WIDE, 0.05).rotateX(-Math.PI / 2).translate(0, 0.002, SEA_FROM), '#F4FBFB');
  return merge([sand, sea, foam]);
}

/**
 * The end view's beach (order p1.22): the same sand, sea and foam, cut into END_BEACH_COLUMNS across, laid out as a
 * template the end camera fits to its own view each frame (StandWorld, `fitEndBeach`). Each vertex holds where it sits
 * across the view (u, from -1/2 at the view's left side to 1/2 at its right), its height over the sand and its depth as
 * built (scaled by the end view's growth, as the play beach is).
 */
export const END_BEACH_COLUMNS = 16;
export function endBeachTemplate(): BufferGeometry {
  const plane = (from: number, to: number, rows: number, lift: number, colour: string) =>
    paint(new PlaneGeometry(1, from - to, END_BEACH_COLUMNS, rows).rotateX(-Math.PI / 2).translate(0, lift, (from + to) / 2), colour);
  return merge([
    plane(SAND_NEAR, SEA_FROM, 8, 0, '#EBD7A3'),
    plane(SEA_FROM, SAND_FAR, 2, 0.001, '#4FB3C9'),
    plane(SEA_FROM + 0.025, SEA_FROM - 0.025, 1, 0.002, '#F4FBFB'),
  ]);
}

/** The fruit stand behind the tray's far side: a counter, two posts and a striped awning, standing on the sand. */
export const STAND_AT: readonly [number, number] = [-0.62, -0.75];
export function standGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [box(0.46, 0.2, 0.18, [0, 0.1, 0], '#C98A4B'), box(0.48, 0.02, 0.2, [0, 0.21, 0], '#E7B97A')];
  for (const x of [-0.21, 0.21]) parts.push(box(0.025, 0.46, 0.025, [x, 0.23, -0.06], '#8E5D33'));
  for (let i = 0; i < 6; i++) parts.push(box(0.085, 0.05, 0.24, [-0.2125 + i * 0.085, 0.47, -0.02], i % 2 ? '#FFF6E4' : '#E25E4C', [0.25, 0, 0]));
  // A little heap of fruit on the counter.
  ['#F29B30', '#F2D33A', '#3E8E41', '#E8643C'].forEach((c, i) => parts.push(ball(0.035, [-0.12 + i * 0.08, 0.25, 0.03], c, 7)));
  return merge(parts);
}

/**
 * Where the palms stand (x, z) and how tall their crowns are (y): every crown at least PALM_TOPS up. The two nearest
 * stand wide enough that no frond reaches behind the play envelope, where its shaded side would sit under a fruit's
 * outline; on a phone they show at the screen's edges.
 */
export const PALMS: readonly { x: number; z: number; top: number; lean: number }[] = [
  { x: -0.54, z: -0.9, top: 1.06, lean: -0.12 }, { x: 0.5, z: -1.05, top: 1.18, lean: 0.14 },
  { x: -0.95, z: -1.3, top: 1.28, lean: -0.08 }, { x: 1.0, z: -1.4, top: 1.02, lean: 0.1 },
  { x: -1.6, z: -1.6, top: 1.12, lean: -0.15 }, { x: 1.65, z: -1.5, top: 1.24, lean: 0.12 },
];
export type Palm = (typeof PALMS)[number];
/** Every palm's trunk, merged: a leaning stack of rings from the sand to its crown. `ground` is the sand's height. */
export function trunksGeometry(ground: number, palms: readonly Palm[] = PALMS): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (const p of palms) {
    const rings = 9, h = p.top - ground;
    for (let i = 0; i < rings; i++) {
      const u = (i + 0.5) / rings, x = p.x + p.lean * u * u;
      parts.push(cyl(0.028 - 0.01 * u, 0.032 - 0.01 * u, h / rings * 1.02, [x, ground + u * h, p.z], i % 2 ? '#9C7148' : '#87603C', 7));
    }
  }
  return merge(parts);
}
/** Every palm's crown, merged: drooping fronds round a nut cluster, centred on each trunk's top. */
export function crownsGeometry(palms: readonly Palm[] = PALMS): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (const p of palms) {
    const x = p.x + p.lean;
    for (let f = 0; f < 7; f++) {
      const a = (f / 7) * Math.PI * 2;
      parts.push(capsule(0.03, 0.26, [x + Math.cos(a) * 0.14, p.top - 0.03, p.z + Math.sin(a) * 0.1], f % 2 ? '#5DB563' : '#4FA857', [Math.sin(a) * 0.9, 0, -Math.cos(a) * 1.25], 6));
    }
    parts.push(ball(0.035, [x, p.top - 0.03, p.z + 0.02], '#7A5A2E', 6));
  }
  return merge(parts);
}

/** One cloud: a few soft white puffs, about 0.5 H across. */
export function cloudGeometry(): BufferGeometry {
  return merge([ball(0.12, [0, 0, 0], '#FFFFFF', 8), ball(0.09, [-0.14, -0.03, 0.02], '#F6FAFD', 8), ball(0.1, [0.14, -0.02, 0], '#F6FAFD', 8), ball(0.08, [0.05, 0.07, -0.02], '#FFFFFF', 8)]);
}

/**
 * Rio's rock, beside the stand (order p1.10): where it stands (x, z), on the stand's near side, outside the play
 * envelope. Rio is shown only in the end view; in play Rio is pictured on the order card instead.
 */
export const RIO_AT: readonly [number, number] = [-0.42, -0.5];
/** The rock's top, where Rio's feet are, above the sand. */
export const RIO_ROCK_TOP = 0.055;
/** A low, rounded grey rock on the sand. */
export function rockGeometry(): BufferGeometry {
  return merge([ball(0.07, [0, 0.02, 0], '#8C8577', 9, [1.3, 0.55, 1]), ball(0.04, [0.06, 0.012, 0.03], '#7A7366', 7, [1.2, 0.6, 1]), ball(0.03, [-0.07, 0.008, -0.02], '#9A9384', 7, [1.2, 0.5, 1])]);
}
/**
 * Rio, a wild Pacific reef heron, in our own low-poly style: slate grey, with a small pale throat, a long yellow beak
 * and long legs, standing in profile and facing the tower. About 0.18 H tall, feet at the origin.
 */
export const RIO_GREY = '#5B6872';
export function rioGeometry(): BufferGeometry {
  const grey = RIO_GREY, dark = '#4A555E', leg = '#C2B35C', beak = '#D8B84A';
  const parts: BufferGeometry[] = [
    capsule(0.004, 0.06, [-0.008, 0.032, 0.008], leg, undefined, 5), capsule(0.004, 0.06, [0.006, 0.032, -0.008], leg, [0, 0, 0.12], 5),
    ball(0.045, [0, 0, 0], grey, 10, [1.25, 0.78, 0.72]).rotateZ(0.32).translate(-0.004, 0.088, 0),
    ball(0.036, [0, 0, 0], dark, 8, [1.15, 0.55, 0.3]).rotateZ(0.32).translate(-0.01, 0.09, 0.024),
    cone(0.016, 0.04, [0, 0, 0], dark, 6).rotateZ(Math.PI / 2 + 0.3).translate(-0.058, 0.07, 0),
    capsule(0.011, 0.05, [0.038, 0.126, 0], grey, [0, 0, -0.5], 7),
    ball(0.017, [0.058, 0.158, 0], grey, 9, [1.2, 1, 0.9]),
    ball(0.007, [0.062, 0.146, 0], '#EDEDE6', 6, [1.2, 1, 1.6]),
    cone(0.006, 0.046, [0.093, 0.155, 0], beak, 6, [0, 0, -Math.PI / 2]),
    ball(0.0045, [0.066, 0.163, 0.0135], '#1E2428', 6), ball(0.0045, [0.066, 0.163, -0.0135], '#1E2428', 6),
    capsule(0.003, 0.022, [0.04, 0.166, 0], dark, [0, 0, Math.PI / 2 - 0.35], 5),
  ];
  return merge(parts);
}

/** The beach picnic the tower goes off to at the end: where its cloth lies on the sand (x, z). */
export const PICNIC_AT: readonly [number, number] = [0.66, -0.42];
/** The picnic cloth's width and depth, in H: the basket and the fruit lie within it (order p1.22: the end framing reads it). */
export const PICNIC_CLOTH = { wide: 0.36, deep: 0.24 } as const;
/** A checked picnic cloth with a basket and a little heap of fruit, flat on the sand. */
export function picnicGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const cols = 6, rows = 4, w = PICNIC_CLOTH.wide, d = PICNIC_CLOTH.deep;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    parts.push(box(w / cols, 0.004, d / rows, [-w / 2 + (i + 0.5) * (w / cols), 0.002, -d / 2 + (j + 0.5) * (d / rows)], (i + j) % 2 ? '#FFF6E4' : '#E25E4C'));
  }
  parts.push(box(0.1, 0.06, 0.07, [0.1, 0.034, -0.04], '#B07A42'), cyl(0.004, 0.004, 0.1, [0.1, 0.07, -0.04], '#8E5D33', 6, [0, 0, Math.PI / 2]));
  ['#F29B30', '#F2D33A', '#E8643C', '#3E8E41', '#C9D94A'].forEach((c, i) => parts.push(ball(0.028, [-0.1 + (i % 3) * 0.05, 0.03 + Math.floor(i / 3) * 0.04, 0.03], c, 7)));
  return merge(parts);
}

/**
 * One weather piece (order p1.11; three/sky.ts), flat and facing the camera, drawn white and coloured by its material for
 * the sky. None is round and fruit-sized: rain is a thin streak, snow a small six-sided flake, a leaf a thin pointed
 * sliver, a firefly a tiny dot. Each is its weather's size in H.
 */
export function weatherGeometry(weather: keyof typeof WEATHER_LOOKS): BufferGeometry {
  const { shape, size: [w, h] } = WEATHER_LOOKS[weather];
  const byShape: Record<WeatherShape, () => BufferGeometry> = {
    streak: () => new PlaneGeometry(w, h),
    flake: () => new CircleGeometry(w / 2, 6),
    sliver: () => new CircleGeometry(0.5, 8).scale(w, h, 1),
    dot: () => new CircleGeometry(w / 2, 8),
  };
  return byShape[shape]();
}
