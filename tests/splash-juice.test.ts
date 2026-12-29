/**
 * splash p1.25 (spec-fruit-splash "Trail and cut": the inside of each fruit shows when it splits): a cut half's inside
 * reads as its designed colour by day, and stays fresh and juicy at sunset and night, never dulled or browned.
 *
 * **The cause.** The halves were drawn on the scene's Lambert material. Their cut face is flat and turned to the camera
 * (+z), and the scene's lights hardly reach a face turned that way: the low sun stands at (−7, 9, 3), so it falls on
 * the face at n·L = 0.25, and the hemisphere light gives it only half its sky colour, mixed half and half with its warm
 * brown ground colour. Together they lit the face at under half its colour, and warm: mango gold #FFD45C drew as #B99138,
 * the very pixel measured in the play stills, and star apple's near-white flesh as a grey-tan. Now the halves are unlit, their
 * colours multiplied by each sky's `halves` tint (three/sky.ts), as Flip is.
 *
 * **The picture test.** Each fruit look's half is drawn by the world's real material under each sky: for every face of
 * the inside turned to the camera, the colour that reaches the screen is worked out as three's material shades it (an
 * unlit material: its vertex colour times the material's colour; a Lambert one: that colour times the scene's own lights
 * on its normal, `lightOn`, as tests/helpers/crossing-colour.ts adds them up), and read back in sRGB. Flat faces are
 * flat-shaded, so that is each pixel of the face. Then:
 * - **Day:** within CIEDE2000 `DAY_DE` of the designed colour, each of its flesh colours.
 * - **Sunset and night:** CIELAB L* at least `LIGHT_SHARE` of the designed colour's (and never under `LIGHT_FLOOR`), its
 *   chroma at least `CHROMA_SHARE` of the designed colour's, its hue within `HUE_TURN` degrees where the designed colour
 *   has a clear hue (chroma ≥ 15), and within CIEDE2000 `NEVER_BROWN` of the designed colour; and lighter than the half's
 *   own rind and than the whole fruit's skin as the sky lights it.
 *
 * Planted fault (fails here): the halves back on the scene's Lambert material, the old shading.
 */
import { Color, MeshBasicMaterial, MeshLambertMaterial, type BufferGeometry, type Material } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { LagoonWorld } from '../src/arcade/games/fruit-splash/three/LagoonWorld';
import { FRUIT_LOOKS, SKINS } from '../src/arcade/games/fruit-splash/three/pieces';
import type { SkyId } from '../src/arcade/games/fruit-splash/three/sky';
import { timesOfDay } from '../src/home/atmosphere';
import { lightOn, rgb, type Rgb } from './helpers/crossing-colour';
import { devices, viewOf } from './helpers/splash-devices';
import { frameOn } from './helpers/splash-3d';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** The bounds. */
const DAY_DE = 2, LIGHT_SHARE = 0.85, LIGHT_FLOOR = 60, CHROMA_SHARE = 0.7, HUE_TURN = 20, NEVER_BROWN = 12;
/** The designed colours (three/pieces.ts `INSIDES`): each look's flesh, two for the lime's wedges, and its rind. */
const DESIGNED: readonly { name: string; flesh: readonly string[]; rind: string }[] = [
  { name: 'papaya', flesh: ['#FF9A4D'], rind: '#8FB23C' },
  { name: 'mango', flesh: ['#FFD45C'], rind: '#E7A43A' },
  { name: 'star apple', flesh: ['#F4EAF7'], rind: '#6E3D8C' },
  { name: 'lime', flesh: ['#CBEE8E', '#B2DC6C'], rind: '#4E8F2C' },
];

