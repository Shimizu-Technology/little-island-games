import {
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  PlaneGeometry,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import { ball, box, cyl, merge, paint } from '../../../kit3d/paint';
import { BEACH_ACTORS as A, type BeachSky } from './look';
import { BALL_R, COURT_H, COURT_W, RING_R } from './view';

/**
 * Every Beach Ball model, original and in the shared island 3D style: chunky rounded parts, flat
 * vertex colours, and a cartoon ink line that the world adds. Units are court units (u), up is +y,
 * and a court point (x, y) sits at the world point (x, 0, y). Every builder returns fresh geometry
 * that the caller owns and frees.
 */

type V3 = [number, number, number];

/** Deterministic 0..1 hash for scenery placement. */
export function hash01(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

/** Paint each triangle by its centre, so stripes, gores and weaves stay crisp. */
export function paintFaces(g: BufferGeometry, colour: (x: number, y: number, z: number, face: number) => string): BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  const p = geo.getAttribute('position'), cols = new Float32Array(p.count * 3), c = new Color();
  for (let f = 0; f < p.count / 3; f++) {
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < 3; k++) { x += p.getX(f * 3 + k); y += p.getY(f * 3 + k); z += p.getZ(f * 3 + k); }
    c.set(colour(x / 3, y / 3, z / 3, f));
    for (let k = 0; k < 3; k++) { cols[(f * 3 + k) * 3] = c.r; cols[(f * 3 + k) * 3 + 1] = c.g; cols[(f * 3 + k) * 3 + 2] = c.b; }
  }
  geo.setAttribute('color', new Float32BufferAttribute(cols, 3));
  if (geo.getAttribute('uv')) geo.deleteAttribute('uv');
  return geo;
}

/** Paint each vertex by its position, for smooth gradients across the ground. */
function paintVertices(g: BufferGeometry, colour: (x: number, z: number) => Color): BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  const p = geo.getAttribute('position'), cols = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const c = colour(p.getX(i), p.getZ(i));
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new Float32BufferAttribute(cols, 3));
  if (geo.getAttribute('uv')) geo.deleteAttribute('uv');
  return geo;
}

/** One colour with a per-vertex alpha, for soft see-through pieces. */
function paintAlpha(g: BufferGeometry, color: string, alpha: (x: number, y: number, z: number) => number): BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  const c = new Color(color), p = geo.getAttribute('position'), out = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    out[i * 4] = c.r; out[i * 4 + 1] = c.g; out[i * 4 + 2] = c.b;
    out[i * 4 + 3] = Math.max(0, Math.min(1, alpha(p.getX(i), p.getY(i), p.getZ(i))));
  }
  geo.setAttribute('color', new Float32BufferAttribute(out, 4));
  if (geo.getAttribute('uv')) geo.deleteAttribute('uv');
  return geo;
}

/** A flat shape lying on the sand, from a shape in the XY plane. */
const flat = (g: BufferGeometry) => g.rotateX(-Math.PI / 2);

// This section builds the beach ball and its cues.

/** Six gores (coral, teal, blue, twice over) round an axis along x, with sun-gold pole caps and cream seams. */
export const BALL_GORES = [A.ballCoral, A.ballTeal, A.ballBlue, A.ballCoral, A.ballTeal, A.ballBlue] as const;

/**
 * The beach ball: radius 14 u, centred on its origin. Its poles point along x so the camera, looking
 * straight down, sees the bright gores rather than a cap.
 */
export function beachBallGeometry(): BufferGeometry {
  const g = new SphereGeometry(BALL_R, 24, 16).rotateZ(Math.PI / 2);
  const gore = (Math.PI * 2) / BALL_GORES.length;
  return paintFaces(g, (x, y, z) => {
    if (Math.abs(x) > BALL_R * 0.84) return A.ballCap;
    const a = (Math.atan2(z, y) + Math.PI * 2) % (Math.PI * 2);
    const i = Math.floor(a / gore), edge = Math.min(a - i * gore, (i + 1) * gore - a);
    return edge < 0.07 ? A.ballSeam : BALL_GORES[i % BALL_GORES.length];
  });
}

