/**
 * Where the board's own React pieces sit inside CC1.05's framing (spec: "HUD & chrome"): the
 * first-bundle hint, Free Play's Finish in portrait, and the bundles inside the Deck and Next cards.
 * Everything stays inside the board's frame on the smallest phones, portrait and landscape.
 */
import { bundleCells, type CargoPiece } from '../cargo/bundles';
import type { HarborFraming, Rect } from '../three/view';
import { CARGO_HINT } from './words';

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
/** The least room between the hint and the board's bottom edge or a button on the smallest phones (pt). */
const HINT_TIGHT = 2;
/** Beside Finish: the gap between them, the room to the board's side, and the narrowest pill that keeps the hint on two lines (pt). */
const HINT_BESIDE = { gap: 6, side: 5, width: 227 } as const;
/**
 * Finish's width upright: a third of the board, and on phones narrower than 375 points a little less, so the hint
 * still fits beside it. It is never narrower than 96 points, twice what a finger needs.
 */
const finishWidth = (f: HarborFraming) => Math.max(96, Math.min(f.width / 3, f.width - HINT_SIDE - HINT_BESIDE.gap - HINT_BESIDE.side - HINT_BESIDE.width));
/**
 * How far below the hold the canoe is drawn, in cells: its hull, its bows and the outrigger pole in front
 * (three/pieces.ts `holdGeometry`; tests/cargo-on-screen.test.ts measures them).
 */
export const CANOE_CELLS = 1.03;

/** The first-bundle hint's text: its size, line, padding and the text scales it may grow to, largest first (Board.tsx). */
export const HINT_TEXT = { size: 14, line: 17, padX: 8, padY: 5, scale: 1.2, scales: [1.2, 1.1, 1] } as const;
/** The hint's lines in a pill `width` wide at `scale` times its text size. */
export const hintLines = (text: string, width: number, scale: number = HINT_TEXT.scale) => wrapLines(text, HINT_TEXT.size * scale, width - 2 * HINT_TEXT.padX);
/** The hint pill's height at `scale` times its text size. */
export const hintHeight = (text: string, width: number, scale: number = HINT_TEXT.scale) => hintLines(text, width, scale) * HINT_TEXT.line * scale + 2 * HINT_TEXT.padY;

/**
 * Where the hint pill goes, and the most its text may grow there (`scale`). Held upright with the buttons off
 * it sits under the hold when the thumb zone has room for it and for Finish, beside Finish on a shorter phone, and
 * otherwise just inside the hold's bottom edge, growing upward from there. With the button bar on it sits under
 * the bar, below Finish or beside it. Held sideways it sits in the left dock, between the Deck card and the
 * Islander. It shows only until the first bundle lands.
 */
export type HintPlace = { readonly left: number; readonly width: number; readonly top?: number; readonly bottom?: number; readonly scale: number };
export function hintPlace(f: HarborFraming): HintPlace {
  if (f.orientation === 'landscape') return hintInDock(f);
  if (f.buttonBar) return hintUnderBar(f, f.buttonBar);
  const under = underHold(f), below = f.hold.y + f.hold.height;
  if (hintUnderHold(f)) return { left: HINT_SIDE, width: f.width - 2 * HINT_SIDE, top: under + EDGE, scale: HINT_TEXT.scale };
  const finish = finishPlace(f);
  if (finish) {
    const spot = hintBeside(f, finish, finish.y, f.height - finish.y - HINT_TIGHT);
    if (spot) return spot;
  }
  return { left: f.hold.x + EDGE / 2, width: f.hold.width - EDGE, bottom: f.height - below + EDGE, scale: HINT_TEXT.scale };
}

/** The hint pill's screen rectangle, as large as its text may grow there. It is centred, and only as wide as its words when they fit one line. */
export function hintRect(f: HarborFraming): Rect {
  const { left, width, top, bottom, scale } = hintPlace(f), height = hintHeight(CARGO_HINT, width, scale);
  const wide = hintLines(CARGO_HINT, width, scale) > 1 ? width : Math.min(width, textWidth(CARGO_HINT, HINT_TEXT.size * scale) + 2 * HINT_TEXT.padX);
  return { x: left + (width - wide) / 2, y: top ?? f.height - (bottom ?? 0) - height, width: wide, height };
}

/** The app's rounded font is drawn narrower than the heavy glyphs `textWidth` measures with: about 0.8 of them. */
const DRAWN_GLYPH = 0.86;
/** The hint pill at the usual text size, from its own top (or bottom) edge. */
export function hintUsualRect(f: HarborFraming): Rect {
  const { left, width, top, bottom } = hintPlace(f), size = HINT_TEXT.size * DRAWN_GLYPH, inner = width - 2 * HINT_TEXT.padX;
  const lines = wrapLines(CARGO_HINT, size, inner), height = lines * HINT_TEXT.line + 2 * HINT_TEXT.padY;
  const wide = lines > 1 ? width : textWidth(CARGO_HINT, size) + 2 * HINT_TEXT.padX;
  return { x: left + (width - wide) / 2, y: top ?? f.height - (bottom ?? 0) - height, width: wide, height };
}

