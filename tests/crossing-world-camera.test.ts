import { describe, expect, it } from 'vitest';
import { OrthographicCamera, Vector3 } from 'three';
import {
  applyCrossingCamera,
  cameraPose,
  createCameraPoseScratch,
  createCrossingCamera,
  DRIFT_IDLE_DELAY,
  DRIFT_SPEED,
  gridToWorld,
  MIDDLE_THIRD_MAX_X,
  MIDDLE_THIRD_MIN_X,
  projectGridPoint,
  stepCrossingCamera,
  type CrossingCameraInput,
} from '../src/arcade/games/crab-crossing/three/camera';
import { ISLANDER_SCALED_HEIGHT } from '../src/arcade/games/crab-crossing/three/hop';

const PORTRAIT_SE = { width: 375, height: 667 };
const PORTRAIT_PHONE = { width: 390, height: 844 };
const PORTRAIT_IPAD = { width: 768, height: 1024 };
const LANDSCAPE_IPAD_CLASSIC = { width: 1024, height: 768 };
const LANDSCAPE_IPAD = { width: 1133, height: 744 };
const LANDSCAPE_PHONE = { width: 844, height: 390 };

const ALL_SIX_VIEWPORTS = [
  ['375x667', PORTRAIT_SE],
  ['390x844', PORTRAIT_PHONE],
  ['768x1024', PORTRAIT_IPAD],
  ['1024x768', LANDSCAPE_IPAD_CLASSIC],
  ['1133x744', LANDSCAPE_IPAD],
  ['844x390', LANDSCAPE_PHONE],
] as const;

