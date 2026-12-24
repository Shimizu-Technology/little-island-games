/**
 * The flight's teaching words and intro keys (issue #196). Never flap, wings, the bat as the player, or one heart in
 * free play: the child's own Islander rides Tavi (or flies the glider where the ride is off, in tests only).
 *
 * Every mode speaks the ride's intros (amendment 2), under their own keys in scripts/arcade-speech.json. The glider's
 * intros were deleted with their clips at the look checkpoint (#464), and the 2D flight's with the 2D game (p1.13,
 * issue #197). With no level (the map, a closed card), the words are the ride's, Number Canopy's when learning.
 */
import type { ArcadeLevel } from '../../../types';
import { pictureRides, ridesTavi } from './rideLook';

type Level = ArcadeLevel | 'endless';

/** Under the flying lesson: take off, the soft leaves, then lift through the openings. */
export const FLIGHT_TEACHING = 'Tap anywhere to lift your glider. Let it glide down: the leaves are soft. Tap again to rise through each opening.';
/** Under Number Canopy's lesson: the glider waits, a tap on the answer ring flies it through. */
export const CANOPY_TEACHING = 'Your glider waits by three rings. Tap the ring with the answer to fly through it. Take as long as you like.';

/** The ride's intros (amendment 2, #463), spoken wherever the new flight plays. */
export const RIDE_INTRO = 'arcade-ride-intro';
export const RIDE_MATH = 'arcade-ride-math';
/** Under the ride's flying lesson: Tavi lifts, glides down to the soft leaves, and rises through the openings. */
export const RIDE_TEACHING = 'Tap anywhere to lift Tavi. Let him glide down: the leaves are soft. Tap again to rise through each opening.';
/** Under Number Canopy's ride lesson: Tavi waits, a tap on the answer ring flies him through. */
export const RIDE_CANOPY_TEACHING = 'Tavi waits by three rings. Tap the ring with the answer to fly through it. Take as long as you like.';

/** What a screen reader says for each lesson, step by step. */
export const FLIGHT_LESSON_LABEL =
  'Your Islander waits on the glider. A tap lifts the glider. It glides down and touches the soft leaves, and no heart is lost. More taps lift it through one opening between the palms, then another.';
export const CANOPY_LESSON_LABEL =
  'Your Islander glides up to three rings with numbers and waits. A tap on the ring with the answer flies the glider through it. Then the next sum comes, and a tap on its answer ring flies through again.';
/** The same, where the Islander rides Tavi. */
export const RIDE_LESSON_LABEL =
  'Your Islander rides Tavi and waits. A tap lifts Tavi. He glides down and brushes the soft leaves, and no heart is lost. More taps lift him through one opening between the palms, then another.';
export const RIDE_CANOPY_LESSON_LABEL =
  'Your Islander rides Tavi up to three rings with numbers and waits. A tap on the ring with the answer flies Tavi through it. Then the next sum comes, and a tap on its answer ring flies through again.';

/** Number Canopy: read from the level, or with no level from whether the child is learning. */
const isCanopy = (learning: boolean, level: Level | undefined) => (level ? level !== 'endless' && level.world === 'learn' : learning);

/** True when the lesson shows the Islander riding Tavi: the level's mode rides (RIDE_LOOK), or with no level, every mode does. */
export const teachesRide = (level: Level | undefined) => (level ? ridesTavi(level) : pictureRides());

/**
 * The intro key for the teaching sheet, "Hear how to play" and a round's start (ArcadePlay.speech): always the ride's
 * (tests/flight-ride-switch.test.ts), Number Canopy's for its levels.
 */
export const flightSpeech = (learning: boolean, level?: Level) => (isCanopy(learning, level) ? RIDE_MATH : RIDE_INTRO);

/** The words under the lesson (ArcadePlay.teachingDetail), in the same order. */
export const flightTeaching = (learning: boolean, level?: Level) =>
  teachesRide(level) ? (isCanopy(learning, level) ? RIDE_CANOPY_TEACHING : RIDE_TEACHING) : isCanopy(learning, level) ? CANOPY_TEACHING : FLIGHT_TEACHING;
