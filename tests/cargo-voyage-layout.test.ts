/**
 * CC1.20 (#262): Number Voyage's live row sums on every Number Voyage row of the spec's framing table
 * ("Exact reachable framing and cell sizes"), portrait and landscape, buttons off and on, with the
 * devices' safe insets and header as tests/cargo-harbor-view.test.ts has them, and on the arena shapes
 * the board really frames (no insets, the "controls" bar's 48 pt).
 *
 * Portrait: the fixed 44 pt band sits right under the hold, holds one or two full-width 20 pt lines or
 * a 2 by 2 grid of 20 pt pills (2 × 20 + 4 = 44), and the hold is the same size whatever the count.
 * Landscape: the sum card sits beside the hold in the right dock, and the hold is exactly as tall as
 * Normal play's. Everywhere: every slot stays inside its band or card, the screen and its safe area,
 * clear of the hold's cells and walls, the Deck, Next, the pier, the target pill, the buttons and the
 * first-bundle hint, and the longest words fit their slot at the largest text size the board allows.
 */
import { describe, expect, it } from 'vitest';
import { buttonArea, buttonRects } from '../src/arcade/games/canoe-cargo/play/buttonLayout';
import {
  HINT_ROOM,
  hintPlace,
  SUM_FONT,
  SUM_GAP,
  SUM_GLYPH_EM,
  SUM_LINE_CHARS,
  SUM_LINE_HEIGHT,
  SUM_PILL_CHARS,
  SUM_ROW,
  SUM_TEXT_PAD,
  SUM_TEXT_SCALE,
  sumLayout,
} from '../src/arcade/games/canoe-cargo/play/layout';
import { rowWords, rowWordsShort, sumGoalLine } from '../src/arcade/games/canoe-cargo/play/words';
import { VOYAGE_SUMS } from '../src/arcade/games/canoe-cargo/cargo/pace';
import { FRAME_CELLS, harborFraming, SUM_BAND_PT, type HarborFraming, type HarborInsets, type Rect } from '../src/arcade/games/canoe-cargo/three/view';

/** Every Number Voyage row of the framing table: device, insets, header, and the hold the table prints. */
type Row = { name: string; w: number; h: number; insets: HarborInsets; header: number; buttons: boolean; holdW: number; holdH: number; cell: string };
const ROWS: Row[] = [
  { name: 'compact phone portrait 375×667', w: 375, h: 667, insets: { top: 20, bottom: 0, left: 0, right: 0 }, header: 62, buttons: false, holdW: 245, holdH: 381, cell: '27.2' },
  { name: 'compact phone portrait 375×667', w: 375, h: 667, insets: { top: 20, bottom: 0, left: 0, right: 0 }, header: 62, buttons: true, holdW: 217, holdH: 338, cell: '24.1' },
  { name: 'standard phone portrait 390×844', w: 390, h: 844, insets: { top: 47, bottom: 34, left: 0, right: 0 }, header: 62, buttons: false, holdW: 298, holdH: 464, cell: '33.1' },
  { name: 'large phone portrait 430×932', w: 430, h: 932, insets: { top: 59, bottom: 34, left: 0, right: 0 }, header: 62, buttons: false, holdW: 332, holdH: 516, cell: '36.9' },
  { name: 'iPad mini 6 landscape 1133×744', w: 1133, h: 744, insets: { top: 24, bottom: 20, left: 0, right: 0 }, header: 54, buttons: false, holdW: 401, holdH: 624, cell: '44.6' },
  { name: 'iPad mini 6 landscape 1133×744', w: 1133, h: 744, insets: { top: 24, bottom: 20, left: 0, right: 0 }, header: 54, buttons: true, holdW: 401, holdH: 624, cell: '44.6' },
  { name: 'standard phone landscape 844×390', w: 844, h: 390, insets: { top: 0, bottom: 21, left: 59, right: 59 }, header: 62, buttons: false, holdW: 198, holdH: 308, cell: '22.0' },
  { name: 'standard phone landscape 844×390', w: 844, h: 390, insets: { top: 0, bottom: 21, left: 59, right: 59 }, header: 62, buttons: true, holdW: 198, holdH: 308, cell: '22.0' },
  { name: 'compact phone landscape 667×375', w: 667, h: 375, insets: { top: 0, bottom: 0, left: 0, right: 0 }, header: 62, buttons: false, holdW: 189, holdH: 294, cell: '21.0' },
  { name: 'compact phone landscape 667×375', w: 667, h: 375, insets: { top: 0, bottom: 0, left: 0, right: 0 }, header: 62, buttons: true, holdW: 189, holdH: 294, cell: '21.0' },
];
/** The table's portrait Number Voyage rows are printed with the buttons off on the larger phones; the same phones with the buttons on are checked too. */
const EXTRA: Row[] = [
  { ...ROWS[2], buttons: true, holdW: NaN, holdH: NaN, cell: '' },
  { ...ROWS[3], buttons: true, holdW: NaN, holdH: NaN, cell: '' },
];
/** The arena shapes the board really frames, with no insets under the 48 pt bar. */
const ARENAS = [[375, 647], [375, 623], [390, 797], [430, 885], [744, 1113], [1133, 724], [844, 369], [667, 375]] as const;
const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

