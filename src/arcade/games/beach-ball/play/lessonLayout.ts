/**
 * How big the "Show me" beach is, so the whole court shows above the sheet's pinned start button (TeachStart.tsx)
 * without scrolling. The picture keeps the shape every 3D lesson has (3:4, at most 420 pt tall) where the screen has
 * room for it. On a short screen, such as a phone held sideways, it keeps its full width and is only as tall as the
 * room left: the court is drawn upright whatever the picture's shape (framing.ts), so a wide, short picture shows
 * the same court as a narrow one would, with beach on both sides, as the board does on a phone held sideways.
 *
 * The sheet and the frame round the picture are shared by every game (components/ui.tsx `Sheet` and
 * arcade/PlayTeaching.tsx), so their sizes are added up here from what they draw, as Canoe Cargo's lesson does.
 */

/** The tallest the picture is (pt), as every 3D lesson's frame is. */
export const LESSON_MAX_H = 420;
/** The shortest the picture gets (pt). A screen with less room than this scrolls to the rest of it. */
export const LESSON_MIN_H = 120;
/**
 * In a picture wider than it is tall the board's framing keeps no bar at either end, so the lesson keeps this much
 * sand (pt) at each end itself. Each thumb's ring then shows whole beside its paddle instead of being cut at the edge.
 */
export const LESSON_END_PAD = 16;

/** The shared sheet and frame (pt): a screen this wide gets the centred sheet, and what stands round the picture. */
const SHEET = {
  wideFrom: 600, wideMax: 560, wideMargin: 24,
  /** The sheet's side padding and the teaching frame's own padding, on each side. */
  gutter: 22 + 16,
  /** The space over the sheet, and on a wide screen the same space under it. */
  outside: 12,
  /** The sheet's top padding, with a phone sheet's grabber (5 pt and 10 pt under it), over its title row. */
  head: { wide: 20, phone: 8 + 5 + 10 }, row: 44,
  /** The scroll's top padding and the teaching frame's top padding, down to the picture. */
  above: 16 + 16,
  /** The pinned footer's top padding and line, and its bottom padding (at least this on a phone). */
  footer: { top: 12 + 1, wide: 18, phone: 14 },
  /** The start button's height: its text stops growing at 2x (TeachStart.tsx). */
  button: { text: 20, padding: 28, min: 48, maxScale: 2 },
} as const;

export type LessonScreen = {
  readonly width: number;
  readonly height: number;
  readonly insets: { readonly top: number; readonly bottom: number };
  /** The system's text size (1 is the usual size). */
  readonly fontScale: number;
};
export type LessonBox = { readonly width: number; readonly height: number };

/** The picture's size on this screen, in pt. */
export function lessonBox(s: LessonScreen): LessonBox {
  const wide = s.width >= SHEET.wideFrom;
  const sheetW = wide ? Math.min(SHEET.wideMax, s.width - 2 * SHEET.wideMargin) : s.width;
  const width = Math.max(1, sheetW - 2 * SHEET.gutter);
  const scale = Math.min(SHEET.button.maxScale, Math.max(1, s.fontScale));
  const button = Math.max(SHEET.button.min, SHEET.button.text * scale + SHEET.button.padding);
  const top = s.insets.top + SHEET.outside + (wide ? SHEET.head.wide : SHEET.head.phone) + SHEET.row + SHEET.above;
  const bottom = wide ? s.insets.bottom + SHEET.outside + SHEET.footer.wide : Math.max(s.insets.bottom, SHEET.footer.phone);
  const room = s.height - top - (SHEET.footer.top + button + bottom);
  const tall = Math.min(LESSON_MAX_H, (width * 4) / 3);
  return { width, height: Math.floor(Math.max(LESSON_MIN_H, Math.min(tall, room))) };
}

/**
 * The insets the lesson frames its court with: none in a picture at least as tall as it is wide, where the board's
 * own framing keeps room at the ends, and the end pads in a wider one, where it keeps none.
 */
export function lessonInsets(width: number, height: number) {
  const pad = width > height ? LESSON_END_PAD : 0;
  return { top: pad, bottom: pad, left: 0, right: 0 } as const;
}
