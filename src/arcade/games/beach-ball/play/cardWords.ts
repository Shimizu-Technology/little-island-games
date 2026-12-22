/**
 * These are Beach Ball's card words for the levels that play the 3D beach (spec-beach-ball: "Everything around the
 * game"). World 1 and Free Play have the plain game's words. Worlds 2 to 6 have their own, each with the one new thing
 * its beach brings, and Counting Coast has its own, with how it counts. Each function gives nothing where today's
 * words stay, so the arcade entry (src/arcade/plays.tsx) falls back to them.
 */
import type { ArcadeLevel, WorldId } from '../../../types';
import { BEACH_3D, playsBeach3D } from './choose';
import { courtFor } from './court';

type Level = ArcadeLevel | 'endless';
type Switch = ReadonlySet<WorldId | 'endless'>;

/** This is the goal line on the level card and over the lesson: the Islander's paddle slides, and a flick sends the ball off at an angle. */
export const BEACH_GOAL = 'Slide your Islander’s paddle. Flick to angle the ball past Bibi!';
export const BEACH_GOAL_TOGETHER = 'Slide your Islander’s paddle. Flick to angle the ball to the other end!';

/** This says what a flick does to a shot, the same for one player and for two. */
const FLICK = 'Flick sideways as you hit, and the ball flies off faster and at an angle.';
/** These are the words under "Show me" for one player: where the Islander stands, and what a flick or holding still does to a shot. */
export const BEACH_TEACHING =
  `You are ● at the bottom. Your Islander stands on the sand and holds your paddle. Drag to slide it in front of the ball. ${FLICK} Hold still to send it back softly.`;
/** These say the same for two players, with each end's own half and where Pause sits when the phone is held upright. */
const TOGETHER =
  `Player 1 is ● at the bottom. Player 2 is ◆ at the top. Your Islanders stand on the sand, one at each end. Drag in your own half. ${FLICK} Held upright, Pause is on the right edge, halfway between you.`;
export const BEACH_TEACHING_TOGETHER = `${TOGETHER} First to the star goal wins!`;
/** Two-player Free Play has no star goal, so its words say the points it is played to. */
export const BEACH_FREE_PLAY_TEACHING_TOGETHER = `${TOGETHER} First to ${courtFor('endless', 'together').target} points wins!`;

/** This says what is new in each world after the first. World 1 is the plain game, so it has nothing here. */
type Twist = {
  /** This is the first half of the goal line. */
  readonly goal: string;
  /** This sentence opens the words under "Show me". */
  readonly teaching: string;
  /** This is the level map's note under the world's name. */
  readonly note: string;
  /** Two balls are in play, so the last half of the goal and the Helper line speak of both. */
  readonly two: boolean;
};
const TWISTS: Partial<Record<WorldId, Twist>> = {
  w2: {
    goal: 'The breeze bends the ball.',
    teaching: 'A sea breeze pushes the ball sideways, and the ball bounces off the float ring where the turtle naps.',
    note: 'A sea breeze blows, and a float ring circles the napping turtle.',
    two: false,
  },
  w3: {
    goal: 'Watch two balls at once.',
    teaching: 'Two balls are in play at once. Watch the one that will reach you first.',
    note: 'Two balls at once. Keep your eye on both!',
    two: true,
  },
  w4: {
    goal: 'Hit with the edge to curve your shots.',
    teaching: 'Hit with your paddle’s edge, or slide fast as you hit, and the ball spins so its path curves.',
    note: 'Edge hits and fast slides make the balls curve.',
    two: true,
  },
  w5: {
    goal: 'The wind keeps turning around.',
    teaching: 'The wind blows both balls the same way, then turns around.',
    note: 'Gusts push both balls one way, then the other.',
    two: true,
  },
  w6: {
    goal: 'The float ring moves with the tide.',
    teaching: 'The float ring glides from side to side with the tide. Send your shots through the wider gap.',
    note: 'The float ring glides with the tide. Both balls bounce off it!',
    two: true,
  },
};
/** This gives the last half of a later world's goal line, as World 1's says it for one player and for two. */
const goalEnd = (two: boolean, together: boolean) => (together ? 'Rally from opposite ends!' : two ? 'Send both balls past Bibi!' : 'Send it past Bibi!');

/** This says what Helper does, on World 1's level card and Pause sheet. */
export const BEACH_HELPER = 'Your Islander holds a bigger paddle, the ball is slower and Bibi is easier to beat. Same stars.';
/** This says the same on World 2's beach. */
export const BEACH_HELPER_LATER = 'A bigger paddle, a slower ball and an easier Bibi. Same stars.';
/** This says the same on the beaches with two balls. */
export const BEACH_HELPER_TWO_BALLS = 'A bigger paddle, slower balls and an easier Bibi. Same stars.';
/** This says the same in Free Play, which gives no level stars, as the other games' Free Play Helper lines say. */
export const BEACH_FREE_PLAY_HELPER = 'Your Islander holds a bigger paddle, the ball is slower and Bibi is easier to beat. No level stars in free play.';

