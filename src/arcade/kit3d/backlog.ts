/**
 * Keeps GLStage from queueing frames faster than expo-gl's GL thread draws them.
 *
 * `endFrameEXP()` only queues a frame: it ends the batch of GL calls and sends a flush to the GL thread's
 * serial queue. Each flush runs every batch queued so far, so when that thread falls behind (an overloaded
 * simulator), JS kept adding one frame per tick and a round froze for minutes while the queue drained.
 *
 * On iOS our expo-gl patch counts, per context, the frames whose `endFrameEXP` the GL thread has run
 * (`getFramesDrawn`, patches/README.md). Frames sent minus frames drawn is then exactly the queue. The
 * display link's presentation count can't stand in for it: one presentation can follow many drawn frames.
 */

/**
 * Frames sent and not yet drawn at which the stage holds: one the GL thread is drawing and one waiting.
 * In healthy play the frame sent last tick is done or still being drawn at the next tick, so one is the
 * most ever queued then, and the stage never holds. Two means the GL thread is more than a whole display
 * frame behind. Holding at two still leaves a frame waiting whenever the GL thread finishes one, so a slow
 * thread is never left idle (at one it would wait up to a tick for every frame). At most two frames are
 * ever queued in play: 33 ms at 60 Hz, 17 ms at 120 Hz.
 */
export const LIMIT = 2;

/**
 * The longest the stage holds while the drawn count stands still. Then one frame goes anyway, and the
 * clock starts again from that send, so it lets through one frame per VALVE and never two. With an exact
 * count it fires only when the GL thread has finished nothing for half a second: frames of 500 ms or less
 * always move the count first. It stays as a last resort, so a counter that stops (the app in the
 * background, where expo-gl skips its flushes, or a native change we haven't seen) slows a board to two
 * frames a second and never freezes it, and a stall adds two frames a second to the queue instead of sixty.
 */
export const VALVE = 500;

/** The native getter's answer when the context's lock was busy for that one read (patches/README.md). */
export const BUSY = -2;

export type FrameBacklog = {
  /** Called for each frame about to be sent, in play or a paused still, before drawing: true if the GL thread is too far behind for another frame now. */
  behind(now: number): boolean;
  /** Called after each `endFrameEXP()`, stills included. */
  sent(now: number): void;
};

/**
 * `read` gives this context's drawn count, or null where there is none (web, Android, an older native build,
 * a context gone). Then the stage never holds, as before this check existed. `BUSY` means the native side
 * couldn't take the context's lock without waiting this time: the last count stands for that tick.
 */
export function frameBacklog(read: (() => number | null | undefined) | undefined): FrameBacklog {
  // Off for good after the first missing count: a context's counter never comes back once it is gone.
  let off = !read, sends = 0, drawn = -1, since = 0;
  return {
    behind(now) {
      if (off) return false;
      let count = read!();
      // A busy lock says nothing about the count: keep the last one (it only ever grows, so this can hold a
      // tick too long but never lets one too many through), or don't hold yet if there is none.
      if (count === BUSY) { if (drawn < 0) return false; count = drawn; }
      if (typeof count !== 'number' || !(count >= 0)) { off = true; return false; }
      // The valve's clock starts again whenever the count moves. A clock that runs backwards starts it again too.
      if (count !== drawn || now < since) { drawn = count; since = now; }
      if (sends - drawn < LIMIT || now - since >= VALVE) return false;
      return true;
    },
    sent(now) {
      if (off) return;
      sends++;
      since = now;
    },
  };
}
