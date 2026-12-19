import { describe, expect, it } from 'vitest';
import {
  beachFraming,
  BALL_OVERHANG_U,
  BALL_R,
  courtToScreen,
  hudControls,
  placeScorePop,
  rectsOverlap,
  screenToCourt,
  type BeachFraming,
  type BeachMode,
  type LiveBall,
  type Rect,
} from '../src/arcade/games/beach-ball/play/framing';

/**
 * The spec's 12-row safe-area table (spec-beach-ball.md, "Safe-area framing arithmetic"), as printed.
 * Each row's rounded values are checked to the precision they are printed at. The three short
 * landscape rows hold for both Solo and two players, so each of them is checked in both modes.
 */
type Row = {
  readonly label: string;
  readonly w: number;
  readonly h: number;
  readonly top: number;
  readonly bottom: number;
  readonly modes: readonly BeachMode[];
  readonly scale: number;
  readonly court: readonly [number, number];
  readonly cover: readonly [number, number];
  readonly margins: readonly [number, number];
  /** Seat 0's clearance above the bottom safe edge, then the beach gap and paddle inset it adds up from. */
  readonly seat0: readonly [number, number, number];
  /** Seat 1's clearance below the top safe edge (or the solo bar), and its parts when the table prints them. */
  readonly seat1: readonly [number, number?, number?];
  readonly ballPaddle: readonly [number, number];
};

const TABLE: readonly Row[] = [
  { label: 'compact phone portrait', w: 375, h: 667, top: 20, bottom: 0, modes: ['solo'], scale: 0.978, court: [352, 587], cover: [93.9, 88.0], margins: [11.4, 11.4], seat0: [75.6, 12, 63.6], seat1: [63.6], ballPaddle: [27.4, 84.1] },
  { label: 'compact phone portrait', w: 375, h: 667, top: 20, bottom: 0, modes: ['together'], scale: 0.855, court: [308, 513], cover: [82.1, 76.9], margins: [8.0, 59.0], seat0: [132.5, 76.9, 55.6], seat1: [112.5, 56.9, 55.6], ballPaddle: [24.0, 73.6] },
  { label: 'standard phone portrait', w: 390, h: 844, top: 47, bottom: 34, modes: ['solo'], scale: 1.039, court: [374, 623], cover: [95.9, 73.9], margins: [8.0, 8.0], seat0: [113.4, 45.8, 67.5], seat1: [113.4], ballPaddle: [29.1, 89.3] },
  { label: 'standard phone portrait', w: 390, h: 844, top: 47, bottom: 34, modes: ['together'], scale: 0.896, court: [323, 538], cover: [82.7, 63.7], margins: [8.0, 59.4], seat0: [177.4, 119.2, 58.3], seat1: [164.4, 106.2, 58.3], ballPaddle: [25.1, 77.1] },
  { label: 'large phone portrait', w: 430, h: 932, top: 59, bottom: 34, modes: ['solo'], scale: 1.15, court: [414, 690], cover: [96.3, 74.0], margins: [8.0, 8.0], seat0: [125.2, 50.5, 74.8], seat1: [125.2], ballPaddle: [32.2, 98.9] },
  { label: 'large phone portrait', w: 430, h: 932, top: 59, bottom: 34, modes: ['together'], scale: 1.005, court: [362, 603], cover: [84.1, 64.7], margins: [8.0, 60.3], seat0: [195.9, 130.6, 65.3], seat1: [170.9, 105.6, 65.3], ballPaddle: [28.1, 86.4] },
  { label: 'iPad mini 6 portrait', w: 744, h: 1133, top: 24, bottom: 20, modes: ['together'], scale: 1.808, court: [651, 1085], cover: [87.5, 95.8], margins: [24.5, 68.5], seat0: [121.5, 4.0, 117.5], seat1: [117.5, 0, 117.5], ballPaddle: [50.6, 155.5] },
  { label: 'iPad 10.9 portrait', w: 820, h: 1180, top: 24, bottom: 20, modes: ['together'], scale: 1.887, court: [679, 1132], cover: [82.8, 95.9], margins: [70.4, 70.4], seat0: [126.6, 4.0, 122.6], seat1: [122.6, 0, 122.6], ballPaddle: [52.8, 162.3] },
  { label: 'iPad mini 6 landscape', w: 1133, h: 744, top: 24, bottom: 20, modes: ['together'], scale: 1.16, court: [418, 696], cover: [36.9, 93.5], margins: [357.7, 357.7], seat0: [79.4, 4.0, 75.4], seat1: [75.4, 0, 75.4], ballPaddle: [32.5, 99.8] },
  { label: 'compact phone landscape', w: 667, h: 375, top: 0, bottom: 0, modes: ['solo', 'together'], scale: 0.625, court: [225, 375], cover: [33.7, 100.0], margins: [221.0, 221.0], seat0: [40.6, 0, 40.6], seat1: [40.6, 0, 40.6], ballPaddle: [17.5, 53.8] },
  { label: 'standard phone landscape', w: 844, h: 390, top: 0, bottom: 21, modes: ['solo', 'together'], scale: 0.58, court: [209, 348], cover: [24.7, 89.2], margins: [317.6, 317.6], seat0: [37.7, 0, 37.7], seat1: [58.7, 21, 37.7], ballPaddle: [16.2, 49.9] },
  { label: 'large phone landscape', w: 932, h: 430, top: 0, bottom: 21, modes: ['solo', 'together'], scale: 0.647, court: [233, 388], cover: [25.0, 90.2], margins: [349.6, 349.6], seat0: [42.0, 0, 42.0], seat1: [63.0, 21, 42.0], ballPaddle: [18.1, 55.6] },
];

