/**
 * The flight's teaching words and intro keys (issue #196). Never flap, wings, the bat as the player, or one heart in
 * free play: the child's own Islander rides Tavi.
 *
 * Every mode speaks the ride's intros (amendment 2), under their own keys in scripts/arcade-speech.json. The glider's
 * intros were deleted with their clips at the look checkpoint (#464), the 2D flight's with the 2D game (p1.13,
 * issue #197), and the glider's words with the glider (p1.13b). With no level (the map, a closed card), the words are
 * Number Canopy's when learning.
 */
import type { ArcadeLevel } from '../../../types';

type Level = ArcadeLevel | 'endless';

/** The ride's intros (amendment 2, #463), spoken wherever the new flight plays. */
export const RIDE_INTRO = 'arcade-ride-intro';
export const RIDE_MATH = 'arcade-ride-math';
/** Under the ride's flying lesson: Tavi lifts, glides down to the soft leaves, and rises through the openings. */
export const RIDE_TEACHING = 'Tap anywhere to lift Tavi. Let him glide down: the leaves are soft. Tap again to rise through each opening.';
/** Under Number Canopy's ride lesson: Tavi waits, a tap on the answer ring flies him through. */
export const RIDE_CANOPY_TEACHING = 'Tavi waits by three rings. Tap the ring with the answer to fly through it. Take as long as you like.';

/** What a screen reader says for each lesson, step by step. */
export const RIDE_LESSON_LABEL =
  'Your Islander rides Tavi and waits. A tap lifts Tavi. He glides down and brushes the soft leaves, and no heart is lost. More taps lift him through one opening between the palms, then another.';
export const RIDE_CANOPY_LESSON_LABEL =
  'Your Islander rides Tavi up to three rings with numbers and waits. A tap on the ring with the answer flies Tavi through it. Then the next sum comes, and a tap on its answer ring flies through again.';

/** Number Canopy: read from the level, or with no level from whether the child is learning. */
const isCanopy = (learning: boolean, level: Level | undefined) => (level ? level !== 'endless' && level.world === 'learn' : learning);

/**
 * The intro key for the teaching sheet, "Hear how to play" and a round's start (ArcadePlay.speech): always the ride's
 * (tests/flight-ride-switch.test.ts), Number Canopy's for its levels.
 */
export const flightSpeech = (learning: boolean, level?: Level) => (isCanopy(learning, level) ? RIDE_MATH : RIDE_INTRO);

/** The words under the lesson (ArcadePlay.teachingDetail), in the same order. */
export const flightTeaching = (learning: boolean, level?: Level) => (isCanopy(learning, level) ? RIDE_CANOPY_TEACHING : RIDE_TEACHING);
