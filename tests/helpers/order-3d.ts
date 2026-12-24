/**
 * Tall Order's 3D beach, for the scene-seam tests (order p1.09): the views the spec names, a round's state at a chosen
 * tray place and tower height, every wardrobe choice, and the Islander's front face measured through the real camera.
 */
import { Mesh, Vector3, type Object3D } from 'three';
import { accessories, brows, cheeks, defaultLook, freckles, hairStyles, hats, lashes, outfitPalettes, outfits, presentations, shoes, skinTones, type IslanderLook } from '../../src/islander/look';
import { createOrder, type OrderState } from '../../src/arcade/games/tall-order/order/engine';
import { FRUIT_KINDS, orderLevels, type FruitKind } from '../../src/arcade/games/tall-order/order/levels';
import { catchPiece, createBend } from '../../src/arcade/games/tall-order/order/tower';
import { orderFraming, type OrderFraming } from '../../src/arcade/games/tall-order/play/framing';
import type { StandWorld } from '../../src/arcade/games/tall-order/three/StandWorld';

/** The eyewear items: their front frames are part of the face. */
export const EYEWEAR = ['glasses', 'reading-glasses', 'safety-goggles'] as const;

export type OrderView = { label: string; w: number; h: number; top: number; bottom: number; left?: number; right?: number; family?: true };
/** The spec's views (L251) and the web build's 390 and 1280 pt windows. The family's devices are an iPhone 15 and an iPad mini. */
export const ORDER_VIEWS: readonly OrderView[] = [
  { label: '320 × 800 web view', w: 320, h: 800, top: 0, bottom: 0 },
  { label: 'narrow iPad window', w: 375, h: 1133, top: 24, bottom: 20 },
  { label: 'iPhone SE upright', w: 375, h: 667, top: 20, bottom: 0 },
  { label: 'iPhone 14 upright', w: 390, h: 844, top: 47, bottom: 34 },
  { label: 'iPhone 15 upright', w: 393, h: 852, top: 59, bottom: 34, family: true },
  { label: 'iPhone 15 Plus upright', w: 430, h: 932, top: 59, bottom: 34 },
  { label: 'iPad mini upright', w: 744, h: 1133, top: 24, bottom: 20, family: true },
  { label: 'iPad mini sideways', w: 1133, h: 744, top: 24, bottom: 20, family: true },
  { label: 'web 390', w: 390, h: 844, top: 0, bottom: 0 },
  { label: 'web 1280', w: 1280, h: 800, top: 0, bottom: 0 },
  { label: 'iPhone 15 upright, 44 pt left inset', w: 393, h: 852, top: 59, bottom: 34, left: 44, right: 0 },
];
export const viewNamed = (label: string) => ORDER_VIEWS.find(v => v.label === label)!;
export const framingOf = (v: OrderView, freePlay = false, fontScale = 1): OrderFraming =>
  orderFraming(v.w, v.h, { top: v.top, bottom: v.bottom, left: v.left ?? 0, right: v.right ?? 0 }, fontScale, freePlay);

/**
 * A round at its start with the tray at `tray` and `kinds` caught (bottom first), standing straight, the camera where the
 * engine would hold it once every ease has ended. `helper` draws Helper's tray.
 */
export function roundAt(tray: number, kinds: readonly FruitKind[] = [], helper = false, extra: Partial<OrderState> = {}): OrderState {
  let s = createOrder(orderLevels[0], 7, helper);
  let bend = createBend(tray);
  for (let i = 0; i < Math.min(kinds.length, 120); i++) bend = catchPiece(bend, tray, -1000);
  s = { ...s, tick: 2000, tray: { x: tray, finger: null, glide: false }, height: kinds.length, tower: kinds.slice(-2000), bend: { ...bend, base: tray, settle: kinds.length ? { at: 0, x: tray } : null }, ...extra };
  return s;
}
/** A tower of n fruit, the kinds taking turns in runs of three. */
export const towerOf = (n: number): FruitKind[] => Array.from({ length: n }, (_, i) => FRUIT_KINDS[Math.floor(i / 3) % FRUIT_KINDS.length]);

/**
 * Every wardrobe choice, one at a time from the default look: each outfit, palette, hat, hair style, accessory (every
 * eyewear item among them), shoe, skin tone and presentation. Then, with no eyewear and with each eyewear item, every
 * front-face option one at a time (each brow, lashes, each cheek and freckles), and the widest face of all: bold and
 * arched brows, lashes, rosy cheeks and freckles together. Only these options shape the front face (kit3d/islander.ts).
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
/** The widest front faces: each eyewear item (and none) with every face option that adds to the face's box. */
export const widestFaces = (): IslanderLook[] => everyLook().filter(l => l === defaultLook || (l.cheeks === 'rosy' && l.lashes === 'lashes' && l.freckles === 'freckles' && l.brows !== undefined && l.hat === 'none'));
/** The eyewear's front frames sit in front of this, in the head's own space (design note section 6). */
export const FRAME_FRONT = -0.192;

/** The rig's front face mesh: the last piece built on the head, drawn without an ink outline (kit3d/islander.ts). */
export function faceMesh(head: Object3D): Mesh {
  const meshes = head.children.filter(c => (c as Mesh).isMesh) as Mesh[];
  return meshes[meshes.length - 1];
}

export type ScreenBox = { minX: number; maxX: number; minY: number; maxY: number };
/** A point in the world, on screen in points through the world's real camera. */
export function toScreen(world: StandWorld, f: OrderFraming, p: Vector3): { x: number; y: number } {
  const v = p.clone().project(world.camera);
  return { x: ((v.x + 1) / 2) * f.width, y: ((1 - v.y) / 2) * f.height };
}

/**
 * The front face's box on screen, in H from the tray's centre (x) and above the tray's line (y), with the camera at its
 * bottom edge `cam`: the face mesh of the same look without eyewear, joined with only the eyewear's front frames.
 */
export function faceBox(world: StandWorld, bare: StandWorld | null, f: OrderFraming, tray: number, cam = 0): ScreenBox {
  const head = world.islander.head;
  head.updateWorldMatrix(true, false);
  const box: ScreenBox = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  const add = (g: Mesh, cut: boolean) => {
    const p = g.geometry.getAttribute('position'), v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      if (cut && v.z > FRAME_FRONT) continue;
      const s = toScreen(world, f, v.applyMatrix4(head.matrixWorld));
      const x = (s.x - f.middle) / f.H - tray, y = (f.line - s.y) / f.H + cam;
      box.minX = Math.min(box.minX, x); box.maxX = Math.max(box.maxX, x); box.minY = Math.min(box.minY, y); box.maxY = Math.max(box.maxY, y);
    }
  };
  if (bare) { add(faceMesh(bare.islander.head), false); add(faceMesh(head), true); } else add(faceMesh(head), false);
  return box;
}