/**
 * The ball's ground contact shadow: a crisp dark disc of radius 1 (scaled to the ball's 14 u) with a
 * soft rim, lying on the sand. Its peak alpha is 1, so the material's opacity is its strength.
 */
export function ballShadowGeometry(): BufferGeometry {
  const g = flat(new CircleGeometry(1, 28, 0, Math.PI * 2));
  return paintAlpha(g, '#1C2B33', (x, _y, z) => {
    const r = Math.hypot(x, z);
    return r <= 0.82 ? 1 : 1 - (r - 0.82) / 0.18;
  });
}

/** How many points the ribbon trail keeps behind a fast ball. */
export const TRAIL_POINTS = 12;
/** The ribbon is this share of the ball's diameter wide at the ball, tapering to nothing. */
export const TRAIL_WIDTH = 0.8;

/**
 * The ribbon trail: two vertices per trail point, its positions rewritten each frame by `writeTrail`.
 * Alpha fades from the ball to the tail.
 */
export function trailGeometry(): BufferGeometry {
  const n = TRAIL_POINTS, g = new BufferGeometry();
  const pos = new Float32BufferAttribute(new Float32Array(n * 2 * 3), 3);
  pos.setUsage(DynamicDrawUsage);
  const nor = new Float32Array(n * 2 * 3), col = new Float32Array(n * 2 * 4), c = new Color(A.trail);
  for (let i = 0; i < n * 2; i++) {
    nor[i * 3 + 1] = 1;
    const t = Math.floor(i / 2) / (n - 1);
    col[i * 4] = c.r; col[i * 4 + 1] = c.g; col[i * 4 + 2] = c.b; col[i * 4 + 3] = 0.85 * (1 - t);
  }
  const index: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const a = i * 2, b = a + 1, d = a + 2, e = a + 3;
    index.push(a, d, b, b, d, e);
  }
  g.setAttribute('position', pos);
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 4));
  g.setIndex(index);
  g.setDrawRange(0, 0);
  return g;
}

/**
 * Lay the ribbon along trail points (court units, newest first, starting at the ball's drawn centre)
 * at height `y`. Returns how many segments it drew; the draw range covers only those.
 */
export function writeTrail(g: BufferGeometry, points: readonly { readonly x: number; readonly y: number }[], y: number, count = points.length): number {
  const pos = g.getAttribute('position') as Float32BufferAttribute;
  const n = Math.min(TRAIL_POINTS, count, points.length);
  if (n < 2) { g.setDrawRange(0, 0); return 0; }
  // A point with no length of its own reuses the tangent before it; the first falls back to the first real step.
  let tx = 0, tz = -1;
  for (let i = 1; i < n; i++) {
    const sx = points[i].x - points[i - 1].x, sz = points[i].y - points[i - 1].y, sl = Math.hypot(sx, sz);
    if (sl > 1e-9) { tx = sx / sl; tz = sz / sl; break; }
  }
  for (let i = 0; i < n; i++) {
    const p = points[i], q = points[Math.min(n - 1, i + 1)], o = points[Math.max(0, i - 1)];
    const dx = q.x - o.x, dz = q.y - o.y, len = Math.hypot(dx, dz);
    if (len > 1e-9) { tx = dx / len; tz = dz / len; }
    const half = BALL_R * TRAIL_WIDTH * (1 - i / (TRAIL_POINTS - 1));
    pos.setXYZ(i * 2, p.x - tz * half, y, p.y + tx * half);
    pos.setXYZ(i * 2 + 1, p.x + tz * half, y, p.y - tx * half);
  }
  pos.needsUpdate = true;
  g.setDrawRange(0, (n - 1) * 6);
  g.computeBoundingSphere();
  return n - 1;
}

// This section builds the protective tide-pool float ring and the napping sea turtle.

/** The float ring's tube: its outer edge is exactly 30 u from the centre, its inner edge 19 u. */
export const RING_TUBE = 5.5;
export const RING_INNER_R = RING_R - 2 * RING_TUBE;

