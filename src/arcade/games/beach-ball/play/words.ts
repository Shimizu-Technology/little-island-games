/**
 * The few words the core 3D board draws itself (spec-beach-ball: "Controls, HUD and access"). The drawn
 * HUD's pops, "Phew!" and banners have their words in hudWords.ts; these are only the touch hint, the hold
 * after a pause and the controls the board must offer.
 */
import type { Mode } from './controls';
import type { BeachHold } from './state';

/** The first-touch hint under the child's paddle. It fades for good after the first touch. */
export const DRAG_TIP = '← Drag ● →';
/** Back from a pause mid-rally, play waits for a tap before the 3, 2, 1 count. */
export const TAP_TO_CONTINUE = 'Tap to continue';
/** The HUD's own Pause button, drawn only when the shared header is hidden. */
export const PAUSE_LABEL = 'Pause';
/** Solo Free Play ends when the child taps this. */
export const FINISH = 'Finish';

/** This is what the court is doing, as far as a screen reader's label needs to know. */
export type CourtNow = { hold?: BeachHold; over?: boolean; web?: boolean };
/**
 * Gives what a screen reader hears for the touch area, which names only the moves that work right now. On a phone or iPad the reader
 * takes every drag for itself, so it names the swipes of an adjustable control (touch.ts `SURFACE_ACTIONS`). They
 * slide Seat 0's paddle alone, and with two players the words say so. A browser (`web`) has no such swipes, and
 * there the pointer drags.
 */
export function surfaceLabel(mode: Mode, { hold = 'none', over = false, web = false }: CourtNow = {}): string {
  return `Beach court. ${courtWords(mode, hold, over, web)}`;
}
function courtWords(mode: Mode, hold: BeachHold, over: boolean, web: boolean): string {
  if (over) return 'The match is over.';
  if (hold === 'paused') return 'Paused.';
  if (hold === 'tap') return web ? `${TAP_TO_CONTINUE}.` : 'Double tap to continue.';
  if (hold === 'count') return 'Get ready.';
  if (web) return mode === 'solo' ? 'Drag anywhere to slide your paddle.' : 'Each player drags in their own half to slide their paddle.';
  return mode === 'solo'
    ? 'Swipe up to slide your paddle right, or down to slide it left.'
    : 'Swipe up to slide the bottom paddle right, or down to slide it left. Swipes do not move the top paddle.';
}
