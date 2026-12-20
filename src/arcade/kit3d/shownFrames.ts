/**
 * When frames reached the screen, for the test-build frame meters.
 *
 * On iOS the source is our expo-gl patch (patches/README.md): GLView's display link notes each frame it
 * hands over to be shown, and `getPresentedFrames` reads those notes without touching the GL queue.
 * `endFrameEXP()` only queues a frame, so timing the JS callbacks instead can read 0.0% slow while the
 * picture stands still.
 *
 * What it still can't see: when iOS puts the frame on the glass. The display link asks for the frame to
 * be shown, and the GPU may finish it later. A GPU that stays behind blocks the GL queue and shows up
 * here; one late frame that the system's own buffers absorb does not.
 */
export type PresentedFrames = {
  /** Frames handed over to be shown since the surface was made. */
  presented: number;
  /** When the last few presented frames were due on screen, oldest first, in seconds. */
  times: number[];
};
export type ReadPresented = (contextId: number) => PresentedFrames | null;

/** The frames shown since the last call, in ms, oldest first. Undefined if expo-gl keeps no log for this surface. */
export type ShownFrames = () => number[] | undefined;

/**
 * A reader for one GL surface, or undefined where expo-gl has no getter (web, Android, an older build).
 * This reader first calls the getter at the first `shown()` (GLStage's backlog reads the count on its own
 * each tick, so that never moves what a meter sees). That first call only marks the start, and settles for
 * good whether this surface has a log.
 */
export function shownFrames(contextId: number, read: ReadPresented | null | undefined): ShownFrames | undefined {
  if (!read) return undefined;
  // Undefined until first asked, then the count last seen, or null if there is no log.
  let seen: number | null | undefined;
  return () => {
    if (seen === null) return undefined;
    const now = read(contextId);
    if (seen === undefined) {
      seen = now ? now.presented : null;
      return now ? [] : undefined;
    }
    if (!now) return [];
    const fresh = Math.min(now.presented - seen, now.times.length);
    seen = now.presented;
    return fresh > 0 ? now.times.slice(-fresh).map(t => t * 1000) : [];
  };
}

/** A meter's reading for one tick: the frames shown since the last tick, or the JS time of this callback. */
export type FrameTimes = number | readonly number[];

/** Gaps between frames while playing. A pause or the background breaks the chain. */
export class FrameGaps {
  private last = -1;
  private playing = false;
  next(at: FrameTimes, playing: boolean): number[] {
    // A JS time is this tick's own frame. Shown frames were drawn on earlier ticks, so they belong to the
    // play state before this one: the first tick after a pause still reports the pause's still picture.
    const counts = typeof at === 'number' ? playing : this.playing;
    this.playing = playing;
    if (!counts) {
      this.last = -1;
      return [];
    }
    const gaps: number[] = [];
    for (const time of typeof at === 'number' ? [at] : at) {
      if (this.last >= 0) gaps.push(time - this.last);
      this.last = time;
    }
    return gaps;
  }
}

/** The Pause sheet's short label for where the numbers came from. Nothing measured yet has no label. */
export const sourceLabel = (t: { frames: number; screen?: true }) => (t.screen ? ' (screen)' : t.frames ? ' (JS timing)' : '');
