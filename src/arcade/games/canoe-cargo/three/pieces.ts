import { BufferGeometry, CircleGeometry, Float32BufferAttribute, PlaneGeometry, RingGeometry, Shape, ShapeGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ball, box, cone, cyl, inflate, merge, paint } from '../../../kit3d/paint';
import { cargoKinds, type CargoKind } from '../engine';
import { COMMODITY_COLOURS, HARBOR_ACTORS, HARBOR_TIMBER, type ResolvedHarborLook } from './look';
import { COS_PITCH, HOLD_COLS, HOLD_ROWS, ROW_STRETCH, SIN_PITCH } from './view';

/**
 * Picnic Harbor's own models, all original, in the shared outlined style (`kit3d/paint.ts`):
 * vertex-coloured parts merged into one geometry each, with a dark inflated ink hull.
 *
 * Units: one hold cell is 1 wide. Parcel models are built in a unit cell (front face toward +z) and
 * every instance is scaled by `ROW_STRETCH` vertically, so a parcel's front face projects as an exact
 * square under the 8° camera. Each parcel stays inside a symmetric envelope, so its drawn centre is
 * the cell centre.
 */

/** A parcel's cube edge (cells), and how far its front face sits toward the camera. */
export const PARCEL = 0.86;
export const PARCEL_FRONT = PARCEL / 2;
/** Ink line thickness for cargo and props (cells). */
export const CARGO_INK = 0.035;
/** Back of the hold: the plank wall behind the cells. */
export const HOLD_BACK_Z = -0.52;
/** The lantern light glows just in front of the back planks. */
export const LANTERN_Z = HOLD_BACK_Z + 0.04;
/** The hold's carved walls and bamboo gunwales (cells). */
export const WALL_THICK = 0.34;
export const RIM_HEIGHT = 0.42;
export const HOLD_FRONT_Z = 0.6;

type V3 = [number, number, number];

/** A softly rounded box with one bevel step: cheap enough for a full hold of cargo. */
export function softBox(w: number, h: number, d: number, at: V3, color: string, radius = 0.07, segments = 1): BufferGeometry {
  const g = new RoundedBoxGeometry(w, h, d, segments, Math.min(radius, w / 2, h / 2, d / 2));
  g.translate(at[0], at[1], at[2]);
  return paint(g, color);
}

/** The ink hull for a parcel: an inflated rounded cube, the same for every commodity. */
export function parcelInkGeometry(): BufferGeometry {
  const base = softBox(PARCEL, PARCEL, PARCEL, [0, 0, 0], '#000000', 0.1);
  const ink = inflate(base, CARGO_INK);
  base.dispose();
  return ink;
}

const F = PARCEL_FRONT + 0.012;

/** Commodity parcel builders, in the engine's `cargoKinds` order. */
const PARCEL_BUILDERS: readonly ((c: (typeof COMMODITY_COLOURS)[CargoKind]) => BufferGeometry)[] = [
  // Woven rattan crate: light slats across the front, dark corner posts.
  c => merge([
    softBox(PARCEL, PARCEL, PARCEL, [0, 0, 0], c.body, 0.07),
    ...[-0.22, 0, 0.22].map(y => box(0.7, 0.07, 0.03, [0, y, F], c.light)),
    ...[-0.3, 0.3].map(x => box(0.07, 0.66, 0.034, [x, 0, F + 0.002], c.dark)),
  ]),
  // Lashed green coconut bunch: three coconuts tied on with a brown rope band.
  c => merge([
    softBox(PARCEL, PARCEL, PARCEL, [0, 0, 0], c.body, 0.12),
    ...([[-0.19, 0.12], [0.19, 0.12], [0, -0.14]] as const).map(([x, y]) => paint(ball(0.15, [x, y, 0.34], c.body, 6), c.body, 0.07)),
    box(0.74, 0.06, 0.03, [0, -0.01, F + 0.02], c.accent),
  ]),
  // Teal fish basket: a pale fish on the front, woven bands above and below.
  c => merge([
    softBox(PARCEL, PARCEL, PARCEL, [0, 0, 0], c.body, 0.09),
    ball(1, [-0.04, 0, F + 0.01], c.light, 10, [0.24, 0.13, 0.035]),
    cone(0.1, 0.16, [0.24, 0, F + 0.01], c.light, 6, [0, 0, Math.PI / 2]),
    ball(0.026, [-0.16, 0.03, F + 0.04], c.accent, 4),
    ...[-0.31, 0.31].map(y => box(0.72, 0.05, 0.03, [0, y, F], c.dark)),
  ]),
  // Tied purple taro sack: a soft sack with a pale tie cord and a green leaf sprig.
  c => merge([
    softBox(PARCEL, PARCEL, PARCEL, [0, 0, 0], c.body, 0.2),
    box(0.74, 0.06, 0.03, [0, 0.22, F], c.light),
    ball(1, [0.17, 0.3, F + 0.01], c.accent, 6, [0.09, 0.05, 0.02]),
    ball(1, [0.26, 0.31, F + 0.01], c.accent, 6, [0.07, 0.04, 0.02]),
    ball(0.05, [-0.18, -0.16, F - 0.005], c.dark, 6, [1, 0.6, 0.3]),
  ]),
];

