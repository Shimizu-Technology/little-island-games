import { BufferGeometry, Float32BufferAttribute, Shape, ShapeGeometry } from 'three';
import { inflate, merge } from '../../../kit3d/paint';
import { SONG3D_SHELLS, type Song3DShellSymbol } from '../song/shells';

/**
 * The six island shells of the 3D Shell Song as models, their pictures in the sand, their sand light
 * rings, and the rules for how each one shows lit, guided and unlit (spec: "The shore, the shells and
 * the look", rulings H7 and I3; "Sound, light and access", Reduce Motion). Pure geometry and numbers:
 * nothing here is drawn or timed on its own, and every colour is a `#RRGGBB` hex string.
 *
 * Model units: one unit is the shell's size `D` on screen (SS1.06's touch area width). Each model sits
 * on the sand (y = 0) with its footprint around the origin, x to the right and z toward the camera.
 * Seen by the stage's fixed 45° camera, every model's drawn box is at most 0.64 wide and 0.52 tall.
 */

export type V3 = [number, number, number];

/** The stage's fixed camera pitch, looking down at the sand (spec: "about 45°"). */
export const SONG3D_PITCH_DEG = 45;
const PITCH = (SONG3D_PITCH_DEG * Math.PI) / 180;
export const SIN_PITCH = Math.sin(PITCH);
export const COS_PITCH = Math.cos(PITCH);

/** Where the fixed camera draws a model-space point, as a screen offset (x right, y down) per unit. */
export const projectOffset = (x: number, y: number, z: number): [number, number] => [x, z * SIN_PITCH - y * COS_PITCH];

// ---------------------------------------------------------------------------------------------
// Light: unlit, guide and lit (rulings H7 and I3), and how each moves.
// ---------------------------------------------------------------------------------------------

export type Song3DShellLight = 'unlit' | 'guide' | 'lit';

/** A lit shell lifts by 4% of its size (H7). Under Reduce Motion it doesn't lift: its light alone changes. */
export const SONG3D_LIFT = 0.04;
/** A lit shell also glows: this share of its lit colour is added as its own light, so it reads at night too. */
export const SONG3D_LIT_GLOW = 0.3;
/** The lit ring grows from this share of its size to full over its grow time; under Reduce Motion it is full at once. */
export const SONG3D_RING_START = 0.72;
export const SONG3D_RING_GROW_SECONDS = 0.22;
/** The guide's ring breathes once every 1.2 s between 60% and 100% of its strength; under Reduce Motion it is still at 100% (I3). */
export const SONG3D_GUIDE_BREATH_SECONDS = 1.2;
export const SONG3D_GUIDE_RING_MIN = 0.6;
/** The post-song wave: a soft light under the shells from left to right; under Reduce Motion a 0.3 s fade of them all at once. */
export const SONG3D_WAVE_SECONDS = 0.9;
export const SONG3D_WAVE_FADE_SECONDS = 0.3;
/** Each shell's part of the wave, and the wave's small lift (none under Reduce Motion). */
const WAVE_EACH = 0.4;
export const SONG3D_WAVE_LIFT = 0.02;

/** The colour a shell's body takes in each light: exactly SS1.02's hex. */
export const shellColour = (slot: number, light: Song3DShellLight): string => SONG3D_SHELLS[slot][light];

/** How strongly the guide's ring shows `since` seconds after the guide began: 1 → 0.6 → 1 every 1.2 s; always 1 under Reduce Motion. */
export function guideRingStrength(since: number, reducedMotion: boolean): number {
  if (reducedMotion) return 1;
  const phase = (2 * Math.PI * Math.max(0, since)) / SONG3D_GUIDE_BREATH_SECONDS;
  return SONG3D_GUIDE_RING_MIN + (1 - SONG3D_GUIDE_RING_MIN) * (0.5 + 0.5 * Math.cos(phase));
}

/** The lit ring's size (share of full) `since` seconds after the shell lit; always full under Reduce Motion. */
export function litRingGrowth(since: number, reducedMotion: boolean): number {
  if (reducedMotion) return 1;
  const t = Math.min(1, Math.max(0, since) / SONG3D_RING_GROW_SECONDS);
  return SONG3D_RING_START + (1 - SONG3D_RING_START) * (1 - (1 - t) * (1 - t));
}

