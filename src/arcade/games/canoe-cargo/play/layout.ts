/**
 * Where the board's own React pieces sit inside CC1.05's framing (spec: "HUD & chrome"): the
 * first-bundle hint, Free Play's Finish in portrait, and the bundles inside the Deck and Next cards.
 * Everything stays inside the board's frame on the smallest phones, portrait and landscape.
 */
import { bundleCells, type CargoPiece } from '../cargo/bundles';
import type { HarborFraming, Rect } from '../three/view';

/** Room between the board's pieces and the frame's edges (pt). */
export const EDGE = 8;
/** The compact Finish button's height (pt). */
export const FINISH_H = 44;
/** The least room between the portrait button bar and Finish under it (pt). */
export const FINISH_GAP = 2;
/** Room the hint pill needs below the hold: two lines of 14 pt text and its padding (pt). */
export const HINT_ROOM = 52;
/** The hint pill's side margin in portrait (pt). */
const HINT_SIDE = 12;

/**
 * The hint pill: under the hold when the thumb zone has room for it (and for Finish), otherwise
 * inside the hold's bottom edge, growing upward from there, so it is never cut off by the screen's
 * bottom. It shows only until the first bundle lands, while the hold's bottom rows are still empty.
 */
export type HintPlace = { readonly left: number; readonly width: number; readonly top?: number; readonly bottom?: number };
export function hintPlace(f: HarborFraming): HintPlace {
  const below = f.hold.y + f.hold.height;
  const finish = f.mode === 'endless' && f.orientation === 'portrait' ? FINISH_H + EDGE : 0;
  // With the portrait button bar on, the room under the hold is the bar's, so the hint stays inside the hold.
  if (f.orientation === 'portrait' && !f.buttonBar && f.height - below >= EDGE + HINT_ROOM + EDGE + finish) {
    return { left: HINT_SIDE, width: f.width - 2 * HINT_SIDE, top: below + EDGE };
  }
  return { left: f.hold.x + EDGE / 2, width: f.hold.width - EDGE, bottom: f.height - below + EDGE };
}

/**
 * Free Play's Finish. Landscape uses the framing's own right-dock item; portrait has none, so Finish
 * sits at the thumb zone's left corner, kept above the frame's bottom edge on compact phones. When the
 * hint is under the hold too, Finish sits below it, and when the button bar is on, below the bar.
 */
export function finishPlace(f: HarborFraming): Rect | null {
  if (f.mode !== 'endless') return null;
  const item = f.items.find((i) => i.id === 'finish');
  if (item) return item.rect;
  const bar = f.buttonBar;
  if (bar) {
    // With the button bar on, Finish sits in the clear room under the bar, kept above the frame's bottom edge.
    const under = bar.y + bar.height;
    return { x: HINT_SIDE, y: Math.max(under + FINISH_GAP, Math.min(under + EDGE, f.height - EDGE - FINISH_H)), width: Math.max(96, f.width / 3), height: FINISH_H };
  }
  const below = f.hold.y + f.hold.height;
  const hint = hintPlace(f);
  const after = hint.top !== undefined ? hint.top + HINT_ROOM + EDGE : below + EDGE;
  const y = Math.max(below, Math.min(after, f.height - EDGE - FINISH_H));
  return { x: HINT_SIDE, y, width: Math.max(96, f.width / 3), height: FINISH_H };
}

/** The largest a card's bundle cell may be: under half a hold cell, between 8 and 16 pt. */
export const miniCell = (f: Pick<HarborFraming, 'cell'>) => Math.max(8, Math.min(16, f.cell * 0.42));

/** A Deck or Next card's padding plus border (pt), its label's line and the gap under it. */
export const CARD_INSET = 5;
export const CARD_LABEL = 16;
export const CARD_GAP = 4;
/** Room inside a card for its bundles. */
export function cardSlot(rect: Rect): { width: number; height: number } {
  return { width: Math.max(0, rect.width - 2 * CARD_INSET), height: Math.max(0, rect.height - 2 * CARD_INSET - CARD_LABEL - CARD_GAP) };
}

/** A bundle's unturned footprint, in cells. */
export function bundleBox(piece: Pick<CargoPiece, 'bundle'>): { cols: number; rows: number } {
  const cells = bundleCells({ bundle: piece.bundle, turn: 0 });
  const rows = cells.map(([r]) => r), cols = cells.map(([, c]) => c);
  return { cols: Math.max(...cols) - Math.min(...cols) + 1, rows: Math.max(...rows) - Math.min(...rows) + 1 };
}

export type CardLayout = { readonly direction: 'row' | 'column'; readonly cell: number; readonly gap: number };

/**
 * The bundles in a card: side by side or stacked, whichever gives them bigger cells, and never wider
 * or taller than the card. `cell` is the largest they may be (smaller for Free Play's three).
 */
export function cardLayout(rect: Rect, pieces: readonly Pick<CargoPiece, 'bundle'>[], cell: number): CardLayout {
  const slot = cardSlot(rect), boxes = pieces.map(bundleBox);
  const gap = pieces.length > 2 ? 4 : 6, gaps = gap * Math.max(0, pieces.length - 1);
  if (!boxes.length) return { direction: 'row', cell, gap };
  const fit = (w: number, h: number, cols: number, rows: number) => Math.min(cell, (w) / cols, (h) / rows);
  const row = fit(slot.width - gaps, slot.height, boxes.reduce((n, b) => n + b.cols, 0), Math.max(...boxes.map((b) => b.rows)));
  const column = fit(slot.width, slot.height - gaps, Math.max(...boxes.map((b) => b.cols)), boxes.reduce((n, b) => n + b.rows, 0));
  const best = column > row ? { direction: 'column' as const, cell: column } : { direction: 'row' as const, cell: row };
  return { ...best, cell: Math.max(0, Math.floor(best.cell * 100) / 100), gap };
}

/** The size a card's bundles take up with this layout (pt). */
export function cardContent(pieces: readonly Pick<CargoPiece, 'bundle'>[], l: CardLayout): { width: number; height: number } {
  const boxes = pieces.map(bundleBox), gaps = l.gap * Math.max(0, pieces.length - 1);
  if (!boxes.length) return { width: 0, height: 0 };
  return l.direction === 'row'
    ? { width: boxes.reduce((n, b) => n + b.cols * l.cell, 0) + gaps, height: Math.max(...boxes.map((b) => b.rows * l.cell)) }
    : { width: Math.max(...boxes.map((b) => b.cols * l.cell)), height: boxes.reduce((n, b) => n + b.rows * l.cell, 0) + gaps };
}
