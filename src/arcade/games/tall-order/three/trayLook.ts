/**
 * Tall Order's four woven tray designs (spec-tall-order, "Tray designs"): one for each of the arcade's star unlocks,
 * keyed by the saved outfit id, so every unlock and choice carries over and no new save field is needed. This file
 * holds constants only, so the 3D tray (`three/pieces.ts`), the closet's words (`arcade/presentation.ts`) and the
 * still pictures (`play/pictures.tsx`) draw from the same names and colours.
 *
 * A design changes only colours: every design is drawn on the same tray, with the same strands, so no design ever
 * widens the tray the engine tests, nor moves the Islander's hand or face. Each colour keeps the fruit's ink outline at
 * least 3:1 under every Home sky and stays clearly apart from every fruit's colour (tests/order-trays.test.ts).
 * Hex only (patches/three+0.187.0.patch).
 */
import type { OutfitId } from '../../../progress';

export type TrayDesignId = OutfitId;

export type TrayDesign = {
  readonly id: TrayDesignId;
  /** The design's name in the Trays closet. */
  readonly name: string;
  /** The tray's base, below its weave. */
  readonly body: string;
  /** The light rim at its top, where the first fruit nestles. */
  readonly rim: string;
  /** The strands down its front, left to right, repeating. */
  readonly strands: readonly string[];
};

export const TRAY_DESIGNS: Record<TrayDesignId, TrayDesign> = {
  // Plain pandan, the tray every child starts with: two browns, one over one.
  island: { id: 'island', name: 'Sand weave', body: '#9A6B3C', rim: '#C89A5C', strands: ['#B0814A', '#7E5530'] },
  // Berry-dyed strands, two over two, under a pale rim.
  sunhat: { id: 'sunhat', name: 'Berry weave', body: '#8A5B57', rim: '#C99E95', strands: ['#B0707E', '#B0707E', '#7D4D58', '#7D4D58'] },
  // Sea-blue strands between natural ones, under a pale rim.
  explorer: { id: 'explorer', name: 'Lagoon weave', body: '#7A6A58', rim: '#B9A88E', strands: ['#5E8FB0', '#9A8468', '#4F7898', '#9A8468'] },
  // Violet strands with a pale lilac rim, for the night sky.
  starlight: { id: 'starlight', name: 'Starlight weave', body: '#6E6294', rim: '#A99CCB', strands: ['#8A7DBE', '#62568E'] },
};

export const TRAY_DESIGN_IDS = Object.keys(TRAY_DESIGNS) as TrayDesignId[];

/** The design for a saved choice; anything else draws the first tray. */
export const trayDesignFor = (id: TrayDesignId | undefined | null): TrayDesign => (id && TRAY_DESIGNS[id]) || TRAY_DESIGNS.island;
