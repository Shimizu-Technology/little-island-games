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
