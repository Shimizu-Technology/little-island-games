/**
 * Fruit Splash's 3D lagoon, for the scene-seam tests (splash p1.14): frames built by hand on any view, every wardrobe
 * choice, the heaviest Islander, points through the world's real camera, and the Islander's face, basket and whole body
 * measured on screen. A test that builds a LagoonWorld mocks react-native-svg, as the other 3D scene tests do.
 */
import { Box3, Matrix4, Mesh, Vector3, type InstancedMesh, type Object3D } from 'three';
import { accessories, brows, cheeks, defaultLook, freckles, hairStyles, hats, lashes, outfitPalettes, outfits, presentations, shoes, skinTones, type IslanderLook } from '../../src/islander/look';
import { splashFrame, type FrameObject, type FrameTrail, type SplashFrame } from '../../src/arcade/games/fruit-splash/play/frame';
import type { Half } from '../../src/arcade/games/fruit-splash/play/halves';
import { screenToLagoon, type Rect, type SplashView } from '../../src/arcade/games/fruit-splash/play/view';
import type { LagoonWorld } from '../../src/arcade/games/fruit-splash/three/LagoonWorld';
import { createSplash } from '../../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel } from '../../src/arcade/games/fruit-splash/splash/levels';

/** The eyewear items: their front frames are part of the face. */
export const EYEWEAR = ['glasses', 'reading-glasses', 'safety-goggles'] as const;
/** The largest whole object a round can throw: Helper's largest fruit, 0.268 H across and 10% more. */
export const LARGEST_R = 0.1474;

/** A frame on `v` with only what a test gives it: no objects, halves or trails unless asked. */
export function frameOn(v: SplashView, parts: { objects?: FrameObject[]; halves?: Half[]; trails?: FrameTrail[]; splashes?: SplashFrame['splashes'] } = {}): SplashFrame {
  const base = splashFrame(createSplash(splashLevel('w1-1'), splashLevel('w1-1').seeds[0], false), v, 0, true);
  return { ...base, objects: parts.objects ?? [], halves: parts.halves ?? [], trails: parts.trails ?? [], splashes: parts.splashes ?? [], reduced: false };
}
/** A whole object for a hand-built frame. */
export const whole = (id: number, toss: number, x: number, y: number, r = LARGEST_R, kind: 'fruit' | 'puffer' = 'fruit', look = 0, spin = 0.7): FrameObject => ({ id, kind, look, toss, x, y, r, spin });

/** A world point on screen, in points from the screen's top-left, through the world's real camera. */
export function toScreen(world: LagoonWorld, v: SplashView, p: Vector3): { x: number; y: number } {
  const q = p.clone().project(world.camera);
  return { x: ((q.x + 1) / 2) * v.width, y: ((1 - q.y) / 2) * v.height };
}

