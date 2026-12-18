import { describe, expect, it, vi } from 'vitest';
import { OrthographicCamera, Vector3 } from 'three';
import { defaultLook } from '../src/islander/look';
import {
  applyGroveCamera,
  CAMERA_ELEVATION_DEG,
  COS_EL,
  GroveWorld,
  groveCameraPose,
  groveFraming,
  groveToScreen,
  groveToWorld,
  screenPointsFromPixels,
  screenToGrove,
  shadowY,
  SIN_EL,
  twinTossXs,
  worldToGrove,
  type GroveSceneFrame,
} from '../src/arcade/games/palm-patrol/three';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/**
 * The spec's safe-area framing table (spec-palm-patrol.md), as printed: rounded values are checked to
 * the precision they are printed at.
 */
const TABLE = [
  { label: 'compact portrait', w: 375, h: 667, top: 20, bottom: 0, binding: 'width', scale: 0.997, box: [359, 598], cover: [95.7, 89.7], margin: 8, islander: 87.2, thumb: 85.3, thumbPct: 12.8, beetle: 35.9 },
  { label: 'standard portrait', w: 390, h: 844, top: 47, bottom: 34, binding: 'width', scale: 1.039, box: [374, 623], cover: [95.9, 73.9], margin: 8, islander: 77.4, thumb: 157.1, thumbPct: 18.6, beetle: 37.4 },
  { label: 'large portrait', w: 430, h: 932, top: 59, bottom: 34, binding: 'width', scale: 1.15, box: [414, 690], cover: [96.3, 74.0], margin: 8, islander: 77.7, thumb: 173.5, thumbPct: 18.6, beetle: 41.4 },
  { label: 'iPad mini 6 portrait', w: 744, h: 1133, top: 24, bottom: 20, binding: 'height', scale: 1.735, box: [625, 1041], cover: [84.0, 91.9], margin: 60, islander: 85.2, thumb: 147.5, thumbPct: 13.0, beetle: 62.5 },
  { label: 'iPad 10.9 portrait', w: 820, h: 1180, top: 24, bottom: 20, binding: 'height', scale: 1.813, box: [653, 1088], cover: [79.6, 92.2], margin: 84, islander: 85.2, thumb: 154.1, thumbPct: 13.1, beetle: 65.3 },
  { label: 'iPad mini 6 landscape', w: 1133, h: 744, top: 24, bottom: 20, binding: 'height', scale: 1.087, box: [391, 652], cover: [34.5, 87.6], margin: 371, islander: 84.9, thumb: 92.4, thumbPct: 12.4, beetle: 39.1 },
  { label: 'iPad 10.9 landscape', w: 1180, h: 820, top: 24, bottom: 20, binding: 'height', scale: 1.213, box: [437, 728], cover: [37.0, 88.8], margin: 372, islander: 85.0, thumb: 103.1, thumbPct: 12.6, beetle: 43.7 },
  { label: 'large landscape', w: 932, h: 430, top: 0, bottom: 21, binding: 'height', scale: 0.682, box: [245, 409], cover: [26.3, 95.1], margin: 343, islander: 81.6, thumb: 57.9, thumbPct: 13.5, beetle: 24.5 },
  { label: 'standard landscape', w: 844, h: 390, top: 0, bottom: 21, binding: 'height', scale: 0.615, box: [221, 369], cover: [26.2, 94.6], margin: 311, islander: 81.2, thumb: 52.3, thumbPct: 13.4, beetle: 22.1 },
  { label: 'compact landscape', w: 667, h: 375, top: 0, bottom: 0, binding: 'height', scale: 0.625, box: [225, 375], cover: [33.7, 100.0], margin: 221, islander: 85.8, thumb: 53.1, thumbPct: 14.2, beetle: 22.5 },
] as const;

/** Equal at the precision the table prints `printed` at. */
const asPrinted = (value: number, printed: number, decimals: number) => {
  expect(Math.abs(value - printed), `${value} printed as ${printed}`).toBeLessThanOrEqual(0.5 * 10 ** -decimals + 1e-9);
};

function frame(w: number, h: number, top: number, bottom: number, extra: Partial<GroveSceneFrame> = {}): GroveSceneFrame {
  return { islander: { x: 180 }, beetles: [], husks: [], powerUps: [], shields: [], width: w, height: h, insets: { top, bottom }, clock: 0, reducedMotion: false, ...extra };
}