const EPS = 1e-6;
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width - EPS && b.x < a.x + a.width - EPS && a.y < b.y + b.height - EPS && b.y < a.y + a.height - EPS;
const inside = (a: Rect, b: Rect) => a.x >= b.x - EPS && a.y >= b.y - EPS && a.x + a.width <= b.x + b.width + EPS && a.y + a.height <= b.y + b.height + EPS;
const fmt = (r: Rect) => `${r.x.toFixed(1)},${r.y.toFixed(1)} ${r.width.toFixed(1)}×${r.height.toFixed(1)}`;

/** Every row a bundle can show: any full-row sum 9..27 against any target, and any part-full row (0..8 filled, each 1..3). */
function everyRow() {
  const out: { sum: number; missing: number; complete: boolean; match: boolean }[] = [];
  for (let sum = 9; sum <= 27; sum++) out.push({ sum, missing: 0, complete: true, match: false }, { sum, missing: 0, complete: true, match: true });
  for (let filled = 1; filled < 9; filled++) for (let sum = filled; sum <= 3 * filled; sum++) out.push({ sum, missing: 9 - filled, complete: false, match: false });
  return out;
}

/** The longest words each slot shape can show, for every level's sum. */
function longest() {
  let line = '', pill = '';
  for (const target of VOYAGE_SUMS) {
    for (const r of everyRow()) {
      const w = rowWords(r, target), s = rowWordsShort(r, target);
      if ([...w].length > [...line].length) line = w;
      if ([...s].length > [...pill].length) pill = s;
    }
    if ([...sumGoalLine(target)].length > [...line].length) line = sumGoalLine(target);
  }
  return { line, pill };
}

/** What the sums must stay clear of. */
function others(f: HarborFraming): [string, Rect][] {
  const frame = FRAME_CELLS * f.cell;
  const out: [string, Rect][] = [
    ['header', { x: 0, y: 0, width: f.width, height: f.top }],
    // The hold's cells and the carved walls beside them, rim to floor.
    ['hold and its walls', { x: f.hold.x - frame, y: f.hold.y - frame, width: f.hold.width + 2 * frame, height: f.hold.height + frame }],
  ];
  for (const item of f.items) if (item.id !== 'sums') out.push([item.id, item.rect]);
  for (const [i, b] of (buttonRects(f) ?? []).entries()) out.push([`button ${i + 1}`, b]);
  if (f.buttonBar) out.push(['button bar', f.buttonBar]);
  const p = hintPlace(f);
  out.push(['first-bundle hint', { x: p.left, y: p.top !== undefined ? p.top : f.height - p.bottom! - HINT_ROOM, width: p.width, height: HINT_ROOM }]);
  return out;
}

