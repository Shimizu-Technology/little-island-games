/**
 * Everything the board draws over the harbor, as the screen rectangles it takes: the header's Back and Pause, the
 * slim bar, the Deck and Next cards, Number Voyage's sums, the optional buttons, Finish and the first-bundle hint.
 * The harbor keeps each world's own pieces, and the sailing canoes, clear of them. Each rectangle comes from the
 * same layout code that places the thing itself (layout.ts, buttonLayout.ts, three/view.ts), so they cannot drift.
 */
import type { HarborCover, HarborFraming, Rect } from '../three/view';
import { buttonArea } from './buttonLayout';
import { finishPlace, hintRect, hintUsualRect, HUD, hudFit, hudPillHeight, hudPillWidth, hudRoom, hudSize, type HudPill } from './layout';

/** The widest the slim bar's pills ever get in each mode. */
function widestPills(f: HarborFraming): HudPill[] {
  if (f.mode === 'endless') return [{ hearts: 5 }, { big: '★ 99999' }];
  const canoes: HudPill = { big: '17/17', small: 'CANOES' };
  if (f.mode === 'number-voyage') return [canoes, ...(f.orientation === 'portrait' ? [{ small: 'MAKE', big: '21' }] : []), { big: '★ 9999' }];
  return [canoes, { hearts: 5 }, { big: '★ 9999' }];
}

/**
 * The room the slim bar's pills take, in the middle of their room between Back and Pause. Where the widest pills
 * measure two lines the app's own font may still draw them on one, so both shapes are kept clear.
 */
export function barRects(f: HarborFraming): Rect[] {
  const pills = widestPills(f), room = hudRoom(f), size = hudSize(f, pills), fit = hudFit(f, pills, size);
  const centred = (width: number, height: number): Rect => ({ x: room.x + (room.width - width) / 2, y: room.y + (room.height - height) / 2, width, height });
  // Each line of pills is centred, so the bar is as wide as its widest line.
  let widest = 0, line = 0;
  for (const p of pills) {
    const w = hudPillWidth(p, fit.scale, size);
    line = line > 0 && line + size.columnGap + w <= room.width ? line + size.columnGap + w : w;
    widest = Math.max(widest, Math.min(line, room.width));
  }
  return [centred(widest, fit.height), ...(fit.rows > 1 ? [centred(room.width, hudPillHeight(fit.scale))] : [])];
}

export function boardCovers(f: HarborFraming): HarborCover[] {
  const out: HarborCover[] = barRects(f);
  // The header's Back and Pause (the shared screen draws them in the bar the board frames below).
  if (f.overlayTop > 0) out.push({ x: 0, y: 0, width: HUD.side, height: f.overlayTop }, { x: f.width - HUD.side, y: 0, width: HUD.side, height: f.overlayTop });
  // The dock items the board draws. The pier is the Islander's and Poko's, and the slim bar shows the stats.
  for (const item of f.items) if (item.id === 'deck' || item.id === 'next' || item.id === 'target' || item.id === 'sums') out.push(item.rect);
  for (const r of [f.sumBand, buttonArea(f), finishPlace(f)]) if (r) out.push(r);
  out.push({ ...hintRect(f), brief: hintUsualRect(f) });
  return out;
}
