import type { Atmosphere } from '../../../../atmosphere/palette';
import type { BeachInsets, BeachMode } from '../play/framing';
import type { PaddleDesignId } from './paddle';
import type { CelebrateKind } from './stance';

/**
 * What the rules hand the beach each frame. Positions are court units on the 360 x 600 court (x right,
 * y down). The beach picks every height itself and draws each logical point at exactly its (x, y).
 * Nothing here is read back by the rules.
 */

export type BeachSeatFrame = {
  /** The paddle's centre x on its rail. */
  readonly x: number;
  /** Helper widens a human seat's paddle to 116 u. Bibi's paddle stays 86 u whatever this says. */
  readonly helper?: boolean;
  /** The seat's chosen paddle design. Bibi's paddle is always the plain driftwood design. */
  readonly design?: PaddleDesignId;
  /** Seconds since this paddle hit the ball, and the side the ball went in court x (+1 is to the right). */
  readonly swing?: { readonly t: number; readonly dir: -1 | 1 } | null;
  /** A running cheer or clap, and the seconds since it started. */
  readonly celebrate?: { readonly kind: CelebrateKind; readonly t: number } | null;
};

export type BeachBallFrame = {
  /** The ball's logical collision centre. */
  readonly x: number;
  readonly y: number;
  /** The ball's altitude, 0..18 u. When absent it follows the bounce arc for its y (cues.ts). */
  readonly alt?: number;
  /** The ball's rolling spin (radians). It is ignored under Reduce Motion. */
  readonly spin?: number;
  /**
   * Recent logical centres, newest first, for the ribbon trail. Empty or absent draws no trail.
   * Each sample may carry its own height; without one it takes the bounce arc's height at its y.
   */
  readonly trail?: readonly { readonly x: number; readonly y: number; readonly alt?: number }[];
};

/** One placed effect piece. A later ticket decides when each shows; the beach only draws it. */
export type BeachEffectKind = 'drop-ring' | 'wall-flare' | 'surf-splash' | 'confetti' | 'wind-streak';
export type BeachEffectPiece = {
  readonly kind: BeachEffectKind;
  readonly x: number;
  readonly y: number;
  /** Size against the model (1 is its built size). */
  readonly scale?: number;
  /** Turn about the vertical (radians). */
  readonly turn?: number;
  /** Height above the sand (u). */
  readonly alt?: number;
};

export type BeachSceneFrame = {
  readonly seats: readonly [BeachSeatFrame, BeachSeatFrame];
  readonly balls: readonly BeachBallFrame[];
  /** The tide-pool float ring's centre x (y is always 300 u), or null on an open beach. */
  readonly ring?: { readonly x: number } | null;
  readonly effects?: readonly BeachEffectPiece[];
  /**
   * Viewport size and safe insets, in logical points (pt): the unit of React Native layout and
   * `useSafeAreaInsets`, never device pixels. GLStage's frame callback gives the drawing buffer in
   * pixels, so divide by `PixelRatio.get()` first.
   */
  readonly width: number;
  readonly height: number;
  readonly insets?: BeachInsets;
  /** Solo or two players. When absent it follows whether Seat 1 has an Islander. */
  readonly mode?: BeachMode;
  /** Scene clock in seconds. */
  readonly clock: number;
  readonly reducedMotion: boolean;
  /** Home sky and weather (defaults to a clear day). */
  readonly atmosphere?: Atmosphere;
};
