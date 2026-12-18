import {
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  PlaneGeometry,
  TorusGeometry,
} from 'three';
import { ball, box, cone, cyl, inflate, merge, paint } from '../../../kit3d/paint';
import { GROVE_ACTORS as A, type GroveSky } from './look';
import {
  BEETLE_HALF_H,
  BEETLE_HALF_W,
  COS_EL,
  CROWN_HALF_H,
  CROWN_HALF_W,
  DEFENSE_Y,
  HUSK_RADIUS,
  SHIELD_HALF_W,
  SIN_EL,
} from './view';

/**
 * Every Palm Patrol model, original and in the shared island 3D style: chunky rounded parts,
 * flat vertex colours and a cartoon ink line (added by the world). Units are logical units (u),
 * up is +y, the canopy is -z and the camera (and the Islander's back) is +z. Every builder returns
 * fresh geometry that the caller owns and frees.
 */

type V3 = [number, number, number];

/** Where the camera draws a local vertex, relative to the model's origin (logical units). */
const screenY = (y: number, z: number) => z * SIN_EL - y * COS_EL;

export type ScreenFit = { readonly sx: number; readonly s: number; readonly tx: number; readonly tz: number };

/** The drawn (projected) bounds of a geometry, in logical units relative to its origin. */
export function screenBounds(g: BufferGeometry): { minX: number; maxX: number; minY: number; maxY: number } {
  const p = g.getAttribute('position');
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = screenY(p.getY(i), p.getZ(i));
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  return { minX, maxX, minY, maxY };
}

/**
 * Scale a model so its drawn outline fills a collision box exactly (half width and half height on screen),
 * then slide it along the view's depth so the outline is centred on the origin. Heights keep their
 * proportion to depth, so a model never looks squashed. Returns the transform for seat points.
 */
export function fitToScreenBox(g: BufferGeometry, halfW: number, halfH: number): ScreenFit {
  const b = screenBounds(g);
  const sx = halfW / ((b.maxX - b.minX) / 2), s = halfH / ((b.maxY - b.minY) / 2);
  g.scale(sx, s, s);
  const c = screenBounds(g);
  const tx = -(c.minX + c.maxX) / 2, tz = -((c.minY + c.maxY) / 2) / SIN_EL;
  g.translate(tx, 0, tz);
  g.computeBoundingSphere();
  return { sx, s, tx, tz };
}

/** Centre a model's drawn outline on its origin without scaling it. */
export function centreOnScreen(g: BufferGeometry): BufferGeometry {
  const c = screenBounds(g);
  g.translate(-(c.minX + c.maxX) / 2, 0, -((c.minY + c.maxY) / 2) / SIN_EL);
  g.computeBoundingSphere();
  return g;
}

export const applyFit = (f: ScreenFit, p: V3): V3 => [p[0] * f.sx + f.tx, p[1] * f.s, p[2] * f.s + f.tz];

const BEETLE_LEGS: V3[] = [[13, 4, 9], [14, 4, 1], [13, 4, -7]];

type BeetlePalette = { shell: string; shellLight: string; belly: string; horn: string };

/** A beetle model and its ink line (a simple silhouette, so eyes and legs cost no outline). */
export type InkedModel = { readonly geometry: BufferGeometry; readonly ink: BufferGeometry };

