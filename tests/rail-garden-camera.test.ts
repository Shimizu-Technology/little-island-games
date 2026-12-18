import { describe, expect, it } from 'vitest';
import { OrthographicCamera, Vector3 } from 'three';
import {
  applyRailCamera,
  BOTTOM_REACH,
  projectPoint,
  railFraming,
  SIDE_REACH,
  SIN_EL,
  TOP_REACH,
  type RailFraming,
} from '../src/arcade/games/rail-parade/three/camera';
import { ARCADE_COLS, ARCADE_ROWS, LEARN_COLS, LEARN_ROWS } from '../src/arcade/games/rail-parade/three/frame';

type Range = readonly [number, number];
type Row = { label: string; w: number; h: number; widthShare: Range; heightShare: Range; cell: Range };

// spec.md, View and camera: the framing table for the 12 × 16 garden at 65°.
const ARCADE_TABLE: Row[] = [
  { label: 'compact phone portrait', w: 375, h: 667, widthShare: [0.84, 0.9], heightShare: [0.57, 0.61], cell: [26.2, 28.1] },
  { label: 'standard phone portrait', w: 390, h: 844, widthShare: [0.84, 0.9], heightShare: [0.47, 0.5], cell: [27.3, 29.2] },
  { label: 'large phone portrait', w: 430, h: 932, widthShare: [0.84, 0.9], heightShare: [0.47, 0.5], cell: [30.1, 32.2] },
  { label: 'iPad mini 6 portrait', w: 744, h: 1133, widthShare: [0.84, 0.9], heightShare: [0.67, 0.71], cell: [52.1, 55.8] },
  { label: 'iPad 10.9 portrait', w: 820, h: 1180, widthShare: [0.84, 0.9], heightShare: [0.71, 0.76], cell: [57.4, 61.5] },
  { label: 'iPad mini 6 landscape', w: 1133, h: 744, widthShare: [0.41, 0.45], heightShare: [0.75, 0.82], cell: [38.5, 42.1] },
  { label: 'iPad 10.9 landscape', w: 1180, h: 820, widthShare: [0.43, 0.47], heightShare: [0.75, 0.82], cell: [42.4, 46.4] },
];

// spec.md: Clever Chicks' 10 × 10 garden frames at 86–92% W in portrait and 75–82% H in iPad landscape.
const LEARN_TABLE: Row[] = [
  // The spec gives these three portrait sizes their width share only; the cell and height share follow from it.
  { label: 'compact phone portrait', w: 375, h: 667, widthShare: [0.86, 0.92], heightShare: [0.43, 0.47], cell: [32.2, 34.5] },
  { label: 'standard phone portrait', w: 390, h: 844, widthShare: [0.86, 0.92], heightShare: [0.36, 0.39], cell: [33.5, 35.9] },
  { label: 'large phone portrait', w: 430, h: 932, widthShare: [0.86, 0.92], heightShare: [0.36, 0.39], cell: [37.0, 39.6] },
  { label: 'iPad 10.9 portrait', w: 820, h: 1180, widthShare: [0.86, 0.92], heightShare: [0.54, 0.58], cell: [70.5, 75.5] },
  { label: 'iPad mini 6 portrait', w: 744, h: 1133, widthShare: [0.86, 0.92], heightShare: [0.51, 0.55], cell: [64.0, 68.4] },
  { label: 'iPad mini 6 landscape', w: 1133, h: 744, widthShare: [0, 1], heightShare: [0.75, 0.82], cell: [61.6, 67.3] },
  { label: 'iPad 10.9 landscape', w: 1180, h: 820, widthShare: [0, 1], heightShare: [0.75, 0.82], cell: [67.9, 74.2] },
];

const PHONES_AND_IPADS: [number, number][] = [[375, 667], [390, 844], [430, 932], [744, 1133], [820, 1180], [1133, 744], [1180, 820]];

const within = (v: number, [lo, hi]: Range) => v >= lo - 1e-9 && v <= hi + 1e-9;

/** The whole drawn garden, reach included, in screen points. */
function drawn(f: RailFraming) {
  return {
    left: f.board.x - SIDE_REACH * f.cell,
    right: f.board.x + f.board.w + SIDE_REACH * f.cell,
    top: f.board.y - TOP_REACH * f.cell,
    bottom: f.board.y + f.board.h + BOTTOM_REACH * f.cell,
  };
}

