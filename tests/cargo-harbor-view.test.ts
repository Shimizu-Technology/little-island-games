import { describe, expect, it } from 'vitest';
import { OrthographicCamera, Vector3 } from 'three';
import {
  applyHarborCamera,
  cellToWorld,
  COS_PITCH,
  DOCK_BAND_MAX_PT,
  DOCK_BAND_MIN_PT,
  harborCameraPose,
  harborFraming,
  HOLD_COLS,
  HOLD_ROWS,
  ROW_STRETCH,
  screenToGrid,
  screenToWorld,
  SUM_BAND_PT,
  THUMB_RANGE,
  worldToScreen,
  type HarborFraming,
  type HarborInsets,
  type HarborMode,
  type Rect,
} from '../src/arcade/games/canoe-cargo/three/view';

/** Devices of the spec's framing table, with their real safe insets (pt). 844 x 390 uses the spec's 59 pt notch. */
const DEVICES = {
  '375x667': { w: 375, h: 667, insets: { top: 20, bottom: 0, left: 0, right: 0 } },
  '390x844': { w: 390, h: 844, insets: { top: 47, bottom: 34, left: 0, right: 0 } },
  '430x932': { w: 430, h: 932, insets: { top: 59, bottom: 34, left: 0, right: 0 } },
  '744x1133': { w: 744, h: 1133, insets: { top: 24, bottom: 20, left: 0, right: 0 } },
  '1133x744': { w: 1133, h: 744, insets: { top: 24, bottom: 20, left: 0, right: 0 } },
  '844x390': { w: 844, h: 390, insets: { top: 0, bottom: 21, left: 59, right: 59 } },
  '667x375': { w: 667, h: 375, insets: { top: 0, bottom: 0, left: 0, right: 0 } },
} as const satisfies Record<string, { w: number; h: number; insets: HarborInsets }>;
type DeviceId = keyof typeof DEVICES;

/** The header ArcadeScreen measures on phones. */
const HEADER = 62;

/**
 * The spec's framing table, one entry per row (spec-canoe-cargo.md, "Exact reachable framing and cell
 * sizes"). `top` is the "Top header + dock" sum, `bottom` the thumb zone (plus `sum` in portrait Number
 * Voyage), and `cell` is printed to 0.1 pt exactly as the table prints it.
 */
