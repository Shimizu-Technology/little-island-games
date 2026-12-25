/**
 * Where Fruit Splash's "Show me" lesson draws, from the round's own view (view.ts `splashView`, design note §2; ticket
 * map row p1.18): the lesson's picture is a small screen with no safe areas and no shared header, so the band, the
 * waterline, the Islander with the basket and the basket point stand in it exactly as a round places them on a screen
 * that size. The lesson draws no score, Pause or Finish; the sheet has its own buttons. Pure: no React, no three.
 */
import { lessonThumbScale } from '../../../lessonBox';
import { lagoonToScreen, NO_INSETS, splashView, type SplashView } from './view';

/** The finger's drawn size (pt) in a full-size picture; a shorter picture draws it smaller (`lessonThumbScale`). */
export const THUMB_SIZE = 30;

export type ThumbBox = { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };

/** The lesson's view in a picture `width` by `height` at text size `fontScale`. */
export const splashLessonView = (width: number, height: number, fontScale: number): SplashView => splashView(width, height, NO_INSETS, 0, fontScale);

/** Where the finger is drawn for a finger at the lagoon point (`x`, `y`): centred on it, as a thumb on the glass. */
export function lessonThumb(v: SplashView, x: number, y: number): ThumbBox {
  const size = THUMB_SIZE * lessonThumbScale(v.height), p = lagoonToScreen(v, x, y);
  return { x0: p.x - size / 2, y0: p.y - size / 2, x1: p.x + size / 2, y1: p.y + size / 2 };
}
