/**
 * Tall Order's four woven tray designs (spec-tall-order, "Tray designs"): one for each of the arcade's star unlocks,
 * keyed by the saved outfit id, so every unlock and choice carries over and no new save field is needed. This file
 * holds constants only, so the 3D tray (`three/pieces.ts`), the closet's words (`arcade/presentation.ts`) and the
 * still pictures (`play/pictures.tsx`) draw from the same names and colours.
 *
 * A design changes only colours: every design is drawn on the same tray, with the same strands, so no design ever
 * widens the tray the engine tests, nor moves the Islander's hand or face. Each colour keeps the fruit's ink outline at
 * least 3:1 under every Home sky (the dark ink by day and at sunset, the light ink at night) and stays at least 15
 * CIEDE2000 from every fruit's colour (tests/order-trays.test.ts). Under the sunset's warm light a straw or brown tray
 * reads too close to the mango and too dark behind the ink, so every design is a pale, cool weave.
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
  // Shell-pale pandan, the tray every child starts with: pink-grey and blue-grey strands, one over one.
  island: { id: 'island', name: 'Shell weave', body: '#CCC0CC', rim: '#E2D8DC', strands: ['#D8CCD4', '#C8D4DC'] },
  // Berry-dyed strands, two over two, under a pale rim.
  sunhat: { id: 'sunhat', name: 'Berry weave', body: '#D4B8CC', rim: '#E6D0E0', strands: ['#E0C8D8', '#E0C8D8', '#D4B8CC', '#D4B8CC'] },
  // Sea-blue and sea-green strands, under a pale rim.
  explorer: { id: 'explorer', name: 'Lagoon weave', body: '#B8CCD8', rim: '#C8D4DC', strands: ['#ADC6D6', '#C2D8D8', '#B4D0D4', '#C2D8D8'] },
  // Moonlit lilac strands, one over one, under a pale rim.
  starlight: { id: 'starlight', name: 'Moonlight weave', body: '#C9BEDD', rim: '#DCD2E6', strands: ['#D2C8E2', '#C9BEDD'] },
};

export const TRAY_DESIGN_IDS = Object.keys(TRAY_DESIGNS) as TrayDesignId[];

/** The design for a saved choice; anything else draws the first tray. */
export const trayDesignFor = (id: TrayDesignId | undefined | null): TrayDesign => (id && TRAY_DESIGNS[id]) || TRAY_DESIGNS.island;