type Row = {
  device: DeviceId; mode: 'normal' | 'number-voyage'; buttons: boolean[];
  top: number; bottom: number; sum?: number; holdW: number; holdH: number; covW: number; covH: number; cell: string;
  flank?: number; thumb?: number; header?: number;
};
const TABLE: Row[] = [
  { device: '375x667', mode: 'normal', buttons: [false], top: 166, bottom: 77, holdW: 273, holdH: 424, covW: 72.7, covH: 63.6, cell: '30.3', thumb: 11.5 },
  { device: '375x667', mode: 'number-voyage', buttons: [false], top: 166, bottom: 76, sum: 44, holdW: 245, holdH: 381, covW: 65.3, covH: 57.1, cell: '27.2' },
  { device: '375x667', mode: 'normal', buttons: [true], top: 166, bottom: 119, holdW: 246, holdH: 382, covW: 65.5, covH: 57.3, cell: '27.3' },
  { device: '375x667', mode: 'number-voyage', buttons: [true], top: 166, bottom: 119, sum: 44, holdW: 217, holdH: 338, covW: 57.9, covH: 50.7, cell: '24.1' },
  { device: '390x844', mode: 'normal', buttons: [false], top: 201, bottom: 135, holdW: 327, holdH: 508, covW: 83.7, covH: 60.2, cell: '36.3', thumb: 16.0 },
  { device: '390x844', mode: 'number-voyage', buttons: [false], top: 201, bottom: 135, sum: 44, holdW: 298, holdH: 464, covW: 76.5, covH: 55.0, cell: '33.1' },
  { device: '390x844', mode: 'normal', buttons: [true], top: 201, bottom: 163, holdW: 309, holdH: 480, covW: 79.1, covH: 56.9, cell: '34.3' },
  { device: '430x932', mode: 'normal', buttons: [false], top: 217, bottom: 155, holdW: 360, holdH: 560, covW: 83.7, covH: 60.1, cell: '40.0', thumb: 16.6 },
  { device: '430x932', mode: 'number-voyage', buttons: [false], top: 217, bottom: 155, sum: 44, holdW: 332, holdH: 516, covW: 77.1, covH: 55.4, cell: '36.9' },
  { device: '430x932', mode: 'normal', buttons: [true], top: 217, bottom: 185, holdW: 341, holdH: 530, covW: 79.2, covH: 56.9, cell: '37.9' },
  { device: '744x1133', mode: 'normal', buttons: [false], top: 198, bottom: 155, holdW: 501, holdH: 780, covW: 67.4, covH: 68.8, cell: '55.7', thumb: 13.7 },
  // iPad landscape: the table's 80 pt top is the 24 pt status bar, a 54 pt header and the 2 pt gap.
  { device: '1133x744', mode: 'normal', buttons: [false, true], top: 80, bottom: 40, holdW: 401, holdH: 624, covW: 35.4, covH: 83.9, cell: '44.6', flank: 366, header: 54 },
  { device: '1133x744', mode: 'number-voyage', buttons: [false, true], top: 80, bottom: 40, holdW: 401, holdH: 624, covW: 35.4, covH: 83.9, cell: '44.6', flank: 366, header: 54 },
  { device: '844x390', mode: 'normal', buttons: [false, true], top: 64, bottom: 18, holdW: 198, holdH: 308, covW: 23.5, covH: 79.0, cell: '22.0', flank: 323 },
  { device: '844x390', mode: 'number-voyage', buttons: [false, true], top: 64, bottom: 18, holdW: 198, holdH: 308, covW: 23.5, covH: 79.0, cell: '22.0', flank: 323 },
  { device: '667x375', mode: 'normal', buttons: [false, true], top: 64, bottom: 17, holdW: 189, holdH: 294, covW: 28.3, covH: 78.4, cell: '21.0', flank: 239 },
  { device: '667x375', mode: 'number-voyage', buttons: [false, true], top: 64, bottom: 17, holdW: 189, holdH: 294, covW: 28.3, covH: 78.4, cell: '21.0', flank: 239 },
];

const frame = (id: DeviceId, buttons: boolean, mode: HarborMode, header = HEADER) => {
  const d = DEVICES[id];
  return harborFraming(d.w, d.h, d.insets, header, buttons, mode);
};

/** The table prints points whole, with each step rounded: agree within a point. */
const pt = (actual: number, expected: number, label: string) => expect(Math.abs(actual - expected), `${label}: ${actual.toFixed(2)} vs ${expected}`).toBeLessThanOrEqual(1);
/** Coverage is printed to 0.1%. */
const pct = (actual: number, expected: number, label: string) => expect(Math.abs(actual * 100 - expected), `${label}: ${(actual * 100).toFixed(2)}% vs ${expected}%`).toBeLessThanOrEqual(0.15);

