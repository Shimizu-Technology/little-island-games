/**
 * CC1.19 (#257): the optional five buttons on every buttons-ON Normal and Endless row of the spec's
 * framing table ("Exact reachable framing and cell sizes"), portrait and landscape. Each row's own
 * numbers are checked first, then every button: at least 44 pt each way, inside the screen and its
 * safe area, inside its bar or cluster, and clear of the hold's cells and carved walls, the Deck and Next
 * cards, the pier, the dock's other items, Finish, the first-bundle hint and the header. The same
 * checks run on the arena shapes the board really gets (no insets, the "controls" bar's 48 pt).
 * The buttons-ON Number Voyage rows belong to CC1.20, with its sum card.
 */
import { describe, expect, it } from 'vitest';
import { FRAME_CELLS, harborFraming, type HarborFraming, type HarborInsets, type HarborMode, type Rect } from '../src/arcade/games/canoe-cargo/three/view';
import { BUTTON_COUNT, BUTTON_MIN, buttonArea, buttonRects } from '../src/arcade/games/canoe-cargo/play/buttonLayout';
import { finishPlace, hintHeight, hintPlace } from '../src/arcade/games/canoe-cargo/play/layout';
import { CARGO_HINT } from '../src/arcade/games/canoe-cargo/play/words';

/** The framing table's buttons-ON Normal and Endless rows, with the devices' safe insets and header as tests/cargo-harbor-view.test.ts has them. */
type Row = {
  name: string; w: number; h: number; insets: HarborInsets; header: number;
  top: number; bottom: number; holdW: number; holdH: number; cell: string; flank?: number;
};
const ROWS: Row[] = [
  { name: 'compact phone portrait 375×667', w: 375, h: 667, insets: { top: 20, bottom: 0, left: 0, right: 0 }, header: 62, top: 166, bottom: 119, holdW: 246, holdH: 382, cell: '27.3' },
  { name: 'standard phone portrait 390×844', w: 390, h: 844, insets: { top: 47, bottom: 34, left: 0, right: 0 }, header: 62, top: 201, bottom: 163, holdW: 309, holdH: 480, cell: '34.3' },
  { name: 'large phone portrait 430×932', w: 430, h: 932, insets: { top: 59, bottom: 34, left: 0, right: 0 }, header: 62, top: 217, bottom: 185, holdW: 341, holdH: 530, cell: '37.9' },
  // The table's 80 pt top is the 24 pt status bar, a 54 pt header and the 2 pt gap.
  { name: 'iPad mini 6 landscape 1133×744', w: 1133, h: 744, insets: { top: 24, bottom: 20, left: 0, right: 0 }, header: 54, top: 80, bottom: 40, holdW: 401, holdH: 624, cell: '44.6', flank: 366 },
  { name: 'standard phone landscape 844×390', w: 844, h: 390, insets: { top: 0, bottom: 21, left: 59, right: 59 }, header: 62, top: 64, bottom: 18, holdW: 198, holdH: 308, cell: '22.0', flank: 323 },
  { name: 'compact phone landscape 667×375', w: 667, h: 375, insets: { top: 0, bottom: 0, left: 0, right: 0 }, header: 62, top: 64, bottom: 17, holdW: 189, holdH: 294, cell: '21.0', flank: 239 },
];
const MODES: HarborMode[] = ['normal', 'endless'];
/** The arena shapes the board really frames (play/layout tests' shapes), with no insets under the 48 pt bar. */
const ARENAS = [[375, 647], [375, 623], [390, 797], [430, 885], [744, 1113], [1133, 724], [844, 369], [667, 375]] as const;
const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

const EPS = 1e-6;
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width - EPS && b.x < a.x + a.width - EPS && a.y < b.y + b.height - EPS && b.y < a.y + a.height - EPS;
const inside = (a: Rect, b: Rect) => a.x >= b.x - EPS && a.y >= b.y - EPS && a.x + a.width <= b.x + b.width + EPS && a.y + a.height <= b.y + b.height + EPS;
const fmt = (r: Rect) => `${r.x.toFixed(1)},${r.y.toFixed(1)} ${r.width.toFixed(1)}×${r.height.toFixed(1)}`;

/** The first-bundle hint's box: its place, as tall as its words are at the largest text it allows. */
function hintBox(f: HarborFraming): Rect {
  const p = hintPlace(f), height = hintHeight(CARGO_HINT, p.width, p.scale);
  const y = p.top !== undefined ? p.top : f.height - p.bottom! - height;
  return { x: p.left, y, width: p.width, height };
}

/** Everything the buttons must stay clear of. */
function others(f: HarborFraming): [string, Rect][] {
  const frame = FRAME_CELLS * f.cell;
  const out: [string, Rect][] = [
    ['header', { x: 0, y: 0, width: f.width, height: f.top }],
    // The hold's cells and the carved walls beside them, rim to floor. The decorative hull under the floor is scenery the portrait bar may sit over.
    ['hold and its walls', { x: f.hold.x - frame, y: f.hold.y - frame, width: f.hold.width + 2 * frame, height: f.hold.height + frame }],
    ['hint', hintBox(f)],
  ];
  for (const item of f.items) if (item.id !== 'buttons') out.push([item.id, item.rect]);
  const finish = finishPlace(f);
  if (finish) out.push(['Finish', finish]);
  return out;
}