/** A friendly rhinoceros beetle, head and big eyes toward the camera, horn curling up. Not fitted. */
function beetleParts(p: BeetlePalette, horns: 1 | 2): { parts: BufferGeometry[]; silhouette: BufferGeometry[] } {
  const parts: BufferGeometry[] = [
    // Rounded wing cases and the dark seam between them.
    ball(1, [0, 9, -4], p.shell, 12, [15, 9, 17]),
    box(1, .8, 26, [0, 17.6, -5], p.belly),
    ball(1, [-5, 14.5, -8], p.shellLight, 7, [6, 3.2, 8]),
    // Shield behind the head, the head, and the horn(s).
    ball(1, [0, 9.5, 10.5], p.shell, 10, [12, 8.2, 8.5]),
    ball(1, [-3.5, 14.5, 9], p.shellLight, 6, [4, 2.4, 3.5]),
    ball(1, [0, 7.5, 18.5], p.belly, 9, [8.2, 6.4, 6]),
    // Soft hind wings peeking out at the back.
    ball(1, [-9, 15, -18], A.beetleWing, 7, [6, .7, 8]).rotateY(-.25),
    ball(1, [9, 15, -18], A.beetleWing, 7, [6, .7, 8]).rotateY(.25),
  ];
  const silhouette: BufferGeometry[] = [
    ball(1, [0, 9, -4], p.shell, 10, [15, 9, 17]),
    ball(1, [0, 9.5, 10.5], p.shell, 8, [12, 8.2, 8.5]),
    ball(1, [0, 7.5, 18.5], p.belly, 8, [8.2, 6.4, 6]),
  ];
  const hornAt = horns === 1 ? [0] : [-3.6, 3.6];
  for (const x of hornAt) {
    const tilt: V3 = [.75, 0, -x * .05];
    parts.push(cone(horns === 1 ? 3 : 2.6, horns === 1 ? 12 : 11, [x, 13.5, 22.5], p.horn, 6, tilt), ball(horns === 1 ? 1.6 : 1.4, [x * 1.28, 18.5, 26], p.horn, 5));
    silhouette.push(cone(horns === 1 ? 3 : 2.6, horns === 1 ? 12 : 11, [x, 13.5, 22.5], p.horn, 6, tilt));
  }
  for (const s of [-1, 1]) {
    // Big friendly eyes, looking up toward the camera, and soft cheeks.
    parts.push(ball(3.1, [s * 4.8, 11, 21.6], A.eyeWhite, 7));
    parts.push(ball(1.7, [s * 4.6, 12.2, 23.9], A.eyePupil, 5));
    parts.push(ball(.6, [s * 4.1, 13.3, 24.6], A.eyeWhite, 4));
    parts.push(ball(1.4, [s * 7.2, 7.6, 21.4], A.cheek, 4));
    // Six little legs.
    for (const [x, y, z] of BEETLE_LEGS) parts.push(cyl(1.5, 1.1, 8, [s * x, y, z], p.belly, 4, [0, 0, s * 1.05]));
  }
  return { parts, silhouette };
}

/** Fit a beetle to its collision box, and carry its silhouette ink along with the same transform. */
function fitBeetle(b: { parts: BufferGeometry[]; silhouette: BufferGeometry[] }, halfW: number, halfH: number, inkThickness: number): InkedModel & { fit: ScreenFit } {
  const geometry = merge(b.parts), fit = fitToScreenBox(geometry, halfW, halfH);
  const sil = merge(b.silhouette);
  sil.scale(fit.sx, fit.s, fit.s);
  sil.translate(fit.tx, 0, fit.tz);
  const ink = inflate(sil, inkThickness);
  sil.dispose();
  return { geometry, ink, fit };
}

/** Standard beetle, fitted to its 36 x 42 u collision box. */
export function beetleGeometry(inkThickness = 1.1): InkedModel {
  const { geometry, ink } = fitBeetle(beetleParts({ shell: A.beetleShell, shellLight: A.beetleShellLight, belly: A.beetleBelly, horn: A.beetleHorn }, 1), BEETLE_HALF_W, BEETLE_HALF_H, inkThickness);
  return { geometry, ink };
}

/** Armored beetle: emerald plates and gold ridges over the same friendly body, fitted to 36 x 42 u. */
export function armoredBeetleGeometry(inkThickness = 1.1): InkedModel {
  const b = beetleParts({ shell: A.armorShell, shellLight: A.armorPlate, belly: A.beetleBelly, horn: A.beetleHorn }, 1);
  // Three raised plate ridges across the wing cases and a plate on the shield.
  for (const [z, w] of [[-14, 11], [-5, 14], [4, 13]] as const) b.parts.push(box(w * 2, 2.2, 2.6, [0, 15.5 - Math.abs(z + 5) * .12, z], A.armorRidge));
  b.parts.push(box(14, 2.4, 8, [0, 16.5, 10.5], A.armorPlate), box(3, 1.4, 7, [0, 17.9, 10.5], A.armorRidge));
  const { geometry, ink } = fitBeetle(b, BEETLE_HALF_W, BEETLE_HALF_H, inkThickness);
  return { geometry, ink };
}