/** Every row and mode the table lists, framed. */
const VIEWPORTS = TABLE.flatMap((row) => row.modes.map((mode) => ({ row, mode, f: beachFraming(row.w, row.h, { top: row.top, bottom: row.bottom }, mode) })));

/** Equal at the precision the table prints `printed` at. */
function asPrinted(value: number, printed: number, decimals: number, tag: string) {
  expect(Math.abs(value - printed), `${tag}: ${value} printed as ${printed}`).toBeLessThanOrEqual(0.5 * 10 ** -decimals + 1e-9);
}

/**
 * One drawn ball: its height on the arc (0..18 u) sets both its visual scale (1.00 to 1.16) and its
 * sun-vector shift (0 to 6 u), and the sun vector can point any way. The ball is drawn under the HUD
 * and clipped at both goal lines, where the splash replaces it.
 */
type DrawnBall = { readonly cx: number; readonly cy: number; readonly r: number };

function drawnBalls(f: BeachFraming, ball: LiveBall): DrawnBall[] {
  const out: DrawnBall[] = [];
  for (const alt of [0, 4.5, 9, 13.5, 18]) {
    const scale = 1 + 0.16 * (alt / 18);
    const shift = (alt / 18) * 6;
    const directions = shift === 0 ? 1 : 16;
    for (let k = 0; k < directions; k++) {
      const a = (k / directions) * Math.PI * 2;
      const c = courtToScreen(f, ball.x + Math.cos(a) * shift, ball.y + Math.sin(a) * shift);
      out.push({ cx: c.x, cy: c.y, r: BALL_R * scale * f.scale });
    }
  }
  return out;
}

/** True when a rectangle grown by `gap` pt shares any area with the drawn ball clipped to the court's ends. */
function touchesDrawnBall(f: BeachFraming, r: Rect, ball: DrawnBall, gap: number): boolean {
  const x0 = r.x - gap, x1 = r.x + r.width + gap;
  const y0 = Math.max(r.y - gap, f.court.y), y1 = Math.min(r.y + r.height + gap, f.court.y + f.court.height);
  if (y1 <= y0) return false;
  const nx = Math.min(x1, Math.max(x0, ball.cx));
  const ny = Math.min(y1, Math.max(y0, ball.cy));
  return Math.hypot(ball.cx - nx, ball.cy - ny) < ball.r - 1e-9;
}

/** Every HUD item the right-rail fixture checks, with its name. */
function namedHud(f: BeachFraming): [string, Rect][] {
  const items: [string, Rect][] = [
    ['Pause', f.hud.pause],
    ['Seat 0 score', f.hud.scores.seat0],
    ['Seat 1 score', f.hud.scores.seat1],
  ];
  if (f.hud.back) items.push(['Back', f.hud.back]);
  if (f.hud.finish) items.push(['Finish', f.hud.finish]);
  items.push(['Count', f.hud.count]);
  f.hud.matchPoint.forEach((r, i) => items.push([`Match point ${i}`, r]));
  return items;
}

const EPS = 1e-6;

