/**
 * Fruit Splash's frame meter on the Pause sheet of Little Island Dev (spec-fruit-splash "Performance"), counted as Beach
 * Ball's is (beach-ball/play/meter.ts): frames the lagoon drew while a round played, added up across Play Again, and
 * started again on the level map. Paused, held and background time never count. A frame slower than 33 ms is slow.
 */
import { describeTally, emptyTally, FrameClock, showFrameMeter, type FrameTally } from '../../beach-ball/play/meter';

export { describeTally, FrameClock, showFrameMeter };

/** One tally per visit to Fruit Splash's level map. The board adds to it and the Pause sheet reads it. */
let shared: FrameTally = emptyTally();
export const splashTally = () => shared;
export const resetSplashTally = () => { shared = emptyTally(); };
