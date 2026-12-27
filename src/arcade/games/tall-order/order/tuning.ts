/**
 * Tall Order's rules in playfield heights (H) and seconds (spec-tall-order: "One set of measurements", "Falling and
 * catching"). x is sideways, 0 at the middle of the play envelope; y is up, 0 at the tray's line (the empty tray's top).
 *
 * Time is simulated in whole ticks of 1/240 s, with the remainder carried, so a round depends only on the total time
 * and the inputs, never on how the caller cuts that time into steps.
 */
export const TICKS_PER_SECOND = 240;
export const DT = 1 / TICKS_PER_SECOND;
/** A total this close below a whole tick counts as that tick; the signed remainder is kept, so nothing is lost. */
export const TICK_SLACK = 1e-7;
/** The longest step taken at once; a hidden app pauses instead of catching up. */
export const MAX_STEP_SECONDS = 1;

/** Fruit fall straight down at this constant speed. */
export const FALL_SPEED = 0.32;
/** A fruit's width across. */
export const FRUIT_SIZE = 0.11;
/** The tray's width. */
export const TRAY_WIDTH = 0.18;
/** The empty tray catches a fruit whose middle is within half the tray's width plus this of the tray's middle. */
export const TRAY_SLACK = 0.02;
/** The tower catches a fruit whose middle is within this of the top fruit's middle. */
export const TOWER_REACH = 0.08;
/** Every catch, the first included, raises the catch line this much. */
export const STEP_HEIGHT = 0.05;
/** The tray's centre stays within this of the middle. */
export const TRAY_RANGE = 0.12;
/** Every fruit lands with its centre within this of the middle. */
export const LANDING_RANGE = 0.12;
/**
 * World 1's fruit land at least this far from the middle, on either side (order p1.19): beyond the tower's reach,
 * Helper's too, from a tray left where it starts, so a round the child never steers catches only its first fruit and
 * earns no more than the finishing star. A child who steers reaches every one: the tray goes to the range's edge.
 */
export const W1_LANDING_INNER = 0.1;
/** A finger that touches down within this of the tray, sideways, takes it at once. */
export const TRAY_REACH = 0.1;
/** Farther away, the tray glides to the finger at this speed, then follows it 1:1. */
export const GLIDE_SPEED = 3;
/** The first fruit drops this long after the first order card shows. */
export const FIRST_DROP_SECONDS = 1.5;
/** A round drops fruit for this long. */
export const ROUND_SECONDS = 90;
/** Never less than this between two drops. */
export const LEAST_GAP_SECONDS = 0.8;
/** Once the catch line passes this far above the playfield's bottom, the camera holds it there. */
export const CAMERA_HOLD = 0.35;

/** Helper (spec-tall-order: "Helper"): fruit fall slower, the tray is wider and the tower catches more kindly. */
export const HELPER_FALL_SPEED = 0.26;
export const HELPER_TRAY_WIDTH = 0.22;
export const HELPER_TOWER_REACH = 0.1;
/**
 * The Feel limits (spec-tall-order: Risk, "Feel"): the fall speed may be tuned up to this and the camera ease up to
 * FEEL_EASE_SECONDS, keeping the visibility floor. A round's own tuning (engine.ts, `OrderTune`) stays inside them.
 */
export const FEEL_FALL_SPEED = 0.33;
export const FEEL_EASE_SECONDS = 0.6;
/** A fruit is in view at least this long, from entering the top of the playfield to reaching the catch line. */
export const VISIBLE_SECONDS = 1.5;
export const HELPER_VISIBLE_SECONDS = 1.9;

/** On the web, the arrow keys (and A and D) move the tray at this speed. */
export const KEY_SPEED = 1;
/** Coming back from a pause: after a tap, a 3, 2, 1 count this long. */
export const COUNT_SECONDS = 1.5;

/** Seconds to whole ticks, rounded to the nearest. */
export const ticks = (seconds: number) => Math.round(seconds * TICKS_PER_SECOND);
export const FIRST_DROP_TICKS = ticks(FIRST_DROP_SECONDS);
export const ROUND_TICKS = ticks(ROUND_SECONDS);
export const LEAST_GAP_TICKS = ticks(LEAST_GAP_SECONDS);
/** How far a gliding tray moves in one tick. */
export const GLIDE_STEP = GLIDE_SPEED * DT;
/** How far a key moves the tray in one tick. */
export const KEY_STEP = KEY_SPEED * DT;
export const COUNT_TICKS = ticks(COUNT_SECONDS);