describe('Beach Ball safe-area framing table', () => {
  it('reproduces every row of the spec table, both seats, in every listed mode', () => {
    expect(VIEWPORTS).toHaveLength(15);
    for (const { row, mode, f } of VIEWPORTS) {
      const tag = `${row.label} ${mode}`;
      asPrinted(f.scale, row.scale, 3, `${tag} scale`);
      asPrinted(f.court.width, row.court[0], 0, `${tag} court width`);
      asPrinted(f.court.height, row.court[1], 0, `${tag} court height`);
      asPrinted((100 * f.court.width) / row.w, row.cover[0], 1, `${tag} width coverage`);
      asPrinted((100 * f.court.height) / row.h, row.cover[1], 1, `${tag} height coverage`);
      asPrinted(f.leftMargin, row.margins[0], 1, `${tag} left margin`);
      asPrinted(f.rightMargin, row.margins[1], 1, `${tag} right margin`);
      asPrinted(f.seat0.clearance, row.seat0[0], 1, `${tag} Seat 0 clearance`);
      asPrinted(f.seat0.endGap, row.seat0[1], 1, `${tag} Seat 0 beach gap`);
      asPrinted(f.seat0.paddleInset, row.seat0[2], 1, `${tag} Seat 0 paddle inset`);
      asPrinted(f.seat1.clearance, row.seat1[0], 1, `${tag} Seat 1 clearance`);
      if (row.seat1[1] !== undefined) asPrinted(f.seat1.endGap, row.seat1[1], 1, `${tag} Seat 1 beach gap`);
      if (row.seat1[2] !== undefined) asPrinted(f.seat1.paddleInset, row.seat1[2], 1, `${tag} Seat 1 paddle inset`);
      asPrinted(28 * f.scale, row.ballPaddle[0], 1, `${tag} ball diameter`);
      asPrinted(86 * f.scale, row.ballPaddle[1], 1, `${tag} paddle width`);
      // The parts the table prints add up to the clearance it prints.
      expect(Math.abs(f.seat0.endGap + f.seat0.paddleInset - f.seat0.clearance)).toBeLessThan(EPS);
      expect(Math.abs(f.seat1.endGap + f.seat1.paddleInset - f.seat1.clearance)).toBeLessThan(EPS);
    }
  });

  it('matches the arithmetic check on compact phone two-player portrait', () => {
    const f = beachFraming(375, 667, { top: 20, bottom: 0 }, 'together');
    expect(f.layout).toBe('end-pad');
    expect(f.topReserved).toBe(20);
    expect(f.availH).toBe(627);
    asPrinted(f.scale, 0.855, 3, 'scale');
    asPrinted(f.court.x, 8.0, 1, 'court left');
    asPrinted(f.court.x + f.court.width, 316.0, 1, 'court right');
    asPrinted(f.court.y, 76.9, 1, 'court top');
    asPrinted(f.court.y + f.court.height, 590.1, 1, 'court bottom');
    asPrinted(f.rightMargin, 59.0, 1, 'right rail');
    asPrinted(f.overhang, 7.0, 1, 'drawn ball overhang');
    asPrinted(f.court.x + f.court.width + f.overhang, 323.0, 1, 'drawn ball reach');
    asPrinted(f.hud.pause.x, 327.0, 1, 'Pause left');
    asPrinted(f.hud.pause.x + f.hud.pause.width, 371.0, 1, 'Pause right');
    asPrinted(f.seat0.paddleY, 534.5, 1, 'Seat 0 paddle');
    asPrinted(f.seat1.paddleY, 132.5, 1, 'Seat 1 paddle');
  });

  it('keeps the full-bleed camera bounds on the screen edges and maps touches back to the court', () => {
    for (const { row, mode, f } of VIEWPORTS) {
      const tag = `${row.label} ${mode}`;
      const topLeft = courtToScreen(f, f.view.left, f.view.top);
      const bottomRight = courtToScreen(f, f.view.right, f.view.bottom);
      expect(Math.abs(topLeft.x) + Math.abs(topLeft.y), tag).toBeLessThan(EPS);
      expect(Math.abs(bottomRight.x - row.w) + Math.abs(bottomRight.y - row.h), tag).toBeLessThan(EPS);
      // The camera keeps the court's 0.6 aspect, so it never stretches the beach.
      expect(Math.abs((f.view.right - f.view.left) / (f.view.bottom - f.view.top) - row.w / row.h), tag).toBeLessThan(EPS);
      const onScreen = courtToScreen(f, 123, 456);
      const p = screenToCourt(f, onScreen.x, onScreen.y);
      expect(Math.abs(p.x - 123) + Math.abs(p.y - 456), tag).toBeLessThan(EPS);
    }
  });
});