/** One commodity parcel. Shape-independent: any bundle is built from these cells. */
export function parcelGeometry(kind: CargoKind): BufferGeometry {
  return PARCEL_BUILDERS[cargoKinds.indexOf(kind)](COMMODITY_COLOURS[kind]);
}

/**
 * A weathered stuck or tide crate: grey driftwood planks lashed with an X of rope. Reads apart from
 * the player's cargo by its colour and lashing alone (no padlock icon).
 */
export function stuckCrateGeometry(): BufferGeometry {
  const a = HARBOR_ACTORS;
  const rope = (rz: number) => box(1.0, 0.065, 0.03, [0, 0, F + 0.01], a.rope, [0, 0, rz]);
  return merge([
    softBox(PARCEL, PARCEL, PARCEL, [0, 0, 0], a.driftwood, 0.035),
    ...[-0.29, 0, 0.29].map((y, i) => box(0.8, 0.2, 0.02, [0, y, F - 0.005], i === 1 ? a.driftwoodLight : a.driftwood)),
    ...[-0.145, 0.145].map(y => box(0.8, 0.035, 0.026, [0, y, F], a.driftwoodDark)),
    rope(Math.PI / 4), rope(-Math.PI / 4),
    ball(0.06, [0, 0, F + 0.03], a.rope, 6),
  ]);
}

/** Depth of a Number Voyage badge on a parcel's front face (the world lifts it by z · tan 8° to stay centred). */
export const BADGE_Z = F + 0.04;

/** A cream Number Voyage badge with a dark rim on a parcel's front (numerals are drawn over it). */
export function badgeGeometry(): BufferGeometry {
  const disc = paint(new CircleGeometry(0.24, 20).translate(0, 0, BADGE_Z), HARBOR_ACTORS.badge);
  const rim = paint(new RingGeometry(0.24, 0.285, 20).translate(0, 0, BADGE_Z - 0.001), HARBOR_ACTORS.badgeRim);
  return merge([disc, rim]);
}

function roundedSquare(size: number, radius: number): Shape {
  const h = size / 2, r = radius, s = new Shape();
  s.moveTo(-h + r, -h);
  s.lineTo(h - r, -h); s.quadraticCurveTo(h, -h, h, -h + r);
  s.lineTo(h, h - r); s.quadraticCurveTo(h, h, h - r, h);
  s.lineTo(-h + r, h); s.quadraticCurveTo(-h, h, -h, h - r);
  s.lineTo(-h, -h + r); s.quadraticCurveTo(-h, -h, -h + r, -h);
  return s;
}

/** Lantern light cell sizes: a filled warm glow with a pale core. No outline of any kind. */
export const LANTERN_GLOW = 0.9;
export const LANTERN_CORE = 0.56;

/**
 * One cell of the warm golden lantern landing light: a filled rounded square of warm gold with a
 * pale lantern core, lying flat on the back planks. Built from filled triangles only.
 */
