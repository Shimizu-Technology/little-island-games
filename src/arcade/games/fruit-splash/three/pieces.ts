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
  BufferGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, Float32BufferAttribute, PlaneGeometry, Quaternion, RingGeometry, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import { merge } from '../../../kit3d/paint';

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

/** A whole fruit of one look, radius 1, facing the camera (+z). */
export function fruitGeometry(look: number): BufferGeometry {
  const skin = SKINS[look] ?? SKINS[0];
  const body = facets(new SphereGeometry(1, 20, 14), (x, y, z) => {
    switch (look) {
      // Papaya: an orange skin turning green toward the stalk, with soft ribs.
      case 0: return y > 0.62 ? '#9DBF3A' : y > 0.4 ? '#D7A23A' : sector(x, z, 10) % 2 ? '#E9822F' : skin;
      // Mango: golden, with a red blush on one cheek and green at the shoulder.
      case 1: return y > 0.78 ? '#8DB542' : x < -0.15 && y > -0.35 ? '#E8603C' : x < 0.2 && y > -0.1 ? '#F09A3E' : skin;
      // Star apple: deep purple with a soft shine.
      case 2: return x < -0.25 && y > 0.25 && z > 0 ? '#B98ADB' : y < -0.5 ? '#7F4AA3' : skin;
      // Lime: green, dimpled.
      default: return y > 0.45 && x < 0 && z > 0 ? '#9AD567' : (sector(x, z, 12) + Math.round(y * 4)) % 2 ? '#6FB43F' : skin;
    }
  });
  const parts = [body];
  // A short stalk (papaya, mango) or a dark calyx (star apple), inside the radius.
  if (look === 0 || look === 1) parts.push(facets(new CylinderGeometry(0.06, 0.08, 0.16, 6).translate(0, 0.9, 0), () => '#6B4A2B'));
  if (look === 2) parts.push(facets(new CylinderGeometry(0.16, 0.24, 0.08, 7).translate(0, 0.93, 0), () => '#4C2D61'));
  return merge(parts);
}

/** The sleepy puffer fish, radius 1: a round grey-blue body with a pale belly, soft spikes, closed eyes and a fin. */
export function pufferGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [facets(new SphereGeometry(0.92, 16, 12), (_x, y) => (y < -0.3 ? '#C9D8E2' : '#6F8FA6'))];
  // Short soft spikes in rings, base inside the body, tip at 0.99.
  const up = new Vector3(0, 1, 0), dir = new Vector3(), turn = new Quaternion();
  for (const [lat, n] of [[-0.45, 6], [0.1, 8], [0.6, 6]] as const) {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + lat;
      dir.set(Math.cos(a) * Math.cos(lat), Math.sin(lat), Math.sin(a) * Math.cos(lat)).normalize();
      parts.push(facets(new ConeGeometry(0.07, 0.12, 5).translate(0, 0.93, 0).applyQuaternion(turn.setFromUnitVectors(up, dir)), () => '#4E6E86'));
    }
  }
  // Closed, sleepy eyes on the front, and a small mouth.
  for (const x of [-0.3, 0.3]) parts.push(facets(new TorusGeometry(0.11, 0.025, 4, 8, Math.PI).rotateZ(Math.PI).translate(x, 0.22, 0.85), () => '#22323D'));
  parts.push(facets(new SphereGeometry(0.07, 6, 4).scale(1.4, 0.7, 0.6).translate(0, -0.08, 0.9), () => '#E58E8E'));
  // A tail fin at the back, inside the radius.
  parts.push(facets(new ConeGeometry(0.2, 0.12, 4).rotateZ(Math.PI / 2).translate(-0.92, 0, 0), () => '#5A7B93'));
  return merge(parts);
}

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
/** The woven basket, mouth centred on the origin, in H at the sideways view's scale: woven sides, a rim, a handle. */
export function basketGeometry(): BufferGeometry {
  const sides = facets(new CylinderGeometry(BASKET_MOUTH, BASKET_MOUTH * 0.72, BASKET_DEPTH, 18, 4, true).translate(0, -BASKET_DEPTH / 2, 0),
    (x, y, z) => ((sector(x, z, 18) + Math.floor((-y / BASKET_DEPTH) * 4)) % 2 ? '#C89A5C' : '#9A6B3C'));
  const inside = facets(new CircleGeometry(BASKET_MOUTH * 0.95, 18).rotateX(-Math.PI / 2).translate(0, -0.004, 0), () => '#5A3A1E');
  const bottom = facets(new CircleGeometry(BASKET_MOUTH * 0.72, 18).rotateX(Math.PI / 2).translate(0, -BASKET_DEPTH, 0), () => '#7E5530');
  const rim = facets(new TorusGeometry(BASKET_MOUTH, 0.006, 5, 24).rotateX(Math.PI / 2), (x, _y, z) => (sector(x, z, 24) % 2 ? '#B0814A' : '#D7AE72'));
  const handle = facets(new TorusGeometry(BASKET_MOUTH * 0.88, 0.0048, 5, 14, Math.PI), (x, y) => (sector(x, y, 14) % 2 ? '#8E6235' : '#B0814A'));
  return merge([sides, inside, bottom, rim, handle]);
}

/** How far back the lagoon's water and sky reach, in H. */
export const WATER_FAR = 44, SKY_AT = -45;
/** The lagoon's water: a wide sheet on the waterline (y = 0), shallow turquoise near the shore, deep blue far out. */
export function waterGeometry(near: number): BufferGeometry {
  const length = WATER_FAR + near;
  const g = new PlaneGeometry(600, length, 1, 24).rotateX(-Math.PI / 2).translate(0, 0, (near - WATER_FAR) / 2);
  return shaded(g, (_x, _y, z) => (z > 0 ? '#3CB9C6' : z > -4 ? '#2AA3BC' : z > -16 ? '#1E86A8' : '#17698F'));
}
/** The sky behind the lagoon: pale at the horizon, bluer overhead. */
export function skyGeometry(): BufferGeometry {
  const g = new PlaneGeometry(600, 170, 1, 17).translate(0, 75, SKY_AT);
  return shaded(g, (_x, y) => (y < 4 ? '#E3F5F6' : y < 12 ? '#BFE6F2' : y < 40 ? '#9CD3EC' : '#7CC0E6'));
}
/** Two low green islands on the horizon and a line of reef foam: our own lagoon. */
export function horizonGeometry(): BufferGeometry {
  const isle = (x: number, z: number, w: number, h: number) => facets(new SphereGeometry(1, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(w, h, 2).translate(x, 0, z),
    (_x, y) => (y > h * 0.6 ? '#4E9A5E' : '#3B7F4D'));
  const reef = facets(new PlaneGeometry(600, 0.5, 1, 1).rotateX(-Math.PI / 2).translate(0, 0.01, -12), () => '#E7F7F4');
  return merge([isle(-6, -36, 7, 1.4), isle(15, -40, 9, 2), reef]);
}
/** The sandbar under the Islander's feet: a low mound, `width` across, its top at y = 0. */
export function shoreGeometry(): BufferGeometry {
  return facets(new SphereGeometry(0.5, 16, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.12, 0.35).translate(0, -0.06, 0), (_x, y) => (y > -0.01 ? '#F1DDB0' : '#E2C48B'));
}
/** A missed fruit's splash on the water: a ring of spray, 1 across. */
export function sprayGeometry(): BufferGeometry {
  return facets(new RingGeometry(0.3, 0.5, 14, 1, 0, Math.PI), () => '#EAFBFF');
}