/** Where the clear room under the hold begins. Number Voyage's sum band sits right under the hold, so it begins under the band. */
const underHold = (f: HarborFraming) => f.hold.y + f.hold.height + (f.sumBand?.height ?? 0);
/** Held upright with the buttons off: the thumb zone has room for the hint's two lines, and for Finish under them in Free Play. */
const hintUnderHold = (f: HarborFraming) => f.height - underHold(f) >= EDGE + HINT_ROOM + EDGE + (f.mode === 'endless' ? FINISH_H + EDGE : 0);

/** The largest text scale at which the hint is at most `room` tall in a pill `width` wide, or null when none is. */
const hintScale = (width: number, room: number) => HINT_TEXT.scales.find((s) => hintHeight(CARGO_HINT, width, s) <= room) ?? null;

/** Sideways: under the Deck card, above the Islander's head. */
function hintInDock(f: HarborFraming): HintPlace {
  const deck = f.items.find((i) => i.id === 'deck')!.rect, top = deck.y + deck.height + EDGE;
  return { left: deck.x, width: deck.width, top, scale: hintScale(deck.width, f.islander.footY - f.islander.height - top) ?? 1 };
}

/** Under the button bar: across the whole width, below Finish when Free Play has one, and beside Finish where the phone is too short for both. */
function hintUnderBar(f: HarborFraming, bar: Rect): HintPlace {
  const finish = finishPlace(f), width = f.width - 2 * HINT_SIDE;
  const over = finish ? finish.y + finish.height : bar.y + bar.height, room = f.height - over;
  // The usual gaps where they fit, and tight ones on the shortest phones.
  for (const [above, under] of [[EDGE, EDGE], [HINT_TIGHT, HINT_TIGHT]]) {
    const scale = hintScale(width, room - above - under);
    if (scale !== null) return { left: HINT_SIDE, width, top: over + above, scale };
  }
  if (!finish) return { left: HINT_SIDE, width, top: over + HINT_TIGHT, scale: 1 };
  // Level with Finish where it fits there, as it is with the buttons off, and otherwise a little higher.
  const beside = (top: number) => hintBeside(f, finish, top, f.height - top - HINT_TIGHT);
  return beside(finish.y) ?? beside(bar.y + bar.height + HINT_TIGHT) ?? { left: HINT_SIDE, width, top: over + HINT_TIGHT, scale: 1 };
}

/** The room to the right of Finish, from `top` down `room` points, or null when the hint does not fit there at its own size. */
function hintBeside(f: HarborFraming, finish: Rect, top: number, room: number): HintPlace | null {
  const left = finish.x + finish.width + HINT_BESIDE.gap, width = f.width - HINT_BESIDE.side - left;
  const scale = hintScale(width, room);
  return scale === null ? null : { left, width, top, scale };
}

/**
 * Free Play's Finish. Landscape uses the framing's own right-dock item; portrait has none, so Finish
 * sits at the thumb zone's left corner. It stays clear of the canoe under the hold where the phone has the
 * room, below the hint when that is under the hold too, and below the button bar when that is on. A phone too
 * short for that puts it as low as it goes, since it is never smaller than a finger needs.
 */
export function finishPlace(f: HarborFraming): Rect | null {
  if (f.mode !== 'endless') return null;
  const item = f.items.find((i) => i.id === 'finish');
  if (item) return item.rect;
  const width = finishWidth(f), lowest = f.height - FINISH_GAP - FINISH_H;
  const bar = f.buttonBar;
  if (bar) {
    // With the button bar on, Finish sits in the clear room under the bar, kept above the frame's bottom edge.
    const under = bar.y + bar.height;
    return { x: HINT_SIDE, y: Math.max(under + FINISH_GAP, Math.min(under + EDGE, f.height - EDGE - FINISH_H)), width, height: FINISH_H };
  }
  const below = f.hold.y + f.hold.height, canoe = below + Math.max(EDGE, CANOE_CELLS * f.cell + FINISH_GAP);
  const after = hintUnderHold(f) ? Math.max(canoe, underHold(f) + EDGE + HINT_ROOM + EDGE) : canoe;
  // The usual room above the bottom edge, given up only as far as clearing the canoe needs.
  const y = Math.max(below, Math.min(after, Math.max(f.height - EDGE - FINISH_H, Math.min(canoe, lowest))));
  return { x: HINT_SIDE, y, width, height: FINISH_H };
}

