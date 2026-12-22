import { BufferGeometry, CircleGeometry, Float32BufferAttribute, PlaneGeometry, RingGeometry, Shape, ShapeGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ball, box, cone, cyl, inflate, merge, paint } from '../../../kit3d/paint';
import { cargoKinds, type CargoKind } from '../cargo/bundles';
import { COMMODITY_COLOURS, HARBOR_ACTORS, HARBOR_TIMBER, type ResolvedHarborLook } from './look';
import { COS_PITCH, HOLD_COLS, HOLD_ROWS, ROW_STRETCH, SIN_PITCH } from './view';

/**
 * These are Picnic Harbor's own models. Each one is original and is drawn in the shared outlined
 * style of `kit3d/paint.ts`: its coloured parts are merged into one geometry, and it has a dark ink
 * hull that is inflated around it.
 *
 * One hold cell is 1 unit wide. A parcel is built in a unit cell with its front face toward +z, and
 * each instance is stretched by the row stretch so that its front face is drawn as an exact square
 * under the 8° camera. Each parcel is symmetric, so its drawn centre is the centre of its cell.
 */

/** This is the edge of a parcel in cells, and its front face is half of it in front of the cell centre. */
export const PARCEL = 0.86;
export const PARCEL_FRONT = PARCEL / 2;
/** This is how thick the ink line is around each model, in cells. */
export const CARGO_INK = 0.035;
/** This is where the plank wall at the back of the hold is, behind the cells. */
export const HOLD_BACK_Z = -0.52;
/** The lantern light is drawn just in front of the back planks. */
export const LANTERN_Z = HOLD_BACK_Z + 0.04;
/** These are the sizes of the walls and the rim of the hold, in cells. */
export const WALL_THICK = 0.34;
export const RIM_HEIGHT = 0.42;
export const HOLD_FRONT_Z = 0.6;

type V3 = [number, number, number];

/** This is a rounded box with one bevel step, which is cheap enough for a full hold of cargo. */
export function softBox(w: number, h: number, d: number, at: V3, color: string, radius = 0.07, segments = 1): BufferGeometry {
  const g = new RoundedBoxGeometry(w, h, d, segments, Math.min(radius, w / 2, h / 2, d / 2));
  g.translate(at[0], at[1], at[2]);
  return paint(g, color);
}

/** This is the ink hull of a parcel, which is the same for every kind of cargo. */
export function parcelInkGeometry(): BufferGeometry {
  const base = softBox(PARCEL, PARCEL, PARCEL, [0, 0, 0], '#000000', 0.1);
  const ink = inflate(base, CARGO_INK);
  base.dispose();
  return ink;
}

const F = PARCEL_FRONT + 0.012;

