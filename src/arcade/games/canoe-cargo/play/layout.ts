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
  // Number Voyage's sum band sits right under the hold, so the hint goes under the band.
  const under = below + (f.sumBand?.height ?? 0);
  const finish = f.mode === 'endless' && f.orientation === 'portrait' ? FINISH_H + EDGE : 0;
  // With the portrait button bar on, the room under the hold is the bar's, so the hint stays inside the hold.
  if (f.orientation === 'portrait' && !f.buttonBar && f.height - under >= EDGE + HINT_ROOM + EDGE + finish) {
    return { left: HINT_SIDE, width: f.width - 2 * HINT_SIDE, top: under + EDGE };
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

/**
 * Number Voyage's live row sums (spec: "Number Voyage sum bar"). In portrait they fill the fixed 44 pt
 * band under the hold: one or two full-width lines of 20 pt, 4 pt apart, or a 2 by 2 grid of 20 pt
 * pills for three or four rows, so the hold never moves as rows come and go. In landscape they fill
 * the right dock's sum card: up to four lines with the buttons off, and lines or the same 2 by 2 grid
 * with the buttons on, so the card takes nothing from the hold. Rows go left to right, then down.
 */
export const SUM_ROW = 20;
export const SUM_GAP = 4;
export const SUM_PAD = 4;
/** The largest text the sum band allows (its maxFontSizeMultiplier). */
export const SUM_TEXT_SCALE = 1.3;
/** A bold character's width as a share of its font size, a little wider than the widest digit. */
export const SUM_GLYPH_EM = 0.64;
/** The most characters a full line or a grid pill ever shows (play/words.ts `rowWords` and `rowWordsShort`). */
export const SUM_LINE_CHARS = 21;
export const SUM_PILL_CHARS = 10;
/** Room inside each line or pill on either side of its words (pt). */
export const SUM_TEXT_PAD = 6;
/** The sum text's size range (pt): never larger than a 20 pt row holds at the largest text size. */
export const SUM_FONT = { min: 9, max: 12 } as const;
/** A line of text is this many times its font size tall. */
export const SUM_LINE_HEIGHT = 1.2;

export type SumSlot = { readonly rect: Rect; readonly short: boolean };
export type SumLayout = { readonly area: Rect; readonly slots: readonly SumSlot[]; readonly font: number; readonly grid: boolean };

/** The font that fits `chars` characters across a `width` slot, inside its padding, at the largest text size, kept inside SUM_FONT. */
export const sumFont = (width: number, chars: number) =>
  Math.max(SUM_FONT.min, Math.min(SUM_FONT.max, Math.floor((width - 2 * SUM_TEXT_PAD) / (chars * SUM_GLYPH_EM * SUM_TEXT_SCALE))));

/** Where Number Voyage's row sums go for `count` rows (0 shows one line naming the sum), or null outside Number Voyage. */
export function sumLayout(f: HarborFraming, count: number): SumLayout | null {
  if (f.mode !== 'number-voyage') return null;
  const n = Math.max(1, Math.min(4, count));
  let area: Rect, grid: boolean;
  if (f.orientation === 'portrait') {
    if (!f.sumBand) return null;
    area = f.sumBand;
    grid = n > 2;
  } else {
    const card = f.items.find((i) => i.id === 'sums');
    if (!card) return null;
    const r = card.rect;
    area = { x: r.x + SUM_PAD, y: r.y + SUM_PAD, width: r.width - 2 * SUM_PAD, height: r.height - 2 * SUM_PAD };
    // Four lines fit the full card; the shorter card beside the buttons holds two lines or the grid.
    grid = f.showButtons && n > 2;
  }
  const slots: SumSlot[] = [];
  if (grid) {
    const w = (area.width - SUM_GAP) / 2;
    for (let i = 0; i < n; i++) {
      slots.push({ rect: { x: area.x + (i % 2) * (w + SUM_GAP), y: area.y + Math.floor(i / 2) * (SUM_ROW + SUM_GAP), width: w, height: SUM_ROW }, short: true });
    }
  } else {
    for (let i = 0; i < n; i++) slots.push({ rect: { x: area.x, y: area.y + i * (SUM_ROW + SUM_GAP), width: area.width, height: SUM_ROW }, short: false });
  }
  // One size for every count on this screen, so the words never change size as rows come and go.
  const gridsHere = f.orientation === 'portrait' || f.showButtons;
  const font = Math.min(sumFont(area.width, SUM_LINE_CHARS), gridsHere ? sumFont((area.width - SUM_GAP) / 2, SUM_PILL_CHARS) : SUM_FONT.max);
  return { area, slots, font, grid };
}