/** Crown Beetle (1.5x): plum shell, two horns, fitted to 54 x 63 u. Returns where its crown sits. */
export function crownBeetleGeometry(inkThickness = 1.1): InkedModel & { crownSeat: V3 } {
  const { geometry, ink, fit } = fitBeetle(beetleParts({ shell: A.crownShell, shellLight: A.crownShellLight, belly: A.beetleBelly, horn: A.beetleHorn }, 2), CROWN_HALF_W, CROWN_HALF_H, inkThickness);
  // On top of the shield behind the head.
  return { geometry, ink, crownSeat: applyFit(fit, [0, 17.4, 6]) };
}

/** A small gold crown with five points and red gems; spins about its own upright axis. */
export function crownGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [cyl(9, 8, 5, [0, 2.5, 0], A.crownGold, 10), cyl(9.3, 9.3, 1.4, [0, .7, 0], A.crownGoldDeep, 10)];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2, x = Math.sin(a) * 7.6, z = Math.cos(a) * 7.6;
    parts.push(cone(2.4, 6, [x, 7.8, z], A.crownGold, 5), ball(1.3, [x, 11.2, z], A.crownGoldDeep, 4));
    parts.push(ball(1.3, [Math.sin(a + .63) * 9, 2.6, Math.cos(a + .63) * 9], A.crownGem, 4));
  }
  return merge(parts);
}

/** Woven coconut-net husk, radius 6 u: a coconut wrapped in a cream net, inked as a plain ball. Centred on its origin. */
export function huskGeometry(inkThickness = 0.8): InkedModel {
  const r = HUSK_RADIUS * .86;
  const parts: BufferGeometry[] = [ball(r, [0, 0, 0], A.huskShell, 8)];
  const ring = (rx: number, ry: number) => paint(new TorusGeometry(r * 1.02, .45, 3, 10).rotateX(rx).rotateY(ry), A.huskWeave);
  parts.push(ring(Math.PI / 2, 0), ring(0, 0), ring(0, Math.PI / 2), ring(Math.PI / 2, Math.PI / 4));
  parts.push(ball(1.1, [0, r + .6, 0], A.huskWeave, 4));
  const sil = ball(r * 1.04, [0, 0, 0], A.huskShell, 6), ink = inflate(sil, inkThickness);
  sil.dispose();
  return { geometry: merge(parts), ink };
}

/** Radius of a power-up bubble (u): big enough to read as a catchable prize. */
export const BUBBLE_RADIUS = 15;

/** The clear bubble around a power-up (drawn with its own see-through material). */
export function bubbleShellGeometry(): BufferGeometry {
  return merge([ball(BUBBLE_RADIUS, [0, 0, 0], A.bubble, 18)]);
}

/** A bright rim glint on the bubble, facing the camera. */
export function bubbleGlintGeometry(): BufferGeometry {
  const arc = paint(new TorusGeometry(BUBBLE_RADIUS * .78, .9, 4, 16, Math.PI * .55).rotateZ(Math.PI * .3), A.bubbleRim);
  return merge([faceCamera(arc).translate(0, 0, BUBBLE_RADIUS * .5), ball(1.6, [-6.5, 8, 6], A.bubbleRim, 6)]);
}

/** Twin Toss: a golden coconut with a shine. */
export function goldenCoconutGeometry(): BufferGeometry {
  return merge([
    ball(8.5, [0, 0, 0], A.goldenCoconut, 14, [1, .92, 1]),
    ball(1.3, [-2.6, 3.4, 7.4], A.goldenCoconutDeep, 6), ball(1.3, [2.6, 3.4, 7.4], A.goldenCoconutDeep, 6), ball(1.3, [0, .2, 8.2], A.goldenCoconutDeep, 6),
    ball(2.6, [-3.6, 5.2, 4.2], A.goldenShine, 8),
  ]);
}