export type Box = { minX: number; maxX: number; minY: number; maxY: number };
const empty = (): Box => ({ minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
const grow = (b: Box, s: { x: number; y: number }) => { b.minX = Math.min(b.minX, s.x); b.maxX = Math.max(b.maxX, s.x); b.minY = Math.min(b.minY, s.y); b.maxY = Math.max(b.maxY, s.y); };

/** Every vertex of `mesh` (instance `i` of an instanced one), in the world. */
export function worldPoints(mesh: Mesh | InstancedMesh, i = -1): Vector3[] {
  const m = new Matrix4(), out: Vector3[] = [];
  mesh.updateWorldMatrix(true, false);
  if (i >= 0) (mesh as InstancedMesh).getMatrixAt(i, m); else m.identity();
  m.premultiply(mesh.matrixWorld);
  const p = mesh.geometry.getAttribute('position');
  for (let k = 0; k < p.count; k++) out.push(new Vector3().fromBufferAttribute(p, k).applyMatrix4(m));
  return out;
}
/** Where a mesh is drawn on screen, in points. */
export function screenBox(world: LagoonWorld, v: SplashView, meshes: readonly (Mesh | InstancedMesh)[], i = -1): Box {
  const b = empty();
  for (const mesh of meshes) for (const p of worldPoints(mesh, i)) grow(b, toScreen(world, v, p));
  return b;
}
/** Every mesh under `root`, the rig's flat contact shadow left out when asked. */
export function meshesOf(root: Object3D, skip?: Object3D): Mesh[] {
  const out: Mesh[] = [];
  root.traverse(o => { if ((o as Mesh).isMesh && o !== skip && o.visible) out.push(o as Mesh); });
  return out;
}

/** The rig's front face mesh: the last piece built on the head, drawn without an ink outline (kit3d/islander.ts). */
export function faceMesh(head: Object3D): Mesh {
  const meshes = head.children.filter(c => (c as Mesh).isMesh) as Mesh[];
  return meshes[meshes.length - 1];
}
/** The eyewear's front frames sit in front of this, in the head's own space. */
export const FRAME_FRONT = -0.192;
/**
 * The face on screen, in points: the face mesh of the same look without eyewear (`bare`, a world showing it), joined
 * with only the eyewear's front frames, as Tall Order's face test measures it.
 */
export function faceBox(world: LagoonWorld, bare: LagoonWorld | null, v: SplashView): Box {
  const b = empty();
  const add = (w: LagoonWorld, cut: boolean) => {
    const head = w.islander.head, mesh = faceMesh(head), p = mesh.geometry.getAttribute('position'), q = new Vector3();
    head.updateWorldMatrix(true, false);
    for (let k = 0; k < p.count; k++) {
      q.fromBufferAttribute(p, k);
      if (cut && q.z > FRAME_FRONT) continue;
      grow(b, toScreen(world, v, q.applyMatrix4(head.matrixWorld)));
    }
  };
  if (bare) { add(bare, false); add(world, true); } else add(world, false);
  return b;
}
/** The Islander's whole drawn body on screen, the contact shadow included. */
export const islanderBox = (world: LagoonWorld, v: SplashView) => screenBox(world, v, meshesOf(world.islanderRoot));
/** The basket on screen. */
export const basketBox = (world: LagoonWorld, v: SplashView) => screenBox(world, v, meshesOf(world.basket));
/** Whether a box lies inside a rect, `slack` points allowed. */
export const within = (b: Box, r: Rect, slack = 0) => b.minX >= r.x - slack && b.maxX <= r.x + r.width + slack && b.minY >= r.y - slack && b.maxY <= r.y + r.height + slack;
/** How far a box stays from the band, in points: negative if it covers any of it. */
export function bandClearance(b: Box, v: SplashView): number {
  const band = v.band, right = band.x + band.width, bottom = band.y + band.height;
  const dx = Math.max(band.x - b.maxX, b.minX - right), dy = Math.max(band.y - b.maxY, b.minY - bottom);
  return Math.max(dx, dy);
}
/** A screen point as a lagoon point on the view. */
export const lagoonOf = (v: SplashView, p: { x: number; y: number }) => screenToLagoon(v, p.x, p.y);
/** The axis-aligned box of a mesh in the world. */
export const worldBox = (o: Object3D) => new Box3().setFromObject(o, true);

/**
 * Every wardrobe choice, one at a time from the default look: each outfit, palette, hat, hair style, accessory (every
 * eyewear item among them), shoe, skin tone and presentation. Then, with no eyewear and with each eyewear item, every
 * front-face option one at a time, and the widest faces: bold and arched brows, lashes, rosy cheeks and freckles.
 */
export function everyLook(): IslanderLook[] {
  const looks: IslanderLook[] = [defaultLook];
  const one = <K extends keyof IslanderLook>(base: IslanderLook, key: K, options: readonly (IslanderLook[K])[]) => { for (const o of options) looks.push({ ...base, [key]: o }); };
  one(defaultLook, 'outfit', outfits); one(defaultLook, 'palette', Object.keys(outfitPalettes) as (keyof typeof outfitPalettes)[]); one(defaultLook, 'hat', hats);
  one(defaultLook, 'hairStyle', hairStyles); one(defaultLook, 'accessory', accessories); one(defaultLook, 'shoes', shoes);
  one(defaultLook, 'skinTone', Object.keys(skinTones) as (keyof typeof skinTones)[]); one(defaultLook, 'presentation', presentations);
  for (const accessory of ['none', ...EYEWEAR] as const) {
    const base: IslanderLook = { ...defaultLook, accessory };
    one(base, 'brows', brows); one(base, 'lashes', lashes); one(base, 'cheeks', [...cheeks, undefined]); one(base, 'freckles', freckles);
    for (const b of ['bold', 'arched'] as const) looks.push({ ...base, brows: b, lashes: 'lashes', cheeks: 'rosy', freckles: 'freckles' });
  }
  return looks;
}

/** The heaviest Islander a child can choose: each category's heaviest option, combined (as tests/beach-3d-scene.test.ts). */
export function heaviestLook(world: LagoonWorld): IslanderLook {
  const count = () => { let t = 0; world.islander.root.traverse(o => { const m = o as Mesh; if (m.isMesh) t += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3; }); return t; };
  let look: IslanderLook = { ...defaultLook, brows: 'bold', lashes: 'lashes', cheeks: 'rosy', freckles: 'freckles' };
  const pick = <K extends keyof IslanderLook>(key: K, options: readonly IslanderLook[K][]) => {
    let best = options[0], most = -1;
    for (const option of options) { world.setLook({ ...look, [key]: option }); const t = count(); if (t > most) { most = t; best = option; } }
    look = { ...look, [key]: best };
  };
  pick('hairStyle', hairStyles); pick('hat', hats); pick('outfit', outfits); pick('accessory', accessories); pick('shoes', shoes);
  world.setLook(defaultLook);
  return look;
}