/** These are the parcel builders, and they are in the same order as the engine's kinds of cargo. */
const PARCEL_BUILDERS: readonly ((c: (typeof COMMODITY_COLOURS)[CargoKind]) => BufferGeometry)[] = [
  // The first is a woven crate that has slats across its front and a post at each side.
  c => merge([
    softBox(PARCEL, PARCEL, PARCEL, [0, 0, 0], c.body, 0.07),
    ...[-0.22, 0, 0.22].map(y => box(0.7, 0.07, 0.03, [0, y, F], c.light)),
    ...[-0.3, 0.3].map(x => box(0.07, 0.66, 0.034, [x, 0, F + 0.002], c.dark)),
  ]),
  // The second is a bunch of three coconuts that are tied on with a band of rope.
  c => merge([
    softBox(PARCEL, PARCEL, PARCEL, [0, 0, 0], c.body, 0.12),
    ...([[-0.19, 0.12], [0.19, 0.12], [0, -0.14]] as const).map(([x, y]) => paint(ball(0.15, [x, y, 0.34], c.body, 6), c.body, 0.07)),
    box(0.74, 0.06, 0.03, [0, -0.01, F + 0.02], c.accent),
  ]),
  // The third is a basket that has a fish on its front and a band above and below it.
  c => merge([
    softBox(PARCEL, PARCEL, PARCEL, [0, 0, 0], c.body, 0.09),
    ball(1, [-0.04, 0, F + 0.01], c.light, 10, [0.24, 0.13, 0.035]),
    cone(0.1, 0.16, [0.24, 0, F + 0.01], c.light, 6, [0, 0, Math.PI / 2]),
    ball(0.026, [-0.16, 0.03, F + 0.04], c.accent, 4),
    ...[-0.31, 0.31].map(y => box(0.72, 0.05, 0.03, [0, y, F], c.dark)),
  ]),
  // The fourth is a soft sack that is tied with a cord and has a sprig on top of it.
  c => merge([
    softBox(PARCEL, PARCEL, PARCEL, [0, 0, 0], c.body, 0.2),
    box(0.74, 0.06, 0.03, [0, 0.22, F], c.light),
    ball(1, [0.17, 0.3, F + 0.01], c.accent, 6, [0.09, 0.05, 0.02]),
    ball(1, [0.26, 0.31, F + 0.01], c.accent, 6, [0.07, 0.04, 0.02]),
    ball(0.05, [-0.18, -0.16, F - 0.005], c.dark, 6, [1, 0.6, 0.3]),
  ]),
];

/** This is one parcel of cargo; any bundle is built from these cells, whatever its shape is. */
export function parcelGeometry(kind: CargoKind): BufferGeometry {
  return PARCEL_BUILDERS[cargoKinds.indexOf(kind)](COMMODITY_COLOURS[kind]);
}

/**
 * This is a stuck crate made of driftwood planks that are lashed with an X of rope. It is told apart
 * from the player's cargo by its colour and its lashing alone, and it has no padlock on it.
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

/** This is the depth of a Number Voyage badge on the front of a parcel. The world lifts it by z · tan 8° so that it stays centred. */
export const BADGE_Z = F + 0.04;

/**
 * The Number Voyage badge's radius and dark rim, in cells. The badge is sized for the numeral: at the
 * smallest cell anywhere (21 pt, a compact phone held sideways) the numeral stands about 9 pt tall,
 * the height of a bold 13 pt figure, as the spec asks.
 */
export const BADGE_RADIUS = 0.32;
export const BADGE_RIM = 0.045;

/** This is the Number Voyage badge on the front of a parcel, and the numerals are drawn over it. */
export function badgeGeometry(): BufferGeometry {
  const disc = paint(new CircleGeometry(BADGE_RADIUS, 20).translate(0, 0, BADGE_Z), HARBOR_ACTORS.badge);
  const rim = paint(new RingGeometry(BADGE_RADIUS, BADGE_RADIUS + BADGE_RIM, 20).translate(0, 0, BADGE_Z - 0.001), HARBOR_ACTORS.badgeRim);
  return merge([disc, rim]);
}

/** The numerals sit just in front of their badge, so they are drawn over the cream disc. */
export const DIGIT_Z = BADGE_Z + 0.006;
/** The numeral's height and stroke on the badge, in cells: about 8.8 pt tall and 1.7 pt thick on the smallest 21 pt cell. */
export const DIGIT_HEIGHT = 0.42;
export const DIGIT_STROKE = 0.08;

type Stroke = readonly (readonly [number, number])[];
/**
 * The strokes of the numerals 1, 2 and 3, in that order, on a box 2 wide and 4 tall with y up. They
 * are our own rounded strokes, drawn as geometry because expo-gl has no canvas to paint text into.
 */
const DIGIT_STROKES: readonly (readonly Stroke[])[] = [
  [[[0.35, 3.1], [1.1, 3.95], [1.1, 0.05]], [[0.35, 0.05], [1.85, 0.05]]],
  [[[0.1, 3.2], [0.6, 3.9], [1.4, 3.9], [1.95, 3.3], [1.9, 2.5], [0.05, 0.05], [1.95, 0.05]]],
  [[[0.1, 3.5], [0.6, 3.95], [1.4, 3.95], [1.9, 3.4], [1.85, 2.6], [1.3, 2.1], [0.7, 2.1]], [[1.3, 2.1], [1.95, 1.55], [1.95, 0.6], [1.4, 0.05], [0.6, 0.05], [0.05, 0.5]]],
];