/** The checks every Number Voyage framing gets, for 0 to 4 rows. Returns the figures the PR reports. */
function checkSums(f: HarborFraming, label: string) {
  const normal = harborFraming(f.width, f.height, f.insets, f.overlayTop, f.showButtons, 'normal');
  const safe: Rect = { x: f.insets.left, y: f.insets.top, width: f.width - f.insets.left - f.insets.right, height: f.height - f.insets.top - f.insets.bottom };
  const words = longest();
  let font = Infinity, room = Infinity, gridW = Infinity, lineW = Infinity;
  for (let count = 0; count <= 4; count++) {
    const l = sumLayout(f, count)!;
    expect(l, label).not.toBeNull();
    // The hold never moves or changes size as rows come and go: the framing does not depend on the count.
    expect(harborFraming(f.width, f.height, f.insets, f.overlayTop, f.showButtons, 'number-voyage')).toEqual(f);
    if (f.orientation === 'portrait') {
      expect(l.area, `${label} band`).toEqual(f.sumBand);
      expect(l.area.height).toBe(SUM_BAND_PT);
      expect(l.area.y, `${label} band right under the hold`).toBeCloseTo(f.hold.y + f.hold.height, 9);
      expect(l.grid, `${label} ${count} rows`).toBe(count > 2);
      // The band comes out of the hold, never out of the thumb zone.
      expect(normal.hold.height - f.hold.height).toBeCloseTo(SUM_BAND_PT, 9);
      expect(f.bottom).toBeCloseTo(normal.bottom, 9);
    } else {
      const card = f.items.find((i) => i.id === 'sums')!;
      expect(card, label).toBeDefined();
      expect(inside(l.area, card.rect), `${label} slots inside the card`).toBe(true);
      // Beside the hold in the right dock, taking nothing from the hold.
      expect(card.rect.x, `${label} card right of the hold`).toBeGreaterThanOrEqual(f.hold.x + f.hold.width + FRAME_CELLS * f.cell);
      expect(inside(card.rect, f.rightDock), `${label} card in the right dock`).toBe(true);
      expect(f.hold).toEqual(normal.hold);
      expect(f.cell).toBe(normal.cell);
      expect(inside(card.rect, safe), `${label} card in the safe area`).toBe(true);
      room = Math.min(room, f.rightDock.y + f.rightDock.height - Math.max(...f.items.filter((i) => f.rightDock.x <= i.rect.x).map((i) => i.rect.y + i.rect.height)));
    }
    expect(l.slots).toHaveLength(Math.max(1, count));
    for (const [i, s] of l.slots.entries()) {
      const at = `${label} ${count} rows, slot ${i + 1} ${fmt(s.rect)}`;
      expect(s.rect.height, at).toBe(SUM_ROW);
      expect(inside(s.rect, l.area), `${at} inside its band or card`).toBe(true);
      expect(inside(s.rect, safe), `${at} inside the safe area`).toBe(true);
      for (const [name, r] of others(f)) expect(overlaps(s.rect, r), `${at} overlaps ${name} ${fmt(r)}`).toBe(false);
      for (const [j, t] of l.slots.entries()) if (j !== i) expect(overlaps(s.rect, t.rect), `${at} overlaps slot ${j + 1}`).toBe(false);
      // The longest words fit across the slot at the largest text size, inside its padding, and one line fits its 20 pt height.
      const chars = [...(s.short ? words.pill : words.line)].length;
      expect(chars, at).toBeLessThanOrEqual(s.short ? SUM_PILL_CHARS : SUM_LINE_CHARS);
      const textW = chars * SUM_GLYPH_EM * l.font * SUM_TEXT_SCALE;
      expect(textW, `${at} words ${textW.toFixed(1)} pt wide at font ${l.font}`).toBeLessThanOrEqual(s.rect.width - 2 * SUM_TEXT_PAD);
      expect(Math.round(l.font * SUM_LINE_HEIGHT) * SUM_TEXT_SCALE, at).toBeLessThanOrEqual(SUM_ROW);
      if (s.short) gridW = Math.min(gridW, s.rect.width);
      else lineW = Math.min(lineW, s.rect.width);
    }
    expect(l.font).toBeGreaterThanOrEqual(SUM_FONT.min);
    font = Math.min(font, l.font);
  }
  // The optional buttons stay inside the screen's safe area beside the sums.
  for (const [i, b] of (buttonRects(f) ?? []).entries()) expect(inside(b, safe), `${label} button ${i + 1} ${fmt(b)} in the safe area`).toBe(true);
  if (f.showButtons) expect(buttonArea(f), label).not.toBeNull();
  // Four rows in portrait are the 2 by 2 grid: 2 × 20 pt + 4 pt = 44 pt.
  if (f.orientation === 'portrait') {
    const four = sumLayout(f, 4)!;
    expect(Math.max(...four.slots.map((s) => s.rect.y + s.rect.height)) - Math.min(...four.slots.map((s) => s.rect.y))).toBe(2 * SUM_ROW + SUM_GAP);
  }
  return { font, room, gridW, lineW };
}

