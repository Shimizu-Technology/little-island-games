import type { BufferGeometry } from 'three';
import { ball, box, cone, cyl, merge, rbox } from '../../../kit3d/paint';
import type { OutfitId } from '../../../progress';
import { GROVE_ACTORS as A } from './look';

/**
 * Coco, the wooden coconut launcher and woven basket the Islander pushes along the beach. The four
 * star unlocks are four launcher and basket designs (Leon's Q1): Coco is never a character and never
 * covers the Islander. Units are logical units; the origin is the sand under the cart's middle, the
 * barrel points up toward the canopy (-z) and the handles face the Islander (+z).
 */
export type LauncherDesignId = OutfitId;

export type LauncherDesign = {
  readonly id: LauncherDesignId;
  readonly name: string;
  readonly cart: string;
  readonly cartDeep: string;
  readonly trim: string;
  readonly basket: string;
  readonly basketWeave: string;
  readonly barrel: string;
  readonly barrelBand: string;
  readonly wheel: string;
  readonly hub: string;
};

export const LAUNCHER_DESIGNS: Record<LauncherDesignId, LauncherDesign> = {
  // Woven coconut wood with leaf trim.
  island: { id: 'island', name: 'Island launcher', cart: '#A8743F', cartDeep: '#7A5130', trim: '#5DB147', basket: '#D9A75A', basketWeave: '#A87437', barrel: '#8A5A33', barrelBand: '#E9C57A', wheel: '#6E4A2E', hub: '#E9C57A' },
  // A straw cart under a woven sun-hat canopy with a coral band.
  sunhat: { id: 'sunhat', name: 'Sun-hat basket', cart: '#E8C27A', cartDeep: '#C99A55', trim: '#FF7A66', basket: '#F4D894', basketWeave: '#D2A85E', barrel: '#B98245', barrelBand: '#FF7A66', wheel: '#9A6B3E', hub: '#FFD978' },
  // Grey driftwood planks, a navy trim, a brass compass and a little flag.
  explorer: { id: 'explorer', name: 'Ocean explorer', cart: '#B7A68C', cartDeep: '#8C7B64', trim: '#31466B', basket: '#C9B48E', basketWeave: '#8F7C5E', barrel: '#6F6253', barrelBand: '#D8A845', wheel: '#5B4E42', hub: '#D8A845' },
  // A deep night-blue shell cart with glowing star shells.
  starlight: { id: 'starlight', name: 'Starlight', cart: '#3E3A78', cartDeep: '#2B2858', trim: '#FFE27A', basket: '#6C64B8', basketWeave: '#4A438F', barrel: '#2F2C63', barrelBand: '#9FE6FF', wheel: '#29264F', hub: '#FFE27A' },
};

export function launcherDesignFor(id: LauncherDesignId | undefined): LauncherDesign {
  return (id && LAUNCHER_DESIGNS[id]) || LAUNCHER_DESIGNS.island;
}

/** Barrel: from its base on the deck, tilted up toward the canopy. */
const BARREL_BASE: [number, number, number] = [0, 12.5, -1];
const BARREL_LENGTH = 17;
const BARREL_TILT = (32 * Math.PI) / 180;
/** The barrel's mouth, where a husk leaves the launcher (relative to the cart origin). */
export const LAUNCHER_MUZZLE: readonly [number, number, number] = [
  0,
  BARREL_BASE[1] + Math.sin(BARREL_TILT) * BARREL_LENGTH,
  BARREL_BASE[2] - Math.cos(BARREL_TILT) * BARREL_LENGTH,
];
/** Middle of the push bar, where the Islander's hands rest. */
export const LAUNCHER_HANDLE: readonly [number, number, number] = [0, 25, 14];
export const LAUNCHER_HANDLE_HALF_W = 9;

/** One net barrel (the second one is added by Twin Toss). Origin at the cart origin, centred in x. */
export function launcherBarrelGeometry(d: LauncherDesign): BufferGeometry {
  const dir: [number, number, number] = [0, Math.sin(BARREL_TILT), -Math.cos(BARREL_TILT)];
  const along = (t: number): [number, number, number] => [0, BARREL_BASE[1] + dir[1] * t, BARREL_BASE[2] + dir[2] * t];
  const tilt: [number, number, number] = [-(Math.PI / 2 - BARREL_TILT), 0, 0];
  return merge([
    cyl(4.4, 5, BARREL_LENGTH, along(BARREL_LENGTH / 2), d.barrel, 10, tilt),
    cyl(5.3, 5.3, 1.8, along(3), d.barrelBand, 10, tilt),
    cyl(4.9, 4.9, 1.8, along(BARREL_LENGTH - 1), d.barrelBand, 10, tilt),
    // A net tucked in the mouth.
    ball(3.2, along(BARREL_LENGTH - .4), A.huskWeave, 8),
    // Swivel block holding the barrel on the deck.
    rbox(9, 4, 7, [0, BARREL_BASE[1] - 1.5, BARREL_BASE[2]], d.cartDeep, 1.2),
  ]);
}

