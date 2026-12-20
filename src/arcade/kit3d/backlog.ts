/**
 * Keeps GLStage from queueing frames faster than the screen shows them.
 *
 * `endFrameEXP()` only queues a frame for expo-gl's GL thread. When that thread falls behind (an
 * overloaded simulator), JS kept queueing one frame per tick and a round froze for minutes while the
 * queue drained. On iOS our expo-gl patch counts each frame GLView's display link presents
 * (shownFrames.ts, patches/README.md); this compares the frames sent with that count.
 *
 * Several frames the GL thread finishes within one display interval are presented once, so the count
 * says at least that many were taken, never exactly how many. `owed` is therefore an upper bound on the
 * frames still queued, and a long enough quiet spell resets it.
 */

/**
 * Frames that may be sent and not yet seen presented before the stage holds. Healthy play shows a frame
 * at the next display frame, and this tick's read can race that display link, so one or two frames are
 * owed all the time. Three means the screen is at least two display frames behind, and a queue never
 * grows past three frames (50 ms at 60 Hz).
 */
export const LIMIT = 3;

/**
 * Holding, and nothing presented for twice the last gap between presented frames (at least SETTLE ms):
 * the queue has drained, and frames were merged on the way. Twice the gap so a slow but moving GL thread,
 * which presents once per gap, is never mistaken for an empty queue: that mistake would leave the count
 * low for good and the queue that much longer. At least three 60 Hz ticks because the gap is only seen to
 * the nearest tick.
 */
export const SETTLE = 50;

/**
 * The longest the stage holds without anything presented. Past it one frame goes anyway, so a log that
 * stops counting (a paused display link, a view with no buffer) or a GL thread stalled for seconds slows a
 * board to four frames a second at worst and never freezes it, and adds at most four frames a second to the
 * queue instead of sixty. A quarter second is short enough to read as a stutter, not a freeze.
 */
export const VALVE = 250;

export type FrameBacklog = {
  /** Called once per tick before drawing: true if the screen is too far behind for another frame now. */
  behind(now: number): boolean;
  /** Called after each `endFrameEXP()`. */
  sent(): void;
};

/** `read` gives this surface's presented count, or null where there is no log (web, Android, an older build, a view gone). */
export function frameBacklog(read: (() => number | null | undefined) | undefined): FrameBacklog {
  // Off for good once there is no log: one is opened before JS gets the context and never reopened.
  let off = !read, count = -1, owed = 0, lastShown = 0, since = 0, gap = 0, released = false, holding = false;
  return {
    behind(now) {
      if (off) return false;
      const presented = read!();
      if (presented == null) { off = true; owed = 0; return false; }
      if (count < 0 || presented < count) { count = presented; lastShown = since = now; return false; }
      if (presented > count) {
        owed = Math.max(0, owed - (presented - count));
        count = presented;
        gap = now - lastShown;
        lastShown = since = now;
        released = false;
      }
      // While presentation moves quickly, a hold lasts until at most one frame is owed. A count left too high
      // by merged frames, with a display link a tick behind the read, would otherwise settle into drawing
      // every other tick, presentation never quiet long enough to reset it. Holding on makes it go quiet,
      // and costs a GL thread that really is behind nothing: it presents the next frame anyway.
      if (owed < (holding && gap < SETTLE ? 2 : LIMIT)) { holding = false; return false; }
      holding = true;
      // Before anything is presented there is no gap to judge by, and after one release with still nothing
      // presented the queue isn't draining: only the valve opens it then.
      const wait = released || !gap ? VALVE : Math.min(VALVE, Math.max(SETTLE, 2 * gap));
      if (now - since < wait) return true;
      // Below the valve the queue has drained: start counting again. At the valve, let one frame through.
      owed = wait < VALVE ? 0 : LIMIT - 1;
      since = now;
      released = true;
      holding = false;
      return false;
    },
    sent() { if (!off) owed++; },
  };
}
