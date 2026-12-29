import type { Atmosphere } from '../../../../atmosphere/palette';
import type { OutfitId } from '../../../progress';
import type { ReefWorld } from '../play/levels3d';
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
  /** Backing opacity during the tray bud, from 0 to 1. */
  readonly pocket?: number;
};

/** A coral space and its colour (0..3). */
export type ReefFxSpace = { readonly space: number; readonly color: number };

/** A point on the reef in fractional spaces: `row` 0 the far rim, `col` 0 the left; either may run past the frame. */
export type ReefFxPoint = { readonly row: number; readonly col: number };

/** What the lagoon draws of the celebrations this frame (three/LagoonWorld.ts). Empty lists draw nothing. */
export type ReefCelebration = {
  /** Small bubbles rising from an empty tray slot: `t` of the way through its 270 ms. */
  readonly bubbles: readonly { readonly slot: number; readonly t: number }[];
  /** Sand puffs around a coral that has just settled: one per space, `t` of the way through. */
  readonly puffs: readonly { readonly space: number; readonly t: number }[];
  /** The old backing of a just-placed coral, fading at its resting slot. */
  readonly pocketFades?: readonly { readonly slot: number; readonly shape: number; readonly opacity: number }[];
  /** A cleared line's coral still drawn on its space, glowing (0 to 120 ms). */
  readonly glowing: readonly ReefFxSpace[];
  /** The soft light a cleared line lifts as: where each mote is, how high it has risen (0..1) and how big (0..1). */
  readonly lights: readonly (ReefFxPoint & { readonly lift: number; readonly size: number })[];
  /** How bright the lifted light is (it fades in place under Reduce Motion). */
  readonly lightOpacity: number;
  /** Sparkles left on just-cleared spaces, each with its brightness (0..1). */
  readonly sparkles: readonly { readonly space: number; readonly opacity: number }[];
  /** Fish swimming free (a clear) or off with the tide, heading +1 (screen right) or -1 (left). */
  readonly swimming: readonly (ReefFxPoint & { readonly heading: 1 | -1 })[];
  /** How visible the swimming fish are (they fade where they were under Reduce Motion). */
  readonly swimOpacity: number;
  /** Clean Reef: `t` of the way through its 1.2 s; `still` under Reduce Motion (a still glow, still ripples). */
  readonly clean: { readonly t: number; readonly still: boolean } | null;
  /** The tide's coral rolling off its three rows: where each is and how big (0..1), at `opacity`. */
  readonly tide: { readonly coral: readonly (ReefFxSpace & ReefFxPoint & { readonly size: number })[]; readonly opacity: number } | null;
  /** The out-of-hearts settle: the water stills. */
  readonly calm: boolean;
  readonly islander: { readonly kind: "cheer" | "wave" | "hopeful"; readonly t: number; readonly size: 1 | 2 | 3; readonly still: boolean } | null;
  readonly pip: { readonly kind: "loop" | "cheer" | "nuzzle"; readonly t: number; readonly still: boolean } | null;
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
  /** Resting coral shapes for the pockets, including a coral in the hand or returning to its slot. */
  readonly trayShapes?: readonly (number | null)[];
  /** Bud opacity for the slot whose coral is being dragged. */
  readonly draggedPocket?: { readonly slot: number; readonly opacity: number };
  /**
   * The coral in the child's hand, drawn full size with its top-left corner at (left, top) on screen, above everything.
   * `scale` (1 when left out) draws it smaller about that corner: a coral floating home shrinks toward its slot.
   */
  readonly held?: (ReefCoralPiece & { readonly left: number; readonly top: number; readonly scale?: number }) | null;
  /** The Clean Reef school, `t` of the way across the band (0..1); null when no school swims. */
  readonly school?: number | null;
  /** RB1.14's live animations and celebrations (play/celebrate.ts); nothing is drawn of them when left out. */
  readonly celebration?: ReefCelebration;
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
  /** The world whose backdrop is drawn. Free Play changes it as lines clear. */
  readonly scenery?: ReefWorld;
};