/** Leaf Repair: an emerald palm frond with a pale midrib and leaflets. */
export function emeraldFrondGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [box(1.4, 1.2, 20, [0, 0, 0], A.emeraldMidrib, [0, .5, 0])];
  for (let i = 0; i < 4; i++) {
    const z = -7 + i * 4.6, len = 7.5 - Math.abs(i - 1.5) * 1.3;
    for (const s of [-1, 1]) parts.push(ball(1, [s * len * .55, 0, z], i % 2 ? A.emeraldFrond : A.emeraldFrondLight, 8, [len * .62, 1, 2.1]).rotateY(.5));
  }
  const g = merge(parts);
  g.rotateX(-.35);
  return g;
}

/** Leaf shield wear states: 3 fresh, 2 chewed, 1 worn thin. */
export type ShieldWear = 1 | 2 | 3;
const SHIELD_COLS = 9, SHIELD_ROWS = 3, SHIELD_HEIGHT = 26;

/**
 * A woven palm-frond leaf shield standing on the sand, 76 u wide (its guarded width), centred on screen.
 * Chewed cells drop out as it wears, and the weave fades toward straw.
 */
export function shieldGeometry(wear: ShieldWear): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const cw = (SHIELD_HALF_W * 2 - 6) / SHIELD_COLS, ch = SHIELD_HEIGHT / SHIELD_ROWS;
  // Chewed cells, deterministic: wear 2 loses a bite along the top, wear 1 loses more and fades.
  const chewed = wear === 3 ? new Set<string>() : wear === 2 ? new Set(['2,2', '6,2', '7,2', '4,1']) : new Set(['1,2', '2,2', '3,2', '5,2', '6,2', '7,2', '2,1', '4,1', '6,1', '3,0', '7,0']);
  for (let c = 0; c < SHIELD_COLS; c++) {
    for (let r = 0; r < SHIELD_ROWS; r++) {
      if (chewed.has(`${c},${r}`)) continue;
      const x = -SHIELD_HALF_W + 3 + cw * (c + .5), y = 3 + ch * (r + .5);
      const tone = wear === 1 ? ((c + r) % 2 ? A.shieldWorn : A.shieldMid) : (c + r) % 2 ? A.shieldDeep : wear === 3 ? A.shieldLight : A.shieldMid;
      // Alternate cells lean in and out a little, like a real weave.
      parts.push(box(cw * .96, ch * .94, 3.4, [x, y, (c + r) % 2 ? -.6 : .6], tone));
    }
  }
  // Straw binding along the top and bottom, and two posts at the guarded edges.
  const top = wear === 3 ? SHIELD_HEIGHT + 3 : wear === 2 ? SHIELD_HEIGHT + 1 : SHIELD_HEIGHT - 2;
  parts.push(box(SHIELD_HALF_W * 2 - 4, 2.4, 4.4, [0, 2.4, 0], A.shieldBinding));
  if (wear > 1) parts.push(box(SHIELD_HALF_W * 2 - 6, 2.2, 4.2, [0, top, 0], A.shieldBinding));
  for (const s of [-1, 1]) parts.push(cyl(2.2, 2.6, top + 3, [s * (SHIELD_HALF_W - 2), (top + 3) / 2, 0], A.slotStake, 6));
  return centreOnScreen(merge(parts));
}

/** An empty shield slot (W5-W6 gap, or a shield chewed through): two stakes and a slack rope on the sand. */
export function shieldSlotGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (const s of [-1, 1]) parts.push(cyl(2, 2.4, 9, [s * (SHIELD_HALF_W - 2), 4.5, 0], A.slotStake, 8), ball(2.4, [s * (SHIELD_HALF_W - 2), 9.4, 0], A.slotRope, 6));
  for (let i = 0; i < 8; i++) {
    const x = -SHIELD_HALF_W + 4 + i * ((SHIELD_HALF_W * 2 - 8) / 7);
    const sag = 7 - Math.sin((i / 7) * Math.PI) * 5.5;
    parts.push(ball(1.3, [x, sag, 0], A.slotRope, 5));
  }
  return centreOnScreen(merge(parts));
}

/** Give a geometry RGBA vertex colours: one colour, alpha by a function of the vertex. */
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

/** Turn a flat XY shape so it faces the camera. */
const faceCamera = (g: BufferGeometry) => g.rotateX(-Math.atan2(SIN_EL, COS_EL));