/**
 * One Number Voyage numeral (1, 2 or 3) as dark bold strokes, centred on the badge and facing the
 * camera. Each stroke is one flat strip of triangles with mitred corners (a corner sharper than a
 * right angle is trimmed), so a numeral costs about a dozen triangles and a full hold of them stays
 * well inside the frame budget.
 */
export function digitGeometry(value: number): BufferGeometry {
  const strokes = DIGIT_STROKES[Math.max(1, Math.min(3, Math.round(value))) - 1];
  const s = DIGIT_HEIGHT / 4, half = DIGIT_STROKE / 2;
  const pos: number[] = [];
  for (const stroke of strokes) {
    const pts = stroke.map(([x, y]) => [(x - 1) * s, (y - 2) * s] as const);
    // Each point's two strip edges: the miter of its two segments, no longer than twice the half width.
    const edges = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const dir = (from: readonly [number, number], to: readonly [number, number]) => {
        const l = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
        return [(to[0] - from[0]) / l, (to[1] - from[1]) / l] as const;
      };
      const d1 = i > 0 ? dir(a, p) : dir(p, b), d2 = i < pts.length - 1 ? dir(p, b) : d1;
      let nx = -(d1[1] + d2[1]), ny = d1[0] + d2[0];
      const nl = Math.hypot(nx, ny) || 1;
      nx /= nl; ny /= nl;
      const cos = Math.max(0.5, nx * -d1[1] + ny * d1[0]);
      const k = half / cos;
      return [[p[0] + nx * k, p[1] + ny * k], [p[0] - nx * k, p[1] - ny * k]] as const;
    });
    for (let i = 1; i < edges.length; i++) {
      const [a0, a1] = edges[i - 1], [b0, b1] = edges[i];
      pos.push(a0[0], a0[1], DIGIT_Z, a1[0], a1[1], DIGIT_Z, b0[0], b0[1], DIGIT_Z);
      pos.push(b0[0], b0[1], DIGIT_Z, a1[0], a1[1], DIGIT_Z, b1[0], b1[1], DIGIT_Z);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return paint(g, HARBOR_ACTORS.badgeDigit);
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

/**
 * These are the sizes of the lantern light in a cell, across. The pool is a soft wash that fills its cell and
 * fades to nothing at its edge. The glow is the round warm light in its middle, and the core is its pale heart.
 */
export const LANTERN_GLOW = 0.9;
export const LANTERN_BODY = 0.5;
export const LANTERN_CORE = 0.14;
/** This is how solid each part is, and how far across its soft edge reaches. */
const LANTERN_ALPHA = { pool: 0.5, body: 0.95, core: 1 } as const;
const LANTERN_FADE = { body: 0.9, core: 0.56 } as const;
/** The three parts lie just in front of each other, in this order. */
const LANTERN_STEP = 0.004;

/** This is how far out a point is in the pool, from 0 in the middle to 1 on its softly squared edge. */
const inPool = (x: number, y: number) => (x ** 4 + y ** 4) ** 0.25 / (LANTERN_GLOW / 2);

/** This is how solid the lantern light is at a point of one of its parts (0 the pool, 1 the glow, 2 the core). */
export function lanternAlpha(part: number, x: number, y: number): number {
  if (part === 0) return LANTERN_ALPHA.pool * Math.max(0, 1 - inPool(x, y));
  const r = 2 * Math.hypot(x, y), [solid, edge, most] = part === 1 ? [LANTERN_BODY, LANTERN_FADE.body, LANTERN_ALPHA.body] : [LANTERN_CORE, LANTERN_FADE.core, LANTERN_ALPHA.core];
  return most * Math.max(0, Math.min(1, (edge - r) / (edge - solid)));
}

/**
 * This is one cell of the lantern landing light. It is a warm light that glows inside its own cell: round and
 * soft at its edges, with no outline, so it never looks like a parcel, which is a solid square with a dark rim.
 * It lies flat on the back planks, and it is built from filled triangles only.
 */
export function lanternCellGeometry(): BufferGeometry {
  const round = (across: number, z: number) => new CircleGeometry(across / 2, 24).translate(0, 0, z);
  const ring = (from: number, to: number, z: number) => new RingGeometry(from / 2, to / 2, 24, 1).translate(0, 0, z);
  // The pool's edge is a square with round corners, reached by moving a circle's rim out to it.
  const pool = new CircleGeometry(LANTERN_GLOW / 2, 32), p = pool.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const s = inPool(p.getX(i), p.getY(i));
    if (s > 0) p.setXY(i, p.getX(i) / s, p.getY(i) / s);
  }
  const amber = HARBOR_ACTORS.lantern, pale = HARBOR_ACTORS.lanternCore, z = LANTERN_STEP;
  const g = merge([
    paint(pool, amber),
    paint(round(LANTERN_BODY, z), amber), paint(ring(LANTERN_BODY, LANTERN_FADE.body, z), amber),
    paint(round(LANTERN_CORE, 2 * z), pale), paint(ring(LANTERN_CORE, LANTERN_FADE.core, 2 * z), pale),
  ]);
  return withAlpha(g, (x, y, at) => lanternAlpha(Math.round(at / z), x, y));
}

