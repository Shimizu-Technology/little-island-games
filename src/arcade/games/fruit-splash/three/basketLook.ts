/**
 * Fruit Splash's four woven basket designs (spec-fruit-splash, "Basket designs"): one for each of the arcade's star
 * unlocks, keyed by the saved outfit id, so every unlock and choice carries over and no new save field is needed. This
 * file holds constants only, so the 3D basket (`three/pieces.ts`), the closet's words (`arcade/presentation.ts`) and the
 * still pictures (`play/pictures.tsx`) draw from the same names and colours.
 *
 * A design changes only colours: every design is drawn on the same basket, with the same weave, rim and handle, so no
 * design ever widens the basket nor moves the Islander's hand or face. Hex only (patches/three+0.187.0.patch).
 *
 * Work in progress (splash p1.16): the colours are provisional until the colour bars are measured through the real
 * camera; the first design keeps today's basket.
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
  // The basket every child starts with: sun-dried pandan, one over one.
  island: { id: 'island', name: 'Pandan weave', sides: ['#C89A5C', '#9A6B3C'], inside: '#5A3A1E', bottom: '#7E5530', rim: ['#B0814A', '#D7AE72'], handle: ['#8E6235', '#B0814A'] },
  // Sunrise-dyed strands under a pale rim.
  sunhat: { id: 'sunhat', name: 'Sunrise weave', sides: ['#D8B8C8', '#B890A8'], inside: '#5E3A4C', bottom: '#8A6078', rim: ['#C8A0B8', '#E6D0DC'], handle: ['#A07890', '#C8A0B8'] },
  // Reef-blue and sea-green strands.
  explorer: { id: 'explorer', name: 'Reef weave', sides: ['#A8C8D4', '#7EA4B4'], inside: '#2E4A56', bottom: '#5A7E8C', rim: ['#8EB0BE', '#C8DCE4'], handle: ['#6A8E9C', '#8EB0BE'] },
  // Night-lilac strands, one over one.
  starlight: { id: 'starlight', name: 'Starry weave', sides: ['#C4B8DC', '#9C8CBC'], inside: '#3E3456', bottom: '#6E6090', rim: ['#AC9ECC', '#DCD4EC'], handle: ['#8476A8', '#AC9ECC'] },
};

export const BASKET_DESIGN_IDS = Object.keys(BASKET_DESIGNS) as BasketDesignId[];

/** The design for a saved choice; anything else draws the first basket. */
export const basketDesignFor = (id: BasketDesignId | undefined | null): BasketDesign => (id && BASKET_DESIGNS[id]) || BASKET_DESIGNS.island;
