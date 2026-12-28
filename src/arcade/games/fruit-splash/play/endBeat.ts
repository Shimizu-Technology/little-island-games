/**
 * The round's end beat (splash p1.21): between the last cut (or Free Play's Finish) and the result card. The result,
 * its stars and the save are fixed at the last cut (`SplashRun.onEnd`); the beat only draws. The last halves glide into
 * the basket, anything still in the air falls into the water, and Flip leaps once to cheer and dives on under the water
 * (dolphin.ts, `END_UNDER_SECONDS`), then the card opens (`SplashRun.onDone`). Under Reduce Motion the beat is
 * shorter, Flip rests still in the waves (no leap) and the halves fade where they are. Pausing or leaving during the beat is as during play: a held board's beat waits, and the
 * arcade screen saves the fixed result if the child leaves.
 */
export const END_BEAT_SECONDS = 1.2;
export const END_BEAT_REDUCED_SECONDS = 0.6;
export const endBeatSeconds = (reduced: boolean) => (reduced ? END_BEAT_REDUCED_SECONDS : END_BEAT_SECONDS);
