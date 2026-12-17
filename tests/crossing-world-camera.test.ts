import { describe, expect, it } from 'vitest';
import { OrthographicCamera, Vector3 } from 'three';
import {
  applyCrossingCamera,
  cameraPose,
  createCrossingCamera,
  DRIFT_IDLE_DELAY,
  DRIFT_SPEED,
  gridToWorld,
  projectGridPoint,
  stepCrossingCamera,
  type CrossingCameraInput,
} from '../src/arcade/games/crab-crossing/three/camera';

const PORTRAIT_PHONE = { width: 390, height: 844 };
const PORTRAIT_IPAD = { width: 744, height: 1133 };
const LANDSCAPE_PHONE = { width: 844, height: 390 };
const LANDSCAPE_IPAD = { width: 1133, height: 744 };

function makeInput(overrides: Partial<CrossingCameraInput> = {}): CrossingCameraInput {
  return {
    row: 0,
    col: 4,
    furthestRow: 0,
    hopProgress: 0,
    idleTime: 0,
    helper: false,
    reducedMotion: false,
    countingLevel: false,
    ...PORTRAIT_PHONE,
    ...overrides,
  };
}

function projectWithThree(
  cam: OrthographicCamera,
  row: number,
  col: number,
  y = 0,
): { screenX: number; screenY: number } {
  const [wx, wy, wz] = gridToWorld(row, col, y);
  const v = new Vector3(wx, wy, wz).project(cam);
  return { screenX: v.x * 0.5 + 0.5, screenY: 0.5 - v.y * 0.5 };
}

