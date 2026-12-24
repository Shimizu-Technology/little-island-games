/**
 * A 180° turn that keeps the screen's size (design note §1, rule 8): a phone from one sideways way to the other, or an
 * upright iPad turned over. It must end every touch without freezing the round; any change of size (the iPad turned
 * between upright and sideways) freezes it instead, through the board's size check.
 *
 * Checked against the SDK 57 docs for expo-screen-orientation: `addOrientationChangeListener` returns an
 * `EventSubscription` (removed with `remove()`), and its event carries `orientationInfo.orientation`, one of
 * `Orientation`'s PORTRAIT_UP 1, PORTRAIT_DOWN 2, LANDSCAPE_LEFT 3 and LANDSCAPE_RIGHT 4. The docs promise the
 * listener only for a change between portrait and landscape, and Android's module never sends it, so the hook also
 * asks `getOrientationAsync` four times a second while the round plays. Either way, a change within one axis is a
 * flip. The module loads lazily, only on a phone or tablet, as hold.ts loads it; the web has no 180° turn to catch.
 */
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

/** expo-screen-orientation's `Orientation` values. */
export const ORIENTATION = { unknown: 0, portraitUp: 1, portraitDown: 2, landscapeLeft: 3, landscapeRight: 4 } as const;
/** How often the hook asks the screen's orientation while the round plays, in ms. */
export const FLIP_POLL_MS = 250;

const axis = (o: number) => (o === ORIENTATION.portraitUp || o === ORIENTATION.portraitDown ? 'portrait' : o === ORIENTATION.landscapeLeft || o === ORIENTATION.landscapeRight ? 'landscape' : null);

/** A turn from `was` to `now` is a flip: both known, on the same axis, and different. */
export function isFlip(was: number, now: number): boolean {
  const a = axis(was);
  return a !== null && a === axis(now) && was !== now;
}

type OrientationModule = {
  getOrientationAsync(): Promise<number>;
  addOrientationChangeListener(listener: (event: { orientationInfo: { orientation: number } }) => void): { remove(): void };
};

const load = () => import('expo-screen-orientation') as unknown as Promise<OrientationModule>;

/** Calls `onFlip` on every 180° turn that keeps the size, while `active`. Does nothing on the web. */
export function useFlip(onFlip: () => void, active: boolean) {
  const latest = useRef(onFlip);
  useEffect(() => { latest.current = onFlip; }, [onFlip]);
  useEffect(() => {
    if (Platform.OS === 'web' || !active) return;
    let gone = false, last: number = ORIENTATION.unknown, timer: ReturnType<typeof setInterval> | undefined, sub: { remove(): void } | undefined;
    const seen = (now: number) => {
      if (gone || now === ORIENTATION.unknown) return;
      if (isFlip(last, now)) latest.current();
      last = now;
    };
    load().then(o => {
      if (gone) return;
      sub = o.addOrientationChangeListener(e => seen(e.orientationInfo.orientation));
      const ask = () => { o.getOrientationAsync().then(seen, () => {}); };
      ask();
      timer = setInterval(ask, FLIP_POLL_MS);
    }).catch(() => {});
    return () => {
      gone = true;
      if (timer) clearInterval(timer);
      sub?.remove();
    };
  }, [active]);
}
