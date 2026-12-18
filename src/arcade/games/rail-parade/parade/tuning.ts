/**
 * Rail Parade's arcade rules in milliseconds and squares (spec: Grid model, Speed, Bumps,
 * Pausing; shared p1.01/p1.02 contract). One square is one unit. Columns count 0..cols-1 left to
 * right, rows 0..rows-1 from the far (top) row to the near (bottom) row.
 *
 * Time is simulated in whole milliseconds, so the run depends only on the total time and the
 * inputs, never on how the caller cuts that time into steps.
 */
export const ARCADE_COLS = 12;
export const ARCADE_ROWS = 16;

/** Helper slows the parade to 0.8 of its speed: each step takes 1.25 times as long. */
export const HELPER_STEP = 1.25;
/** The grace pause at a fence, hedge or the parade itself; Helper's is always 0.04 s wider. */
export const GRACE_MS = 80;
export const HELPER_GRACE_MS = 120;

/** Protection after a real bump (HIT_SECONDS in src/arcade/lives.ts), counted only while moving. */
export const PROTECT_MS = 1200;
/** The comedic bonk after a bump that leaves hearts; the out-of-hearts beat before the card. */
export const BONK_MS = 500;
export const ENDING_MS = 1200;
/** The calm 3, 2, 1 count before a moving parade resumes from Pause. */
export const COUNT_MS = 1500;

export const QUEUE_MAX = 2;
/** Islander, Rilla and one chick: the parade at the start and after every regroup. */
export const START_LENGTH = 3;
/** Endless draws at most 40 in the line (Islander, Rilla and 38 chicks); the count keeps going. */
export const PARADE_SLOTS = 40;
export const POINTS_PER_CHICK = 40;
/** A new mango appears at least this many steps (Manhattan) from the Islander. */
export const SPAWN_MIN_DISTANCE = 2;
/** A regroup leaves at least this many clear squares straight ahead. */
export const RUNWAY = 4;

/** Endless: 4.2 squares a second at the start, 11 ms quicker every 10 chicks, flat from chick 60 (5.8). */
export const ENDLESS_STEP_START = 238;
export const ENDLESS_STEP_DROP = 11;
export const ENDLESS_STEP_EVERY = 10;
export const ENDLESS_STEP_COUNT = 6;

/** Clever Chicks' garden (spec: Grid model): 10 by 10. */
export const LEARN_COLS = 10;
export const LEARN_ROWS = 10;
/** One swipe glides one square in 0.12 s, then the garden waits (spec: Clever Chicks glide). */
export const LEARN_STEP_MS = 120;
/** A swipe made during a glide waits for its end; one at most. */
export const LEARN_QUEUE_MAX = 1;
/** A new right tile lands this many steps (Manhattan) from the Islander, inclusive (spec: Friendly placement). */
export const TILE_NEAR = 2;
export const TILE_FAR = 6;
/** The wrong tile lands at least this many steps from the right tile and from the Islander. */
export const DECOY_APART = 2;
/** Rows an unfold tries, middle first (spec: Soft stops and never getting stuck). */
export const UNFOLD_ROWS: readonly number[] = [7, 6, 8, 5, 4, 3, 2, 1, 9, 0];

/** The planning bot (spec: Fairness): 0.35 s reaction, at most 4 inputs a second. */
export const REACTION_MS = 350;
export const INPUT_GAP_MS = 250;

/** The longest step taken at once; a hidden app pauses instead of catching up. */
export const MAX_STEP_SECONDS = 1;
/** Two float sums of the same time may differ in their last bits; this close below a whole ms counts as it. */
export const MS_SLACK = 1e-7;
/** Bounds that keep a saved state small and finite. */
export const MAX_MS = 1000 * 60 * 60 * 6;
export const MAX_COUNT = 99999999;