export function lanternCellGeometry(): BufferGeometry {
  const glow = paint(new ShapeGeometry(roundedSquare(LANTERN_GLOW, 0.16), 3), HARBOR_ACTORS.lantern);
  const core = paint(new ShapeGeometry(roundedSquare(LANTERN_CORE, 0.18), 3).translate(0, 0, 0.004), HARBOR_ACTORS.lanternCore);
  return merge([glow, core]);
}

/** Give a geometry per-vertex alpha (RGBA colours) from a function of its position. */
function withAlpha(g: BufferGeometry, alpha: (x: number, y: number, z: number) => number): BufferGeometry {
  const pos = g.getAttribute('position'), col = g.getAttribute('color'), out = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    out[i * 4] = col.getX(i); out[i * 4 + 1] = col.getY(i); out[i * 4 + 2] = col.getZ(i);
    out[i * 4 + 3] = Math.max(0, Math.min(1, alpha(pos.getX(i), pos.getY(i), pos.getZ(i))));
  }
  g.setAttribute('color', new Float32BufferAttribute(out, 4));
  return g;
}

/**
 * Sea-foam hard-drop column: a unit-wide, unit-tall column (bottom at y = 0) of sunlit foam, bright at
 * the landed bundle and fading upward. Scaled to the bundle's width and the distance it fell.
 */
export function dropColumnGeometry(): BufferGeometry {
  const sheet = paint(new PlaneGeometry(1, 1, 1, 6).translate(0, 0.5, 0), HARBOR_ACTORS.foam);
  const edges = [-0.47, 0.47].map(x => paint(new PlaneGeometry(0.06, 1, 1, 6).translate(x, 0.5, 0.002), HARBOR_ACTORS.foamEdge));
  return withAlpha(merge([sheet, ...edges]), (_x, y) => 0.7 * (1 - y));
}

/** High-water warning: a warm amber glow running along the top gunwale (steady; the motion is CC1.09's). */
export function highWaterGlowGeometry(): BufferGeometry {
  const w = HOLD_COLS + 2 * WALL_THICK + 0.3;
  const halo = paint(new PlaneGeometry(w, 0.5, 8, 1), HARBOR_ACTORS.highWater);
  const core = paint(new PlaneGeometry(w - 0.2, 0.14, 8, 1).translate(0, 0, 0.003), HARBOR_ACTORS.highWaterCore);
  return withAlpha(merge([halo, core]), (_x, y) => (Math.abs(y) < 0.08 ? 1 : 0.75 - Math.abs(y)));
}

/** Big Wave Rescue foam: a teal wave with a bright foam crest spanning the hold (bottom of the wave at y = 0). */
export function rescueFoamGeometry(): BufferGeometry {
  const a = HARBOR_ACTORS, w = HOLD_COLS + 0.6, parts: BufferGeometry[] = [box(w, 0.7, 0.3, [0, 0.35, 0], a.rescueWave)];
  for (let i = 0; i <= 18; i++) {
    const x = -w / 2 + (i / 18) * w, r = 0.24 + ((i * 37) % 11) * 0.012;
    parts.push(ball(r, [x, 0.72 + ((i * 53) % 7) * 0.02, 0.05], i % 3 ? a.rescueFoam : a.rescueSpray, 8));
  }
  for (let i = 0; i < 7; i++) parts.push(ball(0.09, [-w / 2 + 0.7 + i * 1.3, 1.18 + (i % 2) * 0.12, 0.08], a.rescueSpray, 6));
  return merge(parts);
}

/**
 * A gliding sailing canoe: carved hull with upturned ends, an outrigger float on two booms, and our
 * own crab-claw sail with a coral stripe. About 2.4 cells long, sailing along x, waterline at y = 0.
 * Returns the outlined body and the sail (the sail gets no ink: it reads as cloth).
 */
