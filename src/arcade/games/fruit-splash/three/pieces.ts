/**
 * The 3D lagoon's pieces (splash p1.14): our own island fruit, their insides, the sleepy puffer fish, the woven basket,
 * the lagoon's water and sky, the far islands and the sandbar the Islander stands on. Low-poly and vertex-coloured, on
 * the shared kit's materials, so each piece is one draw. Every colour is hex (patches/three+0.187.0.patch).
 *
 * Whole fruit and puffer fish are built at radius 1 and scaled by their engine radius: every point of them, stems,
 * calyx, spikes and fins included, lies within radius 1 of their centre, so what is drawn is the engine's circle (and
 * a half's nearest point at DEPTH.halves is behind any whole object's rear).
 */
import {
  BufferGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Mesh, PlaneGeometry, Quaternion, Raycaster, RingGeometry, Shape, SphereGeometry, TorusGeometry, Vector2, Vector3,
} from 'three';
import { merge } from '../../../kit3d/paint';
import { BASKET_DESIGNS, type BasketDesign } from './basketLook';
import { LAGOON_SKIES, stepAt, WEATHER_LOOKS, type LagoonSky, type WeatherShape } from './sky';

/** The cartoon ink outline's thickness on a whole fruit, at radius 1: 4% of its radius. */
export const INK = 0.04;
/** The fruit looks, by the engine's `look`: papaya, mango, star apple and lime. */
export const FRUIT_LOOKS = 4;

type ColourAt = (x: number, y: number, z: number) => string;
const tmp = new Color();
/** Gives every face of `g` one colour, chosen at the face's middle: crisp low-poly facets. */
export function facets(g: BufferGeometry, at: ColourAt): BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  if (geo.getAttribute('uv')) geo.deleteAttribute('uv');
  const p = geo.getAttribute('position'), n = p.count, c = new Float32Array(n * 3);
  for (let i = 0; i + 2 < n; i += 3) {
    const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    tmp.set(at(x, y, z));
    for (let k = 0; k < 3; k++) { c[(i + k) * 3] = tmp.r; c[(i + k) * 3 + 1] = tmp.g; c[(i + k) * 3 + 2] = tmp.b; }
  }
  geo.setAttribute('color', new Float32BufferAttribute(c, 3));
  return geo;
}
/** Gives every vertex of `g` its own colour: smooth gradients for the water and sky. */
function shaded(g: BufferGeometry, at: ColourAt): BufferGeometry {
  if (g.getAttribute('uv')) g.deleteAttribute('uv');
  const p = g.getAttribute('position'), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { tmp.set(at(p.getX(i), p.getY(i), p.getZ(i))); c[i * 3] = tmp.r; c[i * 3 + 1] = tmp.g; c[i * 3 + 2] = tmp.b; }
  g.setAttribute('color', new Float32BufferAttribute(c, 3));
  return g;
}
/**
 * Paints `g`'s own colour attribute again, in place, for a new sky: each face by its middle (`faces`) or each vertex.
 * The geometry and its buffers stay the same objects, so a sky change makes and frees nothing.
 */
