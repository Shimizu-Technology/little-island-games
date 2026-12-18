import type { Atmosphere } from '../../../../atmosphere/palette';
import type { LauncherDesignId } from './launcher';
import type { CheerReason } from './stance';
import type { SafeInsets } from './view';
import type { GroveScenery } from './worldScenery';

/**
 * What the rules hand the grove each frame. Positions are logical units in the 360 x 600 playfield
 * (x right, y down); the grove picks every altitude itself, so a drawn centre always lands on its
 * logical (x, y). Nothing here is read back by the rules.
 */
export type GroveBeetleKind = 'standard' | 'armored' | 'crown';

export type GroveBeetle = {
  readonly x: number;
  readonly y: number;
  readonly kind: GroveBeetleKind;
  /** Dive telegraph progress 0..1 while the beetle is warning before a dive; absent otherwise. */
  readonly telegraph?: number;
};

export type GroveHusk = { readonly x: number; readonly y: number };

export type GrovePowerUpKind = 'twin-toss' | 'leaf-repair';
export type GrovePowerUp = { readonly x: number; readonly y: number; readonly kind: GrovePowerUpKind };

/** One leaf shield slot (x = 72, 180, 288): bumps left 0..3, and whether the slot began the level empty. */
export type GroveShield = { readonly wear: 0 | 1 | 2 | 3; readonly gap?: boolean };

export type GroveIslanderFrame = {
  /** Launcher x on the rail, 28..332. */
  readonly x: number;
  /** A running cheer and the seconds since it started. */
  readonly cheer?: { readonly reason: CheerReason; readonly t: number } | null;
};

export type GroveSceneFrame = {
  readonly islander: GroveIslanderFrame;
  /** Twin Toss running: the launcher shows its second parallel barrel. */
  readonly twinToss?: boolean;
  readonly beetles: readonly GroveBeetle[];
  readonly husks: readonly GroveHusk[];
  readonly powerUps: readonly GrovePowerUp[];
  readonly shields: readonly GroveShield[];
  /** A breeze shield guards the palm defense line. */
  readonly breezeShield?: boolean;
  /** Warm amber warning before a swoop enters from an upper side. */
  readonly swoopGlow?: 'left' | 'right' | 'both' | null;
  /**
   * Viewport size and its top and bottom safe insets, in logical points (pt): the unit of React
   * Native layout and `useSafeAreaInsets`. Not pixels: GLStage's frame callback gives the drawing
   * buffer in pixels, so convert with `screenPointsFromPixels(w, h, PixelRatio.get())` first. The
   * framing compares against 450 pt and takes a 48 pt HUD bar and 8 pt side pads.
   */
  readonly width: number;
  readonly height: number;
  readonly insets?: SafeInsets;
  /** Scene clock in seconds. */
  readonly clock: number;
  readonly reducedMotion: boolean;
  /** Home sky and weather (defaults to a clear day). */
  readonly atmosphere?: Atmosphere;
  /** The chosen launcher and basket design (defaults to the world's current one). */
  readonly launcher?: LauncherDesignId;
  /** The world whose scenery the grove shows, or the two it is easing between (keeps the current one when absent). */
  readonly scenery?: GroveScenery;
};
