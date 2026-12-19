/**
 * Beach Ball's four paddle designs, as plain colours and names (the family's answer to Q2): one for each star
 * unlock, keyed by the saved outfit id, so every unlock and choice carries over. This file holds constants
 * only, so both the 3D paddle (`paddle.ts`) and the arcade's 2D pictures (`play/pictures.tsx`) draw from the
 * same colours.
 */
import type { OutfitId } from '../../../progress';

export type PaddleDesignId = OutfitId;

export type PaddleDesign = {
  readonly id: PaddleDesignId;
  readonly name: string;
  /** Driftwood body, its shaded underside and its grain. */
  readonly wood: string;
  readonly woodDeep: string;
  readonly grain: string;
  /** The design's trim: two tones, and an accent. */
  readonly trim: string;
  readonly trimDeep: string;
  readonly accent: string;
};

export const PADDLE_DESIGNS: Record<PaddleDesignId, PaddleDesign> = {
  // Woven driftwood is honey-brown wood lashed with woven coir cord.
  island: { id: 'island', name: 'Island paddle', wood: '#7A5535', woodDeep: '#5E4029', grain: '#93704B', trim: '#C9A66B', trimDeep: '#8F6A3C', accent: '#5DB147' },
  // Sun-straw trim puts braided straw bands at both ends, tied with a coral ribbon.
  sunhat: { id: 'sunhat', name: 'Sun-hat paddle', wood: '#80592F', woodDeep: '#61421F', grain: '#9C7444', trim: '#E9C77B', trimDeep: '#C9A14F', accent: '#FF7A66' },
  // Sea-glass and compass trim is silver-grey driftwood set with sea-glass beads and a brass compass ring.
  explorer: { id: 'explorer', name: 'Explorer paddle', wood: '#6E6252', woodDeep: '#544A3E', grain: '#8A7E6C', trim: '#D8A845', trimDeep: '#A77E2C', accent: '#8FD9C8' },
  // Glowing star-shell trim is night-blue driftwood set with glowing star shells.
  starlight: { id: 'starlight', name: 'Starlight paddle', wood: '#3F3A72', woodDeep: '#2C2858', grain: '#5A54A0', trim: '#FFE27A', trimDeep: '#E0B94A', accent: '#9FE6FF' },
};

export const PADDLE_DESIGN_IDS = Object.keys(PADDLE_DESIGNS) as PaddleDesignId[];

export function paddleDesignFor(id: PaddleDesignId | undefined | null): PaddleDesign {
  return (id && PADDLE_DESIGNS[id]) || PADDLE_DESIGNS.island;
}

/** The Explorer paddle's sea-glass beads, in three tones; the first is the design's own accent. */
export const SEA_GLASS: readonly string[] = [PADDLE_DESIGNS.explorer.accent, '#9ED8F0', '#B7E3B0'];

/** The emblem on each paddle's top: Seat 0's Lagoon teal circle and Seat 1's Coral diamond, each on a cream ring. */
export const PADDLE_EMBLEM = { teal: '#159CA4', coral: '#F0614E', ring: '#FFF4DE' } as const;
