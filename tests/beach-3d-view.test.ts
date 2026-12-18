import { describe, expect, it, vi } from 'vitest';
import { OrthographicCamera, Vector3 } from 'three';
import { BALL_OVERHANG_U, beachFraming, courtToScreen, type BeachMode } from '../src/arcade/games/beach-ball/play/framing';
import {
  ALIGN_TOLERANCE_U,
  alignmentError,
  APEX_SCALE,
  applyBeachCamera,
  BALL_R,
  ballCues,
  beachCameraPose,
  bounceAltitude,
  centreError,
  clampPaddleX,
  CONTACT_Y,
  courtToWorld,
  MAX_ALT,
  ndcToCourt,
  PADDLE_BACK_Y,
  PADDLE_FRONT_Y,
  PADDLE_W_HELPER,
  PADDLE_W_NORMAL,
  PADDLE_Y,
  paddleHitbox,
  projectToScreen,
  RING_HIT_R,
  RING_R,
  SHADOW_APEX_SCALE,
  SUN_DIR,
  SUN_SHIFT_U,
  worldToCourt,
} from '../src/arcade/games/beach-ball/three';
import { BEACH_DEVICES } from './helpers/beach-devices';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const MODES: readonly BeachMode[] = ['solo', 'together'];

describe('Beach Ball camera: fixed, straight down, full bleed', () => {
  it('looks straight down at 90 degrees with no zoom, and its pose depends only on the screen', () => {
    for (const d of BEACH_DEVICES) {
      for (const mode of MODES) {
        const f = beachFraming(d.w, d.h, { top: d.top, bottom: d.bottom }, mode);
        const pose = beachCameraPose(f);
        expect(pose.elevationDeg).toBe(90);
        expect(pose.zoom).toBe(1);
        expect(pose.position[0]).toBe(pose.target[0]);
        expect(pose.position[2]).toBe(pose.target[2]);
        expect(pose.position[1]).toBeGreaterThan(pose.target[1]);
        expect(pose.up).toEqual([0, 0, -1]);
        // The frustum is exactly the framing's full-bleed view: the whole screen, court included.
        expect(pose.right - pose.left).toBeCloseTo(f.width / f.scale, 9);
        expect(pose.top - pose.bottom).toBeCloseTo(f.height / f.scale, 9);
        // The same screen always gives the same pose: no pan, zoom or shake can creep in.
        expect(beachCameraPose(beachFraming(d.w, d.h, { top: d.top, bottom: d.bottom }, mode))).toEqual(pose);
      }
    }
  });

  it('maps court (x, y) at any altitude 1:1 onto the framing\'s screen point, in the pure projection and in three\'s camera', () => {
    const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 10);
    let worst = 0;
    for (const d of BEACH_DEVICES) {
      for (const mode of MODES) {
        const f = beachFraming(d.w, d.h, { top: d.top, bottom: d.bottom }, mode);
        const pose = beachCameraPose(f);
        applyBeachCamera(camera, pose);
        for (let x = -40; x <= 400; x += 40) {
          for (let y = -40; y <= 640; y += 40) {
            for (const alt of [0, 9, MAX_ALT, 62]) {
              const [wx, wy, wz] = courtToWorld(x, y, alt);
              expect(worldToCourt(wx, wy, wz)).toEqual({ x, y });
              const want = courtToScreen(f, x, y);
              const pure = projectToScreen(f, pose, wx, wy, wz);
              expect(Math.abs(pure.x - want.x)).toBeLessThan(1e-9);
              expect(Math.abs(pure.y - want.y)).toBeLessThan(1e-9);
              const ndc = new Vector3(wx, wy, wz).project(camera);
              const back = ndcToCourt(f, ndc.x, ndc.y);
              worst = Math.max(worst, Math.abs(back.x - x), Math.abs(back.y - y));
            }
          }
        }
      }
    }
    // The only error is float rounding in three's matrices, far inside the 1 u alignment tolerance.
    expect(worst).toBeLessThan(1e-3);
    console.log('worst camera round trip (u):', worst);
  });

  it('draws both seats with identical proportions, mirrored about midcourt', () => {
    for (const d of BEACH_DEVICES) {
      const f = beachFraming(d.w, d.h, { top: d.top, bottom: d.bottom }, 'together');
      const a = courtToScreen(f, 100, PADDLE_Y[0]), b = courtToScreen(f, 186, PADDLE_Y[0]);
      const c = courtToScreen(f, 100, PADDLE_Y[1]), e = courtToScreen(f, 186, PADDLE_Y[1]);
      expect(b.x - a.x).toBeCloseTo(e.x - c.x, 9);
      expect(courtToScreen(f, 180, 300).y - c.y).toBeCloseTo(a.y - courtToScreen(f, 180, 300).y, 9);
    }
  });
});