const inside = (r: Rect, outer: Rect, slack = 1e-6) =>
  r.x >= outer.x - slack && r.y >= outer.y - slack && r.x + r.width <= outer.x + outer.width + slack && r.y + r.height <= outer.y + outer.height + slack;
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe('Canoe Cargo harbor framing: every row of the spec framing table', () => {
  for (const row of TABLE) {
    for (const buttons of row.buttons) {
      it(`${row.device} ${row.mode} buttons ${buttons ? 'ON' : 'OFF'}`, () => {
        const f = frame(row.device, buttons, row.mode, row.header ?? HEADER);
        const label = `${row.device} ${row.mode} ${buttons ? 'ON' : 'OFF'}`;
        expect(f.cell.toFixed(1), `${label} cell ${f.cell}`).toBe(row.cell);
        pt(f.top + f.dockBand, row.top, `${label} header + dock`);
        pt(f.bottom, row.bottom, `${label} bottom`);
        if (row.sum !== undefined) {
          expect(f.sumBand?.height).toBe(row.sum);
          expect(f.sumBand?.y).toBeCloseTo(f.hold.y + f.hold.height, 9);
        } else expect(f.sumBand).toBeNull();
        pt(f.hold.width, row.holdW, `${label} hold width`);
        pt(f.hold.height, row.holdH, `${label} hold height`);
        pct(f.coverageW, row.covW, `${label} width coverage`);
        pct(f.coverageH, row.covH, `${label} height coverage`);
        if (row.flank !== undefined) pt(f.flank, row.flank, `${label} flank`);
        if (row.thumb !== undefined) expect(Math.abs((f.bottom / f.height) * 100 - row.thumb), `${label} thumb share`).toBeLessThanOrEqual(0.15);
        // Everything adds up to the screen height.
        expect(f.top + f.dockBand + f.hold.height + (f.sumBand?.height ?? 0) + f.bottom).toBeCloseTo(f.height, 9);
        // Exact squares: 9 cells across, 14 down, one size.
        expect(f.hold.width / HOLD_COLS).toBeCloseTo(f.cell, 9);
        expect(f.hold.height / HOLD_ROWS).toBeCloseTo(f.cell, 9);
      });
    }
  }

  it('starts the iPad landscape hold under a 62 pt header without changing its size', () => {
    const short = frame('1133x744', false, 'normal', 54), tall = frame('1133x744', false, 'normal', 62);
    expect(tall.cell).toBe(short.cell);
    expect(tall.hold.width).toBe(short.hold.width);
    expect(tall.hold.height).toBe(short.hold.height);
    expect(tall.flank).toBe(short.flank);
    // 24 pt status bar + 62 pt header + 2 pt gap.
    expect(tall.top).toBe(88);
    expect(tall.hold.y).toBeGreaterThanOrEqual(24 + 62);
    expect(tall.bottom).toBeGreaterThanOrEqual(0);
  });

  it('never lets a taller iPad landscape header (larger text) push the hold into the home indicator', () => {
    const insets = DEVICES['1133x744'].insets;
    for (const header of [62, 80, 100, 124]) {
      const f = frame('1133x744', false, 'normal', header);
      expect(f.bottom, `header ${header}`).toBeGreaterThanOrEqual(insets.bottom - 1e-9);
      expect(f.hold.y).toBeGreaterThanOrEqual(insets.top + header);
      expect(f.hold.height / HOLD_ROWS).toBeCloseTo(f.cell, 9);
    }
  });

  it('keeps the hold below the header on every device, mode and button setting', () => {
    for (const id of Object.keys(DEVICES) as DeviceId[]) {
      for (const buttons of [false, true]) {
        for (const mode of ['normal', 'endless', 'number-voyage'] as const) {
          const f = frame(id, buttons, mode);
          expect(f.hold.y, `${id} ${mode}`).toBeGreaterThanOrEqual(f.insets.top + HEADER);
          expect(f.hold.x).toBeGreaterThan(0);
          expect(f.hold.x + f.hold.width).toBeLessThan(f.width);
          expect(f.hold.y + f.hold.height).toBeLessThanOrEqual(f.height);
        }
      }
    }
  });
});