/** CIELAB from linear light (D65), and its chroma and hue. */
function lab(c: Rgb): [number, number, number] {
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  const x = f((0.4124564 * c[0] + 0.3575761 * c[1] + 0.1804375 * c[2]) / 0.95047), y = f(0.2126729 * c[0] + 0.7151522 * c[1] + 0.072175 * c[2]);
  const z = f((0.0193339 * c[0] + 0.119192 * c[1] + 0.9503041 * c[2]) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const lch = (c: Rgb) => { const [L, a, b] = lab(c); return { L, C: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 }; };
const hexOf = (c: Rgb) => `#${new Color(...(c.map(v => Math.min(1, Math.max(0, v))) as [number, number, number])).getHexString().toUpperCase()}`;
/** CIEDE2000 (the helper's, on Lab). */
function de2000(c1: Rgb, c2: Rgb): number {
  const [L1, a1, b1] = lab(c1), [L2, a2, b2] = lab(c2), rad = Math.PI / 180;
  const mean7 = ((Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2) ** 7, g = 0.5 * (1 - Math.sqrt(mean7 / (mean7 + 25 ** 7)));
  const p1 = a1 * (1 + g), p2 = a2 * (1 + g), C1 = Math.hypot(p1, b1), C2 = Math.hypot(p2, b2);
  const hue = (b: number, a: number) => (a === 0 && b === 0 ? 0 : (Math.atan2(b, a) / rad + 360) % 360), h1 = hue(b1, p1), h2 = hue(b2, p2), grey = C1 * C2 === 0;
  let dh = grey ? 0 : h2 - h1;
  if (dh > 180) dh -= 360; else if (dh < -180) dh += 360;
  const dL = L2 - L1, dC = C2 - C1, dH = 2 * Math.sqrt(C1 * C2) * Math.sin((dh / 2) * rad), L = (L1 + L2) / 2, C = (C1 + C2) / 2;
  const H = grey ? h1 + h2 : Math.abs(h1 - h2) <= 180 ? (h1 + h2) / 2 : h1 + h2 < 360 ? (h1 + h2 + 360) / 2 : (h1 + h2 - 360) / 2;
  const T = 1 - 0.17 * Math.cos((H - 30) * rad) + 0.24 * Math.cos(2 * H * rad) + 0.32 * Math.cos((3 * H + 6) * rad) - 0.2 * Math.cos((4 * H - 63) * rad);
  const sL = 1 + (0.015 * (L - 50) ** 2) / Math.sqrt(20 + (L - 50) ** 2), sC = 1 + 0.045 * C, sH = 1 + 0.015 * C * T;
  const rT = -2 * Math.sqrt(C ** 7 / (C ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((H - 275) / 25) ** 2)) * rad);
  return Math.sqrt((dL / sL) ** 2 + (dC / sC) ** 2 + (dH / sH) ** 2 + rT * (dC / sC) * (dH / sH));
}

/** A colour (linear) as a material draws it on a face with normal `normal`, under the world's lights. */
function shade(world: LagoonWorld, mat: Material, colour: Rgb, normal: Rgb): Rgb {
  const tint = (mat as MeshBasicMaterial).color.toArray() as unknown as Rgb, base = colour.map((v, i) => v * tint[i]) as unknown as Rgb;
  if ((mat as MeshBasicMaterial).isMeshBasicMaterial) return base.map(v => Math.min(1, v)) as unknown as Rgb;
  const light = lightOn(world.scene, normal), glow = (mat as MeshLambertMaterial).emissive?.toArray() ?? [0, 0, 0];
  return base.map((v, i) => Math.min(1, v * light[i] + (glow[i] as number))) as unknown as Rgb;
}

/** Each colour on the half's cut face (z = 0, facing +z) as drawn under the world's current sky: by its designed colour. */
function drawnFace(world: LagoonWorld, look: number): Map<string, Rgb> {
  const mesh = world.halves[look], g: BufferGeometry = mesh.geometry, p = g.getAttribute('position'), n = g.getAttribute('normal'), c = g.getAttribute('color');
  const out = new Map<string, Rgb>();
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(p.getZ(i)) > 1e-9 || n.getZ(i) < 0.99) continue;
    const own: Rgb = [c.getX(i), c.getY(i), c.getZ(i)], key = hexOf(own);
    if (!out.has(key)) out.set(key, shade(world, mesh.material as Material, own, [0, 0, 1]));
  }
  return out;
}

/** The whole fruit's skin as drawn where it faces the camera (the world's whole-object material, its lights). */
const wholeSkin = (world: LagoonWorld, look: number) => shade(world, world.wholeLit, rgb(SKINS[look]), [0, 0, 1]);