/** The woven float ring round the shallow tide pool, centred on its origin on the sand. */
export function floatRingGeometry(): BufferGeometry {
  const radial = 8, tubular = 40;
  const ring = flat(new TorusGeometry(RING_R - RING_TUBE, RING_TUBE, radial, tubular)).translate(0, RING_TUBE * 0.8, 0);
  const woven = paintFaces(ring, (_x, _y, _z, f) => {
    const q = f >> 1, j = Math.floor(q / tubular), i = q % tubular;
    if (i % 10 === 0) return A.ringBinding;
    return ((i >> 1) + (j >> 1)) % 2 ? A.ringStraw : A.ringStrawDeep;
  });
  const pool = paintVertices(flat(new CircleGeometry(RING_R - RING_TUBE, 32)).translate(0, 0.5, 0), (x, z) => {
    const t = Math.min(1, Math.hypot(x, z) / (RING_R - RING_TUBE));
    return new Color(A.poolDeep).lerp(new Color(A.poolWater), t);
  });
  return merge([woven, pool]);
}

/** The turtle's farthest drawn point from the ring's centre (u): well inside the ring's 19 u hole. */
export const TURTLE_REACH = 16;

/**
 * The napping sea turtle, curled up inside the tide pool: an olive shell of soft plates, flippers
 * tucked in, and closed sleepy eyes. Origin at the pool's centre; the head points toward -z.
 */
export function seaTurtleGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [
    ball(1, [0, 4.6, 0.6], A.turtleRim, 16, [10, 3.4, 11.6]),
    ball(1, [0, 5.4, 0.6], A.turtleShell, 16, [9, 4.2, 10.6]),
    ball(1, [0, 8.6, 0.6], A.turtlePlate, 8, [3.6, 1.2, 3.8]),
  ];
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.5;
    parts.push(ball(1, [Math.sin(a) * 5.6, 7.4, 0.6 + Math.cos(a) * 6.4], A.turtlePlate, 6, [2.6, 0.9, 2.6]));
  }
  // The head rests forward on the sand, eyes closed in a nap.
  parts.push(ball(1, [0, 3.6, -11.6], A.turtleSkin, 10, [3.4, 2.6, 3.6]));
  parts.push(box(1.4, 0.4, 0.5, [-1.4, 5.9, -13.2], A.turtleEye, [0, 0.2, 0]));
  parts.push(box(1.4, 0.4, 0.5, [1.4, 5.9, -13.2], A.turtleEye, [0, -0.2, 0]));
  // Four flippers tuck against the shell, beside a little tail.
  for (const [x, z, turn] of [[-8.8, -5.6, 0.6], [8.8, -5.6, -0.6], [-7.6, 7.4, -0.5], [7.6, 7.4, 0.5]] as const) {
    parts.push(ball(1, [0, 0, 0], A.turtleSkin, 8, [4.2, 1.1, 2.2]).rotateY(turn).translate(x, 2.4, z));
  }
  parts.push(ball(1, [0, 2.4, 12.6], A.turtleSkin, 6, [1.4, 0.9, 2.2]));
  return merge(parts);
}

// This section builds the Sunny Sands scenery.

/** The lagoon spans this much of the court plane: wider and taller than any phone or iPad shows. */
export const GROUND_X0 = -1700;
export const GROUND_X1 = COURT_W + 1700;
export const GROUND_Y0 = -1300;
export const GROUND_Y1 = COURT_H + 1300;
/**
 * The beach is a sandbar between the goal lines, reaching this far past each rail, so a wide screen
 * shows the lagoon at its far sides as well as beyond both ends.
 */
export const SAND_X0 = -330;
export const SAND_X1 = COURT_W + 330;
/** The surf band of wet sand along every water's edge (u). */
export const SURF_BAND = 32;

/** A ground rectangle with a smooth per-vertex gradient, lying at height `lift`. */
function ground(x0: number, x1: number, y0: number, y1: number, segX: number, segY: number, lift: number, colour: (x: number, z: number) => Color): BufferGeometry {
  const g = flat(new PlaneGeometry(x1 - x0, y1 - y0, segX, segY)).translate((x0 + x1) / 2, lift, (y0 + y1) / 2);
  return paintVertices(g, colour);
}

const mixHex = (a: string, b: string, t: number) => new Color(a).lerp(new Color(b), Math.max(0, Math.min(1, t)));

