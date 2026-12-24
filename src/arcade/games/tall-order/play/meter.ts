/**
 * Tall Order's frame meter on the Pause sheet of Little Island Dev (spec-tall-order "Performance"), counted as Beach
 * Ball's is (beach-ball/play/meter.ts): frames the beach drew while a round played, added up across Play Again, and
 * started again on the level map. Paused, held and background time never count. A frame slower than 33 ms is slow.
 */
import { describeTally, emptyTally, FrameClock, showFrameMeter, type FrameTally } from '../../beach-ball/play/meter';

export { describeTally, FrameClock, showFrameMeter };

/** One tally per visit to Tall Order's level map. The 3D beach adds to it and the Pause sheet reads it. */
let shared: FrameTally = emptyTally();
export const orderTally = () => shared;
export const resetOrderTally = () => { shared = emptyTally(); };
