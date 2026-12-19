/**
 * Beach Ball's card words for the levels that play the 3D beach (spec-beach-ball: "Everything around the game").
 * These are the interim words for World 1 and Free Play; BB1.23 replaces them with the final ones. Worlds 2 to 6
 * and Counting Coast keep today's words, switched on or not, until BB1.20 and BB1.21 write theirs. Each function
 * gives nothing where today's words stay, so the arcade entry (src/arcade/plays.tsx) falls back to them.
 */
import type { ArcadeLevel, WorldId } from '../../../types';
import { BEACH_3D, playsBeach3D } from './choose';

type Level = ArcadeLevel | 'endless';
type Switch = ReadonlySet<WorldId | 'endless'>;

/** The goal line on the level card and over the lesson: the Islander slides a paddle to get the ball past Bibi. */
export const BEACH_GOAL = 'Slide your Islander’s paddle. Send the ball past Bibi!';
export const BEACH_GOAL_TOGETHER = 'Slide your Islander’s paddle. Rally from opposite ends!';

/** The words under "Show me" for one player: where the Islander stands, and what sliding or holding still does to a shot. */
export const BEACH_TEACHING =
  'You are ● at the bottom. Your Islander stands on the sand and holds your paddle. Drag to slide it in front of the ball. ' +
  'Keep sliding as you hit to bend the ball and speed it up, or hold still to send it back softly.';
/** The same for two players, with each end's own half and where Pause sits when the phone is held upright. */
export const BEACH_TEACHING_TOGETHER =
  'Player 1 is ● at the bottom. Player 2 is ◆ at the top. Your Islanders stand on the sand, one at each end. Drag in your own half. ' +
  'Keep sliding as you hit to bend the ball and speed it up. Held upright, Pause is on the right edge, halfway between you. First to the star goal wins!';

/** What Helper does, on the level card and the Pause sheet. */
export const BEACH_HELPER = 'A bigger paddle, a slower ball and an easier Bibi. Same stars.';
/** The same in Free Play, which gives no level stars, as the other games' Free Play Helper lines say. */
export const BEACH_FREE_PLAY_HELPER = 'A bigger paddle, a slower ball and an easier Bibi. No level stars in free play.';

/** True where the interim words apply: World 1 and Free Play, while the switch plays them in 3D. */
const interim = (level: Level | undefined, on: Switch): boolean =>
  !!level && (level === 'endless' || level.world === 'w1') && playsBeach3D(level, on);

export const beachGoal = (level: Level, together: boolean, on: Switch = BEACH_3D): string | undefined =>
  interim(level, on) ? (together ? BEACH_GOAL_TOGETHER : BEACH_GOAL) : undefined;

export const beachTeaching = (level: Level | undefined, together: boolean, on: Switch = BEACH_3D): string | undefined =>
  interim(level, on) ? (together ? BEACH_TEACHING_TOGETHER : BEACH_TEACHING) : undefined;

/**
 * Helper's line (ArcadePlay.helperDetail). With the switch empty it is today's line itself; with any world on it
 * asks the level, and a level with no interim words keeps today's line.
 */
export const beachHelper = (today: string, on: Switch = BEACH_3D) =>
  on.size ? (_learning: boolean, level?: Level) => (interim(level, on) ? (level === 'endless' ? BEACH_FREE_PLAY_HELPER : BEACH_HELPER) : today) : today;

/** Free Play shows Beach Ball's own Helper line only while it plays in 3D; otherwise the screen keeps its own. */
export const beachFreePlayHelper = (on: Switch = BEACH_3D): true | undefined => (on.has('endless') ? true : undefined);