describe('Crab Crossing pure camera', () => {
  it('matches spec elevation, yaw, orthographic projection, forward up-right axis, and rows visible in portrait & landscape', () => {
    const cam = new OrthographicCamera();
    const state = createCrossingCamera({ row: 10, col: 4 });

    for (const [label, vp, expectedRows] of [
      ['portrait phone', PORTRAIT_PHONE, 16],
      ['portrait iPad', PORTRAIT_IPAD, 16],
      ['landscape phone', LANDSCAPE_PHONE, 10],
      ['landscape iPad', LANDSCAPE_IPAD, 10],
    ] as const) {
      const pose = cameraPose(state, vp.width, vp.height);
      expect(pose.elevationDeg, label).toBeGreaterThanOrEqual(44);
      expect(pose.elevationDeg, label).toBeLessThanOrEqual(48);
      expect(pose.yawDeg, label).toBeGreaterThanOrEqual(18);
      expect(pose.yawDeg, label).toBeLessThanOrEqual(22);
      expect(pose.rowsVisible, label).toBeGreaterThanOrEqual(expectedRows - 1);
      expect(pose.rowsVisible, label).toBeLessThanOrEqual(expectedRows + 1);

      applyCrossingCamera(cam, pose);

      // Analytical projection matches real Three.js OrthographicCamera projection.
      for (const [r, c] of [[10, 4], [14, 2], [6, 7]]) {
        const analytic = projectGridPoint(state, r, c, vp.width, vp.height, 0);
        const real = projectWithThree(cam, r, c, 0);
        expect(analytic.screenX, `${label} x`).toBeCloseTo(real.screenX, 4);
        expect(analytic.screenY, `${label} y`).toBeCloseTo(real.screenY, 4);
      }

      // Forward (+row, -z) moves UP and to the RIGHT on screen (dx/dy_up ~0.50).
      const p0 = projectWithThree(cam, 10, 4, 0);
      const p1 = projectWithThree(cam, 11, 4, 0);
      const dxPx = (p1.screenX - p0.screenX) * vp.width;
      const dyUpPx = (p0.screenY - p1.screenY) * vp.height;
      expect(dxPx, `${label} forward moves right`).toBeGreaterThan(0);
      expect(dyUpPx, `${label} forward moves up`).toBeGreaterThan(0);
      expect(dxPx / dyUpPx, `${label} forward slope`).toBeGreaterThan(0.45);
      expect(dxPx / dyUpPx, `${label} forward slope`).toBeLessThan(0.55);

      // Vertical world edges (+y) stay strictly vertical on screen (zero roll).
      const pTop = projectWithThree(cam, 10, 4, 2);
      expect(Math.abs(pTop.screenX - p0.screenX), `${label} vertical edge`).toBeLessThan(1e-5);
      expect(pTop.screenY, `${label} +y is up`).toBeLessThan(p0.screenY);

      // Measure actual visible row span along vertical centre scanline.
      const rowStepAlongScreenVert = (() => {
        // Along screen x = 0.5, moving 1 row forward shifts col by -tan(yaw) to keep screenX constant.
        const tanYaw = Math.tan((pose.yawDeg * Math.PI) / 180);
        const a = projectWithThree(cam, 10, 4, 0);
        const b = projectWithThree(cam, 11, 4 - tanYaw, 0);
        return a.screenY - b.screenY;
      })();
      const measuredRowsVisible = 1 / rowStepAlongScreenVert;
      expect(measuredRowsVisible, `${label} measured rows`).toBeGreaterThanOrEqual(expectedRows - 1);
      expect(measuredRowsVisible, `${label} measured rows`).toBeLessThanOrEqual(expectedRows + 1);
    }
  });

  it('places the Islander at 60–66% (portrait) and 45–60% (landscape) when hopping ~5 times/s, and 72–79% once caught up', () => {
    const dt = 1 / 60;
    for (const [label, vp, minActive, maxActive] of [
      ['portrait', PORTRAIT_PHONE, 0.6, 0.66],
      ['landscape', LANDSCAPE_IPAD, 0.45, 0.6],
    ] as const) {
      let state = createCrossingCamera({ row: 0, col: 4 });
      let row = 0;

      // Hop forward continuously at 5 hops/second for 4 seconds (20 rows) to reach steady state.
      for (let f = 0; f < 240; f++) {
        row += 5 * dt;
        state = stepCrossingCamera(
          state,
          makeInput({ ...vp, row, furthestRow: Math.floor(row), idleTime: 0 }),
          dt,
        );
      }

      const active = projectGridPoint(state, row, 4, vp.width, vp.height, 0);
      expect(active.screenY, `${label} active screenY`).toBeGreaterThanOrEqual(minActive);
      expect(active.screenY, `${label} active screenY`).toBeLessThanOrEqual(maxActive);
      expect(active.screenX, `${label} active screenX middle third`).toBeGreaterThanOrEqual(1 / 3);
      expect(active.screenX, `${label} active screenX middle third`).toBeLessThanOrEqual(2 / 3);

      // Stop hopping (with drift off via helper so we measure pure caught-up rest position).
      for (let f = 0; f < 240; f++) {
        state = stepCrossingCamera(
          state,
          makeInput({ ...vp, row, furthestRow: Math.floor(row), idleTime: (f + 1) * dt, helper: true }),
          dt,
        );
      }
      const rest = projectGridPoint(state, row, 4, vp.width, vp.height, 0);
      expect(rest.screenY, `${label} caught-up screenY`).toBeGreaterThanOrEqual(0.72);
      expect(rest.screenY, `${label} caught-up screenY`).toBeLessThanOrEqual(0.79);
    }
  });

  it('matches the 0.45–0.55 s forward catch-up time constant, follows sideways within 0.3 s in the middle third, and never moves back normally', () => {
    // Measure forward exponential time constant directly from a step impulse.
    const start = createCrossingCamera({ row: 0, col: 4 });
    const afterHalfSec = stepCrossingCamera(
      start,
      makeInput({ row: 4, furthestRow: 4, idleTime: 0, helper: true }),
      0.5,
    );
    const remainingFrac = (4 - afterHalfSec.camRow) / 4;
    const measuredTau = -0.5 / Math.log(remainingFrac);
    expect(measuredTau).toBeGreaterThanOrEqual(0.45);
    expect(measuredTau).toBeLessThanOrEqual(0.55);

    // Sideways follow: hop 3 columns sideways rapidly; stays inside middle third and catches up within 0.3 s.
    let side = createCrossingCamera({ row: 5, col: 4 });
    const dt = 1 / 60;
    for (let step = 0; step < 3; step++) {
      const fromCol = 4 + step;
      const toCol = fromCol + 1;
      for (let f = 0; f < 9; f++) {
        const t = (f + 1) / 9;
        const col = fromCol + (toCol - fromCol) * (1 - (1 - t) * (1 - t));
        side = stepCrossingCamera(side, makeInput({ row: 5, col, furthestRow: 5 }), dt);
        const pt = projectGridPoint(side, 5, col, PORTRAIT_PHONE.width, PORTRAIT_PHONE.height);
        expect(pt.screenX).toBeGreaterThanOrEqual(1 / 3);
        expect(pt.screenX).toBeLessThanOrEqual(2 / 3);
      }
    }
    // After 0.3 s at column 7, sideways camera is caught up (>95% of step).
    const beforeWait = side;
    let settled = beforeWait;
    for (let f = 0; f < 18; f++) {
      settled = stepCrossingCamera(settled, makeInput({ row: 5, col: 7, furthestRow: 5, helper: true }), dt);
    }
    expect(Math.abs(settled.camCol - 7)).toBeLessThan(0.1);

    // Backward movement: hopping back 1 row (stays above 85% down screen) must NOT move camera backward.
    const resting = createCrossingCamera({ row: 10, col: 4 });
    const afterSmallBack = stepCrossingCamera(
      resting,
      makeInput({ row: 9, col: 4, furthestRow: 10, helper: true }),
      0.5,
    );
    expect(afterSmallBack.camRow).toBe(resting.camRow);
  });

  it('drifts forward gently at 0.45 rows/s until the Islander sits at 80%, then stops and waits; never drifts with Helper, Reduce Motion, or Number Lagoon', () => {
    const dt = 1 / 60;
    let state = createCrossingCamera({ row: 12, col: 4 });
    let idle = 0;

    // Wait through the idle delay so drift begins.
    while (idle < DRIFT_IDLE_DELAY) {
      idle += dt;
      state = stepCrossingCamera(state, makeInput({ row: 12, col: 4, furthestRow: 12, idleTime: idle }), dt);
    }
    const rowAtDriftStart = state.camRow;

    // Measure drift speed over 0.5 s while drifting toward 80%.
    for (let f = 0; f < 30; f++) {
      idle += dt;
      state = stepCrossingCamera(state, makeInput({ row: 12, col: 4, furthestRow: 12, idleTime: idle }), dt);
    }
    const measuredRate = (state.camRow - rowAtDriftStart) / 0.5;
    expect(measuredRate).toBeCloseTo(DRIFT_SPEED, 2);

    // Let it idle for 30 more seconds: must stop cleanly at 80% and wait forever.
    for (let f = 0; f < 1800; f++) {
      idle += dt;
      state = stepCrossingCamera(state, makeInput({ row: 12, col: 4, furthestRow: 12, idleTime: idle }), dt);
    }
    const parked = projectGridPoint(state, 12, 4, PORTRAIT_PHONE.width, PORTRAIT_PHONE.height);
    expect(parked.screenY).toBeCloseTo(0.8, 3);
    const parkedRow = state.camRow;

    // Another 10 seconds of idling changes nothing.
    for (let f = 0; f < 600; f++) {
      idle += dt;
      state = stepCrossingCamera(state, makeInput({ row: 12, col: 4, furthestRow: 12, idleTime: idle }), dt);
    }
    expect(state.camRow).toBe(parkedRow);

    // Zero drift with Helper, Reduce Motion, or Number Lagoon.
    for (const flag of [{ helper: true }, { reducedMotion: true }, { countingLevel: true }] as const) {
      let noDrift = createCrossingCamera({ row: 12, col: 4 });
      for (let f = 0; f < 600; f++) {
        noDrift = stepCrossingCamera(
          noDrift,
          makeInput({ row: 12, col: 4, furthestRow: 12, idleTime: 5 + f * dt, ...flag }),
          dt,
        );
      }
      expect(noDrift.camRow, JSON.stringify(flag)).toBe(12);
    }
  });

  it('keeps the Islander on screen after a 6-row hit respawn, an 8-row hop back, and device rotation; cuts instead of sliding with Reduce Motion', () => {
    const dt = 1 / 60;

    // 1. Hit on the last row of the longest hazard run (6 rows back in one frame), portrait & landscape.
    for (const [label, vp] of [['portrait', PORTRAIT_PHONE], ['landscape', LANDSCAPE_IPAD]] as const) {
      const beforeHit = createCrossingCamera({ row: 26, col: 4 });

      // Normal motion: slides smoothly (not done in 1 frame), finishes at ~80% within 0.4 s.
      const after1Frame = stepCrossingCamera(
        beforeHit,
        makeInput({ ...vp, row: 20, col: 4, furthestRow: 26 }),
        dt,
      );
      expect(after1Frame.retreating, `${label} slides`).toBe(true);
      expect(after1Frame.camRow, `${label} did not snap`).toBeGreaterThan(21);

      let eased = after1Frame;
      for (let f = 1; f < 24; f++) {
        eased = stepCrossingCamera(eased, makeInput({ ...vp, row: 20, col: 4, furthestRow: 26 }), dt);
      }
      const endPt = projectGridPoint(eased, 20, 4, vp.width, vp.height);
      expect(endPt.screenY, `${label} hit ends near 80%`).toBeGreaterThanOrEqual(0.79);
      expect(endPt.screenY, `${label} hit ends near 80%`).toBeLessThanOrEqual(0.815);
      expect(endPt.screenX, `${label} hit on screen X`).toBeGreaterThan(0.1);
      expect(endPt.screenX, `${label} hit on screen X`).toBeLessThan(0.9);

      // Reduce Motion: cuts immediately on frame 1 to exact 80%.
      const cut = stepCrossingCamera(
        beforeHit,
        makeInput({ ...vp, row: 20, col: 4, furthestRow: 26, reducedMotion: true }),
        dt,
      );
      expect(cut.retreating, `${label} RM cut`).toBe(false);
      const cutPt = projectGridPoint(cut, 20, 4, vp.width, vp.height);
      expect(cutPt.screenY, `${label} RM cut at 80%`).toBeCloseTo(0.8, 3);
    }

    // 2. Longest hop back: 8 rows behind furthest row, one hop every 0.15 s.
    for (const [label, vp] of [['portrait', PORTRAIT_PHONE], ['landscape', LANDSCAPE_IPAD]] as const) {
      let state = createCrossingCamera({ row: 20, col: 4 });
      for (let back = 1; back <= 8; back++) {
        const targetRow = 20 - back;
        for (let f = 0; f < 9; f++) {
          const t = (f + 1) / 9;
          const row = targetRow + 1 - (1 - (1 - t) * (1 - t));
          state = stepCrossingCamera(state, makeInput({ ...vp, row, col: 4, furthestRow: 20 }), dt);
          const pt = projectGridPoint(state, row, 4, vp.width, vp.height);
          expect(pt.screenY, `${label} hop-back ${back} stays on screen`).toBeLessThan(0.98);
          expect(pt.screenY, `${label} hop-back ${back} stays on screen`).toBeGreaterThan(0.05);
        }
      }
      // Settle for 0.4 s after final back hop.
      for (let f = 0; f < 24; f++) {
        state = stepCrossingCamera(state, makeInput({ ...vp, row: 12, col: 4, furthestRow: 20 }), dt);
      }
      const endPt = projectGridPoint(state, 12, 4, vp.width, vp.height);
      expect(endPt.screenY, `${label} ends at 80%`).toBeGreaterThanOrEqual(0.79);
      expect(endPt.screenY, `${label} ends at 80%`).toBeLessThanOrEqual(0.815);
    }

    // 3. Turning the device mid-run from portrait (near 84%) to landscape pushes Islander >85%;
    // keep-in-view brings them back to 80% within 0.4 s (or cuts with Reduce Motion).
    const nearBottomPortrait = { camRow: 11.4, camCol: 4, retreating: false };
    const beforeRotate = projectGridPoint(nearBottomPortrait, 10, 4, PORTRAIT_IPAD.width, PORTRAIT_IPAD.height);
    expect(beforeRotate.screenY).toBeLessThan(0.85);
    const rightAfterRotate = projectGridPoint(nearBottomPortrait, 10, 4, LANDSCAPE_IPAD.width, LANDSCAPE_IPAD.height);
    expect(rightAfterRotate.screenY).toBeGreaterThan(0.85);

    let rotated = nearBottomPortrait;
    for (let f = 0; f < 24; f++) {
      rotated = stepCrossingCamera(rotated, makeInput({ ...LANDSCAPE_IPAD, row: 10, col: 4, furthestRow: 11 }), dt);
    }
    const afterRotateEase = projectGridPoint(rotated, 10, 4, LANDSCAPE_IPAD.width, LANDSCAPE_IPAD.height);
    expect(afterRotateEase.screenY).toBeGreaterThanOrEqual(0.79);
    expect(afterRotateEase.screenY).toBeLessThanOrEqual(0.815);

    const rotatedCut = stepCrossingCamera(
      nearBottomPortrait,
      makeInput({ ...LANDSCAPE_IPAD, row: 10, col: 4, furthestRow: 11, reducedMotion: true }),
      dt,
    );
    const afterRotateCut = projectGridPoint(rotatedCut, 10, 4, LANDSCAPE_IPAD.width, LANDSCAPE_IPAD.height);
    expect(afterRotateCut.screenY).toBeCloseTo(0.8, 3);
  });
});
