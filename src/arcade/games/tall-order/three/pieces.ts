/**
 * The 3D beach's models, in H (order p1.09). Every one is our own low-poly drawing, built from the shared kit's painted
 * primitives (kit3d/paint.ts), with flat vertex colours so each kind of piece draws in one call.
 *
 * Each fruit is exactly FRUIT_SIZE across and FRUIT_SIZE tall, centred on its middle, so where a fruit is drawn is where
 * the engine has it. It is shallower front to back (FRUIT_DEPTH), so it sits inside the tray's depth and well in front
 * of the Islander. Each kind has its own shape as well as its own colour, so the kinds can be told apart without colour.
 */
import { BufferGeometry, CircleGeometry, Color, CylinderGeometry, Float32BufferAttribute, PlaneGeometry } from 'three';
import { ball, box, capsule, cone, cyl, merge, paint } from '../../../kit3d/paint';
import type { FruitKind } from '../order/levels';
import { FRUIT_SIZE, STEP_HEIGHT } from '../order/tuning';
import { WEATHER_LOOKS, type WeatherShape } from './sky';
import { TRAY_DESIGNS, type TrayDesign } from './trayLook';

/** Each kind's colour, its darker shade and its leaf. Hex only (patches/three+0.187.0.patch). */
export const FRUIT_COLOURS: Record<FruitKind, string> = {
  mango: '#F29B30', banana: '#F2D33A', papaya: '#E8643C', starfruit: '#BBD655', breadfruit: '#6FA94C', lime: '#3B7B52',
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

/** A star's prism: a cylinder of 10 sides whose every other rim point is drawn in, its axis toward the camera. */
function starPrism(color: string): BufferGeometry {
  const g = new CylinderGeometry(1, 1, 0.6, 10, 1);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z);
    if (r < 1e-6) continue;
    const a = Math.atan2(z, x), k = Math.round(((a + Math.PI) / (2 * Math.PI)) * 10) % 2 ? 0.55 : 1;
    p.setX(i, (x / r) * k);
    p.setZ(i, (z / r) * k);
  }
  g.rotateX(Math.PI / 2);
  return paint(g, color);
}

/** A ball whose every vertex is pushed in or out by a fixed pattern: breadfruit's knobbly skin, lumpy all round its outline. */
function knobbly(color: string): BufferGeometry {
  const g = ball(1, [0, 0, 0], color, 9);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.07 * Math.sin(x * 9.1 + y * 5.3) * Math.cos(z * 7.7 - y * 3.1) + 0.16 * Math.cos(5 * Math.atan2(y, x));
    p.setXYZ(i, x * k, y * k, z * k);
  }
  return g;
}

/** Bends a piece standing along y into a gentle curve: each point moves sideways by `k` times its height squared. */
function curved(g: BufferGeometry, k: number): BufferGeometry {
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + k * p.getY(i) * p.getY(i));
  return g;
}