export function sailingCanoeGeometry(): { body: BufferGeometry; sail: BufferGeometry } {
  const t = HARBOR_TIMBER;
  const body = merge([
    cyl(0.17, 0.12, 1.9, [0, 0.12, 0], t.canoeHull, 10, [0, 0, Math.PI / 2]),
    cone(0.15, 0.36, [1.12, 0.2, 0], t.canoeHull, 8, [0, 0, -Math.PI / 2 - 0.35]),
    cone(0.15, 0.36, [-1.12, 0.2, 0], t.canoeHull, 8, [0, 0, Math.PI / 2 + 0.35]),
    box(1.8, 0.05, 0.3, [0, 0.27, 0], t.canoeTrim),
    cyl(0.07, 0.07, 1.4, [0, 0.06, 0.75], t.hull, 8, [0, 0, Math.PI / 2]),
    box(0.05, 0.05, 0.8, [-0.45, 0.24, 0.38], t.canoeTrim),
    box(0.05, 0.05, 0.8, [0.45, 0.24, 0.38], t.canoeTrim),
    cyl(0.03, 0.035, 1.5, [0.05, 1.0, -0.02], t.canoeTrim, 6),
  ]);
  const claw = new Shape();
  claw.moveTo(0.05, 0.3); claw.quadraticCurveTo(-0.5, 1.0, -0.42, 1.78); claw.quadraticCurveTo(0.0, 1.2, 0.1, 1.75); claw.quadraticCurveTo(0.75, 1.0, 0.05, 0.3);
  const sail = paint(new ShapeGeometry(claw, 6).translate(0, 0, 0.02), t.sail);
  const stripe = new Shape();
  stripe.moveTo(-0.25, 1.1); stripe.quadraticCurveTo(0.05, 1.04, 0.33, 1.1); stripe.lineTo(0.35, 1.2); stripe.quadraticCurveTo(0.05, 1.14, -0.27, 1.2);
  return { body, sail: merge([sail, paint(new ShapeGeometry(stripe, 4).translate(0, 0, 0.025), t.sailStripe)]) };
}

/** Hold geometry: the back planks (one per column), and the carved walls, hull and lashed bamboo gunwales. */
export function holdGeometry(): { back: BufferGeometry; frame: BufferGeometry } {
  const t = HARBOR_TIMBER, S = ROW_STRETCH, halfW = HOLD_COLS / 2, halfH = (HOLD_ROWS / 2) * S;
  // The back planks sit behind the cells: lift them by their depth so they frame the cells exactly on screen.
  const backY = ((HOLD_BACK_Z - 0.05) * SIN_PITCH) / COS_PITCH;
  const back = merge(Array.from({ length: HOLD_COLS }, (_, c) => box(0.98, HOLD_ROWS * S, 0.1, [c - (HOLD_COLS - 1) / 2, backY, HOLD_BACK_Z - 0.05], c % 2 ? t.holdAlt : t.hold)));
  const depth = HOLD_FRONT_Z - HOLD_BACK_Z, zc = (HOLD_FRONT_Z + HOLD_BACK_Z) / 2;
  const parts: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const x = side * (halfW + WALL_THICK / 2);
    parts.push(box(WALL_THICK, 2 * halfH + RIM_HEIGHT, depth, [x, RIM_HEIGHT / 2, zc], t.wall));
    // Carved bands down each wall.
    for (let k = -3; k <= 3; k++) parts.push(box(WALL_THICK + 0.02, 0.1, 0.06, [x, k * 2 * S, HOLD_FRONT_Z + 0.02], k % 2 ? t.carving : t.wallDark));
    // Upright bamboo poles lashed to the wall front, with nodes and rope lashings.
    const bx = side * (halfW + WALL_THICK + 0.08);
    parts.push(cyl(0.11, 0.11, 2 * halfH + RIM_HEIGHT + 0.3, [bx, RIM_HEIGHT / 2, HOLD_FRONT_Z - 0.05], t.bamboo, 8));
    for (let k = -3; k <= 3; k++) {
      parts.push(cyl(0.125, 0.125, 0.06, [bx, k * 2 * S + S, HOLD_FRONT_Z - 0.05], t.bambooNode, 8));
      parts.push(cyl(0.135, 0.135, 0.1, [bx, k * 2 * S, HOLD_FRONT_Z - 0.05], t.lashing, 8));
    }
  }
  // Top gunwale: a bamboo rail along the rim, lashed at every other column.
  const rimY = halfH + RIM_HEIGHT - 0.12;
  parts.push(cyl(0.12, 0.12, HOLD_COLS + 2 * WALL_THICK + 0.3, [0, rimY, HOLD_FRONT_Z - 0.04], t.bamboo, 8, [0, 0, Math.PI / 2]));
  for (let c = -4; c <= 4; c += 2) parts.push(cyl(0.135, 0.135, 0.1, [c, rimY, HOLD_FRONT_Z - 0.04], t.lashing, 8, [0, 0, Math.PI / 2]));
  // The canoe hull under the hold, with upturned carved ends.
  const hullY = -halfH - 0.32;
  parts.push(box(HOLD_COLS + 2 * WALL_THICK + 0.6, 0.6, depth + 0.3, [0, hullY, zc], t.hull));
  parts.push(box(HOLD_COLS + 2 * WALL_THICK + 0.6, 0.1, 0.06, [0, hullY + 0.12, HOLD_FRONT_Z + 0.17], t.carving));
  for (const side of [-1, 1]) {
    parts.push(cone(0.42, 1.2, [side * (halfW + WALL_THICK + 0.75), hullY + 0.1, zc], t.hullDark, 6, [0, 0, -side * (Math.PI / 2 - 0.5)]));
  }
  // Outrigger float in front and below, on two booms.
  parts.push(cyl(0.18, 0.18, HOLD_COLS * 0.8, [0, hullY - 0.25, HOLD_FRONT_Z + 1.4], t.hullDark, 8, [0, 0, Math.PI / 2]));
  for (const x of [-2.6, 2.6]) parts.push(box(0.12, 0.12, 1.5, [x, hullY + 0.05, HOLD_FRONT_Z + 0.65], t.wallDark));
  return { back, frame: merge(parts) };
}