/** The Helper shimmer is drawn just in front of the lantern landing light, so both read where they meet. */
export const HINT_Z = LANTERN_Z + 0.03;
/** These are the sizes of the Helper shimmer in a cell: a warm ring around the cell and two small sparkles. */
export const HINT_OUTER = 0.94;
export const HINT_INNER = 0.66;
/** This is how see-through the shimmer's fill is, so the hold still shows through it. */
export const HINT_FILL_ALPHA = 0.28;

/**
 * This is one cell of Helper's golden lantern shimmer in Number Voyage. It is a soft gold ring around
 * the cell with a faint warm fill and two small four-point sparkles, so it reads apart from the
 * filled lantern landing light, and it is built from filled triangles only.
 */
export function hintCellGeometry(): BufferGeometry {
  const ring = roundedSquare(HINT_OUTER, 0.2);
  ring.holes.push(roundedSquare(HINT_INNER, 0.14));
  const band = paint(new ShapeGeometry(ring, 3), HARBOR_ACTORS.hint);
  const fill = paint(new ShapeGeometry(roundedSquare(HINT_INNER, 0.14), 3).translate(0, 0, -0.002), HARBOR_ACTORS.hint);
  const sparkle = (x: number, y: number, r: number) => {
    const star = new Shape();
    star.moveTo(x, y + r); star.lineTo(x + r * 0.28, y + r * 0.28); star.lineTo(x + r, y); star.lineTo(x + r * 0.28, y - r * 0.28);
    star.lineTo(x, y - r); star.lineTo(x - r * 0.28, y - r * 0.28); star.lineTo(x - r, y); star.lineTo(x - r * 0.28, y + r * 0.28);
    return paint(new ShapeGeometry(star, 1).translate(0, 0, 0.004), HARBOR_ACTORS.hintCore);
  };
  const g = merge([band, fill, sparkle(0.33, 0.33, 0.16), sparkle(-0.3, -0.31, 0.11)]);
  // The ring and sparkles are solid. The fill is the only part behind the ring, and every one of its
  // vertices, its edge included, stays faint so the hold behind it still shows evenly.
  return withAlpha(g, (_x, _y, z) => (z < -0.001 ? HINT_FILL_ALPHA : 1));
}