describe('Canoe Cargo harbor framing: portrait', () => {
  const portrait: DeviceId[] = ['375x667', '390x844', '430x932', '744x1133'];

  it('keeps the dock band at 84-110 pt and the buttons-off thumb zone at 11-17% of the height', () => {
    for (const id of portrait) {
      for (const mode of ['normal', 'endless', 'number-voyage'] as const) {
        const f = frame(id, false, mode);
        expect(f.dockBand, id).toBeGreaterThanOrEqual(DOCK_BAND_MIN_PT);
        expect(f.dockBand, id).toBeLessThanOrEqual(DOCK_BAND_MAX_PT);
        const share = f.bottom / f.height;
        expect(share, `${id} ${mode} thumb ${share}`).toBeGreaterThanOrEqual(THUMB_RANGE[0]);
        expect(share, `${id} ${mode} thumb ${share}`).toBeLessThanOrEqual(THUMB_RANGE[1]);
      }
    }
    // The band stays in range for every portrait size in between, too.
    for (let w = 320; w <= 1024; w += 7) {
      const f = harborFraming(w, Math.round(w * 2.05), { top: 20, bottom: 0, left: 0, right: 0 }, HEADER);
      expect(f.dockBand).toBeGreaterThanOrEqual(DOCK_BAND_MIN_PT);
      expect(f.dockBand).toBeLessThanOrEqual(DOCK_BAND_MAX_PT);
    }
  });

  it('gives Normal portrait cells of 30.3 / 36.3 / 40.0 / 55.7 pt and a smallest portrait cell of 24.1 pt', () => {
    expect(portrait.map(id => frame(id, false, 'normal').cell.toFixed(1))).toEqual(['30.3', '36.3', '40.0', '55.7']);
    let smallest = { cell: Infinity, at: '' };
    for (const id of portrait) {
      for (const buttons of [false, true]) {
        for (const mode of ['normal', 'endless', 'number-voyage'] as const) {
          const f = frame(id, buttons, mode);
          if (f.cell < smallest.cell) smallest = { cell: f.cell, at: `${id} ${mode} ${buttons}` };
        }
      }
    }
    expect(smallest.cell.toFixed(1)).toBe('24.1');
    expect(smallest.at).toBe('375x667 number-voyage true');
  });

  it('takes the fixed 44 pt sum band and the button bar out of the hold, never out of the thumb zone', () => {
    for (const id of portrait) {
      for (const buttons of [false, true]) {
        const normal = frame(id, buttons, 'normal'), voyage = frame(id, buttons, 'number-voyage');
        expect(voyage.bottom).toBeCloseTo(normal.bottom, 9);
        expect(normal.hold.height - voyage.hold.height).toBeCloseTo(SUM_BAND_PT, 9);
        expect(voyage.sumBand!.y).toBeCloseTo(voyage.hold.y + voyage.hold.height, 9);
        // Endless frames exactly like Normal.
        expect(frame(id, buttons, 'endless').hold).toEqual(normal.hold);
        if (buttons) {
          const bar = normal.buttonBar!;
          expect(bar.y).toBeGreaterThanOrEqual(normal.hold.y + normal.hold.height);
          expect(bar.y + bar.height).toBeLessThanOrEqual(normal.height - normal.insets.bottom);
          const vbar = voyage.buttonBar!;
          expect(vbar.y).toBeGreaterThanOrEqual(voyage.sumBand!.y + voyage.sumBand!.height);
          expect(vbar.y + vbar.height).toBeLessThanOrEqual(voyage.height - voyage.insets.bottom);
        } else expect(normal.buttonBar).toBeNull();
      }
    }
  });

  it('lays Deck, the pier (Islander and Poko) and Next across the dock band without clipping or overlap', () => {
    for (const id of portrait) {
      for (const mode of ['normal', 'endless', 'number-voyage'] as const) {
        const f = frame(id, false, mode);
        const band: Rect = { x: f.insets.left, y: f.top, width: f.width - f.insets.left - f.insets.right, height: f.dockBand };
        const ids = f.items.map(i => i.id);
        expect(ids).toEqual(['deck', 'pier', 'next']);
        for (const item of f.items) {
          expect(inside(item.rect, band), `${id} ${item.id}`).toBe(true);
          expect(item.rect.width, `${id} ${item.id} width`).toBeGreaterThanOrEqual(item.minWidth);
        }
        for (let i = 0; i < f.items.length; i++) for (let j = i + 1; j < f.items.length; j++) expect(overlaps(f.items[i].rect, f.items[j].rect)).toBe(false);
        // The Islander and Poko stand in the pier, at the top centre, above the hold.
        for (const s of [f.islander, f.poko]) {
          expect(s.x).toBeGreaterThan(f.pier.x);
          expect(s.x).toBeLessThan(f.pier.x + f.pier.width);
          expect(s.footY).toBeLessThanOrEqual(f.hold.y);
          expect(s.footY - s.height).toBeGreaterThanOrEqual(f.top - 1e-9);
        }
        expect(Math.abs(f.pier.x + f.pier.width / 2 - f.width / 2)).toBeLessThan(1);
      }
    }
  });
});