/** Where the lagoon's surface sits (world y): just under the hull. */
export const WATER_Y = -(HOLD_ROWS / 2) * ROW_STRETCH - 0.62;

/**
 * Full-bleed backdrop: a sky gradient (a camera-facing unit square, top colour at y = 0.5) and the
 * lagoon (a flat sheet from `near` to `far` in z, near colour at the front).
 */
export function skyGeometry(look: ResolvedHarborLook): BufferGeometry {
  const g = new PlaneGeometry(1, 1, 1, 8);
  return withColours(g, (_x, y) => mixRgb(look.skyHorizon, look.skyTop, y + 0.5));
}

export function lagoonGeometry(look: ResolvedHarborLook, near: number, far: number, width: number): BufferGeometry {
  const span = near - far;
  const water = withColours(new PlaneGeometry(width, span, 1, 10).rotateX(-Math.PI / 2).translate(0, 0, (near + far) / 2),
    (_x, _y, z) => mixRgb(look.sky.lagoonNear, look.sky.lagoonFar, Math.min(1, ((near - z) / span) * 2.2)));
  const ripples: BufferGeometry[] = [];
  for (let i = 0; i < 26; i++) {
    const u = hash01(i * 3 + 1), v = hash01(i * 3 + 2);
    const z = near - 2 - Math.pow(v, 1.6) * (span - 6);
    ripples.push(box(0.7 + hash01(i) * 1.6, 0.01, 0.05 + (near - z) * 0.002, [(u - 0.5) * width * 0.9, 0.02, z], look.sky.ripple));
  }
  return merge([water, ...ripples]);
}

/** Harbor headland: a long green hill with a pale beach and a few palms, its base on the water at z = 0. */
export function headlandGeometry(look: ResolvedHarborLook, width: number): BufferGeometry {
  const s = look.sky, parts: BufferGeometry[] = [];
  parts.push(box(width, 0.5, 4, [0, 0.2, 1.5], s.beach));
  for (let i = 0; i < 9; i++) {
    const x = (-0.5 + (i + 0.5) / 9) * width + (hash01(i + 40) - 0.5) * 8;
    const r = 6 + hash01(i + 60) * 7;
    parts.push(ball(r, [x, -r * 0.45, -2 - hash01(i + 80) * 3], i % 2 ? s.headland : s.headlandDark, 12, [1.6, 0.75, 0.5]));
  }
  for (let i = 0; i < 7; i++) {
    const x = (-0.4 + (i / 6) * 0.8) * width * 0.6 + (hash01(i + 5) - 0.5) * 6;
    const h = 2.4 + hash01(i + 9) * 1.2;
    parts.push(cyl(0.12, 0.18, h, [x, h / 2, 1.2], HARBOR_TIMBER.piling, 6));
    parts.push(cone(1.1, 0.8, [x, h + 0.1, 1.2], s.palm, 6, [Math.PI, 0, 0]));
  }
  return merge(parts);
}

