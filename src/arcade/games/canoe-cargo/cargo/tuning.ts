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

/** The breath between a lock that sends nothing and the next bundle: 150 ms. */
export const BREATH_MS = 150;
/** The clear beat is the same 340 ms for 1 to 4 rows: a 220 ms gold sail-flash, a 60 ms collapse and a 60 ms settle. */
export const FLASH_MS = 220;
export const COLLAPSE_MS = 60;
export const CLEAR_SETTLE_MS = 60;
export const CLEAR_MS = FLASH_MS + COLLAPSE_MS + CLEAR_SETTLE_MS;
/** A Big Wave Rescue plays for 0.70 s before the next bundle appears and waits. */
export const RESCUE_MS = 700;
/** The win sail-out and the loss settle each last 1.0 s before the round ends. */
export const END_MS = 1000;
/** The 3, 2, 1 count after Continue lasts 1.5 s. */
export const COUNT_MS = 1500;

/** Hearts in Worlds 1 to 6 and Endless: 3, or 5 with Helper. Number Voyage has none. */
export const HEARTS = 3;
export const HELPER_HEARTS = 5;
/** A Big Wave Rescue leaves the top 6 rows (0 to 5) empty. */
export const RESCUE_ROWS = 6;
/** The high-water warning shows while a settled parcel is in the top 4 rows (0 to 3). */
export const HIGH_WATER_ROWS = 4;
/** Helper adds 2 loads between tide rows. */
export const HELPER_TIDE_LOADS = 2;
/** A shifting tide gap moves 2 columns right on every rise, wrapping round its valid positions. */
export const SHIFT_STEP = 2;
