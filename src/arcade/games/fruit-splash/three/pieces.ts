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
  BufferGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, PlaneGeometry, Quaternion, RingGeometry, Shape, SphereGeometry, TorusGeometry, Vector2, Vector3,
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
 * a smooth curve of 96 points. The face has no ink of its own: the outline is the shape's (pufferInkGeometry).
 */
function pufferBody(core: number): BufferGeometry[] {
  const r = core + 0.004, face = new RingGeometry(0, 1, 96, 8), p = face.getAttribute('position'), at = new Vector3();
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
function onSkin(g: BufferGeometry, r: number, lift: number): BufferGeometry {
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
  for (const side of [-1, 1]) parts.push(facets(onSkin(new TorusGeometry(0.15, 0.035, 5, 16, Math.PI).rotateZ(Math.PI).translate(side * 0.24, 0.2, 0), r, 0.02), () => c.face));
  // Rosy cheeks, and a small, soft "o" of a mouth.
  for (const side of [-1, 1]) parts.push(facets(onSkin(new SphereGeometry(1, 8, 5).scale(0.11, 0.07, 0.03).translate(side * 0.4, -0.04, 0), r, 0.01), () => c.cheek));
  parts.push(facets(onSkin(new SphereGeometry(1, 12, 6).scale(0.045, 0.055, 0.02).translate(0, -0.14, 0), r, 0.012), () => c.mouth));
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
/** The sandbar under the Islander's feet: a low mound, `width` across, its top at y = 0. */
export function shoreGeometry(): BufferGeometry {
  return facets(new SphereGeometry(0.5, 16, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.12, 0.35).translate(0, -0.06, 0), (_x, y) => (y > -0.01 ? '#F1DDB0' : '#E2C48B'));
}
/** A missed fruit's splash on the water: a ring of spray, 1 across. */
export function sprayGeometry(): BufferGeometry {
  return facets(new RingGeometry(0.3, 0.5, 14, 1, 0, Math.PI), () => '#EAFBFF');
}

/** Flip's own colours (each sky tints them, three/sky.ts): his darker back, paler flanks, pale belly, and his eye and smile. */
export const FLIP_COLOURS = { back: '#8FB6CE', flank: '#B5D2E2', belly: '#EAF3F5', eye: '#5A7E99', glint: '#FFFFFF' } as const;
/**
 * Flip, our own wild spinner dolphin, 1 long nose (+x) to flukes, his back up: a long body, a slim beak, a curved
 * dorsal fin, two flippers, flat flukes, an eye on each side with a glint, and a smile on each side that never changes.
 * Flat-coloured facets on an unlit material, so each sky sets his colours exactly. Every point is within 0.25 of his
 * body's line, so turned any way about it he stays within that of his middle's depth.
 */
export function dolphinGeometry(): BufferGeometry {
  const c = FLIP_COLOURS;
  const skin = (_x: number, y: number) => (y > 0.035 ? c.back : y < -0.045 ? c.belly : c.flank);
  const parts: BufferGeometry[] = [
    facets(new SphereGeometry(1, 18, 10).scale(0.4, 0.12, 0.1), skin),
    // The tail stock, tapering to the flukes, and the beak.
    facets(new CylinderGeometry(0.075, 0.025, 0.3, 10).rotateZ(Math.PI / 2).translate(-0.45, 0.005, 0), skin),
    facets(new CylinderGeometry(0.018, 0.04, 0.16, 8).rotateZ(-Math.PI / 2).translate(0.45, -0.02, 0), (_x, y) => (y > -0.02 ? c.back : c.belly)),
    // The flukes, flat and wide, and the curved dorsal fin.
    facets(new SphereGeometry(1, 10, 4).scale(0.07, 0.014, 0.16).translate(-0.63, 0.005, 0), () => c.back),
    facets(new ConeGeometry(0.07, 0.15, 4).scale(1, 1, 0.2).rotateZ(0.5).translate(-0.04, 0.17, 0), () => c.back),
  ];
  for (const side of [1, -1]) {
    // A flipper, the eye with its glint, and the smile curving up toward the eye.
    parts.push(facets(new SphereGeometry(1, 8, 4).scale(0.09, 0.02, 0.04).rotateZ(0.5).translate(0.15, -0.08, 0.075 * side), () => c.back));
    parts.push(facets(new SphereGeometry(0.022, 8, 6).translate(0.27, 0.02, 0.088 * side), () => c.eye));
    parts.push(facets(new SphereGeometry(0.007, 4, 3).translate(0.277, 0.028, 0.104 * side), () => c.glint));
    parts.push(facets(new TorusGeometry(0.05, 0.006, 3, 8, Math.PI * 0.8).rotateZ(Math.PI * 1.1).translate(0.38, 0.005, 0.07 * side), () => c.eye));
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
    parts.push(facets(onSkin(new SphereGeometry(0.14, 8, 6).scale(1, 1, 0.5).translate(0.26 * side, 0.18, 0), r, -0.03), () => '#F4F8FA'));
    parts.push(facets(onSkin(new SphereGeometry(0.065, 6, 4).scale(1, 1, 0.5).translate(0.24 * side, 0.16, 0), r, 0.03), () => c.face));
    parts.push(facets(onSkin(new CylinderGeometry(0.032, 0.032, 0.26, 5).rotateZ(Math.PI / 2 + 0.45 * side).translate(0.25 * side, 0.4, 0), r, 0.01), () => c.face));
  }
  // The frown.
  parts.push(facets(onSkin(new TorusGeometry(0.11, 0.028, 4, 12, Math.PI).translate(0, -0.22, 0), r, 0.01), () => c.face));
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