export function repaint(g: BufferGeometry, at: ColourAt, faces: boolean): void {
  const p = g.getAttribute('position'), c = g.getAttribute('color');
  if (faces) {
    for (let i = 0; i + 2 < p.count; i += 3) {
      tmp.set(at((p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3));
      for (let k = 0; k < 3; k++) c.setXYZ(i + k, tmp.r, tmp.g, tmp.b);
    }
  } else for (let i = 0; i < p.count; i++) { tmp.set(at(p.getX(i), p.getY(i), p.getZ(i))); c.setXYZ(i, tmp.r, tmp.g, tmp.b); }
  c.needsUpdate = true;
}
/**
 * Whether a direction lies on one of a papaya's `n` ribs, grooves round its long axis (y), each one of the body's 24
 * meridian strips wide (`n` divides 24 into strips of three), so each groove runs clean from stalk to tip.
 */
const rib = (x: number, z: number, n: number) => ((Math.atan2(z, x) / (2 * Math.PI)) * n + 1000) % 1 < 1 / 3;
/**
 * The body's grid (splash p1.20 review): 24 meridian strips, 15° each, and 16 latitude rings. Every colour edge on a
 * body runs along this grid, at a ring (`RING(k)`, the height of the k-th ring from the top) or a meridian (a multiple
 * of 15° of `azimuth`), so no edge cuts through a strip of facets into a sawtooth.
 */
export const BODY_GRID = { strips: 24, rings: 16 } as const;
const RING = (k: number) => Math.cos((k * Math.PI) / BODY_GRID.rings);
/** A direction's angle round the long axis, in degrees from +x toward +z, −180 to 180: 0 on the belly, ±180 on the back. */
const azimuth = (x: number, z: number) => (Math.atan2(z, x) * 180) / Math.PI;
const sector = (x: number, y: number, n: number) => Math.floor(((Math.atan2(y, x) + 2 * Math.PI) % (2 * Math.PI)) / ((2 * Math.PI) / n));

/** Each look's skin, and the colours of its inside: rind, flesh and core. */
export const SKINS = ['#F28C38', '#F6C445', '#9B5FC0', '#7CC24A'] as const;
const INSIDES: readonly { rind: string; flesh: readonly [string, string]; core: readonly [string, string]; wedges: number; seeds: number }[] = [
  // Papaya: green-gold rind, orange flesh, a heart of dark seeds.
  { rind: '#8FB23C', flesh: ['#FF9A4D', '#FF9A4D'], core: ['#2B211C', '#FF8A3D'], wedges: 1, seeds: 14 },
  // Mango: golden flesh round a pale stone.
  { rind: '#E7A43A', flesh: ['#FFD45C', '#FFD45C'], core: ['#F3E7C2', '#F3E7C2'], wedges: 1, seeds: 1 },
  // Star apple: white flesh with a lavender star at its heart.
  { rind: '#6E3D8C', flesh: ['#F4EAF7', '#F4EAF7'], core: ['#B48BD0', '#F4EAF7'], wedges: 1, seeds: 10 },
  // Lime: pale green wedges round a white heart.
  { rind: '#4E8F2C', flesh: ['#CBEE8E', '#B2DC6C'], core: ['#F2FBE0', '#F2FBE0'], wedges: 10, seeds: 1 },
];
export const INSIDE_COLOURS = INSIDES.map(i => i.flesh[0]);

/**
 * The fruit's body radius, and its stalk end's dimple (splash p1.20). The body is a little under radius 1, and sinks
 * `DIMPLE` deeper at the top, from `DIMPLE_FROM` up, so a stalk, a leaf or a calyx can stand proud of the skin and
 * show at phone size while every point of the fruit stays within radius 1: the engine's circle, the stored proofs and
 * the results are unchanged, and the drawn outline stays within 1% of H of the cut circle (tests/splash-3d-view).
 */
export const FRUIT_BODY = 0.975, DIMPLE = 0.1, DIMPLE_FROM = 0.8;
/**
 * The papaya's flatter stalk end (splash p1.20, World 2's look review): its shoulders fall away broadly from
 * `PAPAYA_DIMPLE_FROM` up, `PAPAYA_DIMPLE` deeper at the top, as a papaya's do, so its thick stalk stands clear of them,
 * a stub a phone shows and not a dot, square on and as the lagoon turns it, its top still at radius 0.99. The outline
 * stays within spec-fruit-splash.md line 83's 1% of H of the cut circle at its worst single edge
 * (tests/splash-3d-view.test.ts).
 */
export const PAPAYA_DIMPLE = 0.25, PAPAYA_DIMPLE_FROM = 0.74;
/** How far out from the centre the body's skin is in the direction whose height (y, on the unit sphere) is `y`. */
export const bodyRadius = (y: number, dimple = DIMPLE, from = DIMPLE_FROM) => FRUIT_BODY * (y > from ? 1 - dimple * ((y - from) / (1 - from)) ** 2 : 1);
/** How far a leaf or calyx stands above the skin, at radius 1. */
const PROUD = 0.018;

/**
 * The mango's own shape (splash p1.20 follow-up): a lopsided egg, not a ball. Built with its stalk end up (+y), it is
 * broad and round at the stalk's shoulder (`top`), longer and narrower toward its beak at the bottom (`beak`, with
 * the sides drawn in by `taper` toward it), fuller on its belly (+x) than its flatter back (−x), and a little thinner
 * through its cheeks (z); then the whole mango leans by `lean` (radians about z), so its stalk sits off to one side.
 * Every point stays within radius 1, so it is never drawn outside the engine's circle by more than the 1% of H every
 * look keeps. Inside it, at its worst single edge, turned any way, it falls short by at most `MANGO_INSIDE` of H at the
 * largest Helper size: every half-axis is at least 0.85, so its flattest side reaches 0.84 of the circle (0.0236 H
 * short). A swipe that touches the drawn mango always cuts it. Ruled in spec-fruit-splash.md line 83 (revision
 * 22d95d1f, approved); checked in tests/splash-3d-view.
 */
export const MANGO = { top: 0.998, beak: 0.998, taper: 0.1, belly: 0.92, back: 0.85, cheek: 0.85, lean: -0.6 } as const;
/** How far out the mango's skin is in direction `d` (a unit vector, its stalk end up), dimpled at the stalk as every look is. */
export function mangoRadius(d: Vector3): number {
  const m = MANGO, below = Math.max(0, -d.y), side = (d.x > 0 ? m.belly : m.back) * (1 - m.taper * below * below);
  const k = 1 / Math.sqrt((d.x / side) ** 2 + (d.y / (d.y > 0 ? m.top : m.beak)) ** 2 + (d.z / (m.cheek * (1 - m.taper * below * below))) ** 2);
  return k * (bodyRadius(d.y) / FRUIT_BODY);
}
/** How far the drawn mango may fall inside the engine's circle, as a fraction of H, at the largest Helper size. */
export const MANGO_INSIDE = 0.025;
/** How far out a look's skin is in direction `d` (a unit vector): the mango its own egg, the rest `bodyRadius`. */
const skinRadius = (look: number, d: Vector3) => (look === 1 ? mangoRadius(d) : (look === 0 ? bodyRadius(d.y, PAPAYA_DIMPLE, PAPAYA_DIMPLE_FROM) : bodyRadius(d.y)));
const LEAN_AXIS = new Vector3(0, 0, 1);
/** How far out a built fruit's skin is toward point `q` (as `fruitGeometry` gives it, the mango leaning). */
export function skinAt(look: number, q: Vector3): number {
  const d = q.clone().normalize();
  if (look === 1) d.applyAxisAngle(LEAN_AXIS, -MANGO.lean);
  return skinRadius(look, d);
}

/** A fruit's body: a sphere of `FRUIT_BODY` (the mango its own egg), dimpled at the stalk end. */
function bodyGeometry(look: number): BufferGeometry {
  const g = new SphereGeometry(1, BODY_GRID.strips, BODY_GRID.rings), p = g.getAttribute('position'), d = new Vector3();
  for (let i = 0; i < p.count; i++) {
    const k = skinRadius(look, d.set(p.getX(i), p.getY(i), p.getZ(i)).normalize());
    p.setXYZ(i, d.x * k, d.y * k, d.z * k);
  }
  return g;
}

/** A patch on one look's skin from points of the unit sphere, each lifted to just above the skin, wound to face outward, with outward normals. */
function onSkin(look: number, points: Vector3[], triangles: [number, number, number][]): BufferGeometry {
  const at = points.map(d => { const u = d.clone().normalize(); return u.multiplyScalar(skinRadius(look, u) + PROUD); });
  const pos: number[] = [], nor: number[] = [], e1 = new Vector3(), e2 = new Vector3(), n = new Vector3();
  for (const [a, b, c] of triangles) {
    n.crossVectors(e1.subVectors(at[b], at[a]), e2.subVectors(at[c], at[a]));
    const tri = n.dot(at[a]) >= 0 ? [a, b, c] : [a, c, b];
    for (const i of tri) { pos.push(at[i].x, at[i].y, at[i].z); const u = at[i].clone().normalize(); nor.push(u.x, u.y, u.z); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  return g;
}

/**
 * A leaf lying on the skin from the stalk toward `toward` (a direction), `length` (radians along the skin) long and
 * `width` (radians) across at its widest, pointed at both ends, with a paler midrib. Inked flush with the body as a
 * raised patch is (`FLUSH`), so turned edge-on at the fruit's outline it draws no second ink stroke outside it.
 */
function leafGeometry(look: number, toward: Vector3, length: number, width: number, colour: string, rib: string): BufferGeometry {
  const up = new Vector3(0, 1, 0), dir = toward.clone().sub(up.clone().multiplyScalar(toward.dot(up))).normalize(), side = new Vector3().crossVectors(up, dir);
  const along = 6, across = 4, points: Vector3[] = [], triangles: [number, number, number][] = [];
  for (let i = 0; i <= along; i++) {
    const u = i / along, a = 0.16 + length * u, half = width * Math.sin(Math.PI * u) ** 0.8 / 2;
    for (let j = 0; j <= across; j++) {
      const v = (j / across) * 2 - 1;
      // `a` radians down from the top toward `dir`, then `v · half` radians to the side.
      points.push(up.clone().multiplyScalar(Math.cos(a)).addScaledVector(dir, Math.sin(a)).addScaledVector(side, v * half));
    }
  }
  for (let i = 0; i < along; i++) for (let j = 0; j < across; j++) {
    const k = i * (across + 1) + j;
    triangles.push([k, k + across + 1, k + 1], [k + 1, k + across + 1, k + across + 2]);
  }
  // The midrib: the two middle strips, paler.
  const ribFaces = new Set<number>();
  for (let i = 0; i < along; i++) for (const j of [across / 2 - 1, across / 2]) ribFaces.add((i * across + j) * 2).add((i * across + j) * 2 + 1);
  const g = onSkin(look, points, triangles), c = new Float32Array(g.getAttribute('position').count * 3), leaf = new Color(colour), pale = new Color(rib), n = g.getAttribute('normal');
  for (let i = 0; i < n.count; i++) n.setXYZ(i, n.getX(i) * FLUSH, n.getY(i) * FLUSH, n.getZ(i) * FLUSH);
  for (let f = 0; f < triangles.length; f++) for (let k = 0; k < 3; k++) (ribFaces.has(f) ? pale : leaf).toArray(c, (f * 3 + k) * 3);
  g.setAttribute('color', new Float32BufferAttribute(c, 3));
  return g;
}

/**
 * A raised patch on the skin round a direction `at`: a disc `radius` radians across, in `rings` rings of `steps`
 * points, each lifted just above the skin (`onSkin`), so it follows the skin's curve and never dips under it. Each
 * ring's outer edge may reach out by `shape(phi)` (1 a full circle). Faces in ring `j` take `colour(j)`.
 *
 * Its normals are shortened to `FLUSH` (the lit material normalises them, so its light is unchanged), so its inflated
 * ink (kit3d/paint.ts `inflate`) lies flush with the body's, at the skin plus `INK`: on the fruit's edge a patch adds
 * no dark tick outside the outline.
 */
/** How long a raised patch's normals are, so its ink lies flush with the body's: the ink less the patch's lift. */
export const FLUSH = (INK - PROUD) / INK;
function skinPatch(look: number, at: Vector3, radius: number, shape: (phi: number) => number, rings: number, steps: number, colour: (ring: number) => string): BufferGeometry {
  const up = at.clone().normalize(), side = new Vector3(up.y, -up.x, 0);
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  side.normalize();
  const fwd = new Vector3().crossVectors(up, side), points: Vector3[] = [up.clone()], triangles: [number, number, number][] = [], ring: number[] = [];
  for (let j = 1; j <= rings; j++) for (let i = 0; i < steps; i++) {
    const phi = (i / steps) * Math.PI * 2, a = (j / rings) * radius * shape(phi);
    points.push(up.clone().multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a) * Math.cos(phi)).addScaledVector(fwd, Math.sin(a) * Math.sin(phi)));
  }
  const id = (j: number, i: number) => (j === 0 ? 0 : 1 + (j - 1) * steps + (i % steps));
  for (let i = 0; i < steps; i++) { triangles.push([0, id(1, i), id(1, i + 1)]); ring.push(0); }
  for (let j = 1; j < rings; j++) for (let i = 0; i < steps; i++) {
    triangles.push([id(j, i), id(j + 1, i), id(j + 1, i + 1)], [id(j, i), id(j + 1, i + 1), id(j, i + 1)]);
    ring.push(j, j);
  }
  const g = onSkin(look, points, triangles), c = new Float32Array(g.getAttribute('position').count * 3), n = g.getAttribute('normal');
  for (let i = 0; i < n.count; i++) n.setXYZ(i, n.getX(i) * FLUSH, n.getY(i) * FLUSH, n.getZ(i) * FLUSH);
  ring.forEach((j, f) => { tmp.set(colour(j)); for (let k = 0; k < 3; k++) tmp.toArray(c, (f * 3 + k) * 3); });
  g.setAttribute('color', new Float32BufferAttribute(c, 3));
  return g;
}

/**
 * A five-pointed calyx round the stalk, raised on the skin: `reach` radians from the top at each point's tip. Drawn in
 * rings that follow the skin's curve (splash p1.20 review), so every tip stays joined and nothing sinks under the skin.
 */
function calyxGeometry(look: number, reach: number, colour: string): BufferGeometry {
  const tips = 5;
  return skinPatch(look, new Vector3(0, 1, 0), reach, phi => 0.5 + 0.5 * Math.max(0, Math.cos(tips * phi)) ** 0.9, 8, tips * 8, () => colour);
}

/**
 * A lime's rind dimples (splash p1.20 review): round, soft pits, each a dark middle in a paler rim, spread evenly over
 * the rind clear of the stalk, leaf and nub. Raised patches on the skin, never overlapping.
 */
export const LIME_PIT = { count: 52, radius: 0.13, dark: '#3F7F22', rim: '#5E9E36' } as const;
/** The lime's nub (splash p1.20 review): on its front, a little below the middle, where the camera sees it at every spin a fruit takes. */
export const LIME_NUB = new Vector3(0, -0.1, 1).normalize();
function limePits(): BufferGeometry[] {
  const out: BufferGeometry[] = [], d = new Vector3(), n = LIME_PIT.count;
  for (let k = 0; k < n; k++) {
    const y = 1 - (2 * (k + 0.5)) / n, s = Math.sqrt(1 - y * y), t = k * 2.399963;
    d.set(s * Math.cos(t), y, s * Math.sin(t));
    if (d.y > 0.55 || d.angleTo(LIME_NUB) < 0.2 + LIME_PIT.radius + 0.05) continue;
    out.push(skinPatch(3, d, LIME_PIT.radius, () => 1, 2, 10, j => (j === 0 ? LIME_PIT.dark : LIME_PIT.rim)));
  }
  return out;
}

/**
 * Normals pointing out from a point inside a small part, so the same corner always has the same normal and its
 * inflated ink outline (kit3d/paint.ts `inflate`) closes round it with no cracks or dark horns at its edges.
 */
function closedNormals(g: BufferGeometry, centre: Vector3): BufferGeometry {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), v = new Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).sub(centre).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g;
}