describe('Beach Ball court measurements', () => {
  it('keeps the spec\'s paddle, contact and ring numbers', () => {
    expect([PADDLE_W_NORMAL, PADDLE_W_HELPER]).toEqual([86, 116]);
    expect(PADDLE_Y).toEqual([535, 65]);
    expect(PADDLE_FRONT_Y).toEqual([525, 75]);
    expect(PADDLE_BACK_Y).toEqual([545, 55]);
    expect(CONTACT_Y).toEqual([511, 89]);
    expect(CONTACT_Y[0] - CONTACT_Y[1]).toBe(422);
    expect(RING_R).toBe(30);
    expect(RING_HIT_R).toBe(44);
    expect(BALL_R).toBe(14);
  });

  it('builds the rules\' paddle capsule and clamps the rail to [width / 2, 360 - width / 2]', () => {
    const h = paddleHitbox(0, 120, 86);
    expect(h).toMatchObject({ cx: 120, cy: 535, halfW: 43, halfH: 10, capR: 10, capXs: [87, 153] });
    expect(paddleHitbox(1, 180, 116).capXs).toEqual([132, 228]);
    expect([clampPaddleX(0, 86), clampPaddleX(999, 86), clampPaddleX(0, 116), clampPaddleX(999, 116)]).toEqual([43, 317, 58, 302]);
    expect(clampPaddleX(Number.NaN, 86)).toBe(180);
  });

  it('measures drawn-versus-counted error from centres and half extents, against a 1 u tolerance', () => {
    const shape = { cx: 100, cy: 535, halfW: 43, halfH: 10 };
    expect(ALIGN_TOLERANCE_U).toBe(1);
    expect(alignmentError({ minX: 57, maxX: 143, minY: 525, maxY: 545 }, shape)).toBe(0);
    expect(alignmentError({ minX: 57.8, maxX: 143.8, minY: 525, maxY: 545 }, shape)).toBeCloseTo(0.8, 9);
    expect(alignmentError({ minX: 56, maxX: 144, minY: 524.5, maxY: 545.5 }, shape)).toBeCloseTo(1, 9);
    expect(alignmentError({ minX: 57, maxX: 143, minY: 523, maxY: 545 }, shape)).toBeCloseTo(1, 9);
    expect(centreError({ minX: 0, maxX: 10, minY: 0, maxY: 20 }, 5.5, 10)).toBeCloseTo(0.5, 9);
  });
});

describe('Beach Ball height cues', () => {
  it('arcs from 0 u at each contact line to 18 u at midcourt, and stays on the sand past contact', () => {
    expect(bounceAltitude(89)).toBe(0);
    expect(bounceAltitude(511)).toBe(0);
    expect(bounceAltitude(300)).toBeCloseTo(18, 9);
    expect(bounceAltitude(40)).toBe(0);
    expect(bounceAltitude(560)).toBe(0);
    expect(bounceAltitude(Number.NaN)).toBe(0);
    for (let y = 89; y + 7 <= 300; y += 7) expect(bounceAltitude(y + 7)).toBeGreaterThanOrEqual(bounceAltitude(y));
    for (let y = 300; y + 7 <= 511; y += 7) expect(bounceAltitude(y + 7)).toBeLessThanOrEqual(bounceAltitude(y));
    for (let y = 89; y <= 511; y += 3) expect(bounceAltitude(y)).toBeCloseTo(bounceAltitude(600 - y), 9);
  });

  it('shrinks the shadow 1.00x to 0.82x, shifts the ball 0 to 6 u along the sun and grows it 1.00x to 1.16x, together', () => {
    const at = (alt: number) => ballCues(alt, false);
    expect(at(0)).toMatchObject({ shadowScale: 1, offsetX: 0, offsetY: 0, scale: 1 });
    expect(at(18).shadowScale).toBeCloseTo(SHADOW_APEX_SCALE, 9);
    expect(SHADOW_APEX_SCALE).toBe(0.82);
    expect(at(18).scale).toBeCloseTo(1.16, 9);
    expect(APEX_SCALE).toBe(1.16);
    expect(Math.hypot(at(18).offsetX, at(18).offsetY)).toBeCloseTo(6, 9);
    expect(SUN_SHIFT_U).toBe(6);
    expect(Math.hypot(...SUN_DIR)).toBeCloseTo(1, 12);
    // The offset follows alt / 18 x 6 u, so all three cues move in lockstep.
    for (let alt = 0; alt <= 18; alt += 1.5) {
      const c = at(alt), t = alt / 18;
      expect(Math.hypot(c.offsetX, c.offsetY)).toBeCloseTo(6 * t, 9);
      expect(c.scale).toBeCloseTo(1 + 0.16 * t, 9);
      expect(c.shadowScale).toBeCloseTo(1 - 0.18 * t, 9);
      // The shadow softens toward the top of the arc.
      if (alt > 0) expect(c.shadowOpacity).toBeLessThan(at(0).shadowOpacity);
      // The drawn ball never reaches past its circle by more than the framing's 8.24 u overhang.
      expect(Math.hypot(c.offsetX, c.offsetY) + (c.scale - 1) * BALL_R).toBeLessThanOrEqual(BALL_OVERHANG_U + 1e-9);
    }
    // Out-of-range altitudes clamp to the arc.
    expect(at(40)).toEqual(at(18));
    expect(at(-3)).toEqual(at(0));
  });

  it('flattens every cue to 1.00x and 0 u under Reduce Motion, at every altitude', () => {
    for (let alt = 0; alt <= 18; alt += 1) {
      const c = ballCues(alt, true);
      expect(c).toMatchObject({ shadowScale: 1, offsetX: 0, offsetY: 0, scale: 1, lift: 0 });
      expect(c.shadowOpacity).toBe(ballCues(0, false).shadowOpacity);
    }
  });
});