/** How far a point on the sand is from the nearest water's edge (u). */
const toWater = (x: number, z: number) => Math.min(z, COURT_H - z, x - SAND_X0, SAND_X1 - x);
/** How far a point in the lagoon is from the sandbar (u), 0 on the sand. */
const fromSand = (x: number, z: number) => Math.max(0, -z, z - COURT_H, SAND_X0 - x, x - SAND_X1);

/**
 * Warm coral sand from rail to rail and out to the sandbar's edges, wetter in the surf band by the
 * water, with soft wind ripples on the court and tide ripple marks on the wet sand at both ends. The
 * court and side pieces share every edge vertex, so no crack can open between them.
 */
export function sandGeometry(sky: BeachSky): BufferGeometry {
  const wet = (x: number, z: number) => Math.max(0, 1 - toWater(x, z) / SURF_BAND);
  const parts: BufferGeometry[] = [
    ground(0, COURT_W, 0, COURT_H, 1, 40, 0, (x, z) => mixHex(sky.sand, sky.wetSand, wet(x, z))),
    ground(SAND_X0, 0, 0, COURT_H, 22, 40, 0, (x, z) => mixHex(sky.sideSand, sky.wetSand, wet(x, z))),
    ground(COURT_W, SAND_X1, 0, COURT_H, 22, 40, 0, (x, z) => mixHex(sky.sideSand, sky.wetSand, wet(x, z))),
  ];
  // Soft wind ripples cross the court, one tone off the sand so the ball always reads over them.
  for (let i = 0; i < 46; i++) {
    const x = 18 + hash01(i * 3 + 1) * (COURT_W - 36), y = 60 + hash01(i * 3 + 2) * (COURT_H - 120);
    parts.push(paint(flat(new CircleGeometry(1, 10)).scale(10 + hash01(i * 3) * 14, 1, 1.6).translate(x, 0.15, y), sky.sandRipple));
  }
  // Tide ripple marks run across the wet sand at both ends of the sandbar.
  for (let k = 0; k < 2; k++) {
    for (let i = 0; i < 3; i++) {
      const y = k === 0 ? 8 + i * 8 : COURT_H - 8 - i * 8;
      const band = flat(new PlaneGeometry(SAND_X1 - SAND_X0 - 24, 1.4, 120, 1));
      const p = band.getAttribute('position');
      for (let v = 0; v < p.count; v++) p.setZ(v, p.getZ(v) + Math.sin(p.getX(v) / 14 + i * 1.7) * 1.6);
      parts.push(paint(band.translate((SAND_X0 + SAND_X1) / 2, 0.2, y), sky.sandRipple));
    }
  }
  return merge(parts);
}

/**
 * The lagoon all round the sandbar: turquoise shallows by the sand, deeper lagoon beyond, a foam line
 * at the water's edge and sunlit glints. One plane lies just under the sand and reaches beneath it,
 * so the water meets the sand on the goal lines (y = 0 and y = 600) with no gap or light seam.
 */