/** Screen point (pt) where a three camera draws a world point. */
function drawnAt(camera: OrthographicCamera, w: number, h: number, p: Vector3): { x: number; y: number } {
  const n = p.clone().project(camera);
  return { x: ((n.x + 1) / 2) * w, y: ((1 - n.y) / 2) * h };
}

describe('Palm Patrol grove framing', () => {
  it('matches the spec framing table on every phone and iPad, in both orientations', () => {
    for (const row of TABLE) {
      const f = groveFraming(row.w, row.h, { top: row.top, bottom: row.bottom });
      const tag = row.label;
      expect(f.binding, tag).toBe(row.binding);
      asPrinted(f.scale, row.scale, String(row.scale).split('.')[1]?.length ?? 0);
      asPrinted(f.boxWidth, row.box[0], 0);
      asPrinted(f.boxHeight, row.box[1], 0);
      asPrinted(f.coverageW * 100, row.cover[0], 1);
      asPrinted(f.coverageH * 100, row.cover[1], 1);
      asPrinted(f.sideMargin, row.margin, 0);
      asPrinted(f.islanderYFraction * 100, row.islander, 1);
      asPrinted(f.thumbRoom, row.thumb, 1);
      asPrinted(f.thumbRoomFraction * 100, row.thumbPct, 1);
      asPrinted(f.beetleWidth, row.beetle, 1);
    }
  });

  it('puts 75% of the spare beach below the playfield, with at least 85 pt of thumb room on the smallest portrait phone', () => {
    for (const row of TABLE) {
      const f = groveFraming(row.w, row.h, { top: row.top, bottom: row.bottom });
      const spare = f.availH - f.boxHeight;
      expect(f.boxTop - f.topHud, row.label).toBeCloseTo(0.25 * spare, 9);
      expect(f.height - f.insets.bottom - (f.boxTop + f.boxHeight), row.label).toBeCloseTo(0.75 * spare, 9);
      if (row.h > row.w) expect(f.thumbRoom, row.label).toBeGreaterThanOrEqual(85);
    }
    // The arithmetic check printed under the table, on 667 x 375.
    const c = groveFraming(667, 375, { top: 0, bottom: 0 });
    expect([c.availW, c.availH, c.scale, c.sideMargin]).toEqual([651, 375, 0.625, 221]);
    expect(c.islanderY).toBeCloseTo(321.875, 9);
  });

  it('moves the header and HUD into the side margins on short landscape phones only, with margins of at least 220 pt', () => {
    for (const row of TABLE) {
      const f = groveFraming(row.w, row.h, { top: row.top, bottom: row.bottom });
      const short = row.w > row.h && row.h <= 450;
      expect(f.sideHud, row.label).toBe(short);
      expect(f.topHud, row.label).toBe(short ? row.top : row.top + 48);
      if (short) expect(f.sideMargin, row.label).toBeGreaterThanOrEqual(220);
    }
  });

  it('frames in logical points: a GLStage pixel buffer converts to the same framing as its points', () => {
    for (const row of TABLE) {
      for (const ratio of [2, 3]) {
        const pts = screenPointsFromPixels(row.w * ratio, row.h * ratio, ratio);
        expect(pts).toEqual({ width: row.w, height: row.h });
        expect(groveFraming(pts.width, pts.height, { top: row.top, bottom: row.bottom })).toEqual(groveFraming(row.w, row.h, { top: row.top, bottom: row.bottom }));
      }
    }
    // Pixels passed by mistake frame wrongly: a short phone on its side gets its side HUD in points only.
    const landscape = TABLE.find(r => r.w > r.h && r.h <= 450)!;
    expect(groveFraming(landscape.w, landscape.h).sideHud).toBe(true);
    expect(groveFraming(landscape.w * 3, landscape.h * 3).sideHud).toBe(false);
  });
});

