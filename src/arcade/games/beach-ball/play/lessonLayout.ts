import { CLEAR_PT, COURT_W, rectsOverlap, SIDE_PAD_PT, type BeachFraming, type BeachHud, type HudPlacement, type Rect } from './framing';
import type { DrawnPop } from './hudView';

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

/** Counting Coast's lesson draws each "+2" or "+5" at least this big (pt), so it can be read in the small picture. */
export const LESSON_POP = { width: 56, height: 28 } as const;
/** In a wide picture the solo scores and the subtitle are rows this tall (pt) beside the court. */
const ROW_H = 36;
/** In a wide two-player picture the turned subtitle is this long (pt). */
const COUNT_LEN = 88;

const placed = (x: number, y: number, width: number, height: number, rotation: HudPlacement['rotation'] = 0): HudPlacement => ({ x, y, width, height, rotation });

/**
 * Where Counting Coast's lesson draws its scores and its "Count +2" or "Count +5". The board's HUD keeps room for Back, Pause and
 * Finish, which a lesson never draws, and in the small picture that room is needed. So the solo scores take the whole
 * top bar, or start at the top of the left margin in a wide picture. With two players the turned scores stay in the
 * right rail as in a match, and in a wide picture, where the rail is too short for it, the turned subtitle stands in
 * a second column beside them.
 */
export function lessonFraming(f: BeachFraming): BeachFraming {
  const { hud, width: w, height: h } = f;
  if (f.layout === 'top-bar') {
    const { y, height } = hud.scores.seat0, half = (w - 2 * SIDE_PAD_PT) / 2, under = { ...hud.count, x: SIDE_PAD_PT, width: 2 * half };
    return withHud(f, { scores: { seat0: placed(SIDE_PAD_PT, y, half, height), seat1: placed(SIDE_PAD_PT + half, y, half, height) }, count: under, matchPoint: [under] });
  }
  if (f.layout === 'end-pad') return f;
  if (f.mode === 'solo') {
    const { x, width } = hud.scores.seat0, top = (h - 3 * ROW_H - 2 * CLEAR_PT) / 2, row = (k: number) => placed(x, top + k * (ROW_H + CLEAR_PT), width, ROW_H);
    return withHud(f, { scores: { seat0: row(0), seat1: row(1) }, count: row(2) });
  }
  const rail = hud.scores.seat0;
  return withHud(f, { count: placed(rail.x + rail.width + CLEAR_PT, (h - COUNT_LEN) / 2, rail.width, COUNT_LEN, 90) });
}
const withHud = (f: BeachFraming, hud: Partial<BeachHud>): BeachFraming => ({ ...f, hud: { ...f.hud, back: null, finish: null, ...hud } });

/**
 * A "+2" or "+5" as the lesson draws it: upright, since one child is watching, and big enough to read. It keeps the middle the
 * board gave it, moved only as far as the picture's edges, the top bar and the two-player score rail ask. A wide picture's court is too small
 * for it, so there it stands beside the court at the same end, on the splash's side unless the scores are there.
 */
export function lessonPop(f: BeachFraming, pop: DrawnPop): DrawnPop {
  const at = pop.place,
    width = Math.max(LESSON_POP.width, at.width),
    height = Math.max(LESSON_POP.height, at.height),
    top = f.layout === 'top-bar' ? f.topReserved : CLEAR_PT,
    midX = at.x + at.width / 2,
    y = clamp(at.y + at.height / 2 - height / 2, top, f.height - CLEAR_PT - height);
  const put = (x: number, end = f.width): HudPlacement => placed(clamp(x, CLEAR_PT, end - CLEAR_PT - width), y, width, height);
  // An upright two-player picture has its score rail down the right edge, so the pop ends short of that.
  if (f.layout !== 'side-hud') return { ...pop, place: put(midX - width / 2, f.hud.rail?.x) };
  const left = put(f.court.x - f.overhang - CLEAR_PT - width),
    right = put(f.court.x + f.court.width + f.overhang + CLEAR_PT),
    onLeft = midX < f.court.x + (COURT_W / 2) * f.scale,
    words: readonly Rect[] = [f.hud.scores.seat0, f.hud.scores.seat1, f.hud.count],
    free = (r: Rect) => words.every(word => !rectsOverlap(word, r)),
    [near, far] = onLeft ? [left, right] : [right, left];
  return { ...pop, place: free(near) ? near : far };
}
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
