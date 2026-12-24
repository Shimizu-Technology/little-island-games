/**
 * Fruit Splash's rules in playfield heights (H) and seconds (spec-fruit-splash: "One set of measurements",
 * "Tosses", "Trail and cut"). A lagoon point is (x, y): x from the launch band's centre line, right positive, and
 * y up from the waterline. The rules see lagoon points only; screens belong to the view (play/view.ts).
 *
 * Time runs in whole ticks of 1/240 s with the remainder carried, so a round depends only on the total time and the
 * inputs, never on how the caller cuts that time into steps.
 */
export const TICKS_PER_SECOND = 240;
/** In ticks: two float sums of the same total time may differ in their last bits, so a total this close below a whole tick counts as that tick. */
export const TICK_SLACK = 1e-7;
/** The longest step taken at once; a hidden app pauses instead of catching up. */
export const MAX_STEP_SECONDS = 1;

/** The launch band is 0.84 H wide, centred: every fruit's whole body stays inside it for its whole arc. */
export const BAND_HALF = 0.42;
/** The top of the highest fruit any tuning can throw: Helper's apex plus half its largest fruit (spec: Number Splash, bubbles). */
export const REACH_TOP = 0.9874;
/** The pull on a whole fruit, in H/s². */
export const PULL = 1.3;
/** A fruit's highest point above the waterline, in H, from the lowest toss to the highest. */
export const APEX: readonly [number, number] = [0.65, 0.8];
/** A fruit's size (its diameter), in H. */
export const SIZE: readonly [number, number] = [0.21, 0.24];
/** The fastest sideways speed, in H/s. */
export const SIDEWAYS = 0.05;
/** A toss's fruit fly as a cluster and leave within 0.15 s of each other: 36 ticks. */
export const CLUSTER_TICKS = 36;
/** Helper's fruit are 10% bigger on the same launch points, so a plan keeps the band and its room at that size. */
export const HELPER_SIZE = 1.1;
/** Helper's pull on a whole fruit, in H/s²: slower fruit that hang at least 2.4 s. */
export const HELPER_PULL = 1.05;
/** Helper's highest points, in H: higher than without it, from the same apex code. */
export const HELPER_APEX: readonly [number, number] = [0.78, 0.84];
/** A toss of three fruit leaves from launch points within 0.45 H, its fruit at most 0.235 H across (Helper's 10% more). */
export const THREE_FRUIT_WIDTH = 0.45;
export const THREE_FRUIT_SIZE = 0.235;

/** A cut is tested against each fruit's circle plus this margin. */
export const CUT_MARGIN = 0.02;
/** A touch that has moved less than this in the last `REST_TICKS` rests. */
export const REST_DISTANCE = 0.02;
/** 0.2 s: the window the rest rule looks back over, and how long a touch must be down before it can rest. */
export const REST_TICKS = 48;
/** A big-splash chain takes a fruit cut within 0.3 s of the one before: 72 ticks, and closes on the 73rd. */
export const CHAIN_TICKS = 72;
/** Up to four fingers cut at once. */
export const MAX_FINGERS = 4;

/** The first fruit leaves 1.5 s after the start. */
export const FIRST_TOSS_TICKS = 360;
/** A round tosses for 60 s: no toss leaves after this tick. */
export const ROUND_TICKS = 60 * TICKS_PER_SECOND;
/** A sleepy puffer fish is 0.16 H across, and never flies Helper's way: Helper's toss brings none. */
export const PUFFER_SIZE = 0.16;
/** Slicing one takes away 3 points; the score never goes below 0, and the round goes on. */
export const PUFFER_COST = 3;
/** Free Play is built from proved stretches 20 s long. */
export const STRETCH_TICKS = 20 * TICKS_PER_SECOND;

/** The 3, 2, 1 count after the resuming tap: about 1.5 s. */
export const COUNT_TICKS = 360;
/** Splits and splashes stay in the state this long, so the view can play their halves and spray. */
export const EVENT_TICKS = 360;
