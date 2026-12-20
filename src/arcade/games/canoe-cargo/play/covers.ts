/**
 * Everything the board draws over the harbor, as the screen rectangles it takes: the header's Back and Pause, the
 * slim bar, the Deck and Next cards, Number Voyage's sums, the optional buttons, Finish and the first-bundle hint.
 * The harbor keeps each world's own pieces, and the sailing canoes, clear of them. Each rectangle comes from the
 * same layout code that places the thing itself (layout.ts, buttonLayout.ts, three/view.ts), so they cannot drift.
 */
import type { HarborCover, HarborFraming } from '../three/view';
import { buttonArea } from './buttonLayout';
import { finishPlace, hintRect, hintUsualRect, HUD, hudFit, hudPillWidth, hudRoom, hudSize, type HudPill } from './layout';

/** The widest the slim bar's pills ever get in each mode. */
function widestPills(f: HarborFraming): HudPill[] {
  if (f.mode === 'endless') return [{ hearts: 5 }, { big: '★ 99999' }];
  const canoes: HudPill = { big: '17/17', small: 'CANOES' };
  if (f.mode === 'number-voyage') return [canoes, ...(f.orientation === 'portrait' ? [{ small: 'MAKE', big: '21' }] : []), { big: '★ 9999' }];
  return [canoes, { hearts: 5 }, { big: '★ 9999' }];
}

/** The slim bar's pills, in the middle of their room between Back and Pause. */
export function barRect(f: HarborFraming): HarborCover {
  const pills = widestPills(f), room = hudRoom(f), size = hudSize(f, pills), fit = hudFit(f, pills, size);
  const row = pills.reduce((n, p) => n + hudPillWidth(p, fit.scale, size), 0) + size.columnGap * (pills.length - 1);
  const width = fit.rows > 1 ? room.width : Math.min(room.width, row);
  return { x: room.x + (room.width - width) / 2, y: room.y + (room.height - fit.height) / 2, width, height: fit.height };
}

export function boardCovers(f: HarborFraming): HarborCover[] {
  const out: HarborCover[] = [barRect(f)];
  // The header's Back and Pause (the shared screen draws them in the bar the board frames below).
  if (f.overlayTop > 0) out.push({ x: 0, y: 0, width: HUD.side, height: f.overlayTop }, { x: f.width - HUD.side, y: 0, width: HUD.side, height: f.overlayTop });
  // The dock items the board draws. The pier is the Islander's and Poko's, and the slim bar shows the stats.
  for (const item of f.items) if (item.id === 'deck' || item.id === 'next' || item.id === 'target' || item.id === 'sums') out.push(item.rect);
  for (const r of [f.sumBand, buttonArea(f), finishPlace(f)]) if (r) out.push(r);
  out.push({ ...hintRect(f), brief: hintUsualRect(f) });
  return out;
}
