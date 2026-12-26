/**
 * Number Splash's measurements, in playfield heights (H) and seconds (spec-fruit-splash: "Number Splash", "Bubbles";
 * "Helper"). Lagoon points as everywhere in the game: x from the band's centre line, y up from the waterline.
 *
 * Fruit float in bubbles. A bubble rises from under the waterline in its own place (a *slot*), hovers there for 4 s,
 * sinks back under, and its place rises again after a short pause. Four places, so at most four bubbles are ever in
 * view. Each place has its own column and its own hover height, staggered between 0.35 H and 0.65 H, so no two hover
 * places overlap even at Helper's size, and a bubble's whole body stays inside the 0.84 H launch band.
 */
import { BAND_HALF, TICKS_PER_SECOND } from './tuning';

/** A bubble is 0.24 H across, its fruit inside; the bubble is what's cut (its circle plus the usual 0.02 H). */
export const BUBBLE = 0.24;
/** Helper's bubbles are 10% bigger: 0.264 H. */
export const HELPER_BUBBLE = 0.264;
/** A bubble rises and sinks at 0.25 H/s. */
export const FLOAT = 0.25;
/** Helper's bubbles float 25% slower: 0.19 H/s. */
export const HELPER_FLOAT = 0.19;
/** A bubble hovers for 4 s. */
export const HOVER_TICKS = 4 * TICKS_PER_SECOND;
/** At most four bubbles are in view: one per place. */
export const MAX_IN_VIEW = 4;
/** Hover centres stay between these heights. */
export const HOVER_LOW = 0.35;
export const HOVER_HIGH = 0.65;
/** A bubble's top is never above this, Helper's included (under the tossed fruit's 0.9874 H). */
export const BUBBLE_TOP = 0.79;

/** The four places' columns and hover heights, left to right. Neighbouring columns are 0.19 H apart. */
export const SLOT_X: readonly number[] = [-0.285, -0.095, 0.095, 0.285];
export const SLOT_Y: readonly number[] = [0.38, 0.62, 0.4, 0.64];

/**
 * After a bubble is sliced or sinks out of view, its place rises again this long after: 0.5 s. It is also how long a
 * child can wait at most, in play, between nothing in view fitting and a bubble that fits rising (numberRules.ts).
 */
export const RESURFACE_TICKS = TICKS_PER_SECOND / 2;
/** The first bubble starts rising at once; the places start 0.75 s apart, so they never move in step. */
export const STAGGER_TICKS = (3 * TICKS_PER_SECOND) / 4;

/** Seeds each Number Splash level serves, all proved by the planning bot. */
export const NUMBER_SEEDS_PER_LEVEL = 8;

// Sanity at load: the places fit the band at Helper's size, and the highest top stays under 0.79 H.
if (SLOT_X.some(x => Math.abs(x) + HELPER_BUBBLE / 2 > BAND_HALF) || Math.max(...SLOT_Y) + HELPER_BUBBLE / 2 > BUBBLE_TOP) {
  throw new Error('Number Splash places leave the band');
}
