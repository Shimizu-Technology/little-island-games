/**
 * Fruit Splash's words (splash p1.08, made final in splash p1.18): the goal line, the finish title, the Helper text, the
 * "Show me" words for World 1 and Free Play, and the playing intro. The tagline and hero line are the game's descriptor's
 * (registry.ts), kept as written: "Flip tosses the fruit. You make the splash!" and "Flip the spinner dolphin".
 *
 * The playing intro is spoken by "Hear how to play" in both voices (scripts/arcade-speech.json `arcade-splash-intro`); the
 * build lead records it at turn-on (splash p1.19), and until then the arcade plays nothing for it and the words stay on
 * screen. None of these words enter the word games' list (tests/lexicon-switch-guard.test.ts).
 */
import type { ArcadeLevel } from '../../../types';

export const SPLASH_SPEECH = 'arcade-splash-intro';
/** The playing intro, word for word, for both voices. */
export const SPLASH_INTRO = 'Flip tosses fruit up from the waves. Swipe across a fruit to slice it into your basket. When two fly up together, slice both with one swipe for a big splash!';
/** The result card's title for a finished level. */
export const SPLASH_CLEARED = 'Basket full!';
/** The "Show me" words: World 1's lesson. */
export const SPLASH_TEACHING = 'Swipe across a fruit to slice it, and its halves drop in your basket. When two fruit fly up together, one swipe through both makes a big splash. A fruit you miss just splashes back into the sea.';
/** Free Play's lesson also leaves a puffer fish alone, so its words say so. */
export const SPLASH_FREE_TEACHING = `${SPLASH_TEACHING} Leave the puffer fish alone: slicing one takes away 3 points.`;
export const SPLASH_HELPER = 'Helper makes the fruit bigger and slower, and they float higher. No puffer fish. Same stars.';
export const SURFACE_LABEL = 'Lagoon. Swipe across the fruit to slice them.';
export const TAP_TO_CONTINUE = 'Tap to continue';
export const FINISH = 'Finish';
/** What a sliced puffer fish shows where it was cut. */
export const PUFFER_COST_WORDS = '−3';
/** The board's own Pause, sideways, where the shared header is hidden: its screen reader label. */
export const PAUSE_LABEL = 'Pause';
/** The goal line on the level card: a level's, and Free Play's. */
export const SPLASH_GOAL = 'Swipe to slice the fruit Flip tosses. When two fly up together, one swipe through both makes a big splash.';
export const SPLASH_FREE_GOAL = 'Slice as many fruit as you like, and leave the puffer fish alone. Tap Finish to stop.';
export const splashGoal = (level: ArcadeLevel | 'endless') => level === 'endless' ? SPLASH_FREE_GOAL : SPLASH_GOAL;
export const scoreWords = (score: number) => `${score} point${score === 1 ? '' : 's'}`;
