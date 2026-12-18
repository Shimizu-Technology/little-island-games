/**
 * Fruit Bat Flight's rules in playfield heights (H) and seconds (spec-fruit-bat: "One set of
 * measurements", "Lift and fall", "Trees, openings and pace"; shared p2.01/p2.03 contract).
 *
 * y = 0 is the leaf tops and y = 1 the soft cloud layer, up is positive. x is distance along the
 * flight, growing forward. Speeds are H per second.
 *
 * Time is simulated in whole ticks of 1/240 s, so the flight depends only on the total time and the
 * inputs, never on how the caller cuts that time into steps.
 */
export const TICKS_PER_SECOND = 240;
export const DT = 1 / TICKS_PER_SECOND;
/**
 * Two float sums of the same total time may differ in their last bits; a total this close below a
 * whole tick counts as that tick. The remainder is kept, signed, so nothing is lost.
 */
export const TICK_SLACK = 1e-7;
/** The longest step taken at once; a hidden app pauses instead of catching up. */
export const MAX_STEP_SECONDS = 1;

/**
 * A tap sets the upward speed; it never adds to it. The pull that stops a lift gives the top of
 * the lift after LIFT / RISE_PULL = 0.300 s, LIFT² / (2 RISE_PULL) = 0.110 H above the tap.
 */
export const LIFT = 0.733;
export const RISE_PULL = 2.44;
/** The fall uses this share of the rise's pull, up to the fastest fall. */
export const FALL_SHARE = 0.75;
export const HELPER_FALL_SHARE = 0.65;
export const MAX_FALL = 0.9;
export const HELPER_MAX_FALL = 0.75;
export const fallPull = (helper: boolean) => RISE_PULL * (helper ? HELPER_FALL_SHARE : FALL_SHARE);
export const maxFall = (helper: boolean) => (helper ? HELPER_MAX_FALL : MAX_FALL);
/** A gust changes the fall's pull and its fastest speed by at most this share. */
export const GUST_MAX = 0.1;

/** Only the body counts for a touch: an oval 0.06 H wide and 0.06 H tall around (x, y). */
export const BODY_RX = 0.03;
export const BODY_RY = 0.03;
/** The soft sky and the soft ground stop the body's edge here. */
export const TOP = 1 - BODY_RY;
export const BOTTOM = BODY_RY;
/** Where the Islander hovers before the first tap. */
export const START_Y = 0.5;

/** Trunks are this wide; openings keep their middles in this band and never get smaller. */
export const TRUNK_MIN = 0.06;
export const TRUNK_MAX = 0.09;
export const MID_LO = 0.25;
export const MID_HI = 0.75;
export const OPEN_MIN = 0.27;
/** A moving opening never moves faster than this, in H per second. */
export const MOVE_MAX = 0.08;
/** Helper widens openings and slows the flight, as today. */
export const HELPER_OPEN = 0.06;
export const HELPER_PACE = 0.88;
/** No two trees come closer together in time than this. */
export const MIN_TREE_SECONDS = 1.15;
/** The first tree's centre reaches the Islander this long after the first tap (Helper off). */
export const FIRST_TREE_SECONDS = 3.4;
/** Golden fruit is taken by flying through this share of the opening's height either side of its middle. */
export const GOLDEN_SHARE = 0.32;
/** A small trail fruit is taken when the body comes within this of it. */
export const TRAIL_REACH = 0.02;

/** Hearts: three, five with Helper. A hit protects for 1.2 s once flying again. */
export const HEARTS = 3;
export const HELPER_HEARTS = 5;
export const heartsFor = (helper: boolean) => (helper ? HELPER_HEARTS : HEARTS);
export const PROTECT_TICKS = Math.round(1.2 * TICKS_PER_SECOND);
/** Coming back from a pause: a 3, 2, 1 count of 1.5 s. */
export const COUNT_TICKS = Math.round(1.5 * TICKS_PER_SECOND);
/** Out of hearts: after landing on the leaves the result shows about a second later. */
export const LANDED_TICKS = TICKS_PER_SECOND;
/** Each seed carries this many trees past the level's number: four hits with Helper, one brush after each. */
export const EXTRA_TREES = 8;
/** The tree the Islander is at and the next seven keep their openings when Helper is switched. */
export const KEPT_TREES = 8;
/** Trees stay in the state, for the view, until this far behind the Islander. */
export const BEHIND = 1.5;
export const POINTS_PER_TREE = 1;
export const POINTS_PER_TRAIL = 1;
export const MAX_SCORE = 99999999;
/** Six hours of flying keeps a saved state small and finite. */
export const MAX_TICKS = TICKS_PER_SECOND * 60 * 60 * 6;