/** Every clipping check for one framing with the buttons on; returns the measurements. */
function check(f: HarborFraming, label: string) {
  const rects = buttonRects(f), area = buttonArea(f);
  expect(rects, label).not.toBeNull();
  expect(area, label).not.toBeNull();
  expect(rects!.length, label).toBe(BUTTON_COUNT);
  const safe = { x: f.insets.left, y: f.insets.top, width: f.width - f.insets.left - f.insets.right, height: f.height - f.insets.top - f.insets.bottom };
  expect(inside(area!, safe), `${label}: area ${fmt(area!)} in safe ${fmt(safe)}`).toBe(true);
  rects!.forEach((r, i) => {
    const at = `${label}: button ${i} ${fmt(r)}`;
    expect(r.width, at).toBeGreaterThanOrEqual(BUTTON_MIN);
    expect(r.height, at).toBeGreaterThanOrEqual(BUTTON_MIN);
    expect(inside(r, area!), `${at} in ${fmt(area!)}`).toBe(true);
    expect(inside(r, safe), at).toBe(true);
    rects!.forEach((o, j) => { if (j !== i) expect(overlaps(r, o), `${at} and button ${j}`).toBe(false); });
  });
  for (const [name, r] of others(f)) expect(overlaps(area!, r), `${label}: buttons ${fmt(area!)} and ${name} ${fmt(r)}`).toBe(false);
  // Finish and the hint stay inside the screen too, now that the bar shares the thumb zone.
  const finish = finishPlace(f);
  if (finish) expect(inside(finish, { x: 0, y: 0, width: f.width, height: f.height }), `${label}: Finish ${fmt(finish)}`).toBe(true);
  const hint = hintBox(f);
  expect(hint.y + hint.height, `${label}: hint`).toBeLessThanOrEqual(f.height + EPS);
  const under = f.height - f.insets.bottom - (area!.y + area!.height);
  return { area: area!, smallest: Math.min(...rects!.map((r) => Math.min(r.width, r.height))), under };
}

describe('the framing table\'s buttons-ON rows', () => {
  for (const row of ROWS) {
    for (const mode of MODES) {
      it(`${row.name}, ${mode}: matches the row and clips nothing`, () => {
        const f = harborFraming(row.w, row.h, row.insets, row.header, true, mode);
        // The row's own numbers.
        expect(f.cell.toFixed(1), row.name).toBe(row.cell);
        expect(Math.abs(f.hold.width - row.holdW), row.name).toBeLessThanOrEqual(1);
        expect(Math.abs(f.hold.height - row.holdH), row.name).toBeLessThanOrEqual(1);
        expect(Math.abs(f.hold.y - row.top), row.name).toBeLessThanOrEqual(1);
        expect(Math.abs(f.bottom - row.bottom), row.name).toBeLessThanOrEqual(1);
        if (row.flank !== undefined) expect(Math.abs(f.flank - row.flank), row.name).toBeLessThanOrEqual(1);
        const m = check(f, `${row.name} ${mode}`);
        if (f.orientation === 'portrait') {
          // One row of five across the bottom bar, with clear room under it.
          expect(m.area).toEqual(f.buttonBar);
          expect(m.under).toBeGreaterThanOrEqual(0);
          expect(new Set(buttonRects(f)!.map((r) => r.y)).size).toBe(1);
        } else {
          // Two rows in the right dock, beside the hold: the hold is the same as with the buttons off.
          const off = harborFraming(row.w, row.h, row.insets, row.header, false, mode);
          expect(f.hold).toEqual(off.hold);
          expect(m.area.x).toBeGreaterThan(f.hold.x + f.hold.width);
          expect(new Set(buttonRects(f)!.map((r) => r.y)).size).toBe(2);
        }
      });
    }
  }
  it('also clips nothing on iPad mini 6 landscape under the 62 pt phone header', () => {
    for (const mode of MODES) check(harborFraming(1133, 744, { top: 24, bottom: 20, left: 0, right: 0 }, 62, true, mode), `1133×744 62 pt ${mode}`);
  });
});

describe('the arena the board really frames', () => {
  for (const [w, h] of ARENAS) {
    it(`${w}×${h} under the 48 pt bar clips nothing, Normal and Free Play`, () => {
      for (const mode of MODES) check(harborFraming(w, h, NO_INSETS, 48, true, mode), `${w}×${h} ${mode}`);
    });
  }
  it('shows no buttons with "Show buttons" off', () => {
    for (const [w, h] of ARENAS) {
      const f = harborFraming(w, h, NO_INSETS, 48, false, 'normal');
      expect(buttonRects(f)).toBeNull();
      expect(buttonArea(f)).toBeNull();
    }
  });
});