/** The largest a card's bundle cell may be (pt). */
const CARD_CELL_MAX = 16;
/**
 * The largest a card's bundle cell may be. Held upright the cards are narrow, so it is under half a hold cell,
 * between 8 and 16 pt. Held sideways the hold's cells are small and the cards are wide, so a bundle may use the
 * card's own room, and the next bundles stay easy to tell apart.
 */
export const miniCell = (f: Pick<HarborFraming, 'cell' | 'orientation'>) => (f.orientation === 'landscape' ? CARD_CELL_MAX : Math.max(8, Math.min(CARD_CELL_MAX, f.cell * 0.42)));
/** The same for the Next card with `count` bundles: Free Play's three are drawn smaller held upright. */
export const nextCell = (f: Pick<HarborFraming, 'cell' | 'orientation'>, count: number) => miniCell(f) * (count > 2 && f.orientation === 'portrait' ? 0.72 : 1);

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
/** The widest words a full line or a grid pill ever shows (play/words.ts `rowWords` and `rowWordsShort`). */
export const SUM_LINE_WIDEST = '88 so far · 8 spaces left';
export const SUM_PILL_WIDEST = '88, 8 spaces';
/** Room inside each line or pill on either side of its words (pt). */
export const SUM_TEXT_PAD = 6;
/** The sum text's size range (pt): never larger than a 20 pt row holds at the largest text size. */
export const SUM_FONT = { min: 9, max: 12 } as const;
/** A line of text is this many times its font size tall. */
export const SUM_LINE_HEIGHT = 1.2;

export type SumSlot = { readonly rect: Rect; readonly short: boolean };
export type SumLayout = { readonly area: Rect; readonly slots: readonly SumSlot[]; readonly font: number; readonly grid: boolean };

/** The font that fits `words` across a `width` slot, inside its padding, at the largest text size, kept inside SUM_FONT. */
export const sumFont = (width: number, words: string) =>
  Math.max(SUM_FONT.min, Math.min(SUM_FONT.max, Math.floor((width - 2 * SUM_TEXT_PAD) / textWidth(words, SUM_TEXT_SCALE))));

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
  const font = Math.min(sumFont(area.width, SUM_LINE_WIDEST), gridsHere ? sumFont((area.width - SUM_GAP) / 2, SUM_PILL_WIDEST) : SUM_FONT.max);
  return { area, slots, font, grid };
}

// ---- Larger text sizes (spec: "Controls, accessibility and sound"; CC1.15) ----

/**
 * A heavy glyph's width as a share of its size, a little wider than the real glyphs, so text measured
 * with it is never narrower than it is drawn: a capital, any other letter or digit, a space, and the
 * star or heart.
 */
export const GLYPH_EM = { capital: 0.74, other: 0.64, space: 0.32, symbol: 1.05 } as const;
/** How wide `text` is drawn at `size` points, by GLYPH_EM. */
export function textWidth(text: string, size: number): number {
  let em = 0;
  for (const ch of text) em += ch === ' ' ? GLYPH_EM.space : ch === '★' || ch === '♥' ? GLYPH_EM.symbol : ch >= 'A' && ch <= 'Z' ? GLYPH_EM.capital : GLYPH_EM.other;
  return em * size;
}

/**
 * The slim bar's pills (Board.tsx): canoes, hearts or Number Voyage's sum, and score. Each text is
 * `big` or `small` on a line of `line` points, so a pill is `line × scale + 2 × padY` tall. The bar
 * keeps clear of the header's Back and Pause (`side` on each side) and ends 2 points above the dock
 * cards, or above the hold in landscape.
 */
export const HUD = { big: 16, small: 10, heart: 15, heartSpacing: 1, line: 20, padX: 9, padY: 2, inner: 4, columnGap: 6, rowGap: 2, side: 14 + 44 + 8, scales: [1.2, 1.1, 1] } as const;
/**
 * The same pills drawn a little closer, for a bar too narrow to keep them on one line: at 390 points wide, a score
 * past 1,000 beside two-digit canoe counts or Helper's five hearts. Only the sizes change, never the words.
 */
export const HUD_SNUG: HudSize = { big: 15, small: 9, heart: 12, heartSpacing: 0, padX: 6, inner: 3, columnGap: 4 };
export type HudSize = { readonly big: number; readonly small: number; readonly heart: number; readonly heartSpacing: number; readonly padX: number; readonly inner: number; readonly columnGap: number };
/** The size the bar's pills are drawn at: the usual one while the round's widest pills fit one line, and the closer one otherwise. */
export const hudSize = (f: Pick<HarborFraming, 'width' | 'hold' | 'items'>, widest: readonly HudPill[]): HudSize => (hudRows(widest, hudRoom(f).width, 1) === 1 ? HUD : HUD_SNUG);
/** One pill's words: a large and a small text, or a row of hearts. */
export type HudPill = { readonly big?: string; readonly small?: string; readonly hearts?: number };