/**
 * A short stalk standing up out of the dimple, its top at radius 0.99 (a little below the skin's top plus 0.015 when
 * that is lower). Its normals point out from its middle, so its ink closes cleanly round the top (splash p1.20 review).
 */
const stalkGeometry = (colour: string, thick = 1, top = FRUIT_BODY, tall = 0.14) => {
  const y = Math.min(0.99, top + 0.015) - tall / 2;
  return facets(closedNormals(new CylinderGeometry(0.05 * thick, 0.07 * thick, tall, 6).translate(0, y, 0), new Vector3(0, y, 0)), () => colour);
};

/** A lime's pale nub on its front (`LIME_NUB`): a small point, its tip at radius 0.995, on a pale round patch of rind. */
export const LIME_NUB_COLOURS = { tip: '#C2B04A', patch: '#D5E07A' } as const;
const limeNub = (): BufferGeometry[] => {
  const g = new ConeGeometry(0.1, 0.09, 8).translate(0, 0.995 - 0.045, 0).applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), LIME_NUB));
  return [facets(closedNormals(g, LIME_NUB.clone().multiplyScalar(0.93)), () => LIME_NUB_COLOURS.tip), skinPatch(3, LIME_NUB, 0.2, () => 1, 2, 12, () => LIME_NUB_COLOURS.patch)];
};

/** The fruit's stalks, leaves and calyx. */
export const FRUIT_PARTS = { stalk: '#6B4A2B', leaf: '#3F8A3A', rib: '#7DBE5C', calyx: '#A6D166', limeLeaf: '#2F6B2A', limeRib: '#1E4A1F' } as const;

/**
 * A whole fruit of one look, radius 1, facing the camera (+z). Each look has something at its stalk end that shows at
 * phone size (splash p1.20): the papaya its thick stalk, the mango a stalk and a leaf, the star apple a stalk in a
 * five-pointed green calyx, and the lime a stalk and a dark leaf. Every point lies within radius 1.
 */
