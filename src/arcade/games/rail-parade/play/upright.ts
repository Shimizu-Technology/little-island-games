/**
 * Rail Parade holds phones upright (spec: Phone orientation). Opening Rail Parade on a phone locks it to
 * upright portrait for the whole screen: the map, the cards, the sheets and every round, so the phone never
 * flips between levels. Leaving the screen gives back the app's default rotation, so Home and every other
 * game turn freely again. iPads and the web are never locked, and the native module loads only when a
 * phone is about to be locked. Nothing here runs when the file loads.
 */
import { isPhone } from '../../../hold';

/** True on a phone: an iPhone (never an iPad) or an Android phone. Never on the web. Shared with every held game (hold.ts). */
export { isPhone };

/** Whether Rail Parade holds this device upright: only on a phone. */
export const holdsUpright = () => isPhone();

/**
 * Locks a phone upright while Rail Parade's screen is open, and returns what restores the app's default
 * rotation when the screen closes. Returns nothing when it does not lock. A refused lock or unlock (an
 * unsupported device, say) is ignored: the device keeps rotating and nothing is shown.
 */
export function lockRailUpright(): (() => void) | undefined {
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