/** Plank dock deck, `length` cells long along x, `depth` deep, top at y = 0, front edge at z = 0. */
export function dockDeckGeometry(length: number, depth: number): BufferGeometry {
  const t = HARBOR_TIMBER, planks = Math.max(3, Math.round(depth / 0.42)), pw = depth / planks, parts: BufferGeometry[] = [];
  for (let i = 0; i < planks; i++) parts.push(box(length, 0.22, pw * 0.94, [0, -0.11, -pw * (i + 0.5)], i % 2 ? t.dockPlankAlt : t.dockPlank));
  parts.push(box(length, 0.12, 0.08, [0, -0.28, -0.04], t.piling));
  return merge(parts);
}

/** A dock piling: a post `height` tall with a lighter cut top, base at y = 0. */
export function pilingGeometry(): BufferGeometry {
  const t = HARBOR_TIMBER;
  return merge([cyl(0.16, 0.18, 1, [0, 0.5, 0], t.piling, 8), cyl(0.165, 0.165, 0.03, [0, 1.0, 0], t.pilingTop, 8)]);
}

/** A wooden paddle (grip at y = 0, blade down along -y), for the Islander's paddle wave. */
export function paddleGeometry(): BufferGeometry {
  const t = HARBOR_TIMBER;
  return merge([
    cyl(0.025, 0.025, 1.0, [0, -0.32, 0], t.paddle, 6),
    cyl(0.04, 0.04, 0.08, [0, 0.15, 0], t.paddle, 6),
    ball(1, [0, -0.95, 0], t.paddleBlade, 10, [0.11, 0.24, 0.03]),
  ]);
}

/** Weather particle builders, indexed by `PARTICLE` form. */
const PARTICLE_BUILDERS: readonly ((colour: string, alt: string) => BufferGeometry)[] = [
  colour => box(0.03, 0.42, 0.03, [0, 0, 0], colour),
  colour => ball(0.07, [0, 0, 0], colour, 6),
  (colour, alt) => merge([ball(1, [0, 0, 0], colour, 6, [0.14, 0.07, 0.03]), box(0.1, 0.012, 0.012, [0.12, 0, 0], alt)]),
  (colour, alt) => merge([ball(0.06, [0, 0, 0], colour, 6), ball(0.1, [0, 0, -0.01], alt, 6, [1, 1, 0.2])]),
];

/** One weather particle model per `PARTICLE` form (not `PARTICLE.none`). */
export function weatherParticleGeometry(form: number, colour: string, alt: string): BufferGeometry {
  return PARTICLE_BUILDERS[form](colour, alt);
}

// ---------------------------------------------------------------------------------------------

export function hash01(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function hexRgb(hex: string): [number, number, number] {
  const p = parseInt(hex.slice(1), 16);
  return [((p >> 16) & 255) / 255, ((p >> 8) & 255) / 255, (p & 255) / 255];
}

/** Mix two hex colours in display space; returns linear-light RGB as three's vertex colours expect. */
function mixRgb(a: string, b: string, t: number): [number, number, number] {
  const u = Math.max(0, Math.min(1, t)), A = hexRgb(a), B = hexRgb(b);
  const toLinear = (c: number) => (c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4));
  return [0, 1, 2].map(i => toLinear(A[i] + (B[i] - A[i]) * u)) as [number, number, number];
}

function withColours(g: BufferGeometry, f: (x: number, y: number, z: number) => [number, number, number]): BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  if (geo !== g) g.dispose();
  const pos = geo.getAttribute('position'), c = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const [r, gg, b] = f(pos.getX(i), pos.getY(i), pos.getZ(i));
    c[i * 3] = r; c[i * 3 + 1] = gg; c[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new Float32BufferAttribute(c, 3));
  if (geo.getAttribute('uv')) geo.deleteAttribute('uv');
  return geo;
}
