import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import {
  applyFlightCamera,
  DIVE_DELAY_SECONDS,
  DIVE_EASE_SECONDS,
  flightNoseAngleDeg,
  flightView,
  ISLANDER_OVAL_W,
  LIFT_PITCH_RISE_SECONDS,
  LIFT_PITCH_UP_DEG,
  MAX_FLIGHT_SPEED_H,
  MAX_PITCH_DOWN_DEG,
  MIN_LOOKAHEAD_SECONDS,
  projectFlightPoint,
  WORLD_H,
} from '../src/arcade/games/fruit-bat-flight/three/view';

const TARGET_VIEWPORTS = [
  { label: 'small phone portrait 375x667', width: 375, height: 667, portrait: true },
  { label: 'large phone portrait 390x844', width: 390, height: 844, portrait: true },
  { label: 'phone landscape 844x390', width: 844, height: 390, portrait: false },
  { label: 'large phone landscape 932x430', width: 932, height: 430, portrait: false },
  { label: 'iPad portrait 768x1024', width: 768, height: 1024, portrait: true },
  { label: 'iPad landscape 1024x768', width: 1024, height: 768, portrait: false },
] as const;

describe('Fruit Bat Flight pure view function', () => {
  it('meets playfield fill, Islander position, and >= 1.5 s lookahead on every target device', () => {
    for (const vp of TARGET_VIEWPORTS) {
      const v = flightView(vp.width, vp.height);

      if (vp.portrait) {
        expect(v.landscape, vp.label).toBe(false);
        expect(v.playfieldFillY, vp.label).toBeGreaterThanOrEqual(0.7);
        expect(v.playfieldFillY, vp.label).toBeLessThanOrEqual(0.75);
        expect(v.islanderScreenX, vp.label).toBeGreaterThanOrEqual(0.28);
        expect(v.islanderScreenX, vp.label).toBeLessThanOrEqual(0.3);
        // Leaves below the playfield in portrait.
        expect(1 - v.playfieldBottomScreenY, vp.label).toBeGreaterThanOrEqual(0.15);
      } else {
        expect(v.landscape, vp.label).toBe(true);
        expect(v.playfieldFillY, vp.label).toBeGreaterThanOrEqual(0.8);
        expect(v.islanderScreenX, vp.label).toBeGreaterThanOrEqual(0.28);
        expect(v.islanderScreenX, vp.label).toBeLessThanOrEqual(0.4);
      }

      // 1.5 s lookahead at top speed (0.28 H/s + 3.5% tailwind = 0.2898 H/s),
      // checked both centre-to-centre AND leading-edge-to-leading-edge.
      const centreLookaheadSeconds = v.aheadH / MAX_FLIGHT_SPEED_H;
      const edgeLookaheadSeconds = (v.aheadH - ISLANDER_OVAL_W * 0.5) / MAX_FLIGHT_SPEED_H;
      expect(centreLookaheadSeconds, `${vp.label} centre lookahead`).toBeGreaterThanOrEqual(MIN_LOOKAHEAD_SECONDS);
      expect(edgeLookaheadSeconds, `${vp.label} edge lookahead`).toBeGreaterThanOrEqual(MIN_LOOKAHEAD_SECONDS);
    }
  });

  it('lets the 1.5 s lookahead rule win on ultra-narrow screens where portrait ranges cannot satisfy it', () => {
    const ultraNarrow = flightView(320, 800);
    const edgeLookaheadSeconds = (ultraNarrow.aheadH - ISLANDER_OVAL_W * 0.5) / MAX_FLIGHT_SPEED_H;
    expect(ultraNarrow.lookaheadOverride).toBe(true);
    expect(edgeLookaheadSeconds).toBeGreaterThanOrEqual(MIN_LOOKAHEAD_SECONDS);
    expect(ultraNarrow.playfieldFillY).toBeLessThan(0.7);
  });

  it('matches Three.js PerspectiveCamera projection exactly and never moves vertically or zooms', () => {
    for (const vp of TARGET_VIEWPORTS) {
      const v = flightView(vp.width, vp.height);
      const cam = new PerspectiveCamera();
      const flightX = 4.25;
      applyFlightCamera(cam, v, flightX);

      // Islander centre at (flightX, 0.5) projects to exact islanderScreenX.
      const pIslander = new Vector3(flightX * WORLD_H, 0.5 * WORLD_H, 0).project(cam);
      const sxIslander = (pIslander.x + 1) * 0.5;
      const syIslander = (1 - pIslander.y) * 0.5;
      expect(sxIslander).toBeCloseTo(v.islanderScreenX, 5);

      const analytic = projectFlightPoint(v, flightX, flightX, 0.5);
      expect(analytic.screenX).toBeCloseTo(sxIslander, 5);
      expect(analytic.screenY).toBeCloseTo(syIslander, 5);

      // Playfield top (y = 1) and leaf tops (y = 0) span exact playfieldFillY.
      const pTop = new Vector3(flightX * WORLD_H, WORLD_H, 0).project(cam);
      const pBot = new Vector3(flightX * WORLD_H, 0, 0).project(cam);
      const topScreenY = (1 - pTop.y) * 0.5;
      const botScreenY = (1 - pBot.y) * 0.5;
      expect(topScreenY).toBeCloseTo(v.playfieldTopScreenY, 5);
      expect(botScreenY).toBeCloseTo(v.playfieldBottomScreenY, 5);
      expect(botScreenY - topScreenY).toBeCloseTo(v.playfieldFillY, 5);

      // Pure function of screen size only: cameraY, vfovDeg, cameraZ are strictly constant.
      const vAgain = flightView(vp.width, vp.height);
      expect(vAgain.cameraY).toBe(v.cameraY);
      expect(vAgain.vfovDeg).toBe(v.vfovDeg);
      expect(vAgain.cameraZ).toBe(v.cameraZ);
    }
  });
});