/** The wave's light under shell `slot` of `count`, `at` seconds after it began (0 when it has passed). */
export function waveStrength(slot: number, count: number, at: number, reducedMotion: boolean): number {
  if (!(at >= 0)) return 0;
  if (reducedMotion) return at >= SONG3D_WAVE_FADE_SECONDS ? 0 : Math.sin((Math.PI * at) / SONG3D_WAVE_FADE_SECONDS);
  const start = count > 1 ? (slot / (count - 1)) * (SONG3D_WAVE_SECONDS - WAVE_EACH) : 0;
  const t = (at - start) / WAVE_EACH;
  return t <= 0 || t >= 1 ? 0 : Math.sin(Math.PI * t);
}

// ---------------------------------------------------------------------------------------------
// Geometry builders: smooth closed surfaces with per-face vertex colours, ready for an ink hull.
// ---------------------------------------------------------------------------------------------

type Tone = (u: number, v: number, at: V3) => V3;

/**
 * A closed smooth surface from a grid: `around` points on each of `rings + 1` rings from v = 0 to v = 1,
 * u = 0..1 around each ring (wrapping, with no seam). The first and last rings are single pole points.
 * Normals are smooth across the whole surface (so an inflated ink hull is unbroken), and each face takes
 * one colour from `tone` at its middle.
 */
export function surface(around: number, rings: number, at: (u: number, v: number) => V3, tone: Tone): BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const pole = (v: number) => { const p = at(0, v); pos.push(...p); uv.push(0, v); return pos.length / 3 - 1; };
  const top = pole(0);
  const ring0 = pos.length / 3;
  for (let r = 1; r < rings; r++) {
    const v = r / rings;
    for (let a = 0; a < around; a++) { const u = a / around; pos.push(...at(u, v)); uv.push(u, v); }
  }
  const bottom = pole(1);
  const id = (r: number, a: number) => ring0 + (r - 1) * around + (a % around);
  for (let a = 0; a < around; a++) idx.push(top, id(1, a + 1), id(1, a));
  for (let r = 1; r < rings - 1; r++) for (let a = 0; a < around; a++) {
    idx.push(id(r, a), id(r, a + 1), id(r + 1, a + 1), id(r, a), id(r + 1, a + 1), id(r + 1, a));
  }
  for (let a = 0; a < around; a++) idx.push(bottom, id(rings - 1, a), id(rings - 1, a + 1));
  // Faces turn outward: a sweep whose frame runs the other way would enclose a negative volume.
  let volume = 0;
  const P = (i: number): V3 => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  for (let t = 0; t < idx.length; t += 3) volume += dot(P(idx[t]), cross(P(idx[t + 1]), P(idx[t + 2])));
  if (volume < 0) for (let t = 0; t < idx.length; t += 3) [idx[t + 1], idx[t + 2]] = [idx[t + 2], idx[t + 1]];
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const flat = g.toNonIndexed();
  g.dispose();
  const p = flat.getAttribute('position'), t = flat.getAttribute('uv'), n = p.count, colour = new Float32Array(n * 3);
  for (let f = 0; f < n; f += 3) {
    let cx = 0, sx = 0, sv = 0;
    const mid: V3 = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const u = t.getX(f + k) * 2 * Math.PI;
      cx += Math.cos(u); sx += Math.sin(u); sv += t.getY(f + k) / 3;
      mid[0] += p.getX(f + k) / 3; mid[1] += p.getY(f + k) / 3; mid[2] += p.getZ(f + k) / 3;
    }
    const u = ((Math.atan2(sx, cx) / (2 * Math.PI)) + 1) % 1;
    const c = tone(u, sv, mid);
    for (let k = 0; k < 3; k++) colour.set(c, (f + k) * 3);
  }
  flat.setAttribute('color', new Float32BufferAttribute(colour, 3));
  flat.deleteAttribute('uv');
  return flat;
}

