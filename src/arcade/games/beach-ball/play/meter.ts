/**
 * Beach Ball's own frame meter on the Pause sheet of Little Island Dev (spec-beach-ball: "Performance").
 * It counts frames the beach actually drew while a rally ran, adds up across restarts (each Play Again
 * keeps counting into the same tally) and starts again when the player is back on the level map
 * (`onMap`). Paused, held and background time never count. A frame slower than 33 ms is slow.
 */
import { FrameGaps, sourceLabel, type FrameTimes } from '../../../kit3d/shownFrames';
import { GAP_LIMITS } from '../../lagoon-run/frameMeter';
import { lagoonMeasurement } from '../../lagoon-run/measurement';

export const SLOW_MS = GAP_LIMITS[GAP_LIMITS.length - 1];
/** A gap longer than this is the app coming back, not a frame, so it is not counted. */
export const RESUME_MS = 1000;

/** `screen` is set once the gaps come from frames shown on screen rather than from JS callbacks. */
export type FrameTally = { frames: number; slow: number; ms: number; screen?: true };
export const emptyTally = (): FrameTally => ({ frames: 0, slow: 0, ms: 0 });

/** Adds one drawn frame `gap` ms after the last one that was also drawn while playing. */
export function tallyFrame(t: FrameTally, gap: number): FrameTally {
  if (!Number.isFinite(gap) || gap <= 0 || gap > RESUME_MS) return t;
  t.frames++;
  t.ms += gap;
  if (gap > SLOW_MS) t.slow++;
  return t;
}

/** The time measured and the share of slow frames, as the Pause sheet shows them. */
export function describeTally(t: FrameTally) {
  const seconds = t.ms / 1000,
    share = t.frames ? (t.slow / t.frames) * 100 : 0,
    whole = Math.round(seconds);
  return {
    seconds,
    share,
    text: `${whole < 60 ? `${whole} s` : `${Math.floor(whole / 60)} min ${whole % 60} s`} measured · ${share.toFixed(1)}% of frames slower than ${SLOW_MS} ms${sourceLabel(t)}`,
  };
}

/** Only the Little Island Dev app shows the meter: its config is the one that sets this flag. */
export const showFrameMeter = (config: { extra?: Record<string, unknown> } | null | undefined) => lagoonMeasurement(config, true);

/** One tally per visit to Beach Ball's level map. The board adds to it and the Pause sheet reads it. */
let shared = emptyTally();
export const beachTally = () => shared;
/** The level map starts a new tally. Only 3D rounds count into it, so this does nothing to a 2D round. */
export const resetBeachTally = () => {
  shared = emptyTally();
};

/** Measures the gaps between frames shown while playing. A pause, a hold or the background breaks the chain. */
export class FrameClock {
  private readonly gaps = new FrameGaps();
  /** `at` is the frames shown since the last call, or this callback's own time where the screen cannot be read. */
  frame(at: FrameTimes, playing: boolean, tally: FrameTally = shared) {
    if (typeof at !== 'number') tally.screen = true;
    for (const gap of this.gaps.next(at, playing)) tallyFrame(tally, gap);
  }
}