/** Breeze shield: a glowing teal curtain standing along the palm defense line, across the whole beach. */
export const BREEZE_HALF_SPAN = 900;
export const BREEZE_HEIGHT = 34;
export function breezeShieldGeometry(): BufferGeometry {
  const g = new PlaneGeometry(BREEZE_HALF_SPAN * 2, BREEZE_HEIGHT, 90, 4).translate(0, BREEZE_HEIGHT / 2, 0);
  const p = g.getAttribute('position');
  // A soft wave along the top edge.
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y > 1) p.setY(i, y + Math.sin(p.getX(i) / 22) * 2.4 * (y / BREEZE_HEIGHT));
  }
  return paintAlpha(g, A.breeze, (_x, y) => .62 - (y / BREEZE_HEIGHT) * .62);
}

/** Swoop warning: a warm amber glow along an upper side of the canopy, facing the camera. */
export function swoopGlowGeometry(): BufferGeometry {
  const g = new CircleGeometry(1, 28).scale(46, 96, 1);
  return faceCamera(paintAlpha(g, A.swoop, (x, y) => .7 * (1 - Math.min(1, Math.hypot(x / 46, y / 96)))));
}

/** Dive telegraph: a golden rim around a beetle, lying level at the beetle's height. */
export const TELEGRAPH_RIM_RX = 25;
export function telegraphRimGeometry(): BufferGeometry {
  const g = paint(new TorusGeometry(1, .09, 5, 28).rotateX(Math.PI / 2), A.telegraphRim);
  g.scale(TELEGRAPH_RIM_RX, TELEGRAPH_RIM_RX, TELEGRAPH_RIM_RX * 1.04);
  return merge([g]);
}

/** A soft round contact shadow (radius 1), dark in the middle and fading out. Lies on the sand. */
export function softShadowGeometry(): BufferGeometry {
  const g = new CircleGeometry(1, 20).rotateX(-Math.PI / 2);
  return paintAlpha(g, '#1C2B33', (x, _y, z) => .3 * (1 - Math.min(1, Math.hypot(x, z)) ** 2));
}

/**
 * A drifting high cloud or leaf-cluster shadow on the sand (radius about 1 before scaling). Four soft
 * lobes painted onto one grid, each vertex taking the darkest lobe rather than their sum: the peak
 * alpha is exactly 1 and overlapping lobes never darken past it, so the material's opacity is the
 * shadow's strength.
 */
export const DRIFT_LOBES = [[0, 0, 1], [.7, .25, .7], [-.65, .3, .75], [.2, -.45, .6]] as const;
export function driftShadowGeometry(): BufferGeometry {
  const g = new PlaneGeometry(2.8, 2.1, 16, 12).rotateX(-Math.PI / 2);
  return paintAlpha(g, '#24402E', (vx, _y, vz) => Math.max(0, ...DRIFT_LOBES.map(([x, z, r]) => {
    const d = Math.hypot(vx - x, vz - z) / r;
    return 1 - d * d;
  })));
}

// ---------------------------------------------------------------------------------------------
// Scenery
// ---------------------------------------------------------------------------------------------

/** The beach floor spans this much of the logical plane: wider than any phone or iPad shows. */
export const GROUND_X0 = -1700;
export const GROUND_X1 = 2060;
export const GROUND_Y0 = -1100;
export const GROUND_Y1 = 1700;
/** The shoreline behind the Islander. */
export const SHORE_Y = 574;

/** A strip of the ground plane between two logical rows, painted with a vertical gradient. */
function groundBand(y0: number, y1: number, c0: string, c1: string, lift = 0): BufferGeometry {
  const g = new PlaneGeometry(GROUND_X1 - GROUND_X0, (y1 - y0) / SIN_EL, 1, 1).rotateX(-Math.PI / 2);
  g.translate((GROUND_X0 + GROUND_X1) / 2, lift, (y0 + y1) / 2 / SIN_EL);
  const geo = g.toNonIndexed(), p = geo.getAttribute('position'), cols = new Float32Array(p.count * 3);
  const a = new Color(c0), b = new Color(c1);
  for (let i = 0; i < p.count; i++) {
    const t = (p.getZ(i) * SIN_EL - y0) / (y1 - y0), c = a.clone().lerp(b, Math.max(0, Math.min(1, t)));
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new Float32BufferAttribute(cols, 3));
  geo.deleteAttribute('uv');
  return geo;
}