/** A sweep: a closed tube along a centre line, an ellipse across it (`wide` along `side`, `thin` across), tapering to points at both ends. */
export function sweep(around: number, rings: number, centre: (v: number) => V3, side: (v: number) => V3, wide: (v: number) => number, thin: (v: number) => number, tone: Tone): BufferGeometry {
  return surface(around, rings, (u, v) => {
    const c = centre(v), e = 1e-3, a = centre(Math.max(0, v - e)), b = centre(Math.min(1, v + e));
    const t = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const s0 = side(v), d = dot(s0, t), s = norm([s0[0] - d * t[0], s0[1] - d * t[1], s0[2] - d * t[2]]);
    const up = cross(t, s), ang = 2 * Math.PI * u, w = v <= 0 || v >= 1 ? 0 : wide(v), h = v <= 0 || v >= 1 ? 0 : thin(v);
    return [c[0] + s[0] * w * Math.cos(ang) + up[0] * h * Math.sin(ang), c[1] + s[1] * w * Math.cos(ang) + up[1] * h * Math.sin(ang), c[2] + s[2] * w * Math.cos(ang) + up[2] * h * Math.sin(ang)];
  }, tone);
}

/** A surface of revolution around the y axis: radius and height along v (0 the top pole, 1 the bottom pole). */
export const lathe = (around: number, rings: number, profile: (v: number) => [r: number, y: number], tone: Tone, squash: [number, number] = [1, 1]) =>
  surface(around, rings, (u, v) => {
    const [r, y] = profile(v), a = 2 * Math.PI * u;
    return [r * Math.cos(a) * squash[0], y, r * Math.sin(a) * squash[1]];
  }, tone);

export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const frac = (x: number) => x - Math.floor(x);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
/** A repeatable number in 0..1 from an integer. */
export const hash01 = (k: number) => frac(Math.sin(k * 127.1 + 311.7) * 43758.5453);
const grey = (f: number): V3 => [f, f, f];

/** Turn a geometry about x, y or z (radians), in place. */
export function turn(g: BufferGeometry, rx: number, ry: number, rz: number): BufferGeometry {
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  return g;
}

/** A part and its silhouette for the ink hull (the same smooth geometry). */
export type Inked = { readonly lit: BufferGeometry; readonly ink: BufferGeometry };
/** Merge parts into one model, with one ink hull of `thickness` around every part. */
export function inkedModel(parts: BufferGeometry[], thickness: number): Inked {
  const ink = parts.map(p => inflate(p, thickness));
  const out = { lit: merge(parts), ink: merge(ink) };
  for (const g of [...parts, ...ink]) g.dispose();
  return out;
}

// ---------------------------------------------------------------------------------------------
// The six shells. Vertex colours are the pattern only (1 is the body); the body's colour comes from
// its material, so one model shows lit, guide and unlit exactly in SS1.02's hex colours.
// ---------------------------------------------------------------------------------------------

const AROUND = 36, RINGS = 26;

/** Slot 0, striped turban: a round whorl with a low stepped spire, banded with spiral cords. */
function stripedTurban(): BufferGeometry[] {
  const H = 0.3, R = 0.26;
  const body = lathe(AROUND, RINGS, v => {
    const lift = v < 0.9 ? 1 - v / 0.9 : 0;
    const env = v < 0.9 ? Math.pow(Math.sin(Math.PI * Math.pow(v * 0.97, 1.35)), 0.55) : (1 - (v - 0.9) / 0.1) * 0.66;
    const step = v < 0.5 ? 1 - 0.09 * Math.pow(1 - frac(v * 6), 4) : 1;
    const cord = 1 + 0.025 * Math.sin(2 * Math.PI * v * 15);
    return [R * env * step * cord, H * lift];
  }, (u, v) => grey(frac(v * 7 + u * 1.0) < 0.42 ? 0.66 : 1));
  return [turn(body, 0.32, 0, -0.18).translate(0, 0.02, 0)];
}

