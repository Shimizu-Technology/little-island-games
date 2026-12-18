/**
 * Where the 3D Number Grove's prompt and number badges sit over the grove (logical units, and points where said).
 * The board (GroveBoard.tsx) and the "Show me" lesson (ShowMe.tsx) both draw from these, so the lesson's badges and
 * prompt sit exactly where a round's do. The notice and Help, which the lesson does not draw, are placed by groveFit.ts.
 */
/** The math prompt sits near the top of the grove. */
export const PROMPT_Y = 20;
/** The number badge each beetle wears: a disc this wide (u), centred this far above the beetle's middle. */
export const BADGE_U = 40;
export const BADGE_LIFT = 6;
/** Badges are never smaller than this on screen (pt), however small the grove is drawn. */
export const BADGE_MIN_PT = 34;