/** Deterministic 0..1 hash for scenery placement. */
export function hash01(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

/** Sand from the shaded grove floor under the canopy, across the beach, to the wet shoreline. */
export function sandGeometry(sky: GroveSky): BufferGeometry {
  const parts: BufferGeometry[] = [
    groundBand(GROUND_Y0, -70, sky.groveFloor, sky.groveFloor),
    groundBand(-70, 40, sky.groveFloor, sky.sand),
    groundBand(40, SHORE_Y - 20, sky.sand, sky.sand),
    groundBand(SHORE_Y - 20, SHORE_Y + 2, sky.sand, sky.wetSand),
  ];
  // Soft wind ripples on the dry sand.
  for (let i = 0; i < 90; i++) {
    const x = GROUND_X0 + 200 + hash01(i * 3 + 1) * (GROUND_X1 - GROUND_X0 - 400), y = 50 + hash01(i * 3 + 2) * (SHORE_Y - 90);
    parts.push(paint(new CircleGeometry(1, 10).rotateX(-Math.PI / 2).scale(16 + hash01(i * 3) * 18, 1, 2.2).translate(x, .15, y / SIN_EL), sky.sandRipple));
  }
  return merge(parts);
}

/** The sunlit sea behind the Islander: foam at the shore, turquoise shallows, deep blue beyond, glints. */
export function seaGeometry(sky: GroveSky): BufferGeometry {
  const parts: BufferGeometry[] = [
    groundBand(SHORE_Y, SHORE_Y + 40, sky.shallows, sky.sea, .05),
    groundBand(SHORE_Y + 40, SHORE_Y + 170, sky.sea, sky.seaDeep, .05),
    groundBand(SHORE_Y + 170, GROUND_Y1, sky.seaDeep, sky.seaDeep, .05),
  ];
  // A wavy foam line along the shore.
  const foam = new PlaneGeometry(GROUND_X1 - GROUND_X0, 7 / SIN_EL, 220, 1).rotateX(-Math.PI / 2);
  const p = foam.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + Math.sin(p.getX(i) / 30) * 3.2);
  foam.translate((GROUND_X0 + GROUND_X1) / 2, .3, (SHORE_Y + 2) / SIN_EL);
  parts.push(paint(foam, sky.foam));
  // Sunlit glints scattered on the water.
  for (let i = 0; i < 70; i++) {
    const x = GROUND_X0 + 200 + hash01(i * 5 + 11) * (GROUND_X1 - GROUND_X0 - 400), y = SHORE_Y + 20 + hash01(i * 5 + 12) * 420;
    parts.push(paint(new CircleGeometry(1, 4).rotateX(-Math.PI / 2).scale(5 + hash01(i) * 5, 1, 1.2).translate(x, .4, y / SIN_EL), sky.glint));
  }
  return merge(parts);
}

/** Where the defense-line sprouts stand: just outside the Islander's rail on both sides, at y = 500. */
export const SPROUT_XS = [-26, -74, -122, -170, 386, 434, 482, 530] as const;

/**
 * The palm defense line at y = 500: a planted furrow of young coconut shoots across the beach,
 * flat enough for Coco's wheels to roll over.
 */
export function plantedStripGeometry(sky: GroveSky): BufferGeometry {
  const z = DEFENSE_Y / SIN_EL, parts: BufferGeometry[] = [];
  parts.push(paint(new PlaneGeometry(GROUND_X1 - GROUND_X0, 9 / SIN_EL).rotateX(-Math.PI / 2).translate((GROUND_X0 + GROUND_X1) / 2, .2, z), sky.plantedStrip));
  for (let x = GROUND_X0 + 300; x <= GROUND_X1 - 300; x += 24) {
    const j = hash01(Math.round(x)) * 6 - 3;
    parts.push(paint(new CircleGeometry(1, 5).rotateX(-Math.PI / 2).scale(4.2, 1, 1.6).rotateY(.6).translate(x + j - 2.5, .5, z), sky.sprout));
    parts.push(paint(new CircleGeometry(1, 5).rotateX(-Math.PI / 2).scale(4.2, 1, 1.6).rotateY(-.6).translate(x + j + 2.5, .5, z), sky.sprout));
  }
  return merge(parts);
}