/** Slot 1, auger spire: a long thin spike of many whorls, lying on the sand. */
function augerSpire(): BufferGeometry[] {
  const L = 0.76, R = 0.085, whorls = 11;
  const r = (v: number) => R * Math.pow(Math.min(1, v / 0.96), 0.95) * (v > 0.96 ? Math.sqrt(Math.max(0, (1 - v) / 0.04)) : 1) * (1 - 0.2 * Math.pow(frac(v * whorls), 2));
  const spike = surface(28, 72, (u, v) => {
    const a = 2 * Math.PI * u, rr = v <= 0 || v >= 1 ? 0 : r(v);
    // The axis runs along x; the lower side rests on the sand.
    const x = -L / 2 + L * v;
    return [x, R * 0.95 * Math.min(1, v / 0.96 + 0.15) + rr * Math.sin(a), rr * Math.cos(a)];
  }, (u, v) => {
    const band = frac(v * whorls);
    return grey(band > 0.06 && band < 0.26 ? (frac(u * 6) < 0.5 ? 0.6 : 0.86) : 1);
  });
  return [turn(spike, 0, 0.55, 0)];
}

/** Slot 2, sundial shell: a flat round disc, a low cone of beaded spiral bands. */
function sundialShell(): BufferGeometry[] {
  const R = 0.32, H = 0.11, bands = 7;
  const disc = lathe(48, 30, v => {
    if (v <= 0.78) { const t = v / 0.78; return [R * t, 0.03 + H * (1 - Math.pow(t, 1.25)) * (1 - 0.06 * Math.pow(Math.sin(Math.PI * t * bands), 2))]; }
    if (v <= 0.88) { const t = (v - 0.78) / 0.1; return [R * (1 - 0.04 * t * t), 0.03 * (1 - t)]; }
    const t = (v - 0.88) / 0.12;
    return [R * 0.96 * (1 - t), 0];
  }, (u, v) => {
    if (v > 0.78) return grey(0.86);
    const t = v / 0.78, band = Math.floor(t * bands);
    if (band % 2 === 0) return grey(1);
    return grey(frac(u * (12 + band * 6) + t * 3) < 0.5 ? 0.58 : 0.82);
  });
  return [disc];
}

/**
 * Slot 3, helmet conch: the big heavy shell. A tall spire of stepped, coiled tiers at one end, a bulging body
 * whorl with a crown of rounded knobs along its shoulder, a short canal at the other end, and its opening turned
 * to the viewer: a dark aperture framed by a pale flared lip.
 */
function helmetConch(): BufferGeometry[] {
  const { L, DEEP, around, rings } = CONCH;
  const axis = (v: number): V3 => [-L / 2 + L * v, CONCH.R * 0.92 + 0.05 * (1 - smooth(v / 0.45)), 0];
  const at = (u: number, v: number): V3 => {
    const c = axis(v), ang = 2 * Math.PI * u, r = conchRadius(u, v);
    return [c[0], c[1] + r * Math.sin(ang), c[2] + DEEP * r * Math.cos(ang)];
  };
  const body = surface(around, rings, at, (u, v) => {
    // The opening takes one colour per grid cell (both its triangles), so its edge steps cell by cell, never in slivers.
    const { inside, rim } = conchAperture((Math.floor(u * around) + 0.5) / around, (Math.floor(v * rings) + 0.5) / rings);
    // A dark opening, shading deeper inside, framed by a pale glossy lip, against a darker banded body.
    if (inside > 0.55) return grey(0.26);
    if (inside > 0.3) return grey(0.45);
    if (inside > 0 || rim > 0.2) return grey(1);
    // The spire's tiers each end in a darker suture line; the body whorl carries growth bands.
    if (v < CONCH.spire) return grey(conchGroove(u, v) > 0.8 ? 0.56 : 0.8);
    return grey(frac(v * 9 + 0.06 * Math.sin(u * 2 * Math.PI * 11)) < 0.34 ? 0.66 : 0.8);
  });
  const parts = [body];
  // A crown of rounded knobs, spaced along the shoulder ridge, each a low dome whose base flares out and runs on down
  // into the body, so it sits on the shell with no pinched underside.
  const { knobR, knobH } = CONCH;
  for (const v of CONCH.knobs) {
    const u = CONCH.shoulder / (2 * Math.PI), c = axis(v), r = conchRadius(u, v) * 0.97;
    const knob = lathe(14, 10, w => {
      if (w <= 0.7) { const t = w / 0.7; return [knobR * Math.sin((t * Math.PI) / 2), knobH * Math.cos((t * Math.PI) / 2)]; }
      if (w <= 0.9) { const t = (w - 0.7) / 0.2; return [knobR * (1 + 0.35 * t), -0.4 * knobH * t]; }
      const t = (w - 0.9) / 0.1;
      return [knobR * 1.35 * (1 - t), -0.4 * knobH - 0.4 * knobH * t];
    }, () => grey(0.86));
    knob.rotateX(Math.PI / 2 - CONCH.shoulder).translate(c[0], c[1] + r * Math.sin(CONCH.shoulder), c[2] + DEEP * r * Math.cos(CONCH.shoulder));
    parts.push(knob);
  }
  // Lying with its spire raised and its opening turned up toward the viewer, resting on the sand (its lowest point at y = 0).
  for (const p of parts) turn(p, 0, 0.12, 0.1);
  let low = Infinity;
  for (const p of parts) { const q = p.getAttribute('position'); for (let i = 0; i < q.count; i++) low = Math.min(low, q.getY(i)); }
  for (const p of parts) p.translate(0, -low, 0);
  return parts;
}

