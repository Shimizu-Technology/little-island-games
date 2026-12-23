/**
 * The new flight's teaching words and intro keys (issue #196). Each follows its world's switch
 * (choose.ts): a switched-on world teaches with these, and every other keeps today's lesson, detail
 * text and recorded intro, word for word. Never flap, wings, the bat as the player, or one heart in
 * free play: the child's own Islander flies the glider.
 *
 * The new intros are spoken from new keys (scripts/arcade-speech.json); today's keys stay as they are
 * for every world still on the old flight. Until the lead records the new lines, they are listed in
 * src/arcade/unrecorded.ts, so "Hear how to play" stays quiet rather than saying old words.
 */
import type { ArcadeLevel } from '../../../types';
import { playsFlight3D } from './choose';
import { ridesTavi } from './rideLook';

type Level = ArcadeLevel | 'endless';

/** Today's keys and words, kept wherever the old flight plays. */
export const TODAY_INTRO = 'arcade-flight-intro';
export const TODAY_MATH = 'arcade-flight-math';
export const TODAY_TEACHING = 'Tap anywhere for a flap, then glide.';
export const TODAY_MATH_TEACHING = 'The flight slows down for numbers. A wrong gate just comes around again.';

/** The new intros, for switched-on worlds only. */
export const FLIGHT3D_INTRO = 'arcade-flight3d-intro';
export const FLIGHT3D_MATH = 'arcade-flight3d-math';

/** Under the flying lesson: take off, the soft leaves, then lift through the openings. */
export const FLIGHT_TEACHING = 'Tap anywhere to lift your glider. Let it glide down: the leaves are soft. Tap again to rise through each opening.';
/** Under Number Canopy's lesson: the glider waits, a tap on the answer ring flies it through. */
export const CANOPY_TEACHING = 'Your glider waits by three rings. Tap the ring with the answer to fly through it. Take as long as you like.';

/**
 * The ride's intros (amendment 2, #463), for modes in RIDE_LOOK only (play/rideLook.ts). New keys, so the glider
 * lines above stay as recorded wherever the ride is off; listed in src/arcade/unrecorded.ts until the lead records them.
 */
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

/** A switched-on level: the new lesson, words and intro. No level (the map, a closed card) keeps today's. */
const isNew = (level: Level | undefined): level is Level => level !== undefined && playsFlight3D(level);
/** Number Canopy, read from the level itself: only 'learn' in the switch turns its lesson and intro on. */
const isCanopy = (level: Level) => level !== 'endless' && level.world === 'learn';

/** A switched-on level that also shows the ride (RIDE_LOOK). */
const rides = (level: Level | undefined): level is Level => isNew(level) && ridesTavi(level);

/**
 * The intro key for the teaching sheet, "Hear how to play" and a round's start (ArcadePlay.speech): the ride's where
 * the mode rides, else the new flight's where it plays, else today's.
 */
export const flightSpeech = (learning: boolean, level?: Level) =>
  rides(level) ? (isCanopy(level) ? RIDE_MATH : RIDE_INTRO)
    : isNew(level) ? (isCanopy(level) ? FLIGHT3D_MATH : FLIGHT3D_INTRO) : learning ? TODAY_MATH : TODAY_INTRO;

/** The words under the lesson (ArcadePlay.teachingDetail), in the same order. */
export const flightTeaching = (learning: boolean, level?: Level) =>
  rides(level) ? (isCanopy(level) ? RIDE_CANOPY_TEACHING : RIDE_TEACHING)
    : isNew(level) ? (isCanopy(level) ? CANOPY_TEACHING : FLIGHT_TEACHING) : learning ? TODAY_MATH_TEACHING : TODAY_TEACHING;

/** True when the level's lesson shows the Islander riding Tavi. */
export const teachesRide = (level: Level | undefined) => rides(level);

/** True when the level shows the new lesson (ArcadePlay.Teach). */
export const teachesFlight3D = (level: Level | undefined) => isNew(level);