describe('Canoe Cargo harbor framing: landscape side docks', () => {
  const landscape: DeviceId[] = ['1133x744', '844x390', '667x375'];

  it('puts the Number Voyage sum card beside the hold in the right dock, taking 0 pt from the hold, with no clipping', () => {
    for (const id of landscape) {
      const normalOff = frame(id, false, 'normal');
      for (const buttons of [false, true]) {
        for (const mode of ['normal', 'endless', 'number-voyage'] as const) {
          const f = frame(id, buttons, mode), label = `${id} ${mode} buttons ${buttons}`;
          // The hold never changes with the mode or the buttons.
          expect(f.hold, label).toEqual(normalOff.hold);
          expect(f.sumBand).toBeNull();
          expect(f.buttonBar).toBeNull();
          // Each flank's usable room starts outside the safe inset and the carved frame.
          expect(f.leftDock.x).toBeGreaterThanOrEqual(f.insets.left);
          expect(f.leftDock.x + f.leftDock.width).toBeLessThanOrEqual(f.hold.x);
          expect(f.rightDock.x).toBeGreaterThanOrEqual(f.hold.x + f.hold.width);
          expect(f.rightDock.x + f.rightDock.width).toBeLessThanOrEqual(f.width - f.insets.right);
          const right = f.items.filter(i => i.rect.x >= f.hold.x + f.hold.width);
          const left = f.items.filter(i => i.rect.x + i.rect.width <= f.hold.x);
          expect(left.map(i => i.id), label).toEqual(['deck', 'pier']);
          const expected = [
            ...(mode === 'number-voyage' ? ['target'] : []), 'next', mode === 'number-voyage' ? 'sums' : 'stats',
            ...(mode === 'endless' ? ['finish'] : []), ...(buttons ? ['buttons'] : []),
          ];
          expect(right.map(i => i.id), label).toEqual(expected);
          // Zero clipping: every item inside its flank's height and width budget, wide enough, apart.
          for (const item of right) {
            expect(inside(item.rect, f.rightDock), `${label} ${item.id} ${JSON.stringify(item.rect)} in ${JSON.stringify(f.rightDock)}`).toBe(true);
            expect(item.rect.width, `${label} ${item.id} width`).toBeGreaterThanOrEqual(item.minWidth);
          }
          for (const item of left) expect(inside(item.rect, f.leftDock), `${label} ${item.id}`).toBe(true);
          const all = [...left, ...right];
          for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(overlaps(all[i].rect, all[j].rect), `${label} ${all[i].id}/${all[j].id}`).toBe(false);
          if (mode === 'number-voyage') {
            const sums = right.find(i => i.id === 'sums')!;
            expect(sums.rect.x).toBeGreaterThan(f.hold.x + f.hold.width);
            expect(sums.rect.y + sums.rect.height).toBeLessThanOrEqual(f.hold.y + f.hold.height);
          }
          // The Islander and Poko stand on the left pier, never over the hold.
          for (const s of [f.islander, f.poko]) {
            expect(s.x).toBeGreaterThan(f.leftDock.x);
            expect(s.x).toBeLessThan(f.hold.x);
            expect(s.footY - s.height).toBeGreaterThanOrEqual(f.pier.y - 1e-9);
          }
        }
      }
      expect(normalOff.cell.toFixed(1)).toBe({ '1133x744': '44.6', '844x390': '22.0', '667x375': '21.0' }[id as string]);
    }
  });
});