/**
 * The helmet conch's build: its length, radius and grid (the body is `surface(around, rings, …)`, ring 1 at the
 * spire's tip), how deep its section runs toward the viewer, where the spire ends, its coils and how deep each
 * tier steps, the shoulder's angle around the shell, and its knobs (where along the shell, their radius and height).
 */
export const CONCH = {
  L: 0.78, R: 0.24, DEEP: 1.3, around: 54, rings: 40, spire: 0.4, whorls: 3.5, tier: 0.22,
  shoulder: Math.PI / 2 + 0.5, knobs: [0.52, 0.6, 0.68, 0.76], knobR: 0.03, knobH: 0.055,
} as const;

/**
 * Where a point of the spire sits in its tier: 0 just past one suture, rising slowly to 1 at the groove before the
 * next, then back to 0 over the short riser up onto the next (wider) tier. The groove's depth tapers to nothing
 * exactly at the body join, so the body whorl takes no step.
 */
function conchGroove(u: number, v: number): number {
  if (v >= CONCH.spire) return 0;
  const s = frac((v / CONCH.spire) * CONCH.whorls + u), riser = 0.45;
  return s < 1 - riser ? s / (1 - riser) : (1 - s) / riser;
}
const conchTierDepth = (v: number) => CONCH.tier * (1 - smooth((v - CONCH.spire * 0.72) / (CONCH.spire * 0.28)));

/** The opening on the front of the body whorl: `inside` 1 down its middle and 0 at its edge, `rim` its flared lip just outside. */
function conchAperture(u: number, v: number) {
  const OPEN = { from: 0.44, to: 0.97, lo: -0.55, hi: 0.95 };
  if (v < OPEN.from - 0.04 || v > OPEN.to) return { inside: 0, rim: 0 };
  const ang = Math.atan2(Math.sin(2 * Math.PI * u), Math.cos(2 * Math.PI * u));
  const along = Math.sin(Math.PI * clamp01((v - OPEN.from + 0.04) / (OPEN.to - OPEN.from + 0.04)));
  const mid = (OPEN.lo + OPEN.hi) / 2, half = ((OPEN.hi - OPEN.lo) / 2) * Math.pow(along, 0.6), off = ang - mid;
  const edge = Math.abs(off) - half, width = off < 0 ? 0.42 : 0.2;
  return { inside: half > 1e-6 ? clamp01(-edge / half) : 0, rim: edge > -0.05 ? Math.exp(-Math.pow(edge / width, 2)) * Math.pow(along, 0.5) * (off < 0 ? 1 : 0.35) : 0 };
}

