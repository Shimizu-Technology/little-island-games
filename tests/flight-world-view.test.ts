import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import {
  applyFlightCamera,
  DIVE_DELAY_SECONDS,
  DIVE_EASE_SECONDS,
  flightNoseAngleDeg,
  flightView,
  hoverSettleAngleDeg,
  HOVER_SETTLE_SECONDS,
  ISLANDER_OVAL_W,
  LIFT_PITCH_RISE_SECONDS,
  LIFT_PITCH_UP_DEG,
  lookaheadTrunkShowing,
  MAX_FLIGHT_SPEED_H,
  MAX_PITCH_DOWN_DEG,
  MIN_LOOKAHEAD_SECONDS,
  projectFlightPoint,
  WIDEST_TRUNK_H,
  WORLD_H,
} from '../src/arcade/games/fruit-bat-flight/three/view';

const TARGET_VIEWPORTS = [
  { label: '375x667', width: 375, height: 667, portrait: true },
  { label: '390x844', width: 390, height: 844, portrait: true },
  { label: '844x390', width: 844, height: 390, portrait: false },
  { label: '932x430', width: 932, height: 430, portrait: false },
  { label: '768x1024', width: 768, height: 1024, portrait: true },
  { label: '1024x768', width: 1024, height: 768, portrait: false },
] as const;

// Header (ArcadeScreen) and score row (the 3D boards' HUD) at text size 1, in points.
const HEADER_PAD = 8;
const HEADER_ROW = 44;
const SCORE_GAP = 6;
const SCORE_PILL = 34;
const SCORE_BAR = 6 + 6;
const headerAndScoreBottom = (notch: number) => notch + HEADER_PAD + HEADER_ROW + HEADER_PAD + SCORE_GAP + SCORE_PILL + SCORE_BAR;

