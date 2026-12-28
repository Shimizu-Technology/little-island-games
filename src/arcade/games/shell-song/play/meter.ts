/**
 * Shell Song's frame meter on the Pause sheet of Little Island Dev (SS1.16, issue #615; spec *Everything around the
 * game*, "Performance"). It counts the frames the 3D shore drew while a round played, adds up across Try again (each
 * new round keeps counting into the same tally) and starts again when the player is back on the level map (`onMap`).
 * Paused, sheet and background time never count. A frame slower than 33 ms is slow.
 *
 * The board feeds it each GL frame's shown-frame times, or where the screen can't be read, the board's own frame
 * clock (the sum of the stage's frame steps): the board reads no clock of its own.
 */
import { FrameGaps, sourceLabel, type FrameTimes, type ShownFrames } from '../../../kit3d/shownFrames';

export type Song3DShownFrames = ShownFrames;

/** A frame slower than this is slow (the 30 fps line every arcade meter uses). */
export const SONG3D_SLOW_MS = 33;
/** A gap longer than this is the app coming back, not a frame, so it is not counted. */
export const SONG3D_RESUME_MS = 1000;

/** `screen` is set once the gaps come from frames shown on screen rather than from JS callbacks. */
export type Song3DFrameTally = { frames: number; slow: number; ms: number; screen?: true };
export const emptySong3DTally = (): Song3DFrameTally => ({ frames: 0, slow: 0, ms: 0 });

/** Adds one drawn frame `gap` ms after the last one that was also drawn while playing. */
export function tallySong3DFrame(t: Song3DFrameTally, gap: number): Song3DFrameTally {
  if (!Number.isFinite(gap) || gap <= 0 || gap > SONG3D_RESUME_MS) return t;
  t.frames++;
  t.ms += gap;
  if (gap > SONG3D_SLOW_MS) t.slow++;
  return t;
}

/** The time measured and the share of slow frames, as the Pause sheet shows them. */
export function describeSong3DTally(t: Song3DFrameTally) {
  const seconds = t.ms / 1000,
    share = t.frames ? (t.slow / t.frames) * 100 : 0,
    // Round once, then split: 59.6 s reads "1 min 0 s", never "60 s" or "1 min 60 s".
    whole = Math.round(seconds);
  return {
    seconds,
    share,
    text: `${whole < 60 ? `${whole} s` : `${Math.floor(whole / 60)} min ${whole % 60} s`} measured · ${share.toFixed(1)}% of frames slower than ${SONG3D_SLOW_MS} ms${sourceLabel(t)}`,
  };
}

/**
 * Only the Little Island Dev app shows the meter: its config is the one that sets this flag (`extra.lagoonMeasurement`,
 * the measurement flag every arcade meter reads).
 */
export const showSong3DFrameMeter = (config: { extra?: Record<string, unknown> } | null | undefined) => config?.extra?.lagoonMeasurement === true;

/** One tally per visit to Shell Song's level map. The 3D board adds to it and the Pause sheet reads it. */
let shared = emptySong3DTally();
export const song3DTally = () => shared;
/** The level map starts a new tally. Only 3D rounds count into it, so this does nothing to a 2D round. */
export const resetSong3DTally = () => {
  shared = emptySong3DTally();
};

/** Measures the gaps between frames drawn while playing. A pause, a sheet or the background breaks the chain. */
export class Song3DFrameClock {
  private readonly gaps = new FrameGaps();
  /** `at` is the frames shown since the last call, or the board's frame clock (ms) where the screen cannot be read. */
  frame(at: FrameTimes, playing: boolean, tally: Song3DFrameTally = shared) {
    if (typeof at !== 'number') tally.screen = true;
    for (const gap of this.gaps.next(at, playing)) tallySong3DFrame(tally, gap);
  }
}