/** The conch's distance from its axis at (u around, v along): spire tiers, the body whorl with its shoulder ridge, the canal, and the lip. */
function conchRadius(u: number, v: number): number {
  const { R, spire } = CONCH;
  if (v <= 0 || v >= 1) return 0;
  let r: number;
  if (v <= spire) r = R * 0.86 * Math.pow(v / spire, 0.8) * (1 - conchTierDepth(v) * conchGroove(u, v));
  else if (v <= 0.8) {
    const t = (v - spire) / (0.8 - spire), ang = Math.atan2(Math.sin(2 * Math.PI * u - CONCH.shoulder), Math.cos(2 * Math.PI * u - CONCH.shoulder));
    // A ridge along the shoulder, where the knobs sit, rising out of the body just past the spire and fading toward the canal.
    const ridge = 0.08 * Math.exp(-Math.pow(ang / 0.45, 2)) * smooth(t / 0.25) * (1 - smooth((t - 0.75) / 0.25));
    r = R * (0.86 + 0.14 * Math.sin(Math.PI * Math.min(1, t * 1.4)) - 0.3 * smooth((t - 0.45) / 0.55)) * (1 + ridge);
  } else { const t = (v - 0.8) / 0.2; r = R * 0.42 * (1 - t) * (1 - 0.3 * t) + 0.012 * (1 - t); }
  const { inside, rim } = conchAperture(u, v);
  return r * (1 - 0.05 * smooth(inside * 1.6) + 0.12 * rim);
}

/** Slot 4, gold top shell: a tall cone standing on its flat base, with slanted flame stripes. */
function goldTopShell(): BufferGeometry[] {
  const R = 0.24, H = 0.5, whorls = 6;
  const cone = lathe(AROUND, 34, v => {
    if (v <= 0.9) { const t = v / 0.9; return [R * Math.pow(t, 0.92) * (1 - 0.08 * Math.pow(frac(t * whorls), 3)), H * (1 - t)]; }
    const t = (v - 0.9) / 0.1;
    return [R * (1 - t), 0];
  }, (u, v) => grey(v <= 0.9 && frac(u * 7 + v * 2.5) < 0.3 ? 0.68 : 1));
  return [cone];
}

/** Slot 5, spotted cowrie: a smooth glossy dome scattered with dark spots. */
function spottedCowrie(): BufferGeometry[] {
  const a = 0.3, c = 0.21, H = 0.22;
  const spots: V3[] = [];
  for (let k = 0; k < 26; k++) {
    const phi = (0.12 + 0.78 * hash01(k * 3 + 1)) * (Math.PI / 2), th = 2 * Math.PI * hash01(k * 3 + 2);
    spots.push([a * Math.sin(phi) * Math.cos(th), H * Math.cos(phi), c * Math.sin(phi) * Math.sin(th)]);
  }
  const dome = lathe(AROUND, RINGS, v => {
    if (v <= 0.84) { const phi = (v / 0.84) * (Math.PI / 2); return [Math.sin(phi), H * Math.cos(phi)]; }
    const t = (v - 0.84) / 0.16;
    return [1 - t, 0];
  }, (_u, v, at) => {
    if (v > 0.8) return grey(0.9);
    const near = spots.some(s => Math.hypot(s[0] - at[0], s[1] - at[1], s[2] - at[2]) < 0.04);
    return grey(near ? 0.55 : 1);
  }, [a, c]);
  return [dome];
}

const BUILDERS: readonly (() => BufferGeometry[])[] = [stripedTurban, augerSpire, sundialShell, helmetConch, goldTopShell, spottedCowrie];

/** The drawn box of a set of points through the fixed camera: offsets per unit, x right and y down. */
export function drawnBoxOf(gs: readonly BufferGeometry[]) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const g of gs) {
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const [x, y] = projectOffset(p.getX(i), p.getY(i), p.getZ(i));
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
  }
  return { minX, maxX, minY, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, width: maxX - minX, height: maxY - minY };
}

/** The largest drawn box a shell may have, in units of `D`. */
export const SHELL_BOX = { width: 0.64, height: 0.52 } as const;

