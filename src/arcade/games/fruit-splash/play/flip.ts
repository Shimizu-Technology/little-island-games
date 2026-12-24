/**
 * What counts as a 180° flip (design note §1, rule 8), kept apart from the hook (useFlip.ts) so the rules test reads it
 * without React Native.
 */

/** expo-screen-orientation's `Orientation` values (SDK 57). */
export const ORIENTATION = { unknown: 0, portraitUp: 1, portraitDown: 2, landscapeLeft: 3, landscapeRight: 4 } as const;

const axis = (o: number) => (o === ORIENTATION.portraitUp || o === ORIENTATION.portraitDown ? 'portrait' : o === ORIENTATION.landscapeLeft || o === ORIENTATION.landscapeRight ? 'landscape' : null);

/** A turn from `was` to `now` is a flip: both known, on the same axis, and different. */
export function isFlip(was: number, now: number): boolean {
  const a = axis(was);
  return a !== null && a === axis(now) && was !== now;
}

/**
 * The orientation the screen last reported, from the listener and from asking, calling `onFlip` once for each flip.
 * The listener's report is always the newest. An answer to an ask that started before a listener report is stale
 * (the screen may have turned since), so it is dropped: without that, one 180° turn heard first by the listener and
 * then answered with the old orientation would flip three times, back and forth. One ask runs at a time.
 */
export class FlipWatch {
  private last: number = ORIENTATION.unknown;
  private heardCount = 0;
  private asking = false;
  constructor(private readonly onFlip: () => void) {}
  /**
   * The listener reports `now`. Only a report `seen` keeps counts: an unknown one (a phone lying flat) says nothing
   * about the screen, so it never makes an ask's answer stale.
   */
  heard(now: number) {
    if (now === ORIENTATION.unknown) return;
    this.heardCount++;
    this.seen(now);
  }
  /** Starts an ask: its token, or null while one is still out. */
  ask(): number | null {
    if (this.asking) return null;
    this.asking = true;
    return this.heardCount;
  }
  /** The ask `token` came back with `now` (null if it failed). */
  answered(token: number, now: number | null) {
    this.asking = false;
    if (token === this.heardCount && now !== null) this.seen(now);
  }
  private seen(now: number) {
    if (now === ORIENTATION.unknown) return;
    if (isFlip(this.last, now)) this.onFlip();
    this.last = now;
  }
}