/** The cart, push bar, wheels and woven basket of spare husks for one design (no barrel). */
export function launcherCartGeometry(d: LauncherDesign): { body: BufferGeometry; glow: BufferGeometry | null } {
  const parts: BufferGeometry[] = [
    // Deck of planks.
    rbox(32, 5, 24, [0, 9.5, 2], d.cart, 1.6),
    ...[-8, 0, 8].map(x => box(.8, .6, 23, [x + 4, 12.1, 2], d.cartDeep)),
    rbox(33, 2, 25, [0, 6.6, 2], d.cartDeep, .8),
    // Push bar and its two posts.
    cyl(1.6, 1.6, LAUNCHER_HANDLE_HALF_W * 2 + 4, [...LAUNCHER_HANDLE], d.trim, 8, [0, 0, Math.PI / 2]),
    ...[-1, 1].map(s => cyl(1.4, 1.6, 16, [s * (LAUNCHER_HANDLE_HALF_W + 1), 17.5, 12.5], d.cartDeep, 8, [-.22, 0, 0])),
    // Woven basket of spare coconut nets at the back left.
    cyl(6.6, 5.4, 8, [-10, 16, 8], d.basket, 12),
    cyl(6.9, 6.9, 1.4, [-10, 19.6, 8], d.basketWeave, 12),
    cyl(6.1, 6.1, 1.2, [-10, 14.6, 8], d.basketWeave, 12),
    ball(3.2, [-12, 21, 7], A.huskShell, 7), ball(3.2, [-8, 21.2, 9.5], A.huskShell, 7), ball(3, [-9.6, 22.6, 6], A.huskShell, 7),
  ];
  // Four wheels rolling along the beach (axles run up the screen, so the cart slides sideways).
  for (const x of [-13, 13]) for (const z of [-7, 11]) {
    parts.push(cyl(5.6, 5.6, 3, [x, 5.6, z], d.wheel, 12, [Math.PI / 2, 0, 0]), cyl(2, 2, 3.4, [x, 5.6, z], d.hub, 8, [Math.PI / 2, 0, 0]));
  }
  let glow: BufferGeometry | null = null;
  switch (d.id) {
    case 'island':
      // Two tucked palm leaves at the front corners.
      for (const s of [-1, 1]) parts.push(ball(1, [s * 13, 13, -9], d.trim, 8, [3, 1.2, 8]).rotateY(s * .5));
      break;
    case 'sunhat': {
      // A woven sun hat held over the cart on a post, its brim shading the basket.
      parts.push(cyl(1.2, 1.2, 26, [11, 23, 8], d.cartDeep, 6));
      parts.push(cyl(15, 15.5, 1.4, [8, 36, 6], d.basket, 18), cyl(7.5, 9, 6, [8, 39.5, 6], d.basketWeave, 14), cyl(9.2, 9.2, 1.8, [8, 37.4, 6], d.trim, 14));
      break;
    }
    case 'explorer':
      // A brass compass on the front and a little flag.
      parts.push(cyl(4.8, 4.8, 1.6, [7, 12.6, -6], d.barrelBand, 14), cyl(3.8, 3.8, 1.7, [7, 12.8, -6], '#F6F1E1', 14));
      parts.push(box(1, .6, 6, [7, 13.8, -6], '#E8505B', [0, .6, 0]));
      parts.push(cyl(.8, .8, 26, [13, 23, 11], d.cartDeep, 6), box(9, 6, .6, [17.5, 32.5, 11], '#FFD34D'));
      break;
    case 'starlight': {
      // Glowing star shells along both sides and a star on the push bar.
      const stars: BufferGeometry[] = [];
      for (const s of [-1, 1]) for (const z of [-4, 6]) {
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          stars.push(cone(1.3, 3.6, [s * 16.6, 10 + Math.cos(a) * 2.2, z + Math.sin(a) * 2.2], d.trim, 5, [a, 0, s * -Math.PI / 2]));
        }
        stars.push(ball(1.8, [s * 16.4, 10, z], d.barrelBand, 7));
      }
      stars.push(ball(2.2, [0, 28, 14], d.trim, 7));
      glow = merge(stars);
      break;
    }
  }
  return { body: merge(parts), glow };
}