/**
 * Shell `slot`'s model, its ink hull `ink` units thick, and where its drawn box's middle sits from its
 * footprint's origin (so the stage can put that middle exactly on its touch area's centre).
 */
export function shellModel(slot: number, ink: number): Inked & { readonly offset: readonly [number, number] } {
  const parts = BUILDERS[slot]();
  const box = drawnBoxOf(parts);
  const fit = Math.min(1, SHELL_BOX.width / box.width, SHELL_BOX.height / box.height);
  for (const p of parts) p.scale(fit, fit, fit);
  const model = inkedModel(parts, ink);
  const drawn = drawnBoxOf([model.lit]);
  return { ...model, offset: [drawn.cx, drawn.cy] };
}

// ---------------------------------------------------------------------------------------------
// The pictures in the sand, and the rings of light.
// ---------------------------------------------------------------------------------------------

/** The picture's groove and the pale ridge of sand around it. */
export const SAND_MARK = { groove: '#6A4C31', ridge: '#E6D3AE' } as const;
/** The picture's size on screen, in units of `D`. */
export const SYMBOL_SIZE = 0.26;

/** The outline of a picture on screen, its box 1 unit across, y up. */
export function symbolShape(symbol: Song3DShellSymbol): Shape {
  const s = new Shape();
  const poly = (pts: [number, number][]) => { s.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) s.lineTo(p[0], p[1]); s.closePath(); return s; };
  switch (symbol) {
    case 'diamond': return poly([[0, 0.5], [0.36, 0], [0, -0.5], [-0.36, 0]]);
    case 'square': return poly([[-0.4, -0.4], [0.4, -0.4], [0.4, 0.4], [-0.4, 0.4]]);
    case 'triangle': return poly([[0, 0.48], [0.47, -0.4], [-0.47, -0.4]]);
    case 'star': return poly(Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 0.21 : 0.52, a = Math.PI / 2 + (i * Math.PI) / 5; return [r * Math.cos(a), r * Math.sin(a) - 0.04] as [number, number]; }));
    case 'circle': return poly(Array.from({ length: 32 }, (_, i) => { const a = (i * 2 * Math.PI) / 32; return [0.43 * Math.cos(a), 0.43 * Math.sin(a)] as [number, number]; }));
    case 'crescent': {
      // The outer arc of a circle, and back along a smaller circle set to one side.
      const out: [number, number][] = [];
      for (let i = 0; i <= 24; i++) { const a = Math.PI * 0.35 + (i / 24) * Math.PI * 1.3; out.push([0.45 * Math.cos(a), 0.45 * Math.sin(a)]); }
      for (let i = 24; i >= 0; i--) { const a = Math.PI * 0.42 + (i / 24) * Math.PI * 1.16; out.push([0.14 + 0.36 * Math.cos(a), 0.36 * Math.sin(a)]); }
      return poly(out);
    }
  }
}

/** A flat picture lying on the sand: drawn its true shape on screen, `size` points across, lifted `y` off the sand. */
export function symbolGeometry(symbol: Song3DShellSymbol, size: number, y: number, colour: string, grow = 1): BufferGeometry {
  const g = new ShapeGeometry(symbolShape(symbol), 4);
  g.scale(size * grow, size * grow, 1);
  // Screen y up becomes farther back on the sand: z = -y / sin(pitch) keeps the shape true on screen.
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i), y, -p.getY(i) / SIN_PITCH);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  const flat = g.toNonIndexed();
  g.dispose();
  const n = flat.getAttribute('position').count, normal = new Float32Array(n * 3), c = new Float32Array(n * 3), rgb = hexRgb(colour);
  for (let i = 0; i < n; i++) { normal[i * 3 + 1] = 1; c.set(rgb, i * 3); }
  flat.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  flat.setAttribute('color', new Float32BufferAttribute(c, 3));
  return flat;
}

/** A hex colour in linear light, as three's vertex colours take it. */
export function hexRgb(hex: string): V3 {
  const v = parseInt(hex.slice(1), 16), lin = (c: number) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  return [lin((v >> 16) & 255), lin((v >> 8) & 255), lin(v & 255)];
}