export function fruitGeometry(look: number): BufferGeometry {
  const skin = SKINS[look] ?? SKINS[0], c = FRUIT_PARTS;
  const body = facets(bodyGeometry(look), (x, y, z) => {
    const r = Math.hypot(x, y, z) || 1, ny = y / r, nx = x / r, nz = z / r, az = azimuth(nx, nz);
    switch (look) {
      // Papaya: an orange skin turning green toward the stalk, with deep ribs from stalk to tip that show without colour.
      // Every edge lies on the body's grid (a ring or a 15° meridian), so none is a sawtooth.
      case 0: return ny > RING(5) ? '#9DBF3A' : rib(nx, nz, 8) ? '#A9501A' : ny > RING(6) ? '#D7A23A' : skin;
      // Mango: golden, with a red blush on its back cheek, orange round it, and green at the shoulder.
      case 1: return ny > RING(4) ? '#8DB542' : Math.abs(az) >= 105 && ny > RING(10) ? '#E8603C' : Math.abs(az) >= 75 && ny > RING(9) ? '#F09A3E' : skin;
      // Star apple: deep purple with a soft shine, darker underneath.
      case 2: return az >= 105 && ny > RING(5) && ny < RING(2) ? '#B98ADB' : ny < RING(11) ? '#7F4AA3' : skin;
      // Lime: green with a pale shine; its round dimples are raised patches on the rind (`limePits`).
      default: return ny > RING(6) && az >= 90 ? '#9AD567' : skin;
    }
  });
  const parts = [body];
  // The leaves lie toward the camera's side (+z), a little to the right, so a fruit rising shows one.
  const front = new Vector3(0.45, 0, 1);
  if (look === 0) parts.push(stalkGeometry(c.stalk, 2, FRUIT_BODY, 0.28));
  if (look === 1) parts.push(stalkGeometry(c.stalk, 1, MANGO.top), leafGeometry(1, front, 0.78, 0.4, c.leaf, c.rib));
  if (look === 2) parts.push(calyxGeometry(2, 0.68, c.calyx), stalkGeometry(c.stalk));
  if (look === 3) parts.push(stalkGeometry(c.stalk, 0.8), leafGeometry(3, front, 0.62, 0.32, c.limeLeaf, c.limeRib), ...limeNub(), ...limePits());
  const fruit = merge(parts);
  // The mango leans, its stalk to one side and its beak to the other. Turning a geometry rescales its normals to unit
  // length, so each keeps its own length (a leaf's `FLUSH`, which keeps its ink flush with the body's).
  if (look !== 1) return fruit;
  const n = fruit.getAttribute('normal'), lengths = Array.from({ length: n.count }, (_, i) => Math.hypot(n.getX(i), n.getY(i), n.getZ(i)));
  fruit.rotateZ(MANGO.lean);
  for (let i = 0; i < n.count; i++) n.setXYZ(i, n.getX(i) * lengths[i], n.getY(i) * lengths[i], n.getZ(i) * lengths[i]);
  return fruit;
}

/**
 * The puffer fish's own colours (splash p2.01): a deep blue back, a cream face and belly, pale blue
 * spikes that stand out against the back, teal fins, rosy cheeks and a dark face. As the camera sees it, it stays at
 * least 15 CIEDE2000 from every fruit, basket and weather under every sky (tests/splash-trial-colours.test.ts), and it
 * reads as a fish of its own (tests/splash-puffer-look.test.ts).
 */
export const PUFFER_COLOURS = {
  back: '#1F5BBA', belly: '#F2EFE4', spike: '#6CB2F2', spikeLow: '#4F92D6', fin: '#35C2B4', cheek: '#F08A96', face: '#1E2A36', mouth: '#B44A5A',
} as const;
/** The puffer fish's round body inside its spikes and fins, at radius 1: they reach out to 0.99 around it. */
export const PUFFER_CORE = 0.74;
/** How far the puffer fish is turned toward the viewer's right, so its face and its tail both show (radians). */
export const PUFFER_YAW = 0.35;
/** The most it rocks either way as it flies (radians): it never tumbles, so its face never turns away. */
export const PUFFER_ROCK = 0.2;
/**
 * The most a sliced, puffed puffer fish rolls either way as it sinks back into the sea (radians), about 38°: with the slight
 * lean its turn toward the viewer gives its face, its grumpy face stays upright to within 45°, so a child still reads "I cut
 * the fish, he's cross".
 */
