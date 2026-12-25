/**
 * What Fruit Splash says to a screen reader (spec-fruit-splash: "VoiceOver, slicing worlds"; splash p1.17). VoiceOver
 * takes swipes for itself, so the slicing worlds aren't playable by ear and don't promise to be. The board announces,
 * through the app's announce helper (components/screenReader.ts) and only while a screen reader is on:
 *
 * - the start;
 * - the score, whenever it reaches a multiple of 5 higher than any already announced this round, once however many it
 *   jumps past. It is read from the engine's score at the end of each frame, after every cut, puffer fish and
 *   close-time bonus of that frame, so the words never say a score the child no longer has;
 * - each big splash, from its one `bigSplash` event (design note §1, rule 7), with how many fruit it took;
 * - a puffer fish sliced;
 * - the result.
 *
 * No line quotes the score twice for one moment: a frame that ends the round says the score only in the result.
 */
import type { SplashState } from '../splash/engine';
import { splashResult } from '../splash/engine';
import { SPLASH_CLEARED, scoreWords } from './words';

export const START_WORDS = 'Fruit Splash. Swipe across the fruit to slice them.';
export const PUFFER_WORDS = 'Puffer fish sliced.';
/** The score is announced at each multiple of this. */
export const SCORE_STEP = 5;
export const scoreLine = (score: number) => `Score ${score}.`;
export const bigSplashWords = (fruit: number) => `Big splash! ${fruit} fruit.`;

/** The result, said the moment the round ends: a level's points and stars, or Free Play's points. */
export function resultWords(s: SplashState): string {
  const result = splashResult(s);
  if (!result) return '';
  if (result.outcome === 'stopped') return `Finished! ${scoreWords(result.score)}.`;
  return `${SPLASH_CLEARED} ${scoreWords(result.score)}. ${result.stars} ${result.stars === 1 ? 'star' : 'stars'}.`;
}

/** What the words remember through a round: whether the start was said, and the highest multiple of 5 announced. */
export type VoiceMemory = { started: boolean; announced: number };
export const freshVoice = (): VoiceMemory => ({ started: false, announced: 0 });

/**
 * Everything one frame says, in order: the start if it hasn't been said, each big splash, each puffer fish, the score
 * when it passed a new multiple of 5, and the result if the round ended. `before` is the state the frame started from.
 * The score's memory moves on whether or not a screen reader listens, so one turned on mid-round never hears an old
 * score; the start waits for a listener, so it is the first thing one hears.
 */
export function splashWords(memory: VoiceMemory, before: SplashState, after: SplashState, listening: boolean): string {
  const lines: string[] = [];
  if (listening && !memory.started && after.phase === 'play') {
    memory.started = true;
    lines.push(START_WORDS);
  }
  const big = after.bigSplashes - before.bigSplashes;
  if (big > 0) for (const e of after.events.filter(e => e.kind === 'bigSplash').slice(-big)) if (e.kind === 'bigSplash') lines.push(bigSplashWords(e.fruit));
  for (let k = before.puffed; k < after.puffed; k++) lines.push(PUFFER_WORDS);
  const ended = before.phase === 'play' && after.phase !== 'play';
  const reached = Math.floor(after.score / SCORE_STEP) * SCORE_STEP;
  if (reached > memory.announced) {
    memory.announced = reached;
    if (!ended) lines.push(scoreLine(after.score));
  }
  if (ended) lines.push(resultWords(after));
  return listening ? lines.join(' ') : '';
}