export function lagoonGeometry(sky: BeachSky): BufferGeometry {
  const depth = (d: number) => d < 46 ? mixHex(sky.shallows, sky.lagoon, d / 46) : mixHex(sky.lagoon, sky.lagoonDeep, (d - 46) / 160);
  // Extra rows and columns run along the sandbar's edges so the shallows' gradient follows them closely.
  const xs = [GROUND_X0, SAND_X0 - 400, SAND_X0 - 200, SAND_X0 - 120, SAND_X0 - 60, SAND_X0 - 20, SAND_X0, SAND_X1, SAND_X1 + 20, SAND_X1 + 60, SAND_X1 + 120, SAND_X1 + 200, SAND_X1 + 400, GROUND_X1];
  const ys = [GROUND_Y0, -400, -200, -120, -60, -20, 0, COURT_H, COURT_H + 20, COURT_H + 60, COURT_H + 120, COURT_H + 200, COURT_H + 400, GROUND_Y1];
  const pos: number[] = [];
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < ys.length - 1; j++) {
      const [x0, x1, z0, z1] = [xs[i], xs[i + 1], ys[j], ys[j + 1]];
      pos.push(x0, -0.05, z0, x0, -0.05, z1, x1, -0.05, z0, x1, -0.05, z0, x0, -0.05, z1, x1, -0.05, z1);
    }
  }
  const grid = new BufferGeometry();
  grid.setAttribute('position', new Float32BufferAttribute(pos, 3));
  grid.computeVertexNormals();
  const parts: BufferGeometry[] = [paintVertices(grid, (x, z) => depth(fromSand(x, z)))];
  // A wavy foam line runs just past each goal line, across the sandbar's width.
  for (const [y, s] of [[-3, -1], [COURT_H + 3, 1]] as const) {
    const foam = flat(new PlaneGeometry(SAND_X1 - SAND_X0 + 12, 5, 180, 1));
    const p = foam.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + s * (1 + Math.sin(p.getX(i) / 24) * 1.5));
    parts.push(paint(foam.translate((SAND_X0 + SAND_X1) / 2, 0.3, y), sky.foam));
  }
  // The same foam runs along the sandbar's two far sides.
  for (const [x, s] of [[SAND_X0 - 3, -1], [SAND_X1 + 3, 1]] as const) {
    const foam = flat(new PlaneGeometry(5, COURT_H + 12, 1, 60));
    const p = foam.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + s * (1 + Math.sin(p.getZ(i) / 24) * 1.5));
    parts.push(paint(foam.translate(x, 0.3, COURT_H / 2), sky.foam));
  }
  // Sunlit glints are scattered on the water beyond both ends.
  for (let i = 0; i < 90; i++) {
    const x = SAND_X0 - 200 + hash01(i * 5 + 11) * (SAND_X1 - SAND_X0 + 400);
    const d = 22 + hash01(i * 5 + 12) * 380, y = i % 2 ? -d : COURT_H + d;
    parts.push(paint(flat(new CircleGeometry(1, 4)).scale(4 + hash01(i) * 4, 1, 1.1).translate(x, 0.4, y), sky.glint));
  }
  return merge(parts);
}

/** The side rails are driftwood logs whose inner faces sit exactly on the court's walls, x = 0 and x = 360. */
export const RAIL_R = 6;
export const RAIL_Y0 = -26;
export const RAIL_Y1 = COURT_H + 26;
/** Where the rails' lashed posts stand along each side. */
export const RAIL_POSTS = [40, 300, 560] as const;

/** One weathered driftwood log along z, centred at `cx`, with knots, grain, posts and lashings. */
function railLog(cx: number, outward: number): BufferGeometry[] {
  const len = RAIL_Y1 - RAIL_Y0;
  const log = new CylinderGeometry(RAIL_R, RAIL_R, len, 12, 30).rotateX(Math.PI / 2).translate(cx, RAIL_R, (RAIL_Y0 + RAIL_Y1) / 2);
  const parts: BufferGeometry[] = [paintFaces(log, (x, y, z) => {
    if (y < RAIL_R * 0.5) return A.railGrain;
    const grain = Math.sin(z * 0.11 + (x - cx) * 0.9) + Math.sin(z * 0.023) * 0.6;
    return grain > 0.95 ? A.railLight : grain < -0.9 ? A.railGrain : A.rail;
  })];
  for (const y of RAIL_POSTS) {
    // A short post stands just outside the log, and a woven lashing ties the log to it.
    parts.push(cyl(3.2, 3.6, 15, [cx + outward * (RAIL_R + 3.2), 7.5, y], A.railGrain, 8));
    // The lashing sinks a little into the log, so it reaches at most 0.5 u past the wall.
    parts.push(paint(new TorusGeometry(RAIL_R - 0.4, 0.9, 6, 16).translate(cx, RAIL_R, y), A.railLashing));
  }
  for (let i = 0; i < 7; i++) {
    const y = RAIL_Y0 + 30 + hash01(Math.round(cx) * 31 + i) * (len - 60);
    parts.push(ball(1, [cx + outward * 1.2, RAIL_R * 1.8, y], A.railGrain, 6, [1.6, 0.6, 2.4]));
  }
  return parts;
}

/** Both driftwood side rails in one geometry. */
export function railsGeometry(): BufferGeometry {
  return merge([...railLog(-RAIL_R, -1), ...railLog(COURT_W + RAIL_R, 1)]);
}