describe('Number Voyage live row sums on every Number Voyage row of the framing table', () => {
  for (const row of [...ROWS, ...EXTRA]) {
    it(`${row.name} buttons ${row.buttons ? 'ON' : 'OFF'}`, () => {
      const f = harborFraming(row.w, row.h, row.insets, row.header, row.buttons, 'number-voyage');
      const label = `${row.name} ${row.buttons ? 'ON' : 'OFF'}`;
      if (row.cell) {
        expect(f.cell.toFixed(1), label).toBe(row.cell);
        expect(Math.abs(f.hold.width - row.holdW), `${label} hold width`).toBeLessThanOrEqual(1);
        expect(Math.abs(f.hold.height - row.holdH), `${label} hold height`).toBeLessThanOrEqual(1);
      }
      const m = checkSums(f, label);
      // The figures the PR reports.
      console.log(`${label}: cell ${f.cell.toFixed(1)}, hold ${f.hold.width.toFixed(0)}×${f.hold.height.toFixed(0)}, sums ${f.orientation === 'portrait' ? `band ${fmt(f.sumBand!)}` : `card ${fmt(f.items.find((i) => i.id === 'sums')!.rect)}`}, font ${m.font}, line ${Number.isFinite(m.lineW) ? m.lineW.toFixed(1) : '–'}, pill ${Number.isFinite(m.gridW) ? m.gridW.toFixed(1) : '–'}${Number.isFinite(m.room) ? `, ${m.room.toFixed(1)} pt left in the dock` : ''}`);
    });
  }

  it('keeps the same checks on the arena shapes the board really frames', () => {
    for (const [w, h] of ARENAS) for (const buttons of [false, true]) checkSums(harborFraming(w, h, NO_INSETS, 48, buttons, 'number-voyage'), `${w}×${h} ${buttons ? 'ON' : 'OFF'}`);
  });

  it('puts the target pill above Next in the landscape right dock, and nothing in portrait', () => {
    for (const row of ROWS) {
      const f = harborFraming(row.w, row.h, row.insets, row.header, row.buttons, 'number-voyage');
      const target = f.items.find((i) => i.id === 'target');
      if (f.orientation === 'portrait') expect(target).toBeUndefined();
      else {
        const next = f.items.find((i) => i.id === 'next')!, sums = f.items.find((i) => i.id === 'sums')!;
        expect(target!.rect.y + target!.rect.height).toBeLessThanOrEqual(next.rect.y);
        expect(next.rect.y + next.rect.height).toBeLessThanOrEqual(sums.rect.y);
      }
    }
  });

  it('shows nothing outside Number Voyage', () => {
    for (const mode of ['normal', 'endless'] as const) expect(sumLayout(harborFraming(390, 844, NO_INSETS, 62, false, mode), 2)).toBeNull();
  });

  it('keeps the first-bundle hint under the portrait sum band, never on it', () => {
    for (const row of ROWS.filter((r) => r.h > r.w)) {
      const f = harborFraming(row.w, row.h, row.insets, row.header, row.buttons, 'number-voyage');
      const p = hintPlace(f);
      const hint = { x: p.left, y: p.top !== undefined ? p.top : f.height - p.bottom! - HINT_ROOM, width: p.width, height: HINT_ROOM };
      expect(overlaps(hint, f.sumBand!), row.name).toBe(false);
    }
  });
});

describe('the words in the sums', () => {
  it('mark a matching row with a check mark and "match", a missed row with the sum it missed, and a filling row with its total and spaces left', () => {
    expect(rowWords({ sum: 9, missing: 0, complete: true, match: true }, 9)).toBe('9 ✓ match · 2 canoes');
    expect(rowWords({ sum: 11, missing: 0, complete: true, match: false }, 9)).toBe('11, not 9 · 1 canoe');
    expect(rowWords({ sum: 7, missing: 3, complete: false, match: false }, 9)).toBe('7 so far · 3 left');
    expect(rowWordsShort({ sum: 21, missing: 0, complete: true, match: true }, 21)).toBe('21 ✓ match');
    expect(rowWordsShort({ sum: 20, missing: 0, complete: true, match: false }, 21)).toBe('20, not 21');
    expect(rowWordsShort({ sum: 14, missing: 4, complete: false, match: false }, 21)).toBe('14, 4 left');
    const { line, pill } = longest();
    expect([...line].length).toBeLessThanOrEqual(SUM_LINE_CHARS);
    expect([...pill].length).toBeLessThanOrEqual(SUM_PILL_CHARS);
  });
});
