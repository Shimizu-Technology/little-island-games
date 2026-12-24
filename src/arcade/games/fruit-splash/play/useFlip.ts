/**
 * A 180° turn that keeps the screen's size (design note §1, rule 8): a phone from one sideways way to the other, or an
 * upright iPad turned over. It must end every touch without freezing the round; any change of size (the iPad turned
 * between upright and sideways) freezes it instead, through the board's size check.
 *
 * Checked against the SDK 57 docs for expo-screen-orientation: `addOrientationChangeListener` returns an
 * `EventSubscription` (removed with `remove()`), and its event carries `orientationInfo.orientation`, one of
 * `Orientation`'s PORTRAIT_UP 1, PORTRAIT_DOWN 2, LANDSCAPE_LEFT 3 and LANDSCAPE_RIGHT 4. The docs promise the
 * listener only for a change between portrait and landscape. The native modules differ: on iOS the listener fires on
 * every change of interface orientation, a 180° turn included, and `getOrientationAsync` reads the same cached value,
 * so asking adds nothing; Android's module never sends the event (it falls back to a size change, which a 180° turn
 * is not) and reads the display's rotation on every ask. So the hook asks once to learn where it starts, and asks
 * four times a second only on Android, while the round's board is up and in front (never behind Pause). FlipWatch
 * (flip.ts) drops an answer older than the listener's latest report, so one turn flips once. The module loads lazily,
 * only on a phone or tablet, as hold.ts loads it; the web has no 180° turn to catch.
 */
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { FlipWatch } from './flip';

/** How often the hook asks the screen's orientation on Android while the round plays, in ms. */
export const FLIP_POLL_MS = 250;

type OrientationModule = {
  getOrientationAsync(): Promise<number>;
  addOrientationChangeListener(listener: (event: { orientationInfo: { orientation: number } }) => void): { remove(): void };
};

const load = () => import('expo-screen-orientation') as unknown as Promise<OrientationModule>;

/** Calls `onFlip` once on every 180° turn that keeps the size, while `active`. Does nothing on the web. */
export function useFlip(onFlip: () => void, active: boolean) {
  const latest = useRef(onFlip);
  useEffect(() => { latest.current = onFlip; }, [onFlip]);
  useEffect(() => {
    if (Platform.OS === 'web' || !active) return;
    let gone = false, timer: ReturnType<typeof setInterval> | undefined, sub: { remove(): void } | undefined;
    const watch = new FlipWatch(() => latest.current());
    load().then(o => {
      if (gone) return;
      sub = o.addOrientationChangeListener(e => { if (!gone) watch.heard(e.orientationInfo.orientation); });
      const ask = () => {
        const token = watch.ask();
        if (token === null) return;
        o.getOrientationAsync().then(now => { if (!gone) watch.answered(token, now); }, () => { watch.answered(token, null); });
      };
      ask();
      if (Platform.OS === 'android') timer = setInterval(ask, FLIP_POLL_MS);
    }).catch(() => {});
    return () => {
      gone = true;
      if (timer) clearInterval(timer);
      sub?.remove();
    };
  }, [active]);
}