/** Beach grass tufts and little shells on the side sand beyond the rails. */
export function sideDressingGeometry(sky: BeachSky): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 40; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side < 0 ? -26 - hash01(i * 7) * 250 : COURT_W + 26 + hash01(i * 7) * 250;
    const y = 30 + hash01(i * 7 + 1) * (COURT_H - 60);
    if (i % 3 === 0) {
      parts.push(ball(1, [x, 0.8, y], sky.shell, 6, [2.6, 1, 2]));
    } else {
      for (let b = 0; b < 4; b++) {
        const a = (b / 4) * Math.PI * 2 + hash01(i) * 2;
        parts.push(ball(1, [x + Math.sin(a) * 2.4, 1.4, y + Math.cos(a) * 2.4], sky.grass, 4, [1.2, 1.4, 5]));
      }
    }
  }
  return merge(parts);
}

/** A palm crown's frond reach (u) at scale 1. */
export const PALM_REACH = 88;
/** Palm trunk height (u), and its lean (u at the top) away from the court. */
export const PALM_TRUNK_H = 150;
export const PALM_LEAN = 26;

/** A tall curved coconut palm trunk with darker growth rings, leaning toward +x by PALM_LEAN. */
export function palmTrunkGeometry(sky: BeachSky): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const seg = 6;
  const at = (t: number): V3 => [PALM_LEAN * t * t, PALM_TRUNK_H * t, 0];
  for (let i = 0; i < seg; i++) {
    const t0 = i / seg, t1 = (i + 1) / seg, a = at(t0), b = at(t1);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const g = new CylinderGeometry(7 - 3 * t1, 7 - 3 * t0, len * 1.02, 6, 1, true);
    g.rotateZ(-Math.atan2(b[0] - a[0], b[1] - a[1]));
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0);
    parts.push(paint(g, i % 2 ? sky.trunk : sky.trunkRing));
  }
  return merge(parts);
}

/** Where the crown sits on top of the trunk. */
export const PALM_CROWN_AT: V3 = [PALM_LEAN, PALM_TRUNK_H, 0];

/** A coconut palm crown seen from above: seven broad fronds of leaflets round a coconut cluster. */
export function palmCrownGeometry(sky: BeachSky): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const fronds = 7, steps = 4;
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * Math.PI * 2 + 0.3, len = PALM_REACH * (0.86 + 0.14 * ((f * 3) % 2));
    const pos: number[] = [], col: number[] = [];
    const ca = new Color(f % 2 ? sky.frond : sky.frondLight), cb = new Color(sky.frondDeep);
    const point = (t: number, side: number): V3 => {
      const r = len * t, droop = -34 * t * t, w = side * 15 * Math.sin(Math.PI * Math.min(1, t * 1.1));
      return [Math.cos(a) * r - Math.sin(a) * w, droop + Math.abs(side) * 2 * (1 - t), Math.sin(a) * r + Math.cos(a) * w];
    };
    const tri = (p: V3, q: V3, s: V3, c: Color) => { for (const v of [p, q, s]) { pos.push(v[0], v[1], v[2]); col.push(c.r, c.g, c.b); } };
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps, t1 = (i + 1) / steps;
      for (const side of [-1, 1]) {
        const m0 = point(t0, 0), m1 = point(t1, 0), e0 = point(t0, side), e1 = point(t1, side);
        const c = i % 2 ? ca : cb;
        // Each triangle winds counter-clockwise seen from above, so it faces the straight-down camera.
        if (side > 0) { tri(m0, e0, m1, c); tri(e0, e1, m1, c); } else { tri(m0, m1, e0, c); tri(e0, m1, e1, c); }
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    parts.push(g);
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    parts.push(ball(5.5, [Math.sin(a) * 5.5, -4, Math.cos(a) * 5.5], sky.coconut, 6));
  }
  return merge(parts);
}

/** A soft tide ripple ring on the water at each end, expanding and fading (radius 1 before scaling). */
export function rippleGeometry(sky: BeachSky): BufferGeometry {
  return paintAlpha(flat(new RingGeometry(0.86, 1, 28)), sky.foam, () => 0.55);
}