/** This is Helper's line in Counting Coast, where it gives the same help and never changes the counting or the star goals. */
export const BEACH_COUNT_HELPER = 'A bigger paddle, a slower ball and an easier Bibi. Same counting and same stars.';

/** This gives how a Counting Coast level the switch plays in 3D counts and where its count ends, or null for every other level. */
function counting(level: Level | undefined, on: Switch): { by: string; step: number; end: number } | null {
  if (!level || level === 'endless' || level.world !== 'learn' || !playsBeach3D(level, on)) return null;
  const { countBy, target } = courtFor(level.id, 'solo');
  return { by: countBy === 2 ? 'twos' : 'fives', step: countBy, end: countBy * target! };
}

/** This is true for every other level the switch plays in 3D: Worlds 1 to 6 and Free Play. */
const worded = (level: Level | undefined, on: Switch): level is Level =>
  !!level && (level === 'endless' || level.world !== 'learn') && playsBeach3D(level, on);
const twistOf = (level: Level): Twist | undefined => (level === 'endless' ? undefined : TWISTS[level.world]);

export function beachGoal(level: Level, together: boolean, on: Switch = BEACH_3D): string | undefined {
  const count = counting(level, on);
  if (count) return `${together ? 'Rally from opposite ends.' : 'Send the ball past Bibi.'} Count each splash by ${count.by}, up to ${count.end}!`;
  if (!worded(level, on)) return undefined;
  const twist = twistOf(level);
  if (!twist) return together ? BEACH_GOAL_TOGETHER : BEACH_GOAL;
  return `${twist.goal} ${goalEnd(twist.two, together)}`;
}

export function beachTeaching(level: Level | undefined, together: boolean, on: Switch = BEACH_3D): string | undefined {
  const count = counting(level, on), plain = together ? BEACH_TEACHING_TOGETHER : BEACH_TEACHING;
  if (count) return `Every splash is worth ${count.step} points. Count along by ${count.by}, with no clock to beat. ${plain}`;
  if (!worded(level, on)) return undefined;
  if (level === 'endless' && together) return BEACH_FREE_PLAY_TEACHING_TOGETHER;
  const twist = twistOf(level);
  return twist ? `${twist.teaching} ${plain}` : plain;
}

/**
 * This gives Helper's line (ArcadePlay.helperDetail). With the switch empty it is today's line itself; with any world on it
 * asks the level, and a level with no words of its own keeps today's line.
 */
export const beachHelper = (today: string, on: Switch = BEACH_3D) =>
  on.size ? (_learning: boolean, level?: Level) => {
    if (counting(level, on)) return BEACH_COUNT_HELPER;
    if (!worded(level, on)) return today;
    if (level === 'endless') return BEACH_FREE_PLAY_HELPER;
    const twist = twistOf(level);
    return !twist ? BEACH_HELPER : twist.two ? BEACH_HELPER_TWO_BALLS : BEACH_HELPER_LATER;
  } : today;

/** This gives the level map's note under a later world the switch plays in 3D, or nothing to keep today's. */
export const beachWorldNote = (world: WorldId, on: Switch = BEACH_3D): string | undefined => (on.has(world) ? TWISTS[world]?.note : undefined);

/** Free Play shows Beach Ball's own Helper line only while it plays in 3D; otherwise the screen keeps its own. */
export const beachFreePlayHelper = (on: Switch = BEACH_3D): true | undefined => (on.has('endless') ? true : undefined);

/**
 * This gives Beach Ball's spoken intro while the switch plays it in 3D, or nothing to keep today's. The 3D intros have their own
 * keys, so the 2D game keeps its words and its recorded clips. Counting Coast's is the 3D one only while Counting
 * Coast is on, and the other two only while an arcade world or Free Play is on. When the screen names the level, as it
 * does for every level card and Free Play, a level the switch leaves in 2D keeps today's intro, because the 3D lines
 * talk about the child's Islander, who is not on today's court. With no level it asks the switch alone.
 */
export function beachSpeech(learning: boolean, together: boolean, on: Switch = BEACH_3D, level?: Level): string | undefined {
  if (level !== undefined && !playsBeach3D(level, on)) return undefined;
  if (learning && !together) return on.has('learn') ? 'arcade-beach-count-3d' : undefined;
  if (![...on].some(world => world !== 'learn')) return undefined;
  return together ? 'arcade-beach-together-3d' : 'arcade-beach-intro-3d';
}