/** A young palm for the defense line: a short ringed trunk and a little crown, about 40 u tall. */
export function sproutPalmGeometry(sky: GroveSky): BufferGeometry {
  const parts: BufferGeometry[] = [cyl(2.6, 3.6, 22, [0, 11, 0], sky.trunk, 6), cyl(3.7, 3.7, 1.6, [0, 6, 0], sky.trunkRing, 6), cyl(3.1, 3.1, 1.6, [0, 15, 0], sky.trunkRing, 6)];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    parts.push(ball(1, [0, 22, 8], i % 2 ? sky.frond : sky.frondLight, 4, [3.2, 1.2, 9]).rotateY(a));
  }
  parts.push(ball(2.6, [0, 22.5, 0], sky.coconut, 5));
  return merge(parts);
}

/** Tall palm trunk height (u), lean (u at the top), and crown height above the sand. */
export const PALM_TRUNK_H = 190;
export const PALM_LEAN = 34;

/** A tall curved coconut palm trunk with darker growth rings, leaning toward +x by PALM_LEAN. */
export function palmTrunkGeometry(sky: GroveSky): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const seg = 7;
  const at = (t: number): V3 => [PALM_LEAN * t * t, PALM_TRUNK_H * t, 0];
  for (let i = 0; i < seg; i++) {
    const t0 = i / seg, t1 = (i + 1) / seg, a = at(t0), b = at(t1);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const g = new CylinderGeometry(7.5 - 3 * t1, 7.5 - 3 * t0, len * 1.02, 6, 1, true);
    g.rotateZ(-Math.atan2(b[0] - a[0], b[1] - a[1]));
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0);
    parts.push(paint(g, i % 2 ? sky.trunk : sky.trunkRing));
  }
  return merge(parts);
}

/** Where the crown sits on top of the trunk. */
export const PALM_CROWN_AT: V3 = [PALM_LEAN, PALM_TRUNK_H, 0];

/** A coconut palm crown: eight drooping fronds of leaflets and a coconut cluster. Origin at the crown. */
export function palmCrownGeometry(sky: GroveSky): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const fronds = 8, len = 88, steps = 4;
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * Math.PI * 2 + .2;
    const pos: number[] = [], col: number[] = [];
    const ca = new Color(f % 2 ? sky.frond : sky.frondLight), cb = new Color(sky.frondDeep);
    const point = (t: number, side: number): V3 => {
      const r = len * t, droop = -40 * t * t, w = side * 14 * Math.sin(Math.PI * Math.min(1, t * 1.1));
      // Along the frond (r), across it (w), droop down at the tip.
      return [Math.cos(a) * r - Math.sin(a) * w, droop + Math.abs(side) * 2 * (1 - t), Math.sin(a) * r + Math.cos(a) * w];
    };
    const tri = (p: V3, q: V3, s: V3, c: Color) => { for (const v of [p, q, s]) { pos.push(v[0], v[1], v[2]); col.push(c.r, c.g, c.b); } };
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps, t1 = (i + 1) / steps;
      for (const side of [-1, 1]) {
        const m0 = point(t0, 0), m1 = point(t1, 0), e0 = point(t0, side), e1 = point(t1, side);
        const c = i % 2 ? ca : cb;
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
    parts.push(ball(6, [Math.sin(a) * 6, -6, Math.cos(a) * 6], sky.coconut, 5));
  }
  return merge(parts);
}

/** Weather pieces: a rain streak, a snowflake, a leaf and a firefly. */
export function rainGeometry(color: string): BufferGeometry {
  return merge([box(.9, 16, .9, [0, 0, 0], color, [0, 0, .18])]);
}
export function snowGeometry(color: string): BufferGeometry {
  return merge([ball(2.2, [0, 0, 0], color, 6)]);
}
export function leafGeometry(color: string): BufferGeometry {
  return merge([ball(1, [0, 0, 0], color, 6, [6, .8, 3])]);
}
export function fireflyGeometry(color: string): BufferGeometry {
  return merge([ball(2.6, [0, 0, 0], color, 5)]);
}