/** This gives a geometry an alpha for each vertex, which is a function of its position. */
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
 * This is the column of foam for a hard drop. It is one unit wide and one unit tall with its bottom at
 * y = 0, and it is bright at the bundle that landed and fades as it goes up. The world scales it to
 * the width of the bundle and to the distance that it fell.
 */
export function dropColumnGeometry(): BufferGeometry {
  const sheet = paint(new PlaneGeometry(1, 1, 1, 6).translate(0, 0.5, 0), HARBOR_ACTORS.foam);
  const edges = [-0.47, 0.47].map(x => paint(new PlaneGeometry(0.06, 1, 1, 6).translate(x, 0.5, 0.002), HARBOR_ACTORS.foamEdge));
  return withAlpha(merge([sheet, ...edges]), (_x, y) => 0.7 * (1 - y));
}

/** This is the high-water warning, which is a glow that runs along the top of the hold. It is steady, and the motion is for CC1.09. */
export function highWaterGlowGeometry(): BufferGeometry {
  const w = HOLD_COLS + 2 * WALL_THICK + 0.3;
  const halo = paint(new PlaneGeometry(w, 0.5, 8, 1), HARBOR_ACTORS.highWater);
  const core = paint(new PlaneGeometry(w - 0.2, 0.14, 8, 1).translate(0, 0, 0.003), HARBOR_ACTORS.highWaterCore);
  return withAlpha(merge([halo, core]), (_x, y) => (Math.abs(y) < 0.08 ? 1 : 0.75 - Math.abs(y)));
}

/** This is the foam of the Big Wave Rescue. It is a wave with a crest that spans the hold, and its bottom is at y = 0. */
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
 * This is the gold sail-flash on a full row. It runs from x = 0 to x = 1 and is centred on y = 0, so
 * the world scales it across the row as the gold wave runs and stretches it to the row's height.
 */
export function sailFlashGeometry(): BufferGeometry {
  const a = HARBOR_ACTORS;
  const band = paint(new PlaneGeometry(1, 0.94, 4, 1).translate(0.5, 0, 0), a.sailFlash);
  const core = paint(new PlaneGeometry(1, 0.36, 4, 1).translate(0.5, 0, 0.003), a.sailFlashCore);
  return merge([band, core]);
}

/**
 * This is the warm lantern glow after three rows: a soft band of lantern light up each wall of the
 * hold, brightest against the wall and fading outward. It is centred on the hold.
 */
export function lanternGlowGeometry(): BufferGeometry {
  const h = HOLD_ROWS * ROW_STRETCH + RIM_HEIGHT, wall = HOLD_COLS / 2 + WALL_THICK / 2;
  const strips = [-1, 1].map(side => paint(new PlaneGeometry(1.4, h, 6, 1).translate(side * (wall + 0.3), 0, 0), HARBOR_ACTORS.lantern));
  return withAlpha(merge(strips), (x) => 0.7 * Math.max(0, 1 - Math.abs(Math.abs(x) - wall) / 0.9));
}

/**
 * This is the sunset spotlight on a Full Voyage: a soft beam that comes down from above the hold and
 * widens to cover it. Its bottom is at y = 0 and it is `height` tall.
 */
export function spotlightGeometry(height: number): BufferGeometry {
  const bottom = HOLD_COLS + 1.2, top = 3.2;
  const g = paint(new PlaneGeometry(1, 1, 1, 8).translate(0, 0.5, 0), HARBOR_ACTORS.sunset);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const v = pos.getY(i);
    pos.setXY(i, pos.getX(i) * (bottom + (top - bottom) * v), v * height);
  }
  const core = paint(new PlaneGeometry(1, 1, 1, 8).translate(0, 0.5, 0.004), HARBOR_ACTORS.sunsetCore);
  const cp = core.getAttribute('position');
  for (let i = 0; i < cp.count; i++) {
    const v = cp.getY(i);
    cp.setXY(i, cp.getX(i) * 0.45 * (bottom + (top - bottom) * v), v * height);
  }
  return withAlpha(merge([g, core]), (_x, y) => 0.42 * Math.sin(Math.PI * Math.min(1, Math.max(0, y / height))) + 0.08);
}

