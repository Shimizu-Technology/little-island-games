/**
 * Canoe Cargo's rule numbers (spec: "Controls, landing feel and clear choreography").
 *
 * The hold is 9 columns by 14 rows. Rows count down from 0 at the rim to 13 at the keel; columns
 * count right from 0. Three hidden ceiling rows (-3..-1) above the rim exist only for turning a
 * bundle near the top; nothing may settle there.
 *
 * Time is simulated in whole ticks of 1 ms, so the outcome depends only on the total time and the
 * inputs, never on how the caller cuts that time into steps. Gravity time (`clock`) is counted in
 * quarter-milliseconds: each tick adds 4, so Helper's ×1.25 fall time (×5 / 4) stays a whole number.
 */
export const COLS = 9;
export const ROWS = 14;
/** Hidden rows above the rim a turning bundle may use. */
export const CEILING = 3;
/**
 * Every bundle appears unturned with its top parcels on this row and its turning box's left edge on
 * this column, so a bundle of height h has 4 − h rows to fall above a stack whose top is row 4.
 */
export const SPAWN_ROW = 0;
export const SPAWN_COL = 3;

export const TICKS_PER_SECOND = 1000;
/** Gravity clock units added per tick. */
export const CLOCK_PER_TICK = 4;
/** Two float sums of the same total time may differ in their last bits; this close below a whole tick counts as it. */
export const TICK_SLACK = 1e-7;
/** The longest step taken at once; a hidden app pauses instead of catching up. */
export const MAX_STEP_SECONDS = 1;

/** Fixed soft drop: 20.0 rows/s (50 ms a row), 12.5 rows/s (80 ms a row) with Helper. */
export const SOFT_MS = 50;
export const HELPER_SOFT_MS = 80;
/** Grounded lock delay: 0.50 s, 0.75 s with Helper. */
export const LOCK_MS = 500;
export const HELPER_LOCK_MS = 750;
/** Successful grounded moves or turns that restart the lock delay; the 16th does not. */
export const MAX_LOCK_RESETS = 15;
/** Helper multiplies fall time by 5 / 4. */
export const HELPER_FALL_NUMERATOR = 5;

export const SCORE_CAP = 99999999;
/** Upcoming bundles shown: 2 in levels, 3 in Endless. */
export const NEXT_LEVEL = 2;
export const NEXT_ENDLESS = 3;