/** One fruit of a kind, FRUIT_SIZE across and tall, FRUIT_DEPTH deep, centred on its middle. */
export function fruitGeometry(kind: FruitKind): BufferGeometry {
  const c = FRUIT_COLOURS[kind];
  let parts: BufferGeometry[];
  switch (kind) {
    // A plump tilted oval drawn to a point at its foot, with a leaf at its shoulder.
    case 'mango': parts = [ball(1, [0, 0, 0], c, 10, [0.86, 1.06, 0.8]).rotateZ(-0.35), cone(0.34, 0.6, [-0.5, -0.95, 0], c, 8, [0, 0, 2.6]), capsule(0.12, 0.34, [0.42, 0.98, 0], LEAF, [0, 0, -1.1], 6)]; break;
    // Three curved fingers held at the top: a bunch.
    case 'banana': parts = [-1, 0, 1].map(k => curved(capsule(0.24, 1.5, [0, 0, 0], c, undefined, 6), 0.42).rotateZ(-0.5 + k * 0.32).translate(k * 0.3, 0, k * 0.2))
      .concat([cyl(0.1, 0.12, 0.3, [-0.2, 0.95, 0], STEM, 6)]); break;
    // A pear shape: a wide bottom and a small, narrow top.
    case 'papaya': parts = [ball(1, [0, -0.3, 0], c, 10, [0.8, 0.78, 0.76]), ball(0.4, [0, 0.66, 0], c, 9), cyl(0.07, 0.09, 0.3, [0, 1.15, 0], STEM, 6)]; break;
    // A five-pointed star, end on.
    case 'starfruit': parts = [starPrism(c)]; break;
    // A knobbly round with a short stalk.
    case 'breadfruit': parts = [knobbly(c), cyl(0.08, 0.1, 0.28, [0, 1.08, 0], STEM, 6)]; break;
    // A smooth round with a nub at each end.
    case 'lime': parts = [ball(1, [0, 0, 0], c, 10, [1, 0.92, 0.86]), cone(0.16, 0.22, [1.02, 0, 0], c, 6, [0, 0, -Math.PI / 2]), cone(0.12, 0.18, [-1.0, 0, 0], c, 6, [0, 0, Math.PI / 2])]; break;
  }
  return fit(merge(parts), FRUIT_SIZE, FRUIT_SIZE, FRUIT_DEPTH);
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

/** The leaf ribbon tied round the tower at an order's end, centred on its height. */
export function ribbonGeometry(): BufferGeometry {
  const w = FRUIT_SIZE * 1.16;
  return merge([
    box(w, 0.012, FRUIT_DEPTH * 1.1, [0, 0, 0], '#3C8D3A'),
    ball(0.016, [w / 2 - 0.006, 0.004, FRUIT_DEPTH * 0.55], '#5DB34F', 6, [1.4, 0.8, 0.6]),
  ]);
}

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
  for (const r of ribbons) if (r <= kinds.length) band(r * STEP_HEIGHT - 0.006, r * STEP_HEIGHT + 0.006, COLUMN_WIDTH * 0.62, '#3C8D3A');
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** Half the tray shadow's height. */
export const SHADOW_HALF = 0.007;
/** How far the shadow's bottom sits above the playfield's bottom (the engine's line), so it keeps a margin over the floor. */
export const SHADOW_LIFT = 0.002;
/** The tray's shadow at the playfield's bottom once the camera climbs: a soft oval, 1 H wide, facing the camera. */
export function shadowGeometry(): BufferGeometry {
  return new PlaneGeometry(1, SHADOW_HALF * 2);
}

/** The sand, from in front of the camera to the sea, wide enough to reach every screen's edges. */
export const SAND_NEAR = 1, SAND_FAR = -3, SAND_WIDE = 40, SEA_FROM = -2.3;
export function sandGeometry(): BufferGeometry {
  const sand = paint(new PlaneGeometry(SAND_WIDE, SAND_NEAR - SEA_FROM).rotateX(-Math.PI / 2).translate(0, 0, (SAND_NEAR + SEA_FROM) / 2), '#EBD7A3');
  const sea = paint(new PlaneGeometry(SAND_WIDE, SEA_FROM - SAND_FAR).rotateX(-Math.PI / 2).translate(0, 0.001, (SEA_FROM + SAND_FAR) / 2), '#4FB3C9');
  const foam = paint(new PlaneGeometry(SAND_WIDE, 0.05).rotateX(-Math.PI / 2).translate(0, 0.002, SEA_FROM), '#F4FBFB');
  return merge([sand, sea, foam]);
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
/** Every palm's trunk, merged: a leaning stack of rings from the sand to its crown. `ground` is the sand's height. */
export function trunksGeometry(ground: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (const p of PALMS) {
    const rings = 9, h = p.top - ground;
    for (let i = 0; i < rings; i++) {
      const u = (i + 0.5) / rings, x = p.x + p.lean * u * u;
      parts.push(cyl(0.028 - 0.01 * u, 0.032 - 0.01 * u, h / rings * 1.02, [x, ground + u * h, p.z], i % 2 ? '#9C7148' : '#87603C', 7));
    }
  }
  return merge(parts);
}
/** Every palm's crown, merged: drooping fronds round a nut cluster, centred on each trunk's top. */
export function crownsGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (const p of PALMS) {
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
/** A checked picnic cloth with a basket and a little heap of fruit, flat on the sand. */
export function picnicGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const cols = 6, rows = 4, w = 0.36, d = 0.24;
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