/** This is one drop of sea-foam spray: a small bright bead with a paler highlight. */
export function sprayDropGeometry(): BufferGeometry {
  return merge([ball(0.15, [0, 0, 0], HARBOR_ACTORS.rescueFoam, 6), ball(0.06, [0.05, 0.05, 0.1], HARBOR_ACTORS.rescueSpray, 4)]);
}

/**
 * This is a sailing canoe with its outrigger and our own sail. It is about 2.4 cells long, it sails
 * along x, and its waterline is at y = 0. It returns the body, which has an ink outline, and the sail,
 * which has no ink so that it reads as cloth.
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
    // Its load: a rattan crate and a taro sack sailing home on the deck.
    box(0.34, 0.26, 0.26, [-0.5, 0.42, 0], COMMODITY_COLOURS.crate.body),
    box(0.3, 0.22, 0.24, [0.48, 0.4, 0], COMMODITY_COLOURS.taro.body),
  ]);
  const claw = new Shape();
  claw.moveTo(0.05, 0.3); claw.quadraticCurveTo(-0.5, 1.0, -0.42, 1.78); claw.quadraticCurveTo(0.0, 1.2, 0.1, 1.75); claw.quadraticCurveTo(0.75, 1.0, 0.05, 0.3);
  const sail = paint(new ShapeGeometry(claw, 6).translate(0, 0, 0.02), t.sail);
  const stripe = new Shape();
  stripe.moveTo(-0.25, 1.1); stripe.quadraticCurveTo(0.05, 1.04, 0.33, 1.1); stripe.lineTo(0.35, 1.2); stripe.quadraticCurveTo(0.05, 1.14, -0.27, 1.2);
  return { body, sail: merge([sail, paint(new ShapeGeometry(stripe, 4).translate(0, 0, 0.025), t.sailStripe)]) };
}

/** This is how wide each back plank is, in cells. The dark groove beside it is the rest of its column. */
export const PLANK_WIDTH = 0.95;

/**
 * This is the hold. It has a back plank for each column over one dark board, which shows as an even groove
 * between the planks and keeps the water behind the canoe from showing through. The frame is everything that is
 * around the cells.
 */
