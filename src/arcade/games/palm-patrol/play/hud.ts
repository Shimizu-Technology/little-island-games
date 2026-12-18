/**
 * What the slim top bar and the words over the grove show (spec: "HUD", "Pausing and Helper mid-round"),
 * read from the rules' view. React redraws only when one of these changes.
 */
import type { PatrolView } from '../patrol/view';
import { waveLine } from './words';

export type PatrolHud = {
  /** "Wave 2/3", or "Wave 7" in Endless. */
  wave: string;
  hearts: number;
  maxHearts: number;
  score: number;
  /** "Tap to continue", "The beetles rest a moment" or the Crown banner. */
  notice: string | null;
  countdown: 3 | 2 | 1 | null;
  /** Play is over: a beat has begun, or the round has ended. */
  over: boolean;
};

export function hudOf(v: PatrolView, over: boolean): PatrolHud {
  return {
    wave: waveLine(v.wave, v.waves),
    hearts: v.hearts,
    maxHearts: v.maxHearts,
    score: v.score,
    notice: over ? null : v.notice,
    countdown: over ? null : v.countdown,
    over,
  };
}

export function hudChanged(a: PatrolHud, b: PatrolHud) {
  return a.wave !== b.wave || a.hearts !== b.hearts || a.maxHearts !== b.maxHearts || a.score !== b.score || a.notice !== b.notice || a.countdown !== b.countdown || a.over !== b.over;
}