describe('Beach Ball right beach rail', () => {
  it('reserves the rail only where symmetric framing leaves too little, and always fits 44 + 4 + 4 + 8.24 u', () => {
    const reserved = VIEWPORTS.filter((v) => v.f.railReserved).map((v) => `${v.row.label} ${v.mode}`);
    expect(reserved).toEqual([
      'compact phone portrait together',
      'standard phone portrait together',
      'large phone portrait together',
      'iPad mini 6 portrait together',
    ]);
    for (const { row, mode, f } of VIEWPORTS.filter((v) => v.mode === 'together')) {
      const tag = `${row.label} ${mode}`;
      expect(Math.abs(f.railNeeded - (44 + 4 + 4 + BALL_OVERHANG_U * f.scale)), tag).toBeLessThan(EPS);
      expect(f.rightMargin, tag).toBeGreaterThanOrEqual(f.railNeeded - EPS);
    }
    const mini = beachFraming(744, 1133, { top: 24, bottom: 20 }, 'together');
    asPrinted(mini.railNeeded, 66.9, 1, 'iPad mini 6 portrait rail needed');
    asPrinted(mini.leftMargin, 24.5, 1, 'iPad mini 6 portrait left');
    asPrinted(mini.rightMargin, 68.5, 1, 'iPad mini 6 portrait right');
    // Symmetric framing alone would have left the iPad mini only 46.5 pt on the right.
    asPrinted((744 - mini.court.width) / 2, 46.5, 1, 'iPad mini 6 portrait symmetric margin');
    asPrinted(beachFraming(820, 1180, { top: 24, bottom: 20 }, 'together').railNeeded, 67.5, 1, 'iPad 10.9 rail needed');
    asPrinted(BALL_OVERHANG_U, 8.24, 2, 'drawn ball overhang');
  });

  it('pins Pause and the rotated scores just past the drawn ball, 4 pt from the edge, at 40-60% height', () => {
    for (const { row, mode, f } of VIEWPORTS.filter((v) => v.mode === 'together')) {
      const tag = `${row.label} ${mode}`;
      const courtRight = f.court.x + f.court.width;
      const x0 = courtRight + 4 + BALL_OVERHANG_U * f.scale;
      for (const item of [f.hud.pause, f.hud.scores.seat0, f.hud.scores.seat1]) {
        expect(Math.abs(item.x - x0), tag).toBeLessThan(EPS);
        expect(item.width, tag).toBe(44);
        expect(item.x + item.width, tag).toBeLessThanOrEqual(row.w - 4 + EPS);
      }
      expect(f.hud.pause.height, tag).toBe(44);
      expect(f.hud.pause.y, tag).toBeGreaterThanOrEqual(0.4 * row.h);
      expect(f.hud.pause.y + 44, tag).toBeLessThanOrEqual(0.6 * row.h);
      expect(f.hud.scores.seat0.rotation).toBe(90);
      expect(f.hud.scores.seat1.rotation).toBe(90);
      // Seat 1's score sits above Pause and Seat 0's below it, with no overlap.
      expect(f.hud.scores.seat1.y + f.hud.scores.seat1.height, tag).toBeLessThanOrEqual(f.hud.pause.y - 4 + EPS);
      expect(f.hud.scores.seat0.y, tag).toBeGreaterThanOrEqual(f.hud.pause.y + 44 + 4 - EPS);
      if (f.layout === 'end-pad') {
        // Portrait and iPad bands are tall enough for the scores to stay inside 40-60% of the height.
        expect(f.hud.scores.seat1.y, tag).toBeGreaterThanOrEqual(0.4 * row.h - EPS);
        expect(f.hud.scores.seat0.y + f.hud.scores.seat0.height, tag).toBeLessThanOrEqual(0.6 * row.h + EPS);
      }
      expect(f.hud.back, tag).toBeNull();
      expect(f.hud.finish, tag).toBeNull();
    }
  });
});