describe('Canoe Cargo harbor camera', () => {
  const all = (): HarborFraming[] => {
    const out: HarborFraming[] = [];
    for (const id of Object.keys(DEVICES) as DeviceId[]) for (const buttons of [false, true]) for (const mode of ['normal', 'number-voyage'] as const) out.push(frame(id, buttons, mode));
    return out;
  };

  it('is orthographic at 0° yaw and 8° down, with no zoom, and depends only on the framing', () => {
    for (const f of all()) {
      const cam = new OrthographicCamera();
      applyHarborCamera(cam, f);
      const dir = cam.getWorldDirection(new Vector3());
      expect(dir.x).toBeCloseTo(0, 12);
      expect((Math.asin(-dir.y) * 180) / Math.PI).toBeCloseTo(8, 9);
      expect(cam.zoom).toBe(1);
      // Same framing, same pose, every time: nothing can pan, zoom or shake it.
      const again = new OrthographicCamera();
      applyHarborCamera(again, harborFraming(f.width, f.height, f.insets, f.overlayTop, f.showButtons, f.mode));
      expect(again.projectionMatrix.elements).toEqual(cam.projectionMatrix.elements);
      expect(again.matrixWorld.elements).toEqual(cam.matrixWorld.elements);
      expect(harborCameraPose(f).position[0]).toBe(0);
    }
  });

  it('projects every cell of all 14 rows (and the ceiling buffer) as an exact 1:1 square at its grid place', () => {
    let worstSquare = 0, worstCentre = 0;
    for (const f of all()) {
      const cam = new OrthographicCamera();
      applyHarborCamera(cam, f);
      const toScreen = (x: number, y: number, z: number) => {
        const v = new Vector3(x, y, z).project(cam);
        return { x: ((v.x + 1) / 2) * f.width, y: ((1 - v.y) / 2) * f.height };
      };
      for (let row = -3; row < HOLD_ROWS; row++) {
        for (let col = 0; col < HOLD_COLS; col++) {
          const [x, y] = cellToWorld(row, col);
          const tl = toScreen(x - 0.5, y + ROW_STRETCH / 2, 0), br = toScreen(x + 0.5, y - ROW_STRETCH / 2, 0);
          const w = br.x - tl.x, h = br.y - tl.y;
          worstSquare = Math.max(worstSquare, Math.abs(w / h - 1));
          expect(w).toBeCloseTo(f.cell, 6);
          expect(h).toBeCloseTo(f.cell, 6);
          const c = toScreen(x, y, 0), g = screenToGrid(f, c.x, c.y);
          worstCentre = Math.max(worstCentre, Math.abs(g.row - row), Math.abs(g.col - col));
          // The pure mapping agrees with the real camera.
          const p = worldToScreen(f, x, y, 0.37);
          const q = toScreen(x, y, 0.37);
          expect(p.x).toBeCloseTo(q.x, 6);
          expect(p.y).toBeCloseTo(q.y, 6);
        }
      }
      // Hold corners land on the framed rectangle.
      const [x0, y0] = cellToWorld(-0.5, -0.5), [x1, y1] = cellToWorld(HOLD_ROWS - 0.5, HOLD_COLS - 0.5);
      const a = toScreen(x0, y0, 0), b = toScreen(x1, y1, 0);
      expect(a.x).toBeCloseTo(f.hold.x, 6); expect(a.y).toBeCloseTo(f.hold.y, 6);
      expect(b.x).toBeCloseTo(f.hold.x + f.hold.width, 6); expect(b.y).toBeCloseTo(f.hold.y + f.hold.height, 6);
    }
    expect(worstSquare).toBeLessThan(1e-9);
    expect(worstCentre).toBeLessThan(0.02);
  });

  it('turns screen points back into world points at any depth', () => {
    const f = frame('390x844', false, 'normal');
    for (const z of [-2, 0, 0.5, 3]) {
      const [x, y] = screenToWorld(f, 120, 300, z);
      const s = worldToScreen(f, x, y, z);
      expect(s.x).toBeCloseTo(120, 9);
      expect(s.y).toBeCloseTo(300, 9);
    }
    expect(ROW_STRETCH * COS_PITCH).toBeCloseTo(1, 12);
  });
});
