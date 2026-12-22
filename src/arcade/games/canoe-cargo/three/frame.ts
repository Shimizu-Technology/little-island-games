import type { Atmosphere } from '../../../../atmosphere/palette';
import type { OutfitId } from '../../../progress';
import type { CargoKind } from '../cargo/bundles';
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

/**
 * A sailing canoe: its place behind the hold (`col` is null once it has crossed there), and `lane`, its column in the
 * open lane under an upright hold (`col` when not given).
 */
export type HarborCanoe = { readonly row: number; readonly col: number | null; readonly lane?: number };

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
   * Helper's golden lantern shimmer in Number Voyage: the hold cells of the hint's spot, and how
   * bright the shimmer is (0..1). Drawing it never changes play or stars.
   */
  readonly hint?: { readonly cells: readonly HarborGridPoint[]; readonly glow: number } | null;
  /**
   * Sailing canoes on the lagoon behind the hold: `col` across, and each canoe's waterline drawn on
   * `row`'s lower edge (rows may be fractional), so a canoe launched from a cleared row sails level with it.
   * Where an upright screen has open water under the hold they cross there instead (canoeLane.ts).
   */
  readonly canoes?: readonly HarborCanoe[];
  /** Sea-foam hard-drop column over cols [col, col + width), from row `fromRow` down to `toRow` (exclusive). */
  readonly dropColumn?: { readonly col: number; readonly width: number; readonly fromRow: number; readonly toRow: number } | null;
  /** High-water warning: the amber glow along the top gunwale. */
  readonly highWater?: boolean;
  /** Big Wave Rescue foam, its wave front at this (fractional) row. */
  readonly rescue?: { readonly row: number } | null;
  /** How strong the amber gunwale glow is, 0..1 (1 when not given). It breathes gently, or holds steady under Reduce Motion. */
  readonly amber?: number;
  /**
   * How far the carved hull sits below its rest, in cells (the hard-drop dip, the high-water swell, the
   * rescue rock or the last heart's settle). The hull only ever moves up and down; the cargo stays on its cells.
   */
  readonly hull?: number;
  /** The gold sail-flash on full rows: how far the gold wave has run across each row (0..1) and how bright it is (0..1). */
  readonly flash?: { readonly rows: readonly number[]; readonly sweep: number; readonly glow: number } | null;
  /** The warm lantern glow around the hold after three rows, 0..1. */
  readonly lanternGlow?: number;
  /** The sunset spotlight on the hold after four rows, 0..1. */
  readonly spotlight?: number;
  /** Sea-foam spray drops at grid points (rows may be above the rim), each sized 0..1 or a little more. */
  readonly spray?: readonly { readonly row: number; readonly col: number; readonly size: number }[];
  /** Poko's cheer (wings up and flapping, a little hop) and encouraging wave (one wing), 0..1 each. */
  readonly poko?: { readonly cheer?: number; readonly wave?: number };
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
