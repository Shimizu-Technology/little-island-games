/**
 * order p1.03 (issue #499), design note order p1.01 section 6 and the build lead's call: FACE_REACH is 0.14 H. On every
 * view in the spec's range, at the spec's fills and at both ends of the tray's range, the face's outer edge stays inside
 * the play envelope, and so on the screen; its inner edge clears the fruit beside it, which lean at most 0.02 H. Like
 * Fruit Bat's oval tests, the limit is written out here, so it can't drift.
 */
import { describe, expect, it } from 'vitest';
import { bendStep, catchPiece, createBend, faceLean, FACE_FRUIT } from '../src/arcade/games/tall-order/order/tower';
import * as tuning from '../src/arcade/games/tall-order/order/tuning';
import { ENVELOPE_WIDTH, FACE_CLEARANCE, FACE_LEAN_BUDGET, FACE_REACH } from '../src/arcade/games/tall-order/three/view';

/** The numbers, written out: the face's reach, the tray's range, the envelope, half a fruit and the lean budget. */
const REACH = 0.14, RANGE = 0.12, ENVELOPE = 0.52, HALF_FRUIT = 0.055, BUDGET = 0.02;

/**
 * The spec's views (L251): a 320 × 800 web view, a narrow iPad window, the family's phones upright, and the iPad mini in
 * both orientations, with their top and bottom insets. Upright, the playfield fills 66–75% of the height (66% at the
 * largest text); on a landscape iPad, at least 80%. A view too narrow for the envelope scales the playfield down (L88).
 */
const VIEWS = [
  { label: '320 × 800 web', w: 320, h: 800, top: 0, bottom: 0, fills: [0.66, 0.7, 0.75] },
  { label: 'narrow iPad window', w: 375, h: 1133, top: 24, bottom: 20, fills: [0.66, 0.7, 0.75] },
  { label: 'iPhone SE upright', w: 375, h: 667, top: 20, bottom: 0, fills: [0.66, 0.7, 0.75] },
  { label: 'iPhone 14 upright', w: 390, h: 844, top: 47, bottom: 34, fills: [0.66, 0.7, 0.75] },
  { label: 'iPhone 15 upright', w: 393, h: 852, top: 59, bottom: 34, fills: [0.66, 0.7, 0.75] },
  { label: 'iPhone 15 Plus upright', w: 430, h: 932, top: 59, bottom: 34, fills: [0.66, 0.7, 0.75] },
  { label: 'iPad mini upright', w: 744, h: 1133, top: 24, bottom: 20, fills: [0.66, 0.7, 0.75] },
  { label: 'iPad mini sideways', w: 1133, h: 744, top: 24, bottom: 20, fills: [0.8, 0.88] },
];

describe('the face at both ends of the tray\'s range', () => {
  it('keeps the limits written out', () => {
    expect([FACE_REACH, tuning.TRAY_RANGE, ENVELOPE_WIDTH, tuning.FRUIT_SIZE / 2, FACE_LEAN_BUDGET]).toEqual([REACH, RANGE, ENVELOPE, HALF_FRUIT, BUDGET]);
    expect(FACE_CLEARANCE).toBeCloseTo(HALF_FRUIT + BUDGET, 12);
    // The outer edge at the tray's far end is exactly the envelope's edge: 0.12 + 0.14 = 0.26 H.
    expect(RANGE + FACE_REACH).toBeLessThanOrEqual(ENVELOPE / 2 + 1e-12);
    // Planted fault: a reach of 0.15 H puts the face 0.01 H past the envelope, and this fails.
  });

  it('stays inside the envelope and on the screen on every view, at every fill, at both tray ends', () => {
    for (const v of VIEWS) for (const fill of v.fills) {
      const H = Math.min(fill * v.h, v.w / ENVELOPE), middle = v.w / 2, left = middle - (ENVELOPE / 2) * H, right = middle + (ENVELOPE / 2) * H;
      for (const tray of [-RANGE, RANGE]) for (const side of [-1, 1]) {
        const outer = middle + (tray + side * FACE_REACH) * H, inner = middle + (tray + side * FACE_CLEARANCE) * H;
        const label = `${v.label} at ${fill}, tray ${tray}, face ${side < 0 ? 'left' : 'right'}`;
        // The face's whole box, inner edge to outer edge, lies within the envelope and so on the screen.
        for (const edge of [outer, inner]) {
          expect(edge, label).toBeGreaterThanOrEqual(Math.max(0, left) - 1e-9);
          expect(edge, label).toBeLessThanOrEqual(Math.min(v.w, right) + 1e-9);
        }
        // The box keeps its width: 0.065 H, never squeezed to nothing.
        expect(Math.abs(outer - inner) / H, label).toBeCloseTo(REACH - HALF_FRUIT - BUDGET, 9);
      }
    }
  });

  it('the fruit beside the face lean at most 0.02 H toward it, so its inner edge clears them', () => {
    expect(FACE_FRUIT).toBe(2);
    // A tower of every height up to 12, dragged at 1 to 6 H/s each way: the first two fruit never lean past the budget.
    let most = 0;
    for (let n = 1; n <= 12; n++) for (const speed of [1, 2, 3, 6, -1, -3, -6]) {
      let b = createBend(0), x = 0;
      for (let i = 0; i < n; i++) b = catchPiece(b, 0, 0);
      for (let i = 0; i < 240; i++) { x = Math.max(-RANGE, Math.min(RANGE, x + (i < 120 ? speed : -speed) / 240)); b = bendStep(b, x); most = Math.max(most, faceLean(b)); }
    }
    expect(most).toBeLessThanOrEqual(BUDGET + 1e-12);
    expect(HALF_FRUIT + most).toBeLessThanOrEqual(FACE_CLEARANCE + 1e-12);
    // Planted fault: a 0.015 H hold for each fruit leans the second fruit 0.03 H, and this fails.
  });
});
