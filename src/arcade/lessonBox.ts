/**
 * How big a 3D "Show me" picture is, so all of it shows above the sheet's pinned start button (TeachStart.tsx)
 * without scrolling. A picture keeps its own shape where the screen has room for it. On a short screen, such as a
 * phone held sideways, it keeps its full width and is only as tall as the room left, and the game's own framing
 * draws the scene to fit.
 *
 * The sheet and the frame round the picture are shared by every game (components/ui.tsx `Sheet` and
 * arcade/PlayTeaching.tsx), so their sizes are added up here from what they draw.
 */

/** The tallest an upright (3:4) picture is (pt). */
export const LESSON_MAX_H = 420;
/** The shortest a picture gets (pt). A screen with less room than this scrolls to the rest of it. */
export const LESSON_MIN_H = 120;

export type LessonShape = {
  /** Width over height where the screen has room. */
  readonly aspect: number;
  /** The tallest the picture is (pt). */
  readonly maxHeight: number;
};
/** The upright picture of the games whose field is taller than it is wide. */
export const TALL_LESSON: LessonShape = { aspect: 3 / 4, maxHeight: LESSON_MAX_H };
/** The wide picture of the games that travel across the screen. */
export const WIDE_LESSON: LessonShape = { aspect: 4 / 3, maxHeight: 360 };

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
  /**
   * The start button: its text stops growing at 2x (TeachStart.tsx). `label` is its words on one line at the usual size,
   * a little over the 143 pt they measure, and `sides` is everything either side of them, in the footer and the button.
   */
  button: { text: 20, padding: 28, min: 48, maxScale: 2, label: 150, sides: 2 * (22 + 20 + 1) },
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
export function lessonBox(s: LessonScreen, shape: LessonShape = TALL_LESSON): LessonBox {
  const wide = s.width >= SHEET.wideFrom;
  const sheetW = wide ? Math.min(SHEET.wideMax, s.width - 2 * SHEET.wideMargin) : s.width;
  const width = Math.max(1, sheetW - 2 * SHEET.gutter);
  const scale = Math.min(SHEET.button.maxScale, Math.max(1, s.fontScale));
  // On a narrow phone at the largest text the button's words take two lines.
  const lines = Math.ceil((SHEET.button.label * scale) / Math.max(1, sheetW - SHEET.button.sides));
  const button = Math.max(SHEET.button.min, SHEET.button.text * scale * lines + SHEET.button.padding);
  const top = s.insets.top + SHEET.outside + (wide ? SHEET.head.wide : SHEET.head.phone) + SHEET.row + SHEET.above;
  const bottom = wide ? s.insets.bottom + SHEET.outside + SHEET.footer.wide : Math.max(s.insets.bottom, SHEET.footer.phone);
  const room = s.height - top - (SHEET.footer.top + button + bottom);
  const own = Math.min(shape.maxHeight, width / shape.aspect);
  return { width, height: Math.floor(Math.max(LESSON_MIN_H, Math.min(own, room))) };
}

/** The shortest a tall picture is on a phone held upright (320 pt wide), where the drawn thumb stands clear of the Islander. */
const THUMB_FULL_H = 325;
/**
 * How much of its full size a lesson's thumb is drawn at. In a shorter picture the whole scene is smaller, so the
 * thumb shrinks with it and never covers the Islander or paddle it is moving.
 */
export const lessonThumbScale = (pictureHeight: number) => Math.min(1, pictureHeight / THUMB_FULL_H);