function expectWholeGardenOnScreen(f: RailFraming, label: string) {
  const d = drawn(f);
  expect(d.left, `${label} left`).toBeGreaterThanOrEqual(-1e-6);
  expect(d.right, `${label} right`).toBeLessThanOrEqual(f.width + 1e-6);
  expect(d.top, `${label} under the top bar`).toBeGreaterThanOrEqual(f.header - 1e-6);
  expect(d.bottom, `${label} bottom`).toBeLessThanOrEqual(f.height + 1e-6);
}

describe('Rail Parade fixed view', () => {
  it('looks down at 65° ± 3° with no yaw, and three draws exactly where the pure projection says', () => {
    for (const [w, h] of PHONES_AND_IPADS) {
      for (const [cols, rows, learning] of [[ARCADE_COLS, ARCADE_ROWS, false], [LEARN_COLS, LEARN_ROWS, true]] as const) {
        for (const arrows of [false, true]) {
          const f = railFraming({ width: w, height: h, cols, rows, arrows, learning });
          expect(Math.abs(f.elevationDeg - 65)).toBeLessThanOrEqual(3);
          expect(f.yawDeg).toBe(0);
          const camera = new OrthographicCamera();
          applyRailCamera(camera, f);
          // The camera really is 65° above the target, square on.
          const dir = new Vector3().subVectors(new Vector3(...f.position), new Vector3(...f.target)).normalize();
          expect(Math.asin(dir.y) * 180 / Math.PI).toBeCloseTo(65, 6);
          expect(dir.x).toBeCloseTo(0, 9);
          for (const [x, y, z] of [[-cols / 2, 0, -rows / 2], [cols / 2, 0, rows / 2], [0, 0, 0], [cols / 2, 2.4, -rows / 2], [-3.2, 0.7, 5.1]]) {
            const ndc = new Vector3(x, y, z).project(camera);
            const px = (ndc.x + 1) / 2 * w, py = (1 - ndc.y) / 2 * h;
            const pure = projectPoint(f, x, y, z);
            expect(px).toBeCloseTo(pure.x, 6);
            expect(py).toBeCloseTo(pure.y, 6);
          }
          // Board rect is the projected playable ground.
          const tl = projectPoint(f, -cols / 2, 0, -rows / 2), br = projectPoint(f, cols / 2, 0, rows / 2);
          expect(tl.x).toBeCloseTo(f.board.x, 6);
          expect(tl.y).toBeCloseTo(f.board.y, 6);
          expect(br.x).toBeCloseTo(f.board.x + f.board.w, 6);
          expect(br.y).toBeCloseTo(f.board.y + f.board.h, 6);
          expect(f.board.h).toBeCloseTo(rows * SIN_EL * f.cell, 6);
        }
      }
    }
  });

  it('matches the framing table for the 12 × 16 garden on phones and iPads, with the whole garden on screen and no scrolling', () => {
    for (const row of ARCADE_TABLE) {
      const f = railFraming({ width: row.w, height: row.h, cols: ARCADE_COLS, rows: ARCADE_ROWS, arrows: false });
      expect(within(f.board.w / row.w, row.widthShare), `${row.label} width share ${(f.board.w / row.w).toFixed(3)}`).toBe(true);
      expect(within(f.board.h / row.h, row.heightShare), `${row.label} height share ${(f.board.h / row.h).toFixed(3)}`).toBe(true);
      expect(within(f.cell, row.cell), `${row.label} cell ${f.cell.toFixed(2)}`).toBe(true);
      expectWholeGardenOnScreen(f, row.label);
    }
  });

  it('matches the framing table for the 10 × 10 learning garden', () => {
    for (const row of LEARN_TABLE) {
      const f = railFraming({ width: row.w, height: row.h, cols: LEARN_COLS, rows: LEARN_ROWS, arrows: false, learning: true });
      expect(within(f.board.w / row.w, row.widthShare), `${row.label} width share ${(f.board.w / row.w).toFixed(3)}`).toBe(true);
      expect(within(f.board.h / row.h, row.heightShare), `${row.label} height share ${(f.board.h / row.h).toFixed(3)}`).toBe(true);
      expect(within(f.cell, row.cell), `${row.label} cell ${f.cell.toFixed(2)}`).toBe(true);
      expectWholeGardenOnScreen(f, row.label);
    }
  });

  it('keeps the large phone within 46–51% of the height over the whole 65° ± 3° band', () => {
    // The table's own tolerance note for 430 × 932: the playable height at 62° and 68° for the same cell.
    const f = railFraming({ width: 430, height: 932, cols: ARCADE_COLS, rows: ARCADE_ROWS, arrows: false });
    for (const deg of [62, 68]) {
      const share = (ARCADE_ROWS * Math.sin(deg * Math.PI / 180) * f.cell) / 932;
      expect(share).toBeGreaterThanOrEqual(0.46);
      expect(share).toBeLessThanOrEqual(0.51);
    }
  });

  it('steps back only as far as the arrow pad needs, keeping the whole garden above it (portrait) or beside it (landscape)', () => {
    let steppedBack = 0;
    for (const [w, h] of [...PHONES_AND_IPADS, [667, 375], [932, 430]] as [number, number][]) {
      for (const [cols, rows, learning] of [[ARCADE_COLS, ARCADE_ROWS, false], [LEARN_COLS, LEARN_ROWS, true]] as const) {
        const off = railFraming({ width: w, height: h, cols, rows, arrows: false, learning });
        const on = railFraming({ width: w, height: h, cols, rows, arrows: true, learning });
        const label = `${w}x${h} ${cols}x${rows}`;
        expect(off.pad).toBeNull();
        expect(on.pad).not.toBeNull();
        const pad = on.pad!;
        expectWholeGardenOnScreen(on, label);
        const d = drawn(on);
        if (w > h) {
          expect(pad.x + pad.w, label).toBeCloseTo(w, 6);
          expect(d.right, `${label} beside the pad`).toBeLessThanOrEqual(pad.x + 1e-6);
        } else {
          expect(pad.y + pad.h, label).toBeCloseTo(h, 6);
          expect(d.bottom, `${label} above the pad`).toBeLessThanOrEqual(pad.y + 1e-6);
        }
        // Never closer than without the pad, and stepped back only when the garden would not fit.
        expect(on.cell).toBeLessThanOrEqual(off.cell + 1e-9);
        if (on.cell < off.cell - 1e-9) {
          steppedBack++;
          const spareW = (w > h ? pad.x : w) - (d.right - d.left);
          const spareH = (w > h ? h : pad.y) - on.header - (d.bottom - d.top);
          expect(Math.min(spareW, spareH), `${label} fills the room left`).toBeLessThan(0.5);
        }
      }
    }
    // The compact phone has to step back; most screens just move the garden up.
    expect(steppedBack).toBeGreaterThan(0);
  });

  it('stays finite and the right way up on a tiny or not yet measured screen, arrows on or off', () => {
    for (const [w, h] of [[0, 0], [1, 1], [10, 10], [50, 120], [120, 50], [200, 150], [375, 180]] as [number, number][]) {
      for (const [cols, rows, learning] of [[ARCADE_COLS, ARCADE_ROWS, false], [LEARN_COLS, LEARN_ROWS, true]] as const) {
        for (const arrows of [false, true]) {
          const f = railFraming({ width: w, height: h, cols, rows, arrows, learning });
          const label = `${w}x${h} ${cols}x${rows}${arrows ? ' with arrows' : ''}`;
          const numbers = [f.cell, f.left, f.right, f.top, f.bottom, ...f.position, ...f.target, f.board.x, f.board.y, f.board.w, f.board.h];
          expect(numbers.every(Number.isFinite), label).toBe(true);
          expect(f.cell, label).toBeGreaterThan(0);
          expect(f.left, label).toBeLessThan(f.right);
          expect(f.bottom, label).toBeLessThan(f.top);
          expect(f.near, label).toBeLessThan(f.far);
          const camera = new OrthographicCamera();
          applyRailCamera(camera, f);
          expect(camera.projectionMatrix.elements.every(Number.isFinite), label).toBe(true);
          expect(camera.matrixWorld.elements.every(Number.isFinite), label).toBe(true);
        }
      }
    }
  });

  it('is a pure function of the screen size, garden size and arrows switch', () => {
    const a = railFraming({ width: 390, height: 844, cols: 12, rows: 16, arrows: false });
    railFraming({ width: 1180, height: 820, cols: 10, rows: 10, arrows: true, learning: true });
    const b = railFraming({ width: 390, height: 844, cols: 12, rows: 16, arrows: false });
    expect(b).toEqual(a);
    // A rotation keeps the same 12 × 16 garden, framed for the new shape.
    const turned = railFraming({ width: 844, height: 390, cols: 12, rows: 16, arrows: false });
    expect(turned.cols).toBe(12);
    expect(turned.rows).toBe(16);
    expectWholeGardenOnScreen(turned, 'phone on its side');
  });
});
