/**
 * How a game's screen holds a phone. A play entry may ask the shared screen to hold a phone upright (Rail Parade,
 * `games/rail-parade/play/upright.ts`) or sideways (`lockSideways`), never both. Only phones are held: iPads and the
 * web always turn freely, and the native module loads only when a phone is about to be locked. Nothing here runs
 * when the file loads.
 */
import { Dimensions, Platform } from 'react-native';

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

/**
 * Locks a phone sideways, either way round (expo-screen-orientation's `LANDSCAPE`: any landscape orientation), while
 * a game's screen is open, and returns what gives back the app's default rotation when the screen closes. Returns
 * nothing on an iPad or the web, where nothing locks. A refused lock or unlock (an unsupported device, say) is
 * ignored: the device keeps rotating and nothing is shown.
 */
export function lockSideways(): (() => void) | undefined {
  let lock = false;
  try { lock = isPhone(); } catch { return undefined; }
  if (!lock) return undefined;
  let left = false;
  const orientation = import('expo-screen-orientation');
  orientation.then((o) => { if (!left) return o.lockAsync(o.OrientationLock.LANDSCAPE); }).catch(() => {});
  return () => {
    left = true;
    orientation.then((o) => o.unlockAsync()).catch(() => {});
  };
}