describe('Fruit Bat Flight view', () => {
  it('fills 70% in portrait from 0.165 down and at least 80% in landscape, Islander 22-30% in portrait and up to 40% wide', () => {
    for (const vp of TARGET_VIEWPORTS) {
      const v = flightView(vp.width, vp.height);
      if (vp.portrait) {
        expect(v.playfieldFillY, vp.label).toBeCloseTo(0.7, 6);
        expect(v.playfieldTopScreenY, vp.label).toBeCloseTo(0.165, 6);
        expect(v.islanderScreenX, vp.label).toBeGreaterThanOrEqual(0.22);
        expect(v.islanderScreenX, vp.label).toBeLessThanOrEqual(0.3);
        expect(1 - v.playfieldBottomScreenY, vp.label).toBeGreaterThan(0.12);
      } else {
        expect(v.playfieldFillY, vp.label).toBeGreaterThanOrEqual(0.8);
        expect(v.islanderScreenX, vp.label).toBeGreaterThanOrEqual(0.28);
        expect(v.islanderScreenX, vp.label).toBeLessThanOrEqual(0.4);
      }
    }
  });

  it('keeps the highest opening edge (0.94 H) below the header and score row on tall phones with a 59 px notch', () => {
    for (const [w, h, notch] of [[390, 844, 59], [393, 852, 59], [430, 932, 59], [375, 667, 20], [768, 1024, 24]] as const) {
      const v = flightView(w, h);
      const edgePx = (v.playfieldTopScreenY + v.playfieldFillY * (1 - 0.94)) * h;
      expect(edgePx, `${w}x${h}`).toBeGreaterThanOrEqual(headerAndScoreBottom(notch));
    }
  });

  it('shows at least a third of the widest trunk 1.5 s before it arrives at 0.28 H/s plus 3.5%, on every size', () => {
    const shown: Record<string, number> = {};
    for (const vp of TARGET_VIEWPORTS) {
      const v = flightView(vp.width, vp.height);
      const cam = new PerspectiveCamera();
      const x = 3;
      applyFlightCamera(cam, v, x);
      // The tree arrives when its near edge meets the front of the oval; 1.5 s earlier it is this far ahead.
      const nearEdge = x + ISLANDER_OVAL_W / 2 + MAX_FLIGHT_SPEED_H * MIN_LOOKAHEAD_SECONDS;
      const third = new Vector3((nearEdge + WIDEST_TRUNK_H / 3) * WORLD_H, 0.5 * WORLD_H, 0).project(cam);
      expect((third.x + 1) / 2, vp.label).toBeLessThanOrEqual(1 + 1e-9);
      shown[vp.label] = lookaheadTrunkShowing(v);
      expect(shown[vp.label], vp.label).toBeGreaterThanOrEqual(1 / 3 - 1e-9);
    }
    // 390x844 is the tight one: the Islander moves left so exactly a third shows.
    expect(shown['390x844']).toBeCloseTo(1 / 3, 3);
  });

  it('lowers the fill only when even 22% from the left cannot show a third of the trunk', () => {
    const narrow = flightView(320, 800);
    expect(narrow.lookaheadOverride).toBe(true);
    expect(narrow.islanderScreenX).toBeCloseTo(0.22, 6);
    expect(narrow.playfieldFillY).toBeLessThan(0.7);
    expect(lookaheadTrunkShowing(narrow)).toBeGreaterThanOrEqual(1 / 3 - 1e-9);
  });

  it('matches the Three.js camera exactly and never moves vertically or zooms', () => {
    for (const vp of TARGET_VIEWPORTS) {
      const v = flightView(vp.width, vp.height);
      const cam = new PerspectiveCamera();
      const flightX = 4.25;
      applyFlightCamera(cam, v, flightX);
      const p = new Vector3(flightX * WORLD_H, 0.5 * WORLD_H, 0).project(cam);
      expect((p.x + 1) * 0.5).toBeCloseTo(v.islanderScreenX, 5);
      const analytic = projectFlightPoint(v, flightX, flightX, 0.5);
      expect(analytic.screenY).toBeCloseTo((1 - p.y) * 0.5, 5);
      const top = new Vector3(flightX * WORLD_H, WORLD_H, 0).project(cam);
      const bottom = new Vector3(flightX * WORLD_H, 0, 0).project(cam);
      expect((1 - top.y) * 0.5).toBeCloseTo(v.playfieldTopScreenY, 5);
      expect((1 - bottom.y) * 0.5).toBeCloseTo(v.playfieldBottomScreenY, 5);
      const again = flightView(vp.width, vp.height);
      expect(again.cameraY).toBe(v.cameraY);
      expect(again.vfovDeg).toBe(v.vfovDeg);
    }
  });
});

describe('Nose angle', () => {
  it('rises to +20° within 0.1 s, holds until 0.5 s, then eases to at most -30°', () => {
    expect(flightNoseAngleDeg(0, true)).toBe(0);
    expect(flightNoseAngleDeg(0, false, -30)).toBeCloseTo(-30, 5);
    expect(flightNoseAngleDeg(LIFT_PITCH_RISE_SECONDS, false, -30)).toBeCloseTo(LIFT_PITCH_UP_DEG, 5);
    expect(flightNoseAngleDeg(DIVE_DELAY_SECONDS, false)).toBeCloseTo(LIFT_PITCH_UP_DEG, 5);
    const mid = flightNoseAngleDeg(DIVE_DELAY_SECONDS + DIVE_EASE_SECONDS * 0.5, false);
    expect(mid).toBeLessThan(LIFT_PITCH_UP_DEG);
    expect(mid).toBeGreaterThan(MAX_PITCH_DOWN_DEG);
    expect(flightNoseAngleDeg(2.5, false)).toBeCloseTo(MAX_PITCH_DOWN_DEG, 5);
  });

  it('settles level over a few frames when a hover starts', () => {
    expect(hoverSettleAngleDeg(-30, 0)).toBe(-30);
    expect(hoverSettleAngleDeg(-30, 1 / 60)).toBeGreaterThan(-30);
    expect(hoverSettleAngleDeg(-30, 1 / 60)).toBeLessThan(-25);
    expect(hoverSettleAngleDeg(-30, HOVER_SETTLE_SECONDS)).toBeCloseTo(0, 6);
  });
});
