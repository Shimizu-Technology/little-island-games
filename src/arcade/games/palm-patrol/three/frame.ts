import type { Atmosphere } from '../../../../atmosphere/palette';
import type { BurstKind } from './bursts';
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
  /** Hit in the last two frames: drawn white. */
  readonly flash?: boolean;
  /** An armored beetle after its first hit: cracked warm gold. */
  readonly cracked?: boolean;
  /** Armor pips over the beetle (how many hits it still needs, of how many), or absent for none. */
  readonly pips?: { readonly on: number; readonly of: number } | null;
  /** Netted: how far through its 0.45 s float (0..1). Drawn wrapped in a net, dizzy, the Crown still crowned. */
  readonly netted?: number;
  /** Number Grove: the warm golden glow round the beetle with the answer (Help, or Helper on). */
  readonly glow?: boolean;
};

/** A sparkle burst: its kind, its point (logical units, at an altitude the grove picks) and seconds since it began. */
export type GroveBurst = { readonly kind: BurstKind; readonly x: number; readonly y: number; readonly t: number; readonly seed: number };

export type GroveHusk = { readonly x: number; readonly y: number };

export type GrovePowerUpKind = 'twin-toss' | 'leaf-repair';
export type GrovePowerUp = { readonly x: number; readonly y: number; readonly kind: GrovePowerUpKind };

/** One leaf shield slot (x = 72, 180, 288): bumps left 0..3, and whether the slot began the level empty. */
export type GroveShield = { readonly wear: 0 | 1 | 2 | 3; readonly gap?: boolean; /** A bounce's frond rustle, 0..1 while it runs. */ readonly rustle?: number };

export type GroveIslanderFrame = {
  /** Launcher x on the rail, 28..332. */
  readonly x: number;
  /** A running cheer and the seconds since it started. */
  readonly cheer?: { readonly reason: CheerReason; readonly t: number } | null;
  /** The gentle dip after a lost heart, 0..1 while it runs. */
  readonly dip?: number | null;
  /** The ending beat, 0..1: sitting on the sand with cartoon dizzy stars. */
  readonly sit?: number | null;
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
  /** Sparkles, rings, catches, rustles and the Crown's confetti now running. None are drawn under Reduce Motion. */
  readonly bursts?: readonly GroveBurst[];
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