export function holdGeometry(): { back: BufferGeometry; frame: BufferGeometry } {
  const t = HARBOR_TIMBER, S = ROW_STRETCH, halfW = HOLD_COLS / 2, halfH = (HOLD_ROWS / 2) * S;
  // The back planks sit behind the cells: lift them by their depth so they frame the cells exactly on screen.
  const backY = ((HOLD_BACK_Z - 0.05) * SIN_PITCH) / COS_PITCH;
  const board = box(HOLD_COLS + 0.04, HOLD_ROWS * S + 0.06, 0.06, [0, backY, HOLD_BACK_Z - 0.05], t.holdSeam);
  const back = merge([board, ...Array.from({ length: HOLD_COLS }, (_, c) => box(PLANK_WIDTH, HOLD_ROWS * S, 0.1, [c - (HOLD_COLS - 1) / 2, backY, HOLD_BACK_Z - 0.05], c % 2 ? t.holdAlt : t.hold))]);
  const depth = HOLD_FRONT_Z - HOLD_BACK_Z, zc = (HOLD_FRONT_Z + HOLD_BACK_Z) / 2;
  const parts: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const x = side * (halfW + WALL_THICK / 2);
    parts.push(box(WALL_THICK, 2 * halfH + RIM_HEIGHT, depth, [x, RIM_HEIGHT / 2, zc], t.wall));
    // There is a carved band on each wall.
    for (let k = -3; k <= 3; k++) parts.push(box(WALL_THICK + 0.02, 0.1, 0.06, [x, k * 2 * S, HOLD_FRONT_Z + 0.02], k % 2 ? t.carving : t.wallDark));
    // There are upright poles that are lashed to the front of each wall.
    const bx = side * (halfW + WALL_THICK + 0.08);
    parts.push(cyl(0.11, 0.11, 2 * halfH + RIM_HEIGHT + 0.3, [bx, RIM_HEIGHT / 2, HOLD_FRONT_Z - 0.05], t.bamboo, 8));
    for (let k = -3; k <= 3; k++) {
      parts.push(cyl(0.125, 0.125, 0.06, [bx, k * 2 * S + S, HOLD_FRONT_Z - 0.05], t.bambooNode, 8));
      parts.push(cyl(0.135, 0.135, 0.1, [bx, k * 2 * S, HOLD_FRONT_Z - 0.05], t.lashing, 8));
    }
  }
  // There is a rail along the rim that is lashed at every other column.
  const rimY = halfH + RIM_HEIGHT - 0.12;
  parts.push(cyl(0.12, 0.12, HOLD_COLS + 2 * WALL_THICK + 0.3, [0, rimY, HOLD_FRONT_Z - 0.04], t.bamboo, 8, [0, 0, Math.PI / 2]));
  for (let c = -4; c <= 4; c += 2) parts.push(cyl(0.135, 0.135, 0.1, [c, rimY, HOLD_FRONT_Z - 0.04], t.lashing, 8, [0, 0, Math.PI / 2]));
  // This is the hull of the canoe that is under the hold.
  const hullY = -halfH - 0.32;
  parts.push(box(HOLD_COLS + 2 * WALL_THICK + 0.6, 0.6, depth + 0.3, [0, hullY, zc], t.hull));
  parts.push(box(HOLD_COLS + 2 * WALL_THICK + 0.6, 0.1, 0.06, [0, hullY + 0.12, HOLD_FRONT_Z + 0.17], t.carving));
  for (const side of [-1, 1]) {
    parts.push(cone(0.42, 1.2, [side * (halfW + WALL_THICK + 0.75), hullY + 0.1, zc], t.hullDark, 6, [0, 0, -side * (Math.PI / 2 - 0.5)]));
  }
  // The outrigger is in front of the hull and below it.
  parts.push(cyl(0.18, 0.18, HOLD_COLS * 0.8, [0, hullY - 0.25, HOLD_FRONT_Z + 1.4], t.hullDark, 8, [0, 0, Math.PI / 2]));
  for (const x of [-2.6, 2.6]) parts.push(box(0.12, 0.12, 1.5, [x, hullY + 0.05, HOLD_FRONT_Z + 0.65], t.wallDark));
  return { back, frame: merge(parts) };
}

/** This is where the surface of the lagoon is in world y, which is just under the hull. */
export const WATER_Y = -(HOLD_ROWS / 2) * ROW_STRETCH - 0.62;

/**
 * The sky is a unit square that faces the camera, with its top colour at y = 0.5. The lagoon is a flat
 * sheet that runs from `near` to `far` in z, and its near colour is at the front.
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

/** The headland's tallest hill is drawn at most this far above the horizon, in cells, at its full height. */
export const HEADLAND_TOP = 4.8;
/**
 * This is the headland across the lagoon, and its base is on the water at z = 0. `rise` is how tall it stands: 1 is
 * Picnic Harbor's, whose hills fill the strip above the horizon, and a later world's is a lower shore with sky over it.
 */
