/**
 * Tall Order holds phones upright (spec-tall-order L84), as Rail Parade does through the shared play entry's
 * `lockUpright`: opening the game on a phone locks it to upright portrait for the whole screen, the map, the cards,
 * the sheets and every round, since the tower climbs. Leaving the screen gives back the app's own rotation. iPads and
 * the web are never locked, and the native module loads only when a phone is about to be locked. Nothing here runs
 * when the file loads.
 */
import { isPhone } from '../../../hold';

/** Whether Tall Order holds this device upright: only on a phone. */
export const holdsUpright = () => isPhone();

/**
 * Locks a phone upright while Tall Order's screen is open, and returns what gives back the app's own rotation when the
 * screen closes. Returns nothing when it does not lock. A refused lock or unlock is ignored: the device keeps rotating.
 */
export function lockOrderUpright(): (() => void) | undefined {
  let lock = false;
  try { lock = holdsUpright(); } catch { return undefined; }
  if (!lock) return undefined;
  let left = false;
  const orientation = import('expo-screen-orientation');
  orientation.then((o) => { if (!left) return o.lockAsync(o.OrientationLock.PORTRAIT_UP); }).catch(() => {});
  return () => {
    left = true;
    orientation.then((o) => o.unlockAsync()).catch(() => {});
  };
}