/** A pill's width at `scale` times its text size. */
export function hudPillWidth(p: HudPill, scale: number, size: HudSize = HUD): number {
  const parts: number[] = [];
  if (p.big !== undefined) parts.push(textWidth(p.big, size.big * scale));
  if (p.small !== undefined) parts.push(textWidth(p.small, size.small * scale));
  if (p.hearts !== undefined) parts.push(p.hearts * (GLYPH_EM.symbol * size.heart * scale + size.heartSpacing));
  return 2 * size.padX + parts.reduce((a, b) => a + b, 0) + size.inner * Math.max(0, parts.length - 1);
}
/** A pill's height at `scale`. */
export const hudPillHeight = (scale: number) => HUD.line * scale + 2 * HUD.padY;

/**
 * The room the slim bar has: between Back and Pause, from the board's top to 2 points above the dock
 * card, control or hold under it. The pier is the 3D Islander's and Poko's place, not a control.
 */
export function hudRoom(f: Pick<HarborFraming, 'width' | 'hold' | 'items'>): Rect {
  const left = HUD.side, right = f.width - HUD.side;
  const under = f.items.filter((i) => i.id !== 'pier' && i.rect.x < right && i.rect.x + i.rect.width > left).map((i) => i.rect.y);
  return { x: left, y: 0, width: Math.max(0, right - left), height: Math.min(f.hold.y, ...under) - 2 };
}

/** How many rows the pills wrap into across `width` at `scale`, as a wrapping row lays them out. */
export function hudRows(pills: readonly HudPill[], width: number, scale: number, size: HudSize = HUD): number {
  let rows = 1, used = 0;
  for (const p of pills) {
    const w = hudPillWidth(p, scale, size);
    if (used > 0 && used + size.columnGap + w > width) {
      rows++;
      used = w;
    } else used += (used > 0 ? size.columnGap : 0) + w;
  }
  return rows;
}

export type HudFit = { readonly scale: number; readonly rows: number; readonly height: number };
/**
 * The largest text the slim bar allows for these pills: up to 1.2 times while they fit one row, and
 * otherwise their own size in as many rows as they need. Any larger system text stops there, so the
 * bar never grows into the Deck and Next cards or the hold.
 */
export function hudFit(f: Pick<HarborFraming, 'width' | 'hold' | 'items'>, pills: readonly HudPill[], size: HudSize = HUD): HudFit {
  const room = hudRoom(f);
  const one = HUD.scales.find((s) => hudRows(pills, room.width, s, size) === 1);
  const scale = one ?? 1, rows = one ? 1 : hudRows(pills, room.width, 1, size);
  return { scale, rows, height: rows * hudPillHeight(scale) + (rows - 1) * HUD.rowGap };
}

/**
 * The lines `text` takes at `size` points in a box `width` wide, wrapped word by word as the text view wraps it:
 * a word that does not fit after the last one starts a new line, and a word wider than the box on its own breaks
 * across as many lines as it fills.
 */
export function wrapLines(text: string, size: number, width: number): number {
  const room = Math.max(1, width), space = GLYPH_EM.space * size;
  let lines = 0, used = 0;
  for (const word of text.split(' ').filter(Boolean)) {
    const w = textWidth(word, size);
    if (lines > 0 && used + space + w <= room + 1e-6) {
      used += space + w;
      continue;
    }
    const filled = Math.max(1, Math.ceil(w / room));
    lines += filled;
    used = w - (filled - 1) * room;
  }
  return Math.max(1, lines);
}

/**
 * The Continue prompt (Board.tsx): the button's words and the line under it grow to 1.4 times at most.
 * It sits in the middle of the board, and is never wider than 320 points or than the room between the
 * side docks in landscape, so it never covers the Deck, the Next card or a button.
 */
export const PROMPT = { max: 320, padX: 14, padY: 16, gap: 10, scale: 1.4, title: 22, titleScale: 1.4, go: 20, goPadX: 20, goMin: 48, text: 15, line: 1.25 } as const;
export function promptWidth(f: Pick<HarborFraming, 'width' | 'orientation' | 'hold' | 'items'>): number {
  if (f.orientation === 'portrait') return Math.min(PROMPT.max, f.width - 2 * 2 * EDGE);
  const left = Math.max(0, ...f.items.filter((i) => i.rect.x < f.hold.x).map((i) => i.rect.x + i.rect.width));
  const right = Math.min(f.width, ...f.items.filter((i) => i.rect.x >= f.hold.x + f.hold.width).map((i) => i.rect.x));
  // The prompt is centred on the board, so it takes twice the room on its narrower side.
  const centre = f.width / 2;
  return Math.min(PROMPT.max, 2 * (Math.min(centre - left, right - centre) - EDGE));
}
