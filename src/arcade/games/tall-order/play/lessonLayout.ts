/**
 * Where Tall Order's "Show me" lesson draws, from the round's own view seam (`orderFraming`, design note order p1.01,
 * ticket map row p1.14): the lesson's picture is a small screen with no safe areas, so the playfield, the envelope, the
 * tray's line and Rio's card stand in it exactly as a round places them on a screen that size. The lesson draws no Back,
 * Pause or Finish; the sheet has its own buttons. Pure: no React, no three.
 */
import { lessonThumbScale } from '../../../lessonBox';
import type { OrderLessonScript } from './lesson';
import { orderFraming, type Box, type OrderFraming } from './framing';

/** The finger's drawn size (pt) in a full-size picture; a shorter picture draws it smaller (`lessonThumbScale`). */
export const THUMB_SIZE = 34;

/** The lesson's view in a picture `width` by `height` at text size `fontScale`. */
export const orderLessonFraming = (width: number, height: number, fontScale: number, script: Pick<OrderLessonScript, 'level'>): OrderFraming =>
  orderFraming(width, height, {}, fontScale, script.level === 'endless', undefined, script.level.startsWith('learn') ? 2 : undefined);

/**
 * Where the finger is drawn for a finger at `x` (H from the envelope's middle): on the sand just under the tray's
 * line, so it reads as a thumb sliding the tray and never covers the falling fruit, the tower or the card. It stays
 * inside the picture.
 */
export function lessonThumb(f: OrderFraming, x: number): Box {
  const size = THUMB_SIZE * lessonThumbScale(f.height), cx = f.middle + x * f.H;
  const y0 = Math.min(f.line + 2, f.height - size);
  return { x0: cx - size / 2, y0, x1: cx + size / 2, y1: y0 + size };
}