/** The rings' sizes on the sand, as radii in units of `D`: the lit pool and the guide's thin ring. */
export const RING = { litInner: 0.16, litPeak: 0.33, outer: 0.44, guideInner: 0.33, guidePeak: 0.4 } as const;

/**
 * A soft ring of light lying flat on the sand: white, with its strength in the vertex alpha (0 at both edges,
 * 1 at `peak`), so its material colour and opacity set its light. Radii in units; z is toward the camera.
 */
export function ringGeometry(inner: number, peak: number, outer: number, segments = 48): BufferGeometry {
  const radii = [inner, (inner + peak) / 2, peak, (peak + outer) / 2, outer], alpha = [0, 0.7, 1, 0.55, 0];
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  for (let r = 0; r < radii.length; r++) for (let a = 0; a < segments; a++) {
    const t = (a / segments) * 2 * Math.PI;
    pos.push(radii[r] * Math.cos(t), 0, radii[r] * Math.sin(t));
    col.push(1, 1, 1, alpha[r]);
  }
  for (let r = 0; r < radii.length - 1; r++) for (let a = 0; a < segments; a++) {
    const i = r * segments + a, j = r * segments + ((a + 1) % segments), k = i + segments, l = j + segments;
    idx.push(i, j, k, j, l, k);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  return g;
}

/** The guide ring's light: a pale sand-white warmed by the shell's own lit colour, so it reads on wet sand in any sky. */
export const GUIDE_RING_LIGHT = '#FFF3D9';

/** The shell's kind and its picture, by slot (SS1.02). */
export const shellOf = (slot: number) => SONG3D_SHELLS[slot];

/** A shell's soft contact shadow: an ellipse under its footprint, turned along its length, a little toward the front right. */
export const SHADOW = { x: 0.03, z: 0.03, grow: 1.08 } as const;

/** The ellipse a model's footprint fills on the sand: its middle, its long axis' angle (x toward z) and its half-lengths. */
export function shadowOf(g: BufferGeometry) {
  // Only the shell's lowest sixth lies on the sand: a shell widest halfway up (the conch) casts its contact
  // shadow from where it rests, not from the whole of its plan.
  const p = g.getAttribute('position');
  let y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < p.count; i++) { y0 = Math.min(y0, p.getY(i)); y1 = Math.max(y1, p.getY(i)); }
  const low = Array.from({ length: p.count }, (_, i) => i).filter(i => p.getY(i) <= y0 + 0.15 * (y1 - y0)), n = low.length;
  let mx = 0, mz = 0;
  for (const i of low) { mx += p.getX(i) / n; mz += p.getZ(i) / n; }
  let xx = 0, zz = 0, xz = 0;
  for (const i of low) { const dx = p.getX(i) - mx, dz = p.getZ(i) - mz; xx += dx * dx; zz += dz * dz; xz += dx * dz; }
  const angle = 0.5 * Math.atan2(2 * xz, xx - zz), ca = Math.cos(angle), sa = Math.sin(angle);
  let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
  for (const i of low) {
    const dx = p.getX(i) - mx, dz = p.getZ(i) - mz, u = dx * ca + dz * sa, w = -dx * sa + dz * ca;
    a0 = Math.min(a0, u); a1 = Math.max(a1, u); b0 = Math.min(b0, w); b1 = Math.max(b1, w);
  }
  const cu = (a0 + a1) / 2, cw = (b0 + b1) / 2;
  return { x: mx + cu * ca - cw * sa, z: mz + cu * sa + cw * ca, angle, rx: (a1 - a0) / 2, rz: (b1 - b0) / 2 };
}

/** Footprint (x, z extents on the sand) of a model's lit geometry. */
export function footprintOf(g: BufferGeometry) {
  const p = g.getAttribute('position');
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < p.count; i++) { minX = Math.min(minX, p.getX(i)); maxX = Math.max(maxX, p.getX(i)); minZ = Math.min(minZ, p.getZ(i)); maxZ = Math.max(maxZ, p.getZ(i)); }
  return { minX, maxX, minZ, maxZ };
}

/** How fast `smooth` eases, for tests. */
export const easeStep = smooth;
