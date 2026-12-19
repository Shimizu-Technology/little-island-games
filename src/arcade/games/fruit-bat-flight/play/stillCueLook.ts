/**
 * Reduce Motion's still cues in Fruit Bat's HUD (play/StillCue.tsx): their sizes, places and colours, kept
 * apart from React so tests can read them (p2.07, issue #191). The forest draws no still cue: under Reduce
 * Motion the gust arrow and the tailwind chevron are always this one HUD pill, at every size and either way round.
 */

/** The gust arrow's body, tail to tip, in points: while a gust is coming, and a little bigger while it blows. */
export const STILL_ARROW_PT = { coming: 24, blowing: 25 } as const;
/** The tailwind chevron's long side in points, at its three steps (slowest to fastest). */
export const STILL_CHEVRON_PT = [20, 22, 24] as const;
/** How far the arrow's rim reaches past its body, in the arrow's own units (its body, tail to tip, is 1). */
export const STILL_CUE_EDGE = 0.07;
/** The arrow's drawn box over its body's length: its width (head 0.7 wide) and height, rim included. */
export const STILL_ARROW_BOX = { width: 0.7 + 2 * STILL_CUE_EDGE, height: 1 + 2 * STILL_CUE_EDGE } as const;
/** The chevron's drawn width over its long side (two round-capped arms). */
export const STILL_CHEVRON_WIDTH = 0.76;
/** Each cue's slot, room for it at its largest: a fixed size, so nothing moves as the cues come and go. */
export const STILL_CUE_SLOTS = {
  arrow: { width: Math.ceil(STILL_ARROW_PT.blowing * STILL_ARROW_BOX.width), height: Math.ceil(STILL_ARROW_PT.blowing * STILL_ARROW_BOX.height) },
  chevron: { width: Math.ceil(STILL_CHEVRON_PT[2] * STILL_CHEVRON_WIDTH), height: STILL_CHEVRON_PT[2] },
} as const;
const PAD_X = 6, PAD_Y = 4, GAP = 4, BORDER = 1;
/**
 * The cue's own light pill: the arrow's slot and the chevron's side by side, a fixed size. The board always lays
 * it out under Reduce Motion, empty while neither cue shows, so it never moves or wraps the HUD.
 */
export const STILL_CUE_PILL = {
  width: BORDER + PAD_X + STILL_CUE_SLOTS.arrow.width + GAP + STILL_CUE_SLOTS.chevron.width + PAD_X + BORDER,
  height: BORDER + PAD_Y + Math.max(STILL_CUE_SLOTS.arrow.height, STILL_CUE_SLOTS.chevron.height) + PAD_Y + BORDER,
  padX: PAD_X,
  gap: GAP,
  borderWidth: BORDER,
  background: 'rgba(255,248,232,.94)',
  border: 'rgba(30,24,52,.55)',
} as const;
/** The chevron in the HUD: a calm teal, never a gust's ink, at least 3:1 against the pill. */
export const STILL_CUE_TAILWIND = '#2F6E78';