describe('Palm Patrol grove camera', () => {
  it('is a fixed orthographic camera at 70° elevation and 0° yaw', () => {
    expect(CAMERA_ELEVATION_DEG).toBeGreaterThanOrEqual(67);
    expect(CAMERA_ELEVATION_DEG).toBeLessThanOrEqual(73);
    for (const row of TABLE) {
      const camera = new OrthographicCamera();
      applyGroveCamera(camera, groveCameraPose(groveFraming(row.w, row.h, row)));
      const look = camera.getWorldDirection(new Vector3());
      const elevation = (Math.asin(-look.y) * 180) / Math.PI;
      const yaw = (Math.atan2(look.x, -look.z) * 180) / Math.PI;
      expect(elevation, row.label).toBeCloseTo(70, 9);
      expect(Math.abs(yaw), row.label).toBeLessThan(1e-9);
      expect(camera.zoom).toBe(1);
      // Edge to edge: the frustum has the screen's own shape.
      expect((camera.right - camera.left) / (camera.top - camera.bottom), row.label).toBeCloseTo(row.w / row.h, 9);
    }
  });

  it('never pans, zooms or shakes: the camera depends on the screen alone', () => {
    const world = new GroveWorld(defaultLook);
    const snapshots: number[][] = [];
    const frames: Partial<GroveSceneFrame>[] = [
      {},
      { islander: { x: 28 }, clock: 3.7, twinToss: true },
      { islander: { x: 332, cheer: { reason: 'victory', t: 0.6 } }, clock: 9.1, breezeShield: true, swoopGlow: 'both' },
      { islander: { x: 120 }, clock: 14, beetles: Array.from({ length: 15 }, (_, i) => ({ x: 30 + i * 20, y: 90 + (i % 3) * 56, kind: 'standard' as const, telegraph: i % 4 ? undefined : 0.5 })) },
    ];
    for (const extra of frames) {
      world.update(frame(390, 844, 47, 34, extra));
      snapshots.push([...world.camera.matrixWorld.elements, ...world.camera.projectionMatrix.elements]);
    }
    for (const s of snapshots) expect(s).toEqual(snapshots[0]);
    world.dispose();
  });

  it('draws a logical point at its framed screen place whatever its altitude, and its shadow at y + alt·cos θ', () => {
    const v = new Vector3();
    for (const row of TABLE) {
      const f = groveFraming(row.w, row.h, row);
      const camera = new OrthographicCamera();
      applyGroveCamera(camera, groveCameraPose(f));
      for (const [x, y] of [[0, 0], [360, 0], [0, 600], [360, 600], [180, 93], [72, 450], [28, 515], [332, 515], [-120, -60], [480, 700]]) {
        for (const alt of [0, 6, 24, 52, 64, 140]) {
          const world = groveToWorld(x, y, alt);
          const at = drawnAt(camera, row.w, row.h, v.set(...world));
          const want = groveToScreen(f, x, y);
          expect(Math.abs(at.x - want.x), `${row.label} (${x}, ${y}) alt ${alt}`).toBeLessThan(1e-6 * row.w);
          expect(Math.abs(at.y - want.y), `${row.label} (${x}, ${y}) alt ${alt}`).toBeLessThan(1e-6 * row.h);
          // The pure inverse agrees with three.
          const back = screenToGrove(f, at.x, at.y);
          expect(back.x).toBeCloseTo(x, 6);
          expect(back.y).toBeCloseTo(y, 6);
          expect(worldToGrove(...world).y).toBeCloseTo(y, 9);
          // Straight down onto the sand: same x, a little lower on screen.
          const shade = drawnAt(camera, row.w, row.h, v.set(world[0], 0, world[2]));
          const wantShade = groveToScreen(f, x, shadowY(y, alt));
          expect(shade.x).toBeCloseTo(wantShade.x, 6);
          expect(shade.y).toBeCloseTo(wantShade.y, 6);
          expect(shadowY(y, alt) - y).toBeCloseTo(alt * COS_EL, 9);
        }
      }
    }
    expect(SIN_EL).toBeCloseTo(0.9397, 4);
    expect(COS_EL).toBeCloseTo(0.342, 4);
  });

  it('keeps every aim column strictly vertical: same x on screen at any height and altitude', () => {
    const f = groveFraming(390, 844, { top: 47, bottom: 34 });
    const camera = new OrthographicCamera();
    applyGroveCamera(camera, groveCameraPose(f));
    for (const x of [28, 100, 180, 260, 332]) {
      const xs = [0, 93, 208, 450, 515].flatMap(y => [0, 24, 64].map(alt => drawnAt(camera, 390, 844, new Vector3(...groveToWorld(x, y, alt))).x));
      for (const sx of xs) expect(sx).toBeCloseTo(xs[0], 6);
    }
  });

  it('launches Twin Toss pairs inside [24, 336] at both ends of the beach', () => {
    expect(twinTossXs(28)).toEqual([24, 52]);
    expect(twinTossXs(332)).toEqual([308, 336]);
    expect(twinTossXs(180)).toEqual([166, 194]);
  });
});
