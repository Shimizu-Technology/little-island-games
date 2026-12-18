import type { Atmosphere } from '../../../../atmosphere/palette';
import type { OutfitId } from '../../../progress';
import type { CargoKind } from '../engine';
import type { HarborIslanderPose } from './stance';
import type { HarborInsets, HarborMode } from './view';
import type { HarborScenery } from './worldScenery';

/**
 * What the rules hand the harbor each frame. Cells are grid coordinates (row 0 at the top, -3..-1
 * the ceiling buffer; col 0..8): the harbor draws each one exactly there. Nothing here is read back
 * by the rules.
 */
export type HarborCell = {
  readonly row: number;
  readonly col: number;
  readonly kind: CargoKind;
  /** A weathered stuck or tide crate (drawn as driftwood and rope, whatever its kind). */
  readonly stuck?: boolean;
  /** Number Voyage parcel value: shows the cream badge the numeral is drawn on. */
  readonly value?: number;
};

export type HarborGridPoint = { readonly row: number; readonly col: number };

export type HarborSceneFrame = {
  /** Screen size, safe insets and measured header height, in logical points (pt), never pixels. */
  readonly width: number;
  readonly height: number;
  readonly insets?: HarborInsets;
  readonly overlayTop?: number;
  readonly showButtons?: boolean;
  readonly mode?: HarborMode;
  /** Settled parcels and stuck crates in the hold. */
  readonly board: readonly HarborCell[];
  /** The falling bundle's cells. */
  readonly active?: readonly HarborCell[];
  /** Lantern landing light: the exact cells where the active bundle will come to rest. */
  readonly landing?: readonly HarborGridPoint[];
  /**
   * Sailing canoes on the lagoon behind the hold: `col` across, and each canoe's waterline drawn on
   * `row`'s lower edge (rows may be fractional), so a canoe launched from a cleared row sails level with it.
   */
  readonly canoes?: readonly HarborGridPoint[];
  /** Sea-foam hard-drop column over cols [col, col + width), from row `fromRow` down to `toRow` (exclusive). */
  readonly dropColumn?: { readonly col: number; readonly width: number; readonly fromRow: number; readonly toRow: number } | null;
  /** High-water warning: the amber glow along the top gunwale. */
  readonly highWater?: boolean;
  /** Big Wave Rescue foam, its wave front at this (fractional) row. */
  readonly rescue?: { readonly row: number } | null;
  readonly islander?: HarborIslanderPose;
  /** Poko's star outfit. */
  readonly outfit?: OutfitId;
  /** Scene clock in seconds. */
  readonly clock: number;
  readonly reducedMotion: boolean;
  /** Home sky and weather (defaults to a clear day). */
  readonly atmosphere?: Atmosphere;
  /**
   * The world whose harbor shows, or `t` of the way from one world's harbor to the next (Free Play).
   * The harbor keeps the world it shows when not given.
   */
  readonly scenery?: HarborScenery;
};
