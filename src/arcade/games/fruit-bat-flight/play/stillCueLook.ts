/**
 * The HUD's still cues under Reduce Motion (play/StillCue.tsx): their sizes and colours, kept apart from
 * React so the tests that fly whole flights can read them (p2.07, issue #191).
 */
import { STILL_ARROW_PT, STILL_CHEVRON_PT } from '../three/view';

/** How far the arrow's outline reaches past its body, in the arrow's own units (its body, tail to tip, is 1). */
export const STILL_CUE_EDGE = 0.07;
/** Each cue's square slot, room for the blowing arrow with its outline: a fixed size, so the pill never shifts the HUD as the cues come and go. */
export const STILL_CUE_SLOT = Math.ceil(Math.max(STILL_ARROW_PT.blowing * (1 + 2 * STILL_CUE_EDGE), ...STILL_CHEVRON_PT));
/** The cue's pill, the HUD's own dark pill (Board.tsx), sized for both slots side by side. */
export const STILL_CUE_PILL = { width: 10 + STILL_CUE_SLOT + 8 + STILL_CUE_SLOT + 10, height: STILL_CUE_SLOT + 8, background: 'rgba(30,24,52,.72)' } as const;
/** The chevron in the HUD: a soft pale breeze, quieter on the dark pill than the gust's arrow. */
export const STILL_CUE_TAILWIND = { colour: '#CFE3EE', opacity: 0.8 } as const;
