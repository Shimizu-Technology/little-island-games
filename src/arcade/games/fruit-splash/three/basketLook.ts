/**
 * Fruit Splash's four woven basket designs (spec-fruit-splash, "Basket designs"): one for each of the arcade's star
 * unlocks, keyed by the saved outfit id, so every unlock and choice carries over and no new save field is needed. This
 * file holds constants only, so the 3D basket (`three/pieces.ts`), the closet's words (`arcade/presentation.ts`) and the
 * still pictures (`play/pictures.tsx`) draw from the same names and colours.
 *
 * Each name is its own: no basket shares a whole name or a first word with any other game's closet design
 * (tests/splash-baskets-pictures.test.tsx). A design changes only colours: every design is drawn on the same basket, with the same weave, rim and handle, so no
 * design ever widens the basket nor moves the Islander's hand or face. Each colour keeps every fruit's and the puffer
 * fish's ink outline at least 3:1 under every Home sky (the dark ink by day and at sunset, the light ink at night) and
 * stays at least 15 CIEDE2000 from every fruit's and the puffer fish's colour (tests/splash-baskets.test.ts). The
 * straw-brown basket of splash p1.14 read as the yellow fruit and too dark behind the ink, so every design is a pale weave
 * in a colour no fruit has, tinted and lifted for each sky by the basket's own material (three/sky.ts `basket`,
 * `basketGlow`). Hex only (patches/three+0.187.0.patch).
 */
import type { OutfitId } from '../../../progress';

export type BasketDesignId = OutfitId;

export type BasketDesign = {
  readonly id: BasketDesignId;
  /** The design's name in the Baskets closet. */
  readonly name: string;
  /** The woven sides, alternating strand by strand and row by row. */
  readonly sides: readonly [string, string];
  /** The basket's inside, seen through its mouth. */
  readonly inside: string;
  /** The base under the weave. */
  readonly bottom: string;
  /** The rim's wrapped strands, alternating. */
  readonly rim: readonly [string, string];
  /** The handle's wrapped strands, alternating. */
  readonly handle: readonly [string, string];
};

export const BASKET_DESIGNS: Record<BasketDesignId, BasketDesign> = {
  // The basket every child starts with: sun-bleached cream and sand strands, one over one, like the sandbar.
  island: { id: 'island', name: 'Sandbar weave', sides: ['#F0E4D0', '#E4D4BC'], inside: '#DCCCB4', bottom: '#DED0B8', rim: ['#E8DCC6', '#F6EEE0'], handle: ['#DED0B8', '#EAE0CC'] },
  // Pale coral-rose strands under a pale rim.
  sunhat: { id: 'sunhat', name: 'Coral weave', sides: ['#F4D2DC', '#EAC0CE'], inside: '#E2B8C6', bottom: '#E4BAC8', rim: ['#EECAD6', '#FAE6EC'], handle: ['#E4BAC8', '#EECAD6'] },
  // Pale sea-mint strands, like the foam on the shallows.
  explorer: { id: 'explorer', name: 'Seafoam weave', sides: ['#DCF2DC', '#CCE8D0'], inside: '#C4E0C8', bottom: '#C6E2CA', rim: ['#D4EED6', '#EEF8EE'], handle: ['#C6E2CA', '#D6EED8'] },
  // Pale twilight-lilac strands, one over one.
  starlight: { id: 'starlight', name: 'Twilight weave', sides: ['#EADAF4', '#DECCEE'], inside: '#D6C4E8', bottom: '#D8C6EA', rim: ['#E4D4F2', '#F4ECFA'], handle: ['#D8C6EA', '#E6D8F2'] },
};

export const BASKET_DESIGN_IDS = Object.keys(BASKET_DESIGNS) as BasketDesignId[];

/** The design for a saved choice; anything else draws the first basket. */
export const basketDesignFor = (id: BasketDesignId | undefined | null): BasketDesign => (id && BASKET_DESIGNS[id]) || BASKET_DESIGNS.island;
