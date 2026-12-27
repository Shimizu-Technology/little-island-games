import type { Atmosphere } from '../../../../atmosphere/palette';
import type { OutfitId } from '../../../progress';
import type { ReefInsets, ReefStageLayout } from './view';

/** A coral in the tray or in the child's hand: its shape (RB1.02's `CORALS` index), colour (0..3) and Make Ten number. */
export type ReefCoralPiece = {
  readonly shape: number;
  readonly color: number;
  /** Make Ten number (1..9) on the polyp's top; leave it out in the six worlds and Free Play. */
  readonly value?: number;
};

export type ReefTraySlot = ReefCoralPiece & {
  /** Fits nowhere on the reef right now: drawn at 0.45 opacity, outline and all. */
  readonly dim?: boolean;
  /** Drawn centred here (pt) instead of its slot's centre: a selected coral risen in its slot, or one floating home. */
  readonly at?: { readonly x: number; readonly y: number };
  /** Times the tray's 0.45 scale (1 when left out): the tray bud growing in, or a coral shrinking as it floats home. */
  readonly scale?: number;
};

/**
 * What the rules hand the lagoon each frame. Spaces are `8 · row + col` (row 0 the far rim, col 0 on
 * the left): the stage draws each one exactly there. Nothing here is read back by the rules.
 */
export type ReefSceneFrame = {
  /** Screen size and safe insets, in logical points (pt), never pixels. */
  readonly width: number;
  readonly height: number;
  readonly insets?: ReefInsets;
  /** A layout from RB1.07's solver; `reefStageLayout` is used when it is left out. */
  readonly layout?: ReefStageLayout;
  /** 64 spaces as RB1.02's state keeps them: 0 empty, 1 coral (1..9 in Make Ten), rocks where `rocks` says. */
  readonly board: readonly number[];
  /** 64 colour appearances: -1 for empty spaces, 0..3 for coral. */
  readonly appearance: readonly number[];
  /** Permanent reef stones (space indices). */
  readonly rocks?: readonly number[];
  /** Spaces whose coral holds a trapped reef fish. */
  readonly fish?: readonly number[];
  /** Make Ten Reef: every coral shows its number on its polyp's top. */
  readonly makeTen?: boolean;
  /** The sunlit landing light: the exact empty spaces the held coral will land on. */
  readonly landing?: readonly number[];
  /** The clear preview: coral already in the lines that would clear, opening its polyps, and how bright (0..1). */
  readonly preview?: { readonly spaces: readonly number[]; readonly glow: number } | null;
  /** The three tray slots, each null once placed. */
  readonly tray?: readonly (ReefTraySlot | null)[];
  /**
   * The coral in the child's hand, drawn full size with its top-left corner at (left, top) on screen, above everything.
   * `scale` (1 when left out) draws it smaller about that corner: a coral floating home shrinks toward its slot.
   */
  readonly held?: (ReefCoralPiece & { readonly left: number; readonly top: number; readonly scale?: number }) | null;
  /** The Clean Reef school, `t` of the way across the band (0..1); null when no school swims. */
  readonly school?: number | null;
  /** The Islander's eyes and lean follow the landing light's column (-1 screen left .. +1 screen right). */
  readonly islander?: { readonly look?: number };
  /** Where Pip swims along the far rim, 0 (beside the Islander) .. 1; Pip drifts on its own when not given. */
  readonly pip?: { readonly at?: number };
  /** Pip's star outfit. */
  readonly outfit?: OutfitId;
  /** Scene clock in seconds. */
  readonly clock: number;
  readonly reducedMotion: boolean;
  /** Home sky and weather (defaults to a clear day). */
  readonly atmosphere?: Atmosphere;
};