function makeInput(overrides: Partial<CrossingCameraInput> = {}): CrossingCameraInput {
  return {
    row: 0,
    col: 4,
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
      ['portrait SE', PORTRAIT_SE, 16],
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
        state = stepCrossingCamera(state, makeInput({ ...vp, row, idleTime: 0 }), dt);
      }

      const active = projectGridPoint(state, row, 4, vp.width, vp.height, 0);
      expect(active.screenY, `${label} active screenY`).toBeGreaterThanOrEqual(minActive);
      expect(active.screenY, `${label} active screenY`).toBeLessThanOrEqual(maxActive);
      expect(active.screenX, `${label} active screenX middle third`).toBeGreaterThanOrEqual(MIDDLE_THIRD_MIN_X);
      expect(active.screenX, `${label} active screenX middle third`).toBeLessThanOrEqual(MIDDLE_THIRD_MAX_X);

      // Stop hopping (with drift off via helper so we measure pure caught-up rest position).
      for (let f = 0; f < 240; f++) {
        state = stepCrossingCamera(state, makeInput({ ...vp, row, idleTime: (f + 1) * dt, helper: true }), dt);
      }
      const rest = projectGridPoint(state, row, 4, vp.width, vp.height, 0);
      expect(rest.screenY, `${label} caught-up screenY`).toBeGreaterThanOrEqual(0.72);
      expect(rest.screenY, `${label} caught-up screenY`).toBeLessThanOrEqual(0.79);
    }
  });

  it('matches 0.45–0.55 s forward tau, leans toward lane center near columns 0 and 8 inside the middle third within 0.3 s, and never moves back normally', () => {
    // Measure forward exponential time constant directly from a step impulse.
    const start = createCrossingCamera({ row: 0, col: 4 });
    const afterHalfSec = stepCrossingCamera(start, makeInput({ row: 4, idleTime: 0, helper: true }), 0.5);
    const remainingFrac = (4 - afterHalfSec.camRow) / 4;
    const measuredTau = -0.5 / Math.log(remainingFrac);
    expect(measuredTau).toBeGreaterThanOrEqual(0.45);
    expect(measuredTau).toBeLessThanOrEqual(0.55);

    const dt = 1 / 60;
    for (const [label, vp] of [['portrait', PORTRAIT_PHONE], ['landscape', LANDSCAPE_IPAD]] as const) {
      // Hop sideways all the way from col 4 -> col 0, and from col 4 -> col 8.
      for (const targetCol of [0, 8] as const) {
        let side = createCrossingCamera({ row: 5, col: 4 });
        const dir = targetCol < 4 ? -1 : 1;
        for (let step = 0; step < 4; step++) {
          const fromCol = 4 + step * dir;
          const toCol = fromCol + dir;
          for (let f = 0; f < 9; f++) {
            const t = (f + 1) / 9;
            const col = fromCol + (toCol - fromCol) * (1 - (1 - t) * (1 - t));
            side = stepCrossingCamera(side, makeInput({ ...vp, row: 5, col, helper: true }), dt);
            const pt = projectGridPoint(side, 5, col, vp.width, vp.height);
            expect(pt.screenX, `${label} col=${targetCol} in middle third`).toBeGreaterThanOrEqual(MIDDLE_THIRD_MIN_X);
            expect(pt.screenX, `${label} col=${targetCol} in middle third`).toBeLessThanOrEqual(MIDDLE_THIRD_MAX_X);
          }
        }
        // After 0.3 s at the edge column, camera has settled toward the middle of the lane.
        for (let f = 0; f < 18; f++) {
          side = stepCrossingCamera(side, makeInput({ ...vp, row: 5, col: targetCol, helper: true }), dt);
        }
        const edgePt = projectGridPoint(side, 5, targetCol, vp.width, vp.height);
        expect(edgePt.screenX, `${label} col=${targetCol} inside middle third`).toBeGreaterThanOrEqual(MIDDLE_THIRD_MIN_X);
        expect(edgePt.screenX, `${label} col=${targetCol} inside middle third`).toBeLessThanOrEqual(MIDDLE_THIRD_MAX_X);
        if (targetCol === 0) {
          // Near col 0: Islander sits toward the left edge of the middle third, camera leans right toward col 4.
          expect(edgePt.screenX, `${label} col=0 leans left in middle third`).toBeLessThan(0.41);
          expect(side.sideOffset ?? 0, `${label} col=0 pure sideways lean right`).toBeGreaterThan(0.5);
        } else {
          // Near col 8: Islander sits toward the right edge of the middle third, camera leans left toward col 4.
          expect(edgePt.screenX, `${label} col=8 leans right in middle third`).toBeGreaterThan(0.59);
          expect(side.sideOffset ?? 0, `${label} col=8 pure sideways lean left`).toBeLessThan(-0.5);
        }
      }
    }

    // Backward movement: hopping back 1 row (stays above 85% down screen) must NOT move camera backward.
    const resting = createCrossingCamera({ row: 10, col: 4 });
    const afterSmallBack = stepCrossingCamera(resting, makeInput({ row: 9, col: 4, helper: true }), 0.5);
    expect(afterSmallBack.camRow).toBe(resting.camRow);
  });

  it('keeps Islander screenY within 0.01 and never moves the camera backward when hopping across every column on one row at all six sizes', () => {
    const dt = 1 / 60;
    const path = [4, 3, 2, 1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 5, 4, 0, 8];

    for (const [label, vp] of ALL_SIX_VIEWPORTS) {
      let state = createCrossingCamera({ row: 5, col: 4 });
      const initialY = projectGridPoint(state, 5, 4, vp.width, vp.height).screenY;
      const startCamRow = state.camRow;

      for (let idx = 1; idx < path.length; idx++) {
        const fromCol = path[idx - 1];
        const toCol = path[idx];
        const steps = Math.max(1, Math.abs(toCol - fromCol));
        const dir = Math.sign(toCol - fromCol);

        for (let s = 0; s < steps; s++) {
          const c0 = fromCol + s * dir;
          const c1 = c0 + dir;
          // 0.15 s ease-out sideways hop (9 frames at 60 Hz).
          for (let f = 0; f < 9; f++) {
            const t = (f + 1) / 9;
            const col = c0 + (c1 - c0) * (1 - (1 - t) * (1 - t));
            const prevRow = state.camRow;
            state = stepCrossingCamera(state, makeInput({ ...vp, row: 5, col, helper: true }), dt);
            expect(state.camRow, `${label} col=${col.toFixed(2)} never moves backward`).toBeGreaterThanOrEqual(prevRow - 1e-9);
            expect(state.camRow, `${label} col=${col.toFixed(2)} stays on row`).toBeCloseTo(startCamRow, 6);
            expect(state.retreating, `${label} col=${col.toFixed(2)} never retreats`).toBe(false);

            const pt = projectGridPoint(state, 5, col, vp.width, vp.height);
            expect(Math.abs(pt.screenY - initialY), `${label} col=${col.toFixed(2)} screenY stays within 0.01`).toBeLessThanOrEqual(0.01);
            expect(pt.screenX, `${label} col=${col.toFixed(2)} in middle third`).toBeGreaterThanOrEqual(MIDDLE_THIRD_MIN_X);
            expect(pt.screenX, `${label} col=${col.toFixed(2)} in middle third`).toBeLessThanOrEqual(MIDDLE_THIRD_MAX_X);
          }
        }

        // Let the sideways lean settle for 0.35 s and verify spec 72–79% resting screenY.
        for (let f = 0; f < 21; f++) {
          const prevRow = state.camRow;
          state = stepCrossingCamera(state, makeInput({ ...vp, row: 5, col: toCol, helper: true }), dt);
          expect(state.camRow, `${label} settle col=${toCol} never moves backward`).toBeGreaterThanOrEqual(prevRow - 1e-9);
          const pt = projectGridPoint(state, 5, toCol, vp.width, vp.height);
          expect(Math.abs(pt.screenY - initialY), `${label} settle col=${toCol} screenY within 0.01`).toBeLessThanOrEqual(0.01);
        }
        const settled = projectGridPoint(state, 5, toCol, vp.width, vp.height);
        expect(settled.screenY, `${label} col=${toCol} resting Y >= 0.72`).toBeGreaterThanOrEqual(0.72);
        expect(settled.screenY, `${label} col=${toCol} resting Y <= 0.79`).toBeLessThanOrEqual(0.79);
      }

      // Verify analytic projection matches real Three.js OrthographicCamera with nonzero sideOffset too.
      const cam = new OrthographicCamera();
      const pose = cameraPose(state, vp.width, vp.height);
      applyCrossingCamera(cam, pose);
      const analytic = projectGridPoint(state, 5, 8, vp.width, vp.height, 0);
      const real = projectWithThree(cam, 5, 8, 0);
      expect(analytic.screenX, `${label} Three.js screenX with sideOffset`).toBeCloseTo(real.screenX, 4);
      expect(analytic.screenY, `${label} Three.js screenY with sideOffset`).toBeCloseTo(real.screenY, 4);
    }
  });

  it('never moves the camera backward on a sideways hop after a hop back, at all six sizes, in every mode and frame rate', () => {
    const modes = [['normal', {}], ['helper', { helper: true }], ['reduced motion', { reducedMotion: true }]] as const;
    for (const [label, vp] of ALL_SIX_VIEWPORTS) for (const [mode, flags] of modes) for (const fps of [30, 60, 120]) for (const dir of [-1, 1]) {
      for (let pause = 0; pause <= 8; pause += 0.25) {
        const dt = 1 / fps, hopFrames = Math.round(0.15 * fps), ease = (t: number) => 1 - (1 - t) * (1 - t);
        let state = createCrossingCamera({ row: 10, col: 4 }), idle = 0;
        const step = (row: number, col: number, hopping: boolean) => {
          idle = hopping ? 0 : idle + dt;
          state = stepCrossingCamera(state, makeInput({ ...vp, ...flags, row, col, idleTime: idle }), dt);
        };
        for (let f = 1; f <= hopFrames; f++) step(10 - ease(f / hopFrames), 4, true);
        for (let f = 0; f < pause * fps; f++) step(9, 4, false);
        const before = state.camRow, yBefore = projectGridPoint(state, 9, 4, vp.width, vp.height).screenY;
        for (let f = 1; f <= hopFrames; f++) step(9, 4 + dir * ease(f / hopFrames), true);
        const where = `${label}, ${mode}, ${fps} fps, pause ${pause}, dir ${dir}`;
        expect(state.camRow, where).toBeGreaterThanOrEqual(before - 1e-9);
        expect(Math.abs(projectGridPoint(state, 9, 4 + dir, vp.width, vp.height).screenY - yBefore), where).toBeLessThanOrEqual(0.01);
      }
    }
  });

  it('drifts forward gently at 0.45 rows/s until the Islander sits at 80%, then stops and waits; never drifts with Helper, Reduce Motion, or Number Lagoon', () => {
    const dt = 1 / 60;
    let state = createCrossingCamera({ row: 12, col: 4 });
    let idle = 0;

    while (idle < DRIFT_IDLE_DELAY) {
      idle += dt;
      state = stepCrossingCamera(state, makeInput({ row: 12, col: 4, idleTime: idle }), dt);
    }
    const rowAtDriftStart = state.camRow;

    for (let f = 0; f < 30; f++) {
      idle += dt;
      state = stepCrossingCamera(state, makeInput({ row: 12, col: 4, idleTime: idle }), dt);
    }
    const measuredRate = (state.camRow - rowAtDriftStart) / 0.5;
    expect(measuredRate).toBeCloseTo(DRIFT_SPEED, 2);

    for (let f = 0; f < 1800; f++) {
      idle += dt;
      state = stepCrossingCamera(state, makeInput({ row: 12, col: 4, idleTime: idle }), dt);
    }
    const parked = projectGridPoint(state, 12, 4, PORTRAIT_PHONE.width, PORTRAIT_PHONE.height);
    expect(parked.screenY).toBeCloseTo(0.8, 3);
    const parkedRow = state.camRow;

    for (let f = 0; f < 600; f++) {
      idle += dt;
      state = stepCrossingCamera(state, makeInput({ row: 12, col: 4, idleTime: idle }), dt);
    }
    expect(state.camRow).toBe(parkedRow);

    for (const flag of [{ helper: true }, { reducedMotion: true }, { countingLevel: true }] as const) {
      let noDrift = createCrossingCamera({ row: 12, col: 4 });
      for (let f = 0; f < 600; f++) {
        noDrift = stepCrossingCamera(noDrift, makeInput({ row: 12, col: 4, idleTime: 5 + f * dt, ...flag }), dt);
      }
      expect(noDrift.camRow, JSON.stringify(flag)).toBe(12);
    }
  });

  it('keeps the whole Islander (feet and head) on screen from frame 1 after a 6–8 row jump back and finishes easing within 0.4 s; cuts with Reduce Motion', () => {
    const dt = 1 / 60;

    // 1. Sudden 6-row, 7-row and 8-row jump back in one frame across portrait & landscape.
    for (const [label, vp] of [
      ['portrait SE', PORTRAIT_SE],
      ['portrait phone', PORTRAIT_PHONE],
      ['landscape iPad', LANDSCAPE_IPAD],
    ] as const) {
      for (const jumpBack of [6, 7, 8] as const) {
        const startRow = 26;
        const landRow = startRow - jumpBack;
        const beforeHit = createCrossingCamera({ row: startRow, col: 4 });

        // Frame 1 (normal motion): whole Islander (feet y=0 and head y=1.35) MUST be on screen immediately,
        // while still sliding smoothly (not snapped all the way to 80%).
        const after1Frame = stepCrossingCamera(beforeHit, makeInput({ ...vp, row: landRow, col: 4 }), dt);
        expect(after1Frame.retreating, `${label} -${jumpBack} slides`).toBe(true);
        const feet1 = projectGridPoint(after1Frame, landRow, 4, vp.width, vp.height, 0);
        const head1 = projectGridPoint(after1Frame, landRow, 4, vp.width, vp.height, ISLANDER_SCALED_HEIGHT);
        expect(feet1.screenY, `${label} -${jumpBack} frame 1 feet on screen`).toBeLessThanOrEqual(0.95);
        expect(feet1.screenY, `${label} -${jumpBack} frame 1 still above 80% ease`).toBeGreaterThan(0.82);
        expect(head1.screenY, `${label} -${jumpBack} frame 1 head on screen`).toBeGreaterThan(0.02);
        expect(feet1.screenX, `${label} -${jumpBack} frame 1 X in middle third`).toBeGreaterThanOrEqual(MIDDLE_THIRD_MIN_X);
        expect(feet1.screenX, `${label} -${jumpBack} frame 1 X in middle third`).toBeLessThanOrEqual(MIDDLE_THIRD_MAX_X);

        // Ease completes to ~80% within 0.4 s (24 frames), keeping whole Islander on screen every single frame.
        let eased = after1Frame;
        for (let f = 1; f < 24; f++) {
          eased = stepCrossingCamera(eased, makeInput({ ...vp, row: landRow, col: 4 }), dt);
          const feet = projectGridPoint(eased, landRow, 4, vp.width, vp.height, 0);
          const head = projectGridPoint(eased, landRow, 4, vp.width, vp.height, ISLANDER_SCALED_HEIGHT);
          expect(feet.screenY, `${label} -${jumpBack} f=${f} feet`).toBeLessThanOrEqual(0.95);
          expect(head.screenY, `${label} -${jumpBack} f=${f} head`).toBeGreaterThan(0.02);
        }
        const endPt = projectGridPoint(eased, landRow, 4, vp.width, vp.height);
        expect(endPt.screenY, `${label} -${jumpBack} ends near 80%`).toBeGreaterThanOrEqual(0.79);
        expect(endPt.screenY, `${label} -${jumpBack} ends near 80%`).toBeLessThanOrEqual(0.815);

        // Reduce Motion: cuts immediately on frame 1 to exact 80%.
        const cut = stepCrossingCamera(
          beforeHit,
          makeInput({ ...vp, row: landRow, col: 4, reducedMotion: true }),
          dt,
        );
        expect(cut.retreating, `${label} -${jumpBack} RM cut`).toBe(false);
        const cutPt = projectGridPoint(cut, landRow, 4, vp.width, vp.height);
        expect(cutPt.screenY, `${label} -${jumpBack} RM cut at 80%`).toBeCloseTo(0.8, 3);
      }
    }

    // 2. Longest hop back: 8 rows behind furthest row, one hop every 0.15 s.
    for (const [label, vp] of [['portrait', PORTRAIT_PHONE], ['landscape', LANDSCAPE_IPAD]] as const) {
      let state = createCrossingCamera({ row: 20, col: 4 });
      for (let back = 1; back <= 8; back++) {
        const targetRow = 20 - back;
        for (let f = 0; f < 9; f++) {
          const t = (f + 1) / 9;
          const row = targetRow + 1 - (1 - (1 - t) * (1 - t));
          state = stepCrossingCamera(state, makeInput({ ...vp, row, col: 4 }), dt);
          const feet = projectGridPoint(state, row, 4, vp.width, vp.height, 0);
          const head = projectGridPoint(state, row, 4, vp.width, vp.height, ISLANDER_SCALED_HEIGHT);
          expect(feet.screenY, `${label} hop-back ${back} feet on screen`).toBeLessThanOrEqual(0.95);
          expect(head.screenY, `${label} hop-back ${back} head on screen`).toBeGreaterThan(0.02);
        }
      }
      for (let f = 0; f < 24; f++) {
        state = stepCrossingCamera(state, makeInput({ ...vp, row: 12, col: 4 }), dt);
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
      rotated = stepCrossingCamera(rotated, makeInput({ ...LANDSCAPE_IPAD, row: 10, col: 4 }), dt);
    }
    const afterRotateEase = projectGridPoint(rotated, 10, 4, LANDSCAPE_IPAD.width, LANDSCAPE_IPAD.height);
    expect(afterRotateEase.screenY).toBeGreaterThanOrEqual(0.79);
    expect(afterRotateEase.screenY).toBeLessThanOrEqual(0.815);

    const rotatedCut = stepCrossingCamera(
      nearBottomPortrait,
      makeInput({ ...LANDSCAPE_IPAD, row: 10, col: 4, reducedMotion: true }),
      dt,
    );
    const afterRotateCut = projectGridPoint(rotatedCut, 10, 4, LANDSCAPE_IPAD.width, LANDSCAPE_IPAD.height);
    expect(afterRotateCut.screenY).toBeCloseTo(0.8, 3);
  });

  it('stays pure to callers and supports zero-allocation scratch outputs', () => {
    const prev = Object.freeze({ camRow: 5, camCol: 4, retreating: false });
    const input = makeInput({ row: 9, col: 2 });

    // Pure call without `out`: returns new state, never mutates `prev`.
    const pureNext = stepCrossingCamera(prev, input, 0.1);
    expect(pureNext).not.toBe(prev);
    expect(prev.camRow).toBe(5);
    expect(prev.camCol).toBe(4);

    // Scratch output: returns the exact scratch object with identical math.
    const stateScratch = { camRow: 0, camCol: 0, sideOffset: 0, retreating: false };
    const scratchNext = stepCrossingCamera(prev, input, 0.1, stateScratch);
    expect(scratchNext).toBe(stateScratch);
    expect(scratchNext.camRow).toBeCloseTo(pureNext.camRow, 10);
    expect(scratchNext.camCol).toBeCloseTo(pureNext.camCol, 10);
    expect(scratchNext.sideOffset).toBeCloseTo(pureNext.sideOffset ?? 0, 10);
    expect(scratchNext.retreating).toBe(pureNext.retreating);

    // Scratch pose & world point reuse.
    const poseScratch = createCameraPoseScratch();
    const pose = cameraPose(pureNext, PORTRAIT_PHONE.width, PORTRAIT_PHONE.height, poseScratch);
    expect(pose).toBe(poseScratch);

    const ptScratch: [number, number, number] = [0, 0, 0];
    const pt = gridToWorld(10, 2, 0.5, ptScratch);
    expect(pt).toBe(ptScratch);
    expect(pt).toEqual([-2, 0.5, -10]);
  });
});