describe('Beach Ball HUD reservations', () => {
  it('keeps the solo top bar strictly above the court and holds every solo control inside it', () => {
    for (const { row, mode, f } of VIEWPORTS.filter((v) => v.f.layout === 'top-bar')) {
      const tag = `${row.label} ${mode}`;
      expect(f.topReserved, tag).toBe(row.top + 48);
      expect(f.bottomReserved, tag).toBe(Math.max(row.bottom, 12));
      expect(f.availW, tag).toBe(row.w - 16);
      expect(Math.abs(f.scale - Math.min((row.w - 16) / 360, f.availH / 600)), tag).toBeLessThan(EPS);
      const bar = f.hud.topBar!;
      expect(bar.y + bar.height, tag).toBeLessThanOrEqual(f.court.y + EPS);
      for (const [name, item] of namedHud(f)) {
        expect(rectsOverlap(item, bar) && item.y >= bar.y - EPS && item.y + item.height <= bar.y + bar.height + EPS, `${tag} ${name} in bar`).toBe(true);
        expect(item.y + item.height, `${tag} ${name}`).toBeLessThanOrEqual(f.court.y - 4 + EPS);
        expect(item.x, `${tag} ${name}`).toBeGreaterThanOrEqual(4);
        expect(item.x + item.width, `${tag} ${name}`).toBeLessThanOrEqual(row.w - 4);
      }
      expect(f.hud.back).not.toBeNull();
      expect(f.hud.finish).not.toBeNull();
    }
  });

  it('moves every control into the side beach margins on short landscape and keeps the full court height', () => {
    const short = VIEWPORTS.filter((v) => v.row.h <= 450);
    expect(short.every((v) => v.f.layout === 'side-hud')).toBe(true);
    for (const { row, mode, f } of short) {
      const tag = `${row.label} ${mode}`;
      const end = Math.max(row.top, row.bottom);
      expect(f.topReserved, tag).toBe(end);
      expect(f.bottomReserved, tag).toBe(end);
      expect(Math.abs(f.court.height - (row.h - 2 * end)), tag).toBeLessThan(EPS);
      const { left, right } = f.hud.sideMargins!;
      expect(left.x + left.width, tag).toBeLessThanOrEqual(f.court.x - f.overhang - 4 + EPS);
      expect(right.x, tag).toBeGreaterThanOrEqual(f.court.x + f.court.width + f.overhang + 4 - EPS);
      for (const [name, item] of namedHud(f)) {
        const inLeft = item.x >= left.x - EPS && item.x + item.width <= left.x + left.width + EPS;
        const inRight = item.x >= right.x - EPS && item.x + item.width <= right.x + right.width + EPS;
        expect(inLeft || inRight, `${tag} ${name} in a side margin`).toBe(true);
        expect(item.y, `${tag} ${name}`).toBeGreaterThanOrEqual(row.top);
        expect(item.y + item.height, `${tag} ${name}`).toBeLessThanOrEqual(row.h - row.bottom + EPS);
      }
      if (mode === 'together') expect(f.hud.pause.x, `${tag} Pause pinned right`).toBeGreaterThan(f.court.x + f.court.width);
    }
  });

  it('never lets two HUD controls overlap', () => {
    for (const { row, mode, f } of VIEWPORTS) {
      const items = namedHud(f);
      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          // In the solo top bar, Counting Coast's subtitle and Match point take turns in one row.
          if (f.layout === 'top-bar' && items[i][0] === 'Count' && items[j][0].startsWith('Match point')) {
            expect(items[i][1], row.label).toEqual(items[j][1]);
            continue;
          }
          expect(rectsOverlap(items[i][1], items[j][1]), `${row.label} ${mode}: ${items[i][0]} and ${items[j][0]}`).toBe(false);
        }
      }
    }
  });

  it('keeps Match point strictly outside the court on every viewport', () => {
    for (const { row, mode, f } of VIEWPORTS) {
      expect(f.hud.matchPoint.length, `${row.label} ${mode}`).toBeGreaterThan(0);
      for (const r of f.hud.matchPoint) {
        expect(r.width * r.height, `${row.label} ${mode}`).toBeGreaterThan(0);
        expect(rectsOverlap(r, f.court), `${row.label} ${mode}`).toBe(false);
      }
    }
    // Two-player phone portrait shows one banner past each end, the top one turned to face Seat 1.
    const compact = beachFraming(375, 667, { top: 20, bottom: 0 }, 'together');
    expect(compact.hud.matchPoint.map((r) => r.rotation)).toEqual([0, 180]);
    expect(compact.hud.matchPoint[0].y).toBeGreaterThanOrEqual(compact.court.y + compact.court.height + 4 - EPS);
    expect(compact.hud.matchPoint[1].y + compact.hud.matchPoint[1].height).toBeLessThanOrEqual(compact.court.y - 4 + EPS);
  });

  it('gives Counting Coast\'s subtitle a readable place outside the court on every viewport, turned with the scores for two players', () => {
    for (const { row, mode, f } of VIEWPORTS) {
      const tag = `${row.label} ${mode}`, r = f.hud.count, length = r.rotation === 90 ? r.height : r.width, thick = r.rotation === 90 ? r.width : r.height;
      expect(r.rotation, tag).toBe(mode === 'together' ? 90 : 0);
      expect(length, tag).toBeGreaterThanOrEqual(80);
      expect(thick, tag).toBeGreaterThanOrEqual(18);
      expect(rectsOverlap(r, f.court), tag).toBe(false);
      expect(r.y, tag).toBeGreaterThanOrEqual(row.top - EPS);
      expect(r.y + r.height, tag).toBeLessThanOrEqual(row.h - row.bottom + EPS);
      expect(r.x + r.width, tag).toBeLessThanOrEqual(row.w - 4 + EPS);
    }
  });
});

