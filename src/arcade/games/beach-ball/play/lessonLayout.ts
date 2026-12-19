/**
 * How the "Show me" beach frames its court. The picture's size is every 3D lesson's (arcade/lessonBox.ts): on a short
 * screen, such as a phone held sideways, it is wide and only as tall as the room above the sheet's pinned start button.
 * The court is drawn upright whatever the picture's shape (framing.ts), so a wide, short picture shows the same court as
 * a narrow one would, with beach on both sides, as the board does on a phone held sideways.
 */

/**
 * In a picture wider than it is tall the board's framing keeps no bar at either end, so the lesson keeps this much
 * sand (pt) at each end itself. Each thumb's ring then shows whole beside its paddle instead of being cut at the edge.
 */
export const LESSON_END_PAD = 16;

/**
 * The insets the lesson frames its court with: none in a picture at least as tall as it is wide, where the board's
 * own framing keeps room at the ends, and the end pads in a wider one, where it keeps none.
 */
export function lessonInsets(width: number, height: number) {
  const pad = width > height ? LESSON_END_PAD : 0;
  return { top: pad, bottom: pad, left: 0, right: 0 } as const;
}