/** Weather pieces seen from above: a slanting rain streak, a snowflake, a leaf and a firefly. */
export function rainGeometry(color: string): BufferGeometry {
  return merge([box(0.9, 0.9, 14, [0, 0, 0], color, [0, 0.35, 0])]);
}
export function snowGeometry(color: string): BufferGeometry {
  return merge([ball(2, [0, 0, 0], color, 6)]);
}
export function leafGeometry(color: string): BufferGeometry {
  return merge([ball(1, [0, 0, 0], color, 6, [5.5, 0.8, 2.6])]);
}
export function fireflyGeometry(color: string): BufferGeometry {
  return merge([ball(2.2, [0, 0, 0], color, 5)]);
}

// This section builds the effect meshes once; a later ticket choreographs them.

/** The shrinking drop-in ring at radius 1 ball (14 u): a later ticket scales it from 3x to 1x. */
export function dropRingGeometry(): BufferGeometry {
  return paintAlpha(flat(new RingGeometry(BALL_R - 2.4, BALL_R, 40)).translate(0, 0.6, 0), A.dropRing, () => 1);
}

/** A warm flare along a rail's inner face, fading out across the court. Origin on the wall, pointing toward +x. */
export function wallFlareGeometry(): BufferGeometry {
  const g = flat(new PlaneGeometry(10, 56, 4, 8)).translate(5, RAIL_R * 2 + 0.5, 0);
  return paintAlpha(g, A.wallFlare, (x, _y, z) => (1 - x / 10) * (1 - (Math.abs(z) / 28) ** 2));
}

/** A surf splash: a crown of droplets round a foamy centre, about 24 u across. */
export function surfSplashGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [ball(1, [0, 1, 0], A.splashDeep, 10, [7, 1.2, 7])];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, r = 9 + (i % 2) * 1.6;
    parts.push(ball(i % 2 ? 2.2 : 1.6, [Math.sin(a) * r, 3 + (i % 2), Math.cos(a) * r], i % 2 ? A.splash : A.splashDeep, 6));
  }
  return merge(parts);
}

/** One piece of water-star confetti: a small flat five-point star. */
export function confettiStarGeometry(): BufferGeometry {
  const g = new CylinderGeometry(4, 4, 0.8, 10, 1);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    // A cylinder's rim point sits at angle a with x = sin(a) and z = cos(a).
    const a = Math.atan2(p.getX(i), p.getZ(i)), len = Math.hypot(p.getX(i), p.getZ(i));
    if (len < 1e-6) continue;
    const k = Math.round(((a + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 5)) % 2;
    p.setX(i, Math.sin(a) * len * (k ? 0.45 : 1));
    p.setZ(i, Math.cos(a) * len * (k ? 0.45 : 1));
  }
  g.computeVertexNormals();
  return paint(g, A.confettiStar);
}

/** A spark: a small four-pointed twinkle lying flat, about 7 u across. */
export function sparkGeometry(): BufferGeometry {
  const g = new CylinderGeometry(3.5, 3.5, 0.4, 8, 1);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    // Every other rim point is pulled in, so the eight rim points make four sharp tips.
    const a = Math.atan2(p.getX(i), p.getZ(i)), len = Math.hypot(p.getX(i), p.getZ(i));
    if (len < 1e-6) continue;
    const k = Math.round(((a + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 2;
    p.setX(i, Math.sin(a) * len * (k ? 0.3 : 1));
    p.setZ(i, Math.cos(a) * len * (k ? 0.3 : 1));
  }
  return paintAlpha(g, A.spark, () => 1);
}

/** A float ring bounce's ripple: a thin ring one ball wide at scale 1, so its scale is its radius over 14 u. */
export function ringRippleGeometry(): BufferGeometry {
  return paintAlpha(flat(new RingGeometry(BALL_R - 1.2, BALL_R, 48)).translate(0, 0.5, 0), A.ringRipple, () => 1);
}

/** A wind streak: a long thin wisp along x, fading at both ends, about 56 u long. */
export function windStreakGeometry(): BufferGeometry {
  const g = flat(new PlaneGeometry(56, 1.8, 12, 1));
  return paintAlpha(g, A.windStreak, x => 0.7 * (1 - (Math.abs(x) / 28) ** 2));
}
