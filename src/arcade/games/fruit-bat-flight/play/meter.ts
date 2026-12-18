/**
 * The frame meter on the Pause sheet of Little Island Dev (spec: Performance), as in Crab Crossing:
 * it counts frames the flight actually drew while the world moved, adds up over restarts and starts
 * again on return to the map. Paused and background time never count. The counting is Crab
 * Crossing's own (crab-crossing/play/meter.ts); this file keeps Fruit Bat's tally apart from it.
 */
import { describeTally, emptyTally, FrameClock, showFrameMeter, type FrameTally } from '../../crab-crossing/play/meter';

export { describeTally, FrameClock, showFrameMeter };

/** One tally per game screen visit; the board adds to it and the Pause sheet reads it. */
let shared: FrameTally = emptyTally();
export const flightTally = () => shared;
export const resetFlightTally = () => {
  shared = emptyTally();
};