export const PUFF_ROLL = 0.66;
/** Where the puffer fish's spikes point: spread evenly round it, leaving its face and its tail clear. */
const SPIKE_COUNT = 34;
/** The cream face's oval on the front of the body (before the turn): its half-width, half-height and the height of its middle. */
const FACE = { x: 0.44, y: 0.36, at: 0.04 } as const;
/** Whether a point on the body (before the turn) is its cream face or belly: the face's oval, and its underside. */
const pale = (x: number, y: number, z: number) => y < -0.62 || (z > 0.4 && Math.hypot(x / FACE.x, (y - FACE.at) / FACE.y) < 1);
/** The point of the face's oval at (u, v) of its unit circle, on a body of radius `r`, before the turn. */
const faceAt = (u: number, v: number, r: number) => {
  const x = FACE.x * u, y = FACE.at + FACE.y * v;
  return new Vector3(x, y, Math.sqrt(r * r - x * x - y * y));
};
const YAW = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), PUFFER_YAW);
/** The face's rim as the camera sees it, turned toward the viewer's right and grown by `grow` about its middle (x, y). */
function faceRim(r: number, grow: number): Vector2[] {
  const rim: Vector2[] = [], middle = new Vector2();
  for (let k = 0; k < 64; k++) {
    const a = (k / 64) * Math.PI * 2, p = faceAt(Math.cos(a), Math.sin(a), r).applyQuaternion(YAW);
    rim.push(new Vector2(p.x, p.y));
    middle.add(rim[k]);
  }
  middle.divideScalar(rim.length);
  return rim.map(p => p.sub(middle).multiplyScalar(grow).add(middle));
}
/** Whether (x, y) is inside the closed outline `rim`. */
function inside(rim: readonly Vector2[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = rim.length - 1; i < rim.length; j = i++) {
    const a = rim[i], b = rim[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

/**
 * The puffer fish's outline-making shape, radius 1, facing +z with its tail to −x: a round body of `core` radius, soft
 * spikes all round it (their tips at 0.99), a forked tail fin, a fin on top and a fin each side, every point within
 * radius 1. Its colours: the back deep blue, the belly cream. No spike stands on its face: a spike any part of which,
 * as the camera sees it, would lie on the face (grown a little, for the spike's own ink) is left out.
 */
function pufferShape(core: number): BufferGeometry[] {
  const c = PUFFER_COLOURS;
  const parts: BufferGeometry[] = [facets(new SphereGeometry(core, 32, 22), (_x, y) => (y < -0.62 ? c.belly : c.back))];
  const up = new Vector3(0, 1, 0), dir = new Vector3(), turn = new Quaternion(), seen = new Vector3(), rim = faceRim(core, 1.15);
  const length = 0.99 - (core - 0.04);
  for (let k = 0; k < SPIKE_COUNT; k++) {
    // An even spread (a Fibonacci sphere), skipping the front, the tail and any spike over the face.
    const y = 1 - (2 * (k + 0.5)) / SPIKE_COUNT, ring = Math.sqrt(1 - y * y), a = k * Math.PI * (3 - Math.sqrt(5));
    dir.set(Math.cos(a) * ring, y, Math.sin(a) * ring);
    if ((dir.z > 0.55 && dir.y < 0.6) || dir.x < -0.75) continue;
    const spike = new ConeGeometry(0.13, length, 6).translate(0, core - 0.04 + length / 2, 0).applyQuaternion(turn.setFromUnitVectors(up, dir));
    const p = spike.getAttribute('position');
    let onFace = false;
    for (let i = 0; i < p.count && !onFace; i++) {
      seen.fromBufferAttribute(p, i).applyQuaternion(YAW);
      onFace = seen.z > 0 && inside(rim, seen.x, seen.y);
    }
    if (onFace) { spike.dispose(); continue; }
    const colour = pale(dir.x, dir.y, dir.z) ? c.spikeLow : c.spike;
    parts.push(facets(spike, () => colour));
  }
  const fin = () => c.fin;
  // The forked tail and the fin on top: flat fins, set back by the fish's turn so that, turned, they lie flat across the
  // screen at their full size. The tail fans out from the back of the body, its two lobes reaching 0.98.
  parts.push(facets(flatFin([[0, 0.1], [-0.3, 0.3], [-0.27, 0.08], [-0.25, 0], [-0.27, -0.08], [-0.3, -0.3], [0, -0.1]]).translate(-0.64, 0, 0).rotateY(-PUFFER_YAW), fin));
  parts.push(facets(flatFin([[-0.2, 0], [0.12, 0], [-0.02, 0.1], [-0.3, 0.27]]).translate(0, 0.68, 0).rotateY(-PUFFER_YAW), fin));
  // A small fin each side, below the face.
  for (const side of [1, -1]) parts.push(facets(new SphereGeometry(1, 8, 5).scale(0.2, 0.1, 0.05).rotateZ(-side * 0.35).translate(side * 0.72, -0.16, 0.2), fin));
  return parts;
}
/**
 * The puffer fish's body with its cream face: its shape, and the face's oval laid just proud of the body's front, its rim
 * a smooth curve of 48 points. Four rings are the fewest whose flat triangles all stay outside the body's sphere at this
 * lift (three dip under it in their middles), so the face is 384 triangles. The face has no ink of its own: the outline
 * is the shape's (pufferInkGeometry).
 */
function pufferBody(core: number): BufferGeometry[] {
  const r = core + 0.006, face = new RingGeometry(0, 1, 48, 4), p = face.getAttribute('position'), at = new Vector3();
  for (let i = 0; i < p.count; i++) { at.copy(faceAt(p.getX(i), p.getY(i), r)); p.setXYZ(i, at.x, at.y, at.z); }
  face.computeVertexNormals();
  return [...pufferShape(core), facets(face, () => PUFFER_COLOURS.belly)];
}
/**
 * An ink outline that hugs `g`: a copy pushed out by `d` along normals smoothed over every corner that meets at a point,
 * so the faces of a spike or a thin fin stay joined and no line comes loose from it (kit3d's inflate pushes each face out
 * along its own normal, which opens the sharp edges of spikes and fins into separate slivers).
 */
export function hugging(g: BufferGeometry, d: number): BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g, p = geo.getAttribute('position'), key = (i: number) => `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
  const sums = new Map<string, Vector3>(), a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), e1 = new Vector3(), e2 = new Vector3();
  for (let i = 0; i + 2 < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    n.subVectors(c, b).cross(e1.subVectors(a, b));
    if (n.lengthSq() < 1e-14) continue;
    n.normalize();
    // Each corner adds the face's normal weighted by its angle there, so how a face is cut into triangles does not matter.
    const corners: [Vector3, Vector3, Vector3, number][] = [[a, b, c, i], [b, c, a, i + 1], [c, a, b, i + 2]];
    for (const [at, next, prev, k] of corners) {
      const angle = e1.subVectors(next, at).angleTo(e2.subVectors(prev, at)), id = key(k);
      (sums.get(id) ?? sums.set(id, new Vector3()).get(id)!).addScaledVector(n, angle);
    }
  }
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const m = sums.get(key(i));
    if (m && m.lengthSq() > 1e-12) n.copy(m).normalize(); else n.set(0, 0, 0);
    out[i * 3] = p.getX(i) + n.x * d; out[i * 3 + 1] = p.getY(i) + n.y * d; out[i * 3 + 2] = p.getZ(i) + n.z * d;
  }
  const ink = new BufferGeometry();
  ink.setAttribute('position', new Float32BufferAttribute(out, 3));
  ink.computeVertexNormals();
  ink.computeBoundingSphere();
  return ink;
}
/** A flat fin through the given outline (x, y), 0.08 thick, centred on z = 0. */
function flatFin(outline: readonly (readonly [number, number])[]): BufferGeometry {
  const shape = new Shape(outline.map(([x, y]) => new Vector2(x, y)));
  return new ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: false }).translate(0, 0, -0.04);
}
/** Lays a face feature built at z = 0 onto the body of radius `r`, `lift` proud of it: every point follows the body's curve, so no part of it sinks into the face or stands off it. */
function alongFace(g: BufferGeometry, r: number, lift: number): BufferGeometry {
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, p.getZ(i) + Math.sqrt(Math.max(0, r * r - x * x - y * y)) + lift); }
  g.computeVertexNormals();
  return g;
}
/** Turns a puffer fish built facing +z toward the viewer's right, so its face and tail both show, and merges it. */
const turned = (parts: BufferGeometry[]) => merge(parts).rotateY(PUFFER_YAW);

/**
 * The sleepy puffer fish, radius 1: the puffer fish's body with a sleeping face on its cream front: big closed eyes,
 * two rosy cheeks and a small, soft "o" of a mouth.
 */
export function pufferGeometry(): BufferGeometry {
  const c = PUFFER_COLOURS, r = PUFFER_CORE, parts = pufferBody(r);
  // Closed, sleepy eyes, each following the face's curve.
  for (const side of [-1, 1]) parts.push(facets(alongFace(new TorusGeometry(0.15, 0.035, 5, 16, Math.PI).rotateZ(Math.PI).translate(side * 0.24, 0.2, 0), r, 0.02), () => c.face));
  // Rosy cheeks, and a small, soft "o" of a mouth.
  for (const side of [-1, 1]) parts.push(facets(alongFace(new SphereGeometry(1, 8, 5).scale(0.11, 0.07, 0.03).translate(side * 0.4, -0.04, 0), r, 0.01), () => c.cheek));
  parts.push(facets(alongFace(new SphereGeometry(1, 12, 6).scale(0.045, 0.055, 0.02).translate(0, -0.14, 0), r, 0.012), () => c.mouth));
  return turned(parts);
}
/** The sleepy puffer fish's ink outline: hugging its shape (body, spikes and fins), thickness INK. */
export const pufferInkGeometry = () => hugging(turned(pufferShape(PUFFER_CORE)), INK);
/** The puffed puffer fish's ink outline: hugging its fuller shape, thickness INK. */
export const puffedInkGeometry = () => hugging(turned(pufferShape(PUFFER_CORE + 0.02)), INK);

/**
 * One half of a split fruit, radius 1: its inside, a flat half-disc facing the camera (+z) at z = 0, the half's
 * nearest point, with its rind round the edge, and its skin as a dome behind. The cut edge lies along +x, so a half
 * turned by the swipe's angle has its cut along the swipe.
 */
export function halfGeometry(look: number): BufferGeometry {
  const inside = INSIDES[look] ?? INSIDES[0], skin = SKINS[look] ?? SKINS[0];
  const face = [
    facets(new RingGeometry(0.9, 1, 20, 1, 0, Math.PI), () => inside.rind),
    facets(new RingGeometry(0.34, 0.9, 20, 2, 0, Math.PI), (x, y) => inside.flesh[sector(x, y, inside.wedges * 2) % 2]),
    facets(new CircleGeometry(0.34, 14, 0, Math.PI), (x, y) => inside.core[inside.seeds > 1 && Math.hypot(x, y) > 0.12 ? sector(x, y, inside.seeds) % 2 : 0]),
  ];
  // The skin's dome, behind the face (z ≤ 0, y ≥ 0), and the flat cut underneath it.
  const dome = facets(new SphereGeometry(1, 20, 7, Math.PI, Math.PI, 0, Math.PI / 2).scale(1, 1, 0.7), (_x, y) => (y > 0.7 ? '#FFFFFF' : skin));
  const base = facets(new CircleGeometry(1, 20, Math.PI, Math.PI).rotateX(Math.PI / 2).scale(1, 1, 0.7), () => inside.flesh[0]);
  return merge([...face, dome, base]);
}

/** The woven basket's size at the sideways view's scale, in H: the mouth's radius and the depth below it. */
export const BASKET_MOUTH = 0.052, BASKET_DEPTH = 0.058, BASKET_HANDLE = 0.046;
/**
 * The woven basket, mouth centred on the origin, in H at the sideways view's scale: woven sides, a rim, a handle. A
 * design (three/basketLook.ts) changes only the colours: every design is this same basket, so none widens it.
 */
export function basketGeometry(design: BasketDesign = BASKET_DESIGNS.island): BufferGeometry {
  const d = design;
  const sides = facets(new CylinderGeometry(BASKET_MOUTH, BASKET_MOUTH * 0.72, BASKET_DEPTH, 18, 4, true).translate(0, -BASKET_DEPTH / 2, 0),
    (x, y, z) => d.sides[(sector(x, z, 18) + Math.floor((-y / BASKET_DEPTH) * 4)) % 2 ? 0 : 1]);
  const inside = facets(new CircleGeometry(BASKET_MOUTH * 0.95, 18).rotateX(-Math.PI / 2).translate(0, -0.004, 0), () => d.inside);
  const bottom = facets(new CircleGeometry(BASKET_MOUTH * 0.72, 18).rotateX(Math.PI / 2).translate(0, -BASKET_DEPTH, 0), () => d.bottom);
  const rim = facets(new TorusGeometry(BASKET_MOUTH, 0.006, 5, 24).rotateX(Math.PI / 2), (x, _y, z) => d.rim[sector(x, z, 24) % 2 ? 0 : 1]);
  const handle = facets(new TorusGeometry(BASKET_MOUTH * 0.88, 0.0048, 5, 14, Math.PI), (x, y) => d.handle[sector(x, y, 14) % 2 ? 0 : 1]);
  return merge([sides, inside, bottom, rim, handle]);
}

/** How far back the lagoon's water and sky reach, in H. */
export const WATER_FAR = 44, SKY_AT = -45;
/** The water's colour at a vertex under a sky: shallow near the shore, deep far out (three/sky.ts). */
export const waterColour = (sky: LagoonSky): ColourAt => (_x, _y, z) => stepAt(sky.water, -z);
/** The sky's colour at a vertex: by height on its far plane. */
export const skyColour = (sky: LagoonSky): ColourAt => (_x, y) => stepAt(sky.sky, y);
/** The far islands' and reef's colour at a face's middle: the reef's line of foam, or an island's sunlit top or shaded side. */
export const horizonColour = (sky: LagoonSky): ColourAt => (x, y, z) => (Math.abs(z + 12) <= 0.3 && y < 0.02 ? sky.reef : y > (x < 5 ? 0.84 : 1.2) ? sky.isle[0] : sky.isle[1]);
/** The lagoon's water: a wide sheet on the waterline (y = 0), shallow turquoise near the shore, deep blue far out. */
export function waterGeometry(near: number, sky: LagoonSky = LAGOON_SKIES.day): BufferGeometry {
  const length = WATER_FAR + near;
  const g = new PlaneGeometry(600, length, 1, 24).rotateX(-Math.PI / 2).translate(0, 0, (near - WATER_FAR) / 2);
  return shaded(g, waterColour(sky));
}
/** The sky behind the lagoon: pale at the horizon, bluer overhead. */
export function skyGeometry(sky: LagoonSky = LAGOON_SKIES.day): BufferGeometry {
  const g = new PlaneGeometry(600, 170, 1, 17).translate(0, 75, SKY_AT);
  return shaded(g, skyColour(sky));
}
/** Two low green islands on the horizon and a line of reef foam: our own lagoon. */
export function horizonGeometry(sky: LagoonSky = LAGOON_SKIES.day): BufferGeometry {
  const isle = (x: number, z: number, w: number, h: number) => new SphereGeometry(1, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(w, h, 2).translate(x, 0, z);
  const reef = new PlaneGeometry(600, 0.5, 1, 1).rotateX(-Math.PI / 2).translate(0, 0.01, -12);
  return merge([isle(-6, -36, 7, 1.4), isle(15, -40, 9, 2), reef].map(g => facets(g, horizonColour(sky))));
}
/**
 * The sandbar under the Islander's feet: a low round bank 1 across, its top flat at y = 0 and `SHORE_TOP` across, its
 * sides sloping down to the water (splash p1.20: flat, so the Islander's shadow lies on it, never above it). LagoonWorld
 * stretches it to the place's width and, front to back, past the shadow.
 */
export const SHORE_TOP = 0.84;
export function shoreGeometry(): BufferGeometry {
  return facets(new CylinderGeometry(SHORE_TOP / 2, 0.5, 0.06, 24, 1).translate(0, -0.03, 0), (_x, y) => (y > -0.001 ? '#F1DDB0' : '#E2C48B'));
}
/** A missed fruit's splash on the water: a ring of spray, 1 across. */
export function sprayGeometry(): BufferGeometry {
  return facets(new RingGeometry(0.3, 0.5, 14, 1, 0, Math.PI), () => '#EAFBFF');
}

/** The tail stock's radius where it meets his body and where it meets the flukes (his length 1). */
export const TAIL_STOCK = { body: 0.07, flukes: 0.022 } as const;
/**
 * Flip's flukes (splash p1.25, his length 1, nose +x): two lobes, flat across his tail (x along him, z to his sides),
 * each sweeping back and out from the tail stock's end to a pointed tip, their trailing edges curving in to a notch in
 * the middle. The old flukes were one flattened ellipsoid, and any roll showed a round knob. `FLUKES.lobe` is one lobe's
 * outline, root to tip and back to the notch, for the +z side (the −z lobe is its mirror); `thick` is how thick they
 * are, `y` the height of their middle as `flukesGeometry` lays them out flat. Every point is behind the tail stock's
 * own test span (x < −0.57).
 */
export const FLUKES = {
  lobe: [[-0.58, 0], [-0.6, 0.045], [-0.632, 0.1], [-0.672, 0.148], [-0.725, 0.175], [-0.718, 0.142], [-0.7, 0.098], [-0.676, 0.052], [-0.646, 0]] as const,
  thick: 0.016, y: 0.005,
} as const;
/** The tip of the +z lobe and the notch, from `FLUKES.lobe`. */
export const FLUKE_TIP = FLUKES.lobe[4], FLUKE_NOTCH = FLUKES.lobe[FLUKES.lobe.length - 1];
/** The flukes laid out flat, their planform across his tail at height `FLUKES.y`: the shape, before `TAIL` sets them on him. */
export function flukesGeometry(): BufferGeometry {
  const lobe = FLUKES.lobe, outline: [number, number][] = [];
  // Round the planform: the +z lobe root to notch, then the −z lobe back from the notch to the root.
  for (const [x, z] of lobe) outline.push([x, z]);
  for (let i = lobe.length - 2; i > 0; i--) outline.push([lobe[i][0], -lobe[i][1]]);
  const shape = new Shape(outline.map(([x, z]) => new Vector2(x, z)));
  // Extruded along +z, then turned so the planform lies across his tail (shape y → world z) and its thickness is up.
  const g = new ExtrudeGeometry(shape, { depth: FLUKES.thick, bevelEnabled: false, curveSegments: 1, steps: 1 });
  g.rotateX(Math.PI / 2).translate(0, FLUKES.y + FLUKES.thick / 2, 0);
  return g;
}
/**
 * How his tail is set on him (splash p1.25 round 2, the lead's look at #690). Seen from the side, as the camera always
 * sees him, flukes lying flat across his tail are edge-on: at rest and in the level cheer leap they were a thin forked
 * stub, a second beak. So the flukes are turned `roll` about his tail's line, the same way his own roll turns him (they
 * add, so where he rolls most they face the camera most), and from the side their two lobes spread above and below
 * the stock with the notch between them. And the stock rises `lift` from where it leaves his body (x −0.3, y 0.005) to
 * where it meets the flukes (x −0.6), so resting in the waves, bobbing and rocking, his tail's end stays above the
 * water and the lobes stay one piece with him.
 */
export const TAIL = { roll: 0.45, lift: 0.065, from: [-0.3, 0.005], to: -0.6 } as const;
export type TailSet = { readonly roll: number; readonly lift: number };
/** The tail stock's line, from his body to the flukes' root, for a tail set `t`: its end and its slope (radians). */
export function tailLine(t: TailSet = TAIL) {
  const [x0, y0] = TAIL.from, run = x0 - TAIL.to;
  return { from: { x: x0, y: y0 }, root: { x: TAIL.to, y: y0 + t.lift }, slope: Math.atan2(t.lift, run), length: Math.hypot(run, t.lift) };
}
/** The tail stock and the flukes, set on him as `t` says. */
function tailGeometry(t: TailSet, skin: (x: number, y: number) => string, back: string): BufferGeometry[] {
  const line = tailLine(t), a = line.slope;
  // The stock, along its line: a cylinder's +y (its slim end) turned to point back along him and up by the slope.
  const stock = new CylinderGeometry(TAIL_STOCK.flukes, TAIL_STOCK.body, line.length, 10).rotateZ(Math.PI / 2 - a)
    .translate((line.from.x + line.root.x) / 2, (line.from.y + line.root.y) / 2, 0);
  // The flukes, turned about the stock's end: rolled about his line, then tipped up along the stock.
  const flukes = flukesGeometry().translate(-TAIL.to, -FLUKES.y, 0).rotateX(t.roll).rotateZ(-a).translate(line.root.x, line.root.y, 0);
  return [facets(stock, skin), facets(flukes, () => back)];
}

/**
 * Flip's body without his face (his length 1, nose +x, back up): body, tail stock, beak, flukes, fin and flippers.
 * `tail` sets his tail (`TAIL`); a test passes another to draw the tail as it was.
 */
export function flipBodyGeometry(tail: TailSet = TAIL): BufferGeometry {
  const c = FLIP_COLOURS;
  const skin = (_x: number, y: number) => (y > 0.035 ? c.back : y < -0.045 ? c.belly : c.flank);
  const parts: BufferGeometry[] = [
    facets(new SphereGeometry(1, 18, 10).scale(0.4, 0.12, 0.1), skin),
    // The tail stock, tapering from the body to the flukes (splash p1.21: slim where it meets them, never a hammer),
    // with the flukes, two swept lobes with a notch between them (splash p1.25, `TAIL`), and the beak, its root sunk
    // in the body (no rim stands out where it joins, so the smile lies on it cleanly) and its tip where it always was.
    ...tailGeometry(tail, skin, c.back),
    facets(new CylinderGeometry(0.018, 0.04, 0.18, 8).rotateZ(-Math.PI / 2).translate(0.44, -0.02, 0), (_x, y) => (y > -0.02 ? c.back : c.belly)),
    // The curved dorsal fin.
    facets(new ConeGeometry(0.07, 0.15, 4).scale(1, 1, 0.2).rotateZ(0.5).translate(-0.04, 0.17, 0), () => c.back),
  ];
  // A flipper on each side.
  for (const side of [1, -1]) parts.push(facets(new SphereGeometry(1, 8, 4).scale(0.09, 0.02, 0.04).rotateZ(0.5).translate(0.15, -0.08, 0.075 * side), () => c.back));
  return merge(parts);
}

/**
 * Flip's face (splash p1.20 home-thread review): an eye, its glint and a smile on each side, each a thin patch laid on
 * his skin, never a shape standing off it. Each mark is drawn on his side (x along him, y up) and laid onto his body's
 * own facets from that side, then lifted `FLIP_FACE_LIFT` off them (the glint is part of the eye's own patch, never
 * stacked on it), so turned any way he rolls or pitches, the marks on his far side stay behind his body, and at his
 * outline nothing shows past it but the lift (0.08% of his length, about a fifth of a point at 1280 × 800). They
 * stand far enough off his skin for the depth buffer to keep them in front at his distance (7.2 H from the eye,
 * about ten times its step there). The smile curves up toward the eye, below the beak's root.
 */
export const FLIP_FACE_LIFT = 0.0008;
export const FLIP_EYE = { x: 0.27, y: 0.02, r: 0.02 } as const, FLIP_GLINT = { x: 0.277, y: 0.028, r: 0.007 } as const;
export const FLIP_SMILE = { x: 0.372, y: 0.004, r: 0.03, from: Math.PI * 1.12, to: Math.PI * 1.88, width: 0.009 } as const;

/** Marks drawn on Flip's side `side` (+1 toward +z) at points (x, y), laid on `body`'s facets and lifted `lift` off them, wound to face out. */
function onFlip(body: Mesh, side: number, points: [number, number][], triangles: [number, number, number][], lift: number): BufferGeometry {
  const ray = new Raycaster(), from = new Vector3(), dir = new Vector3(0, 0, -side);
  const at = points.map(([x, y]) => {
    ray.set(from.set(x, y, side), dir);
    const hit = ray.intersectObject(body, false)[0];
    if (!hit?.face) throw new Error(`Flip's face mark at (${x}, ${y}) misses his body`);
    const n = hit.face.normal.clone();
    if (n.z * side < 0) n.negate();
    return { p: hit.point.clone().addScaledVector(n, lift), n };
  });
  const pos: number[] = [], nor: number[] = [], e1 = new Vector3(), e2 = new Vector3(), n = new Vector3();
  for (const [a, b, c] of triangles) {
    n.crossVectors(e1.subVectors(at[b].p, at[a].p), e2.subVectors(at[c].p, at[a].p));
    for (const i of n.z * side >= 0 ? [a, b, c] : [a, c, b]) { pos.push(at[i].p.x, at[i].p.y, at[i].p.z); nor.push(at[i].n.x, at[i].n.y, at[i].n.z); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  return g;
}
/** A round disc on Flip's side round (x, y), `r` across, in rings, for his eye. */
function flipDisc(body: Mesh, side: number, d: { x: number; y: number; r: number }, lift: number): BufferGeometry {
  const rings = 5, steps = 18, pts: [number, number][] = [[d.x, d.y]], tris: [number, number, number][] = [];
  for (let j = 1; j <= rings; j++) for (let i = 0; i < steps; i++) { const a = (i / steps) * Math.PI * 2; pts.push([d.x + (d.r * j * Math.cos(a)) / rings, d.y + (d.r * j * Math.sin(a)) / rings]); }
  const id = (j: number, i: number) => (j === 0 ? 0 : 1 + (j - 1) * steps + (i % steps));
  for (let i = 0; i < steps; i++) tris.push([0, id(1, i), id(1, i + 1)]);
  for (let j = 1; j < rings; j++) for (let i = 0; i < steps; i++) tris.push([id(j, i), id(j + 1, i), id(j + 1, i + 1)], [id(j, i), id(j + 1, i + 1), id(j, i + 1)]);
  return onFlip(body, side, pts, tris, lift);
}
/** The smile on Flip's side: a narrow band along an arc, curving up at both ends. */
function flipSmile(body: Mesh, side: number): BufferGeometry {
  const s = FLIP_SMILE, n = 18, pts: [number, number][] = [], tris: [number, number, number][] = [];
  for (let k = 0; k <= n; k++) {
    const a = s.from + ((s.to - s.from) * k) / n;
    for (const r of [s.r - s.width / 2, s.r + s.width / 2]) pts.push([s.x + r * Math.cos(a), s.y + r * Math.sin(a)]);
  }
  for (let k = 0; k < n; k++) tris.push([2 * k, 2 * k + 1, 2 * k + 3], [2 * k, 2 * k + 3, 2 * k + 2]);
  return onFlip(body, side, pts, tris, FLIP_FACE_LIFT);
}

/**
 * Flip's own colours (each sky tints them, three/sky.ts): his silver-blue back, paler flanks, near-white belly, his
 * eye and smile, and his outline. His back stays light enough to stand out against the lagoon's teal water behind him
 * (splash p1.20; the water there is darker than his back, flanks and belly under every sky), each step from back to
 * belly clear, so he reads as one rounded body. The outline is a deeper slate blue round his whole silhouette
 * (`flipOutline`), so his pale belly and flanks keep an edge against the pale day sky; the day's dark ink still keeps
 * 3:1 on all of it (tests/splash-lagoon-sky.test.ts).
 */
export const FLIP_COLOURS = { back: '#BED7E8', flank: '#D8E7F0', belly: '#F7FBFD', eye: '#5A7E99', glint: '#FFFFFF', outline: '#4F7C98' } as const;
/** How far Flip's outline stands out round him, as a share of his length (about 3 pt on a 390 pt phone). */
export const FLIP_OUTLINE = 0.012;
/**
 * Flip's outline: his body pushed out `FLIP_OUTLINE` along its smoothed normals (each corner's normals averaged where
 * the parts' seams split them, so the shell has no cracks) and turned inside out, so only its far inside shows, a rim
 * round his silhouette and nowhere in front of him. Part of his one mesh, on his own material and clipped at the water.
 */
export function flipOutline(body: BufferGeometry): BufferGeometry {
  const g = body.index ? body.toNonIndexed() : body.clone(), p = g.getAttribute('position'), n = g.getAttribute('normal');
  const key = (i: number) => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`, sum = new Map<string, Vector3>();
  for (let i = 0; i < p.count; i++) { const k = key(i), v = sum.get(k) ?? new Vector3(); sum.set(k, v.add(new Vector3(n.getX(i), n.getY(i), n.getZ(i)))); }
  const pos = new Float32Array(p.count * 3), nor = new Float32Array(p.count * 3);
  for (let t = 0; t < p.count; t += 3) {
    // Reversed winding: each triangle's corners 0, 2, 1.
    [t, t + 2, t + 1].forEach((i, k) => {
      const d = sum.get(key(i))!.clone().normalize(), o = (t + k) * 3;
      pos[o] = p.getX(i) + d.x * FLIP_OUTLINE; pos[o + 1] = p.getY(i) + d.y * FLIP_OUTLINE; pos[o + 2] = p.getZ(i) + d.z * FLIP_OUTLINE;
      nor[o] = -d.x; nor[o + 1] = -d.y; nor[o + 2] = -d.z;
    });
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  return facets(out, () => FLIP_COLOURS.outline);
}
/**
 * Flip, our own wild spinner dolphin, 1 long nose (+x) to flukes, his back up: a long body, a slim beak, a curved
 * dorsal fin, two flippers, flat flukes, an outline round all of him (`flipOutline`), and on each side an eye with a
 * glint and a smile that never changes, laid on his skin (`flipBodyGeometry`, `onFlip`). Flat-coloured facets on an unlit material, so each sky sets his colours
 * exactly. Every point is within 0.25 of his body's line, so turned any way about it he stays within that of his
 * middle's depth.
 */
export function dolphinGeometry(tail: TailSet = TAIL): BufferGeometry {
  const c = FLIP_COLOURS, body = flipBodyGeometry(tail), mesh = new Mesh(body), parts: BufferGeometry[] = [body, flipOutline(body)];
  for (const side of [1, -1]) {
    // The eye, its glint the faces whose middles fall in the glint's round.
    parts.push(facets(flipDisc(mesh, side, FLIP_EYE, FLIP_FACE_LIFT), (x, y) => (Math.hypot(x - FLIP_GLINT.x, y - FLIP_GLINT.y) <= FLIP_GLINT.r ? c.glint : c.eye)));
    parts.push(facets(flipSmile(mesh, side), () => c.eye));
  }
  return merge(parts);
}

/**
 * The puffer fish puffed up and grumpy, just sliced, radius 1: the same fish, its body rounder and fuller inside the
 * same spikes, fins and colours, its eyes open under low cross brows, and a frown. It rolls back into the sea
 * (LagoonWorld.ts).
 */
export function puffedGeometry(): BufferGeometry {
  const c = PUFFER_COLOURS, r = PUFFER_CORE + 0.02, parts = pufferBody(r);
  for (const side of [-1, 1]) {
    // Open eyes, each with a dark pupil, under a brow slanting down toward the middle, all following the face's curve.
    parts.push(facets(alongFace(new SphereGeometry(0.14, 8, 6).scale(1, 1, 0.5).translate(0.26 * side, 0.18, 0), r, -0.03), () => '#F4F8FA'));
    parts.push(facets(alongFace(new SphereGeometry(0.065, 6, 4).scale(1, 1, 0.5).translate(0.24 * side, 0.16, 0), r, 0.03), () => c.face));
    parts.push(facets(alongFace(new CylinderGeometry(0.032, 0.032, 0.26, 5).rotateZ(Math.PI / 2 + 0.45 * side).translate(0.25 * side, 0.4, 0), r, 0.01), () => c.face));
  }
  // The frown.
  parts.push(facets(alongFace(new TorusGeometry(0.11, 0.028, 4, 12, Math.PI).translate(0, -0.22, 0), r, 0.01), () => c.face));
  return turned(parts);
}

/** One weather piece, flat, facing the camera, at its drawn size in H (three/sky.ts). */
export function weatherGeometry(weather: keyof typeof WEATHER_LOOKS): BufferGeometry {
  const { shape, size: [w, h] } = WEATHER_LOOKS[weather];
  const byShape: Record<WeatherShape, () => BufferGeometry> = {
    streak: () => new PlaneGeometry(w, h),
    flake: () => new CircleGeometry(w / 2, 6),
    sliver: () => new CircleGeometry(0.5, 8).scale(w, h, 1),
    dot: () => new CircleGeometry(w / 2, 8),
  };
  const g = byShape[shape]();
  if (g.getAttribute('uv')) g.deleteAttribute('uv');
  return g;
}

/** A drop of juice from a sliced fruit: a small flat disc, 1 across, coloured per drop by its fruit's inside. */
export function juiceGeometry(): BufferGeometry {
  const g = new CircleGeometry(0.5, 6);
  g.deleteAttribute('uv');
  return g;
}
