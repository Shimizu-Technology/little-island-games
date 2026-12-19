/**
 * Rail Parade holds phones upright (spec: Phone orientation). While any world plays the 3D parade, opening
 * Rail Parade on a phone locks it to upright portrait for the whole screen: the map, the cards, the sheets
 * and every round, the old 2D worlds included, so the phone never flips between levels. Leaving the screen
 * gives back the app's default rotation, so Home and every other game turn freely again. iPads and the web
 * are never locked. With the switch empty no orientation code runs: the native module loads only when a
 * phone is about to be locked. Nothing here runs when the file loads.
 */
import { Dimensions, Platform } from 'react-native';
import { RAIL_3D } from './choose';

/** Android's own line between phones and tablets: a shortest side of 600 dp or more is a tablet. */
const ANDROID_TABLET_DP = 600;

/** True on a phone: an iPhone (never an iPad) or an Android phone. Never on the web. */
export function isPhone(): boolean {
  if (Platform.OS === 'ios') return !Platform.isPad;
  if (Platform.OS === 'android') {
    const { width, height } = Dimensions.get('screen');
    return Math.min(width, height) < ANDROID_TABLET_DP;
  }
  return false;
}

/** Whether Rail Parade holds this device upright: only while a world is switched on, and only on a phone. */
export const holdsUpright = () => RAIL_3D.size > 0 && isPhone();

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
