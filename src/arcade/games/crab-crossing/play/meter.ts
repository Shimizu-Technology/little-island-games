/**
 * The frame meter on the Pause sheet of Little Island Dev (spec: Performance). It counts frames the
 * round actually drew while playing, adds up over restarts and starts again on return to the map.
 * Paused and background time never count. A frame slower than 33 ms is slow, Lagoon Run's limit.
 */
import { GAP_LIMITS } from '../../lagoon-run/frameMeter';
import { lagoonMeasurement } from '../../lagoon-run/measurement';

export const SLOW_MS = GAP_LIMITS[GAP_LIMITS.length - 1];
/** A gap longer than this is the app coming back, not a frame: it is not counted. */
export const RESUME_MS = 1000;

export type FrameTally = { frames: number; slow: number; ms: number };
export const emptyTally = (): FrameTally => ({ frames: 0, slow: 0, ms: 0 });
/** Adds one drawn frame `gap` ms after the last one that was also drawn while playing. */
export function tallyFrame(t: FrameTally, gap: number): FrameTally {
  if (!Number.isFinite(gap) || gap <= 0 || gap > RESUME_MS) return t;
  t.frames++;
  t.ms += gap;
  if (gap > SLOW_MS) t.slow++;
  return t;
}
export function describeTally(t: FrameTally) {
  const seconds = t.ms / 1000,
    share = t.frames ? (t.slow / t.frames) * 100 : 0,
    // Round once, then split: 59.6 s reads "1 min 0 s", never "60 s" or "1 min 60 s".
    whole = Math.round(seconds);
  return {
    seconds,
    share,
    text: `${whole < 60 ? `${whole} s` : `${Math.floor(whole / 60)} min ${whole % 60} s`} measured · ${share.toFixed(1)}% of frames slower than ${SLOW_MS} ms`,
  };
}

/** Only the Little Island Dev app shows the meter: its config is the one that sets this flag. */
export const showFrameMeter = (config: { extra?: Record<string, unknown> } | null | undefined) => lagoonMeasurement(config, true);

/** One tally per game screen visit; the board adds to it and the Pause sheet reads it. */
let shared = emptyTally();
export const crossingTally = () => shared;
export const resetCrossingTally = () => {
  shared = emptyTally();
};

/** Measures gaps between frames drawn while playing; a pause or the background breaks the chain. */
export class FrameClock {
  private last = -1;
  frame(now: number, playing: boolean, tally: FrameTally = shared) {
    if (!playing) {
      this.last = -1;
      return;
    }
    if (this.last >= 0) tallyFrame(tally, now - this.last);
    this.last = now;
  }
}
