/**
 * The round's end beat (splash p1.21): between the last cut (or Free Play's Finish) and the result card. The result,
 * its stars and the save are fixed at the last cut (`SplashRun.onEnd`); the beat only draws. The last halves glide into
 * the basket, anything still in the air falls into the water, and Flip leaps once to cheer and dives on under the water
 * (dolphin.ts, `END_UNDER_SECONDS`), then the card opens (`SplashRun.onDone`). Under Reduce Motion the beat is
 * shorter, Flip rests still in the waves (no leap) and the halves fade where they are. Pausing or leaving during the beat is as during play: a held board's beat waits, and the
 * arcade screen saves the fixed result if the child leaves.
 *
 * Free Play's Finish (splash p1.24): nothing new is tossed, and every fruit or puffer fish still in the air falls on
 * along its arc and goes into the water with a missed fruit's ring (frame.ts). It is not a miss: the engine's state,
 * and so the score, result and save, stay as Finish left them. The beat waits until the last of them is down, then the
 * lagoon rests `END_REST_SECONDS`, then the card, all within `END_CAP_SECONDS` of Finish. An object that would still be
 * in the air at `END_CLEAR_SECONDS` (a toss that had just left the water) fades out where it is over the
 * `END_FADE_SECONDS` before, so no fruit is ever drawn on the frame before the card. When that fade starts, every such
 * object is well above the water (any toss up that long has risen past its own size), so it needs no ring. Under Reduce Motion every object in the air holds where it is and fades out over the shorter beat's first
 * `END_REDUCED_FADE_SECONDS`, so it too is gone, and the lagoon rests, before the card. A level round ends only once its
 * last fruit is down, so its beat is unchanged.
 */
import type { SplashState } from '../splash/engine';
import { TICKS_PER_SECOND } from '../splash/tuning';
import { END_UNDER_SECONDS } from './dolphin';

export const END_BEAT_SECONDS = 1.2;
export const END_BEAT_REDUCED_SECONDS = 0.6;
/** How long the lagoon rests, Flip under and nothing in the air, before the card. */
export const END_REST_SECONDS = END_BEAT_SECONDS - END_UNDER_SECONDS;
/** The longest beat, from Finish to the card's entry. */
export const END_CAP_SECONDS = 1.5;
/** By when everything in the air is down or gone, so the lagoon still rests before the card. */
export const END_CLEAR_SECONDS = END_CAP_SECONDS - END_REST_SECONDS;
/** How long an object still in the air near the cap takes to fade out, ending at `END_CLEAR_SECONDS`. */
export const END_FADE_SECONDS = 0.25;
/** Under Reduce Motion, how long an object still in the air takes to fade out where it is: the beat less the rest. */
export const END_REDUCED_FADE_SECONDS = END_BEAT_REDUCED_SECONDS - END_REST_SECONDS;

/** Seconds after the round's end until the last object still in the air is back in the water: 0 with none. */
export function landsAfterEnd(s: Pick<SplashState, 'objects' | 'tick'>): number {
  let last = 0;
  for (const o of s.objects) last = Math.max(last, (o.land - s.tick) / TICKS_PER_SECOND);
  return last;
}

/**
 * The beat's length for the round as it ended. With nothing in the air (every level round) it is the plain beat;
 * after Free Play's Finish it waits for the last landing and the rest after it, never past the cap.
 */
export function endBeatSeconds(reduced: boolean, s?: Pick<SplashState, 'objects' | 'tick'>): number {
  if (reduced) return END_BEAT_REDUCED_SECONDS;
  if (!s) return END_BEAT_SECONDS;
  return Math.min(END_CAP_SECONDS, Math.max(END_BEAT_SECONDS, landsAfterEnd(s) + END_REST_SECONDS));
}

/**
 * How much of an object still in the air shows, `after` seconds into the beat, 1 to 0. Under Reduce Motion it fades
 * where it is, as the halves do, over `END_REDUCED_FADE_SECONDS`; otherwise it is whole unless it would still be in the
 * air at `END_CLEAR_SECONDS`, when it fades out over the `END_FADE_SECONDS` before.
 */
export function endFade(o: { readonly land: number }, s: Pick<SplashState, 'tick'>, after: number, reduced: boolean): number {
  if (reduced) return Math.max(0, 1 - after / END_REDUCED_FADE_SECONDS);
  if ((o.land - s.tick) / TICKS_PER_SECOND <= END_CLEAR_SECONDS) return 1;
  return Math.min(1, Math.max(0, (END_CLEAR_SECONDS - after) / END_FADE_SECONDS));
}
