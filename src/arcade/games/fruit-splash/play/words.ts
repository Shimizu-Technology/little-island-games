/**
 * Fruit Splash's words for the tracer (splash p1.08). The recorded intros, the lesson and the full set of card and
 * Helper words arrive with their own tickets (splash p1.17, p1.18); the speech key below has no recording yet, so the
 * arcade plays nothing for it and the words stay on screen.
 */
import type { ArcadeLevel } from '../../../types';

export const SPLASH_SPEECH = 'arcade-splash-intro';
export const SPLASH_CLEARED = 'What a splash!';
export const SPLASH_TEACHING = 'Swipe across a fruit to slice it. Slow swipes slice too. A fruit you miss just splashes back into the sea.';
export const SPLASH_HELPER = 'Helper makes the fruit bigger, and they float higher and slower. Same stars.';
export const SURFACE_LABEL = 'Lagoon. Swipe across the fruit to slice them.';
export const TAP_TO_CONTINUE = 'Tap to continue';
export const FINISH = 'Finish';
/** What a sliced puffer fish shows where it was cut. */
export const PUFFER_COST_WORDS = '−3';
/** The board's own Pause, sideways, where the shared header is hidden: its screen reader label. */
export const PAUSE_LABEL = 'Pause';
export const splashGoal = (level: ArcadeLevel | 'endless') => level === 'endless' ? 'Slice as many fruit as you like. Tap Finish to stop.' : 'Swipe to slice the fruit Flip tosses up.';
export const scoreWords = (score: number) => `${score} point${score === 1 ? '' : 's'}`;