type Reading = { look: string; sky: SkyId; designed: string; drawn: string; de: number; L: number; C: number; dh: number; rindL: number; skinL: number; designedL: number; designedC: number };
function readings(world: LagoonWorld): Reading[] {
  const v = viewOf(devices[0]), out: Reading[] = [];
  for (const sky of timesOfDay) {
    world.update({ ...frameOn(v), sky });
    for (let look = 0; look < FRUIT_LOOKS; look++) {
      const face = drawnFace(world, look), d = DESIGNED[look];
      const rind = face.get(d.rind), skin = wholeSkin(world, look);
      if (!rind) throw new Error(`${d.name}: no rind on its face`);
      for (const flesh of d.flesh) {
        const drawn = face.get(flesh);
        if (!drawn) throw new Error(`${d.name}: no ${flesh} on its face`);
        const want = rgb(flesh), a = lch(drawn), b = lch(want);
        let dh = Math.abs(a.h - b.h); if (dh > 180) dh = 360 - dh;
        out.push({ look: d.name, sky, designed: flesh, drawn: hexOf(drawn), de: de2000(drawn, want), L: a.L, C: a.C, dh, rindL: lch(rind).L, skinL: lch(skin).L, designedL: b.L, designedC: b.C });
      }
    }
  }
  return out;
}

function problems(rs: Reading[]): string[] {
  const out: string[] = [];
  for (const r of rs) {
    const tag = `${r.look} ${r.designed} at ${r.sky}: drawn ${r.drawn}`;
    if (r.sky === 'day') { if (r.de > DAY_DE) out.push(`${tag}, ΔE2000 ${r.de.toFixed(1)} from its design (bound ${DAY_DE})`); continue; }
    if (r.L < Math.max(LIGHT_FLOOR, LIGHT_SHARE * r.designedL)) out.push(`${tag}, L* ${r.L.toFixed(1)} under the floor`);
    if (r.C < CHROMA_SHARE * r.designedC) out.push(`${tag}, chroma ${r.C.toFixed(1)} under ${CHROMA_SHARE} of ${r.designedC.toFixed(1)}`);
    if (r.designedC >= 15 && r.dh > HUE_TURN) out.push(`${tag}, hue turned ${r.dh.toFixed(0)}°`);
    if (r.de > NEVER_BROWN) out.push(`${tag}, ΔE2000 ${r.de.toFixed(1)} from its design`);
    if (r.L <= r.rindL) out.push(`${tag}, no lighter than its rind (L* ${r.rindL.toFixed(1)})`);
    if (r.L <= r.skinL) out.push(`${tag}, no lighter than the whole fruit's skin (L* ${r.skinL.toFixed(1)})`);
  }
  return out;
}

describe('a cut half\'s inside', () => {
  it('reads as its designed colour by day, and stays fresh and juicy at sunset and night', () => {
    const world = new LagoonWorld(defaultLook), rs = readings(world);
    world.dispose();
    for (const r of rs) console.log(`${r.look} ${r.designed} ${r.sky}: drawn ${r.drawn}, ΔE2000 ${r.de.toFixed(2)}, L* ${r.L.toFixed(1)} (designed ${r.designedL.toFixed(1)}, rind ${r.rindL.toFixed(1)}, skin ${r.skinL.toFixed(1)}), chroma ${r.C.toFixed(1)} (${r.designedC.toFixed(1)}), hue turn ${r.dh.toFixed(1)}°`);
    expect(rs.length).toBe(timesOfDay.length * 5);
    expect(problems(rs)).toEqual([]);
  });

  it('planted fault: the halves back on the scene\'s lit material, the old shading, fail', () => {
    const world = new LagoonWorld(defaultLook);
    for (const mesh of world.halves) mesh.material = world.materials.lit;
    const rs = readings(world), bad = problems(rs);
    world.dispose();
    const mango = rs.find(r => r.look === 'mango' && r.sky === 'day')!;
    console.log(`old shading: mango by day ${mango.drawn} (the stills measured #B99138); ${bad.length} problems`);
    expect(mango.drawn).toBe('#B99138');
    expect(bad.some(b => b.startsWith('star apple') && b.includes('sunset'))).toBe(true);
    expect(bad.length).toBeGreaterThan(8);
  });
});