export function headlandGeometry(look: ResolvedHarborLook, width: number, rise = 1): BufferGeometry {
  const s = look.sky, parts: BufferGeometry[] = [];
  parts.push(box(width, 0.5 * rise, 4, [0, 0.2 * rise, 1.5], s.beach));
  for (let i = 0; i < 9; i++) {
    const x = (-0.5 + (i + 0.5) / 9) * width + (hash01(i + 40) - 0.5) * 8;
    const r = 6 + hash01(i + 60) * 7;
    parts.push(ball(r, [x, -r * 0.45 * rise, (-2 - hash01(i + 80) * 3) * rise], i % 2 ? s.headland : s.headlandDark, 12, [1.6, 0.75 * rise, 0.5 * rise]));
  }
  // Palms on so low a shore would be specks, so only a full headland shows them.
  const tree = rise < 1 ? 0.001 : 1;
  for (let i = 0; i < 7; i++) {
    const x = (-0.4 + (i / 6) * 0.8) * width * 0.6 + (hash01(i + 5) - 0.5) * 6;
    const h = 2.4 + hash01(i + 9) * 1.2;
    parts.push(cyl(0.12 * tree, 0.18 * tree, h * tree, [x, (h / 2) * tree, 1.2], HARBOR_TIMBER.piling, 6));
    parts.push(cone(1.1 * tree, 0.8 * tree, [x, (h + 0.1) * tree, 1.2], s.palm, 6, [Math.PI, 0, 0]));
  }
  return merge(parts);
}

/** This is the dock deck. It is `length` cells long and `depth` deep; its top is at y = 0 and its front is at z = 0. */
export function dockDeckGeometry(length: number, depth: number): BufferGeometry {
  const t = HARBOR_TIMBER, planks = Math.max(3, Math.round(depth / 0.42)), pw = depth / planks, parts: BufferGeometry[] = [];
  for (let i = 0; i < planks; i++) parts.push(box(length, 0.22, pw * 0.94, [0, -0.11, -pw * (i + 0.5)], i % 2 ? t.dockPlankAlt : t.dockPlank));
  parts.push(box(length, 0.12, 0.08, [0, -0.28, -0.04], t.piling));
  return merge(parts);
}

/** This is a dock piling that is `height` tall, and its base is at y = 0. */
export function pilingGeometry(): BufferGeometry {
  const t = HARBOR_TIMBER;
  return merge([cyl(0.16, 0.18, 1, [0, 0.5, 0], t.piling, 8), cyl(0.165, 0.165, 0.03, [0, 1.0, 0], t.pilingTop, 8)]);
}

/** This is the paddle for the Islander's wave. Its grip is at y = 0 and its blade is down along -y. */
export function paddleGeometry(): BufferGeometry {
  const t = HARBOR_TIMBER;
  return merge([
    cyl(0.025, 0.025, 1.0, [0, -0.32, 0], t.paddle, 6),
    cyl(0.04, 0.04, 0.08, [0, 0.15, 0], t.paddle, 6),
    ball(1, [0, -0.95, 0], t.paddleBlade, 10, [0.11, 0.24, 0.03]),
  ]);
}

/** These are the builders for the weather, and they are in the order of each particle form. */
const PARTICLE_BUILDERS: readonly ((colour: string, alt: string) => BufferGeometry)[] = [
  colour => box(0.03, 0.42, 0.03, [0, 0, 0], colour),
  colour => ball(0.07, [0, 0, 0], colour, 6),
  (colour, alt) => merge([ball(1, [0, 0, 0], colour, 6, [0.14, 0.07, 0.03]), box(0.1, 0.012, 0.012, [0.12, 0, 0], alt)]),
  (colour, alt) => merge([ball(0.06, [0, 0, 0], colour, 6), ball(0.1, [0, 0, -0.01], alt, 6, [1, 1, 0.2])]),
];

/** This is the model for a particle form; it is not for the form that draws nothing. */
export function weatherParticleGeometry(form: number, colour: string, alt: string): BufferGeometry {
  return PARTICLE_BUILDERS[form](colour, alt);
}

export function hash01(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function hexRgb(hex: string): [number, number, number] {
  const p = parseInt(hex.slice(1), 16);
  return [((p >> 16) & 255) / 255, ((p >> 8) & 255) / 255, (p & 255) / 255];
}

/** This mixes two colours in display space and returns them in the linear light that three expects. */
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
