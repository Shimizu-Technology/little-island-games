/**
 * The few words the core 3D board draws itself (spec-beach-ball: "Controls, HUD and access"). The drawn
 * HUD's scores, pops, ribbon and banners belong to the HUD layer, which a later ticket adds in its own
 * module; these are only the touch hint, the hold after a pause and the controls the board must offer.
 */
import type { Mode } from './controls';

/** The first-touch hint under the child's paddle. It fades for good after the first touch. */
export const DRAG_TIP = '← Drag ● →';
/** Back from a pause mid-rally, play waits for a tap before the 3, 2, 1 count. */
export const TAP_TO_CONTINUE = 'Tap to continue';
/** The board's own Pause button, drawn only when the shared header is hidden. */
export const PAUSE_LABEL = 'Pause';
/** Solo Free Play ends when the child taps this. */
export const FINISH = 'Finish';

/** What a screen reader hears for the touch area: what it is and how to move the paddle. */
export function surfaceLabel(mode: Mode): string {
  return mode === 'solo'
    ? 'Beach court. Drag anywhere to slide your paddle, or swipe up or down to slide it.'
    : 'Beach court. Each player drags in their own half to slide their paddle.';
}