describe('Beach Ball live-ball fixtures', () => {
  it('keeps every HUD item 4 pt clear of a drawn ball sweeping the right rail on all 12 viewports', () => {
    expect(sweepWall(346)).toBeGreaterThan(100_000);
  });

  it('keeps every HUD item 4 pt clear of a drawn ball sweeping the left wall on all 12 viewports', () => {
    // The Match point banner sits in the left margin on the wide iPad and landscape screens.
    expect(sweepWall(14)).toBeGreaterThan(100_000);
  });

  function sweepWall(wallX: number): number {
    let checks = 0;
    for (const { row, mode, f } of VIEWPORTS) {
      const items = namedHud(f);
      // The sweep runs past both goal lines too, where the ball is clipped and the splash takes over.
      for (let y = -20; y <= 620; y += 2) {
        for (const drawn of drawnBalls(f, { x: wallX, y })) {
          for (const [name, item] of items) {
            checks++;
            if (touchesDrawnBall(f, item, drawn, 4)) {
              throw new Error(`${row.label} ${mode}: ${name} within 4 pt of the drawn ball at x = ${wallX}, y = ${y}`);
            }
          }
        }
      }
    }
    return checks;
  }

  it('routes every touch inside the court to the paddle, never to Pause or another control', () => {
    for (const { row, mode, f } of VIEWPORTS) {
      for (const [name, item] of namedHud(f)) {
        expect(rectsOverlap(item, f.court), `${row.label} ${mode}: ${name}`).toBe(false);
      }
      for (const control of hudControls(f.hud)) {
        const centre = screenToCourt(f, control.x + control.width / 2, control.y + control.height / 2);
        const inside = centre.x >= 0 && centre.x <= 360 && centre.y >= 0 && centre.y <= 600;
        expect(inside, `${row.label} ${mode}`).toBe(false);
      }
    }
  });

  it('keeps the score pop and Match point clear of Ball 2 passing the paddle while Ball 1 scores', () => {
    const counts = { show: 0, defer: 0 };
    const where = new Set<string>();
    for (const { row, mode, f } of VIEWPORTS) {
      for (const seat of [0, 1] as const) {
        const [y0, y1] = seat === 0 ? [511, 614] : [-14, 89];
        for (const splashX of [14, 44, 120, 180, 240, 316, 346]) {
          for (let x = 14; x <= 346; x += 6) {
            for (let y = y0; y <= y1; y += 6) {
              const ball2 = { x, y };
              const pop = placeScorePop(f, { seat, splashX }, [ball2]);
              const tag = `${row.label} ${mode} seat ${seat} splash ${splashX} ball 2 at (${x}, ${y})`;
              if (pop.kind === 'defer') {
                counts.defer++;
                continue;
              }
              counts.show++;
              where.add(pop.where);
              for (const drawn of drawnBalls(f, ball2)) {
                if (touchesDrawnBall(f, pop.rect, drawn, 0)) throw new Error(`${tag}: pop covers Ball 2`);
              }
              for (const control of hudControls(f.hud)) {
                if (rectsOverlap(control, pop.rect)) throw new Error(`${tag}: pop covers a control`);
              }
              expect(pop.rect.x).toBeGreaterThanOrEqual(4 - EPS);
              expect(pop.rect.x + pop.rect.width).toBeLessThanOrEqual(row.w - 4 + EPS);
            }
          }
          for (const banner of f.hud.matchPoint) {
            for (let x = 14; x <= 346; x += 6) {
              for (let y = y0; y <= y1; y += 3) {
                for (const drawn of drawnBalls(f, { x, y })) {
                  if (touchesDrawnBall(f, banner, drawn, 0)) throw new Error(`${row.label} ${mode}: Match point covers Ball 2`);
                }
              }
            }
          }
        }
      }
    }
    // One passing ball can block the pop's own spot and one lane, but never the other lane too.
    expect(counts.show).toBeGreaterThan(0);
    expect(counts.defer).toBe(0);
    expect([...where].sort()).toEqual(['end-band', 'lane', 'surf']);
  });

  it('places pops past the court end on two-player phone portrait and in the surf band where the court fills its ends', () => {
    const phone = beachFraming(375, 667, { top: 20, bottom: 0 }, 'together');
    const bottom = placeScorePop(phone, { seat: 0, splashX: 200 }, []);
    const top = placeScorePop(phone, { seat: 1, splashX: 200 }, []);
    expect(bottom.kind === 'show' && bottom.where === 'end-band' && Math.abs(bottom.rect.y - (phone.court.y + phone.court.height + 4)) < EPS).toBe(true);
    expect(top.kind === 'show' && top.where === 'end-band' && top.rotation === 180 && Math.abs(top.rect.y + top.rect.height - (phone.court.y - 4)) < EPS).toBe(true);

    for (const [w, h, t, b, mode] of [[375, 667, 20, 0, 'solo'], [744, 1133, 24, 20, 'together'], [667, 375, 0, 0, 'together']] as const) {
      const f = beachFraming(w, h, { top: t, bottom: b }, mode);
      for (const seat of [0, 1] as const) {
        const pop = placeScorePop(f, { seat, splashX: 0 }, []);
        expect(pop.kind).toBe('show');
        if (pop.kind !== 'show') continue;
        expect(pop.where).toBe('surf');
        const centre = screenToCourt(f, pop.rect.x + pop.rect.width / 2, pop.rect.y + pop.rect.height / 2);
        // The splash at x = 0 clamps to x = 44, and the pop sits at y = 576 or 24.
        expect(Math.abs(centre.x - 44)).toBeLessThan(EPS);
        expect(Math.abs(centre.y - (seat === 0 ? 576 : 24))).toBeLessThan(EPS);
      }
    }
  });

  it('shifts to the opposite lane when a ball crosses the pop, and defers until the balls leave', () => {
    const f = beachFraming(744, 1133, { top: 24, bottom: 20 }, 'together');
    const lane = placeScorePop(f, { seat: 0, splashX: 180 }, [{ x: 180, y: 576 }]);
    expect(lane.kind === 'show' && lane.where === 'lane').toBe(true);

    // The iPad mini's margins are too narrow for a pop, so blocking the spot and both lanes defers it.
    const blocked = [{ x: 56, y: 576 }, { x: 304, y: 576 }];
    expect(placeScorePop(f, { seat: 0, splashX: 56 }, blocked).kind).toBe('defer');
    // On short landscape the same two balls send the pop into the wide side beach margin instead.
    const wide = beachFraming(667, 375, { top: 0, bottom: 0 }, 'together');
    const margin = placeScorePop(wide, { seat: 0, splashX: 56 }, blocked);
    expect(margin.kind === 'show' && margin.where === 'margin' && !rectsOverlap(margin.rect, wide.court)).toBe(true);
    // The pop waits with no time limit and shows on the first frame the balls have moved clear.
    let frames = 0;
    let shown = placeScorePop(f, { seat: 0, splashX: 56 }, blocked);
    while (shown.kind === 'defer' && frames < 600) {
      frames++;
      const moved = blocked.map((b) => ({ x: b.x, y: b.y - frames * (92 / 60) }));
      shown = placeScorePop(f, { seat: 0, splashX: 56 }, moved);
    }
    expect(shown.kind).toBe('show');
    expect(frames).toBeGreaterThan(0);
  });
});