describe('Glider nose angle curve (spec Lift and fall)', () => {
  it('holds level when hovering, rises to +20° within 0.1 s, holds until 0.5 s, and eases to at most -30°', () => {
    expect(flightNoseAngleDeg(0, true)).toBe(0);
    expect(flightNoseAngleDeg(0.8, true, -30)).toBe(0);

    // Rising from a -30° dive on a fresh tap reaches +20° within 0.1 s.
    expect(flightNoseAngleDeg(0, false, -30)).toBeCloseTo(-30, 5);
    expect(flightNoseAngleDeg(0.05, false, -30)).toBeGreaterThan(-10);
    expect(flightNoseAngleDeg(LIFT_PITCH_RISE_SECONDS, false, -30)).toBeCloseTo(LIFT_PITCH_UP_DEG, 5);

    // Holds +20° until 0.5 s after the tap.
    expect(flightNoseAngleDeg(0.25, false)).toBeCloseTo(LIFT_PITCH_UP_DEG, 5);
    expect(flightNoseAngleDeg(DIVE_DELAY_SECONDS, false)).toBeCloseTo(LIFT_PITCH_UP_DEG, 5);

    // After 0.5 s, eases down smoothly to -30° and never dips below -30°.
    const midDive = flightNoseAngleDeg(DIVE_DELAY_SECONDS + DIVE_EASE_SECONDS * 0.5, false);
    expect(midDive).toBeLessThan(LIFT_PITCH_UP_DEG);
    expect(midDive).toBeGreaterThan(MAX_PITCH_DOWN_DEG);

    expect(flightNoseAngleDeg(DIVE_DELAY_SECONDS + DIVE_EASE_SECONDS, false)).toBeCloseTo(MAX_PITCH_DOWN_DEG, 5);
    expect(flightNoseAngleDeg(2.5, false)).toBeCloseTo(MAX_PITCH_DOWN_DEG, 5);
  });
});
