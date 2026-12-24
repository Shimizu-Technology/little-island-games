/**
 * The 3D lagoon's camera, pure and free of three (design note §3, "Cameras"). One world unit is one playfield height
 * (H): x from the band's centre line, y up from the waterline, and the launch plane, where every whole fruit flies, is
 * z = 0. So a lagoon point (x, y) is the world point (x, y, 0).
 *
 * The camera stands `CAMERA_DISTANCE` in front of the launch plane and looks straight at it, along −z, with no pitch,
 * no roll and no turn. Its axis passes through the lagoon point (0, `EYE_Y`), the middle of every fruit centre's reach,
 * whatever the screen's shape, and a view offset (lens shift) frames exactly the view's whole screen
 * (`SplashView.camera`, in lagoon units on the launch plane). So on z = 0 the projection is the view's own linear map
 * (`lagoonToScreen`), and a fruit's outline drifts from its cut circle by far less than 1% of H even at the band's
 * corners. The camera reads only the view: it never moves, zooms or shakes during a round.
 */
import type { SplashView } from '../play/view';

/** How far in front of the launch plane the camera stands, in H (at least 6 H: the design note's drift bound). */
export const CAMERA_DISTANCE = 6;
/** The camera's eye height: its axis meets the launch plane at (0, 0.42 H). */
export const EYE_Y = 0.42;
/** The nearest and farthest the camera draws, in H from the eye. */
export const NEAR = 0.1, FAR = 120;

/** three's `setViewOffset` arguments, in lagoon units on the launch plane (three uses only their ratios). */
export type ViewOffset = { readonly fullWidth: number; readonly fullHeight: number; readonly x: number; readonly y: number; readonly width: number; readonly height: number };
/** Where the camera stands, its full frustum's vertical field of view (degrees) and aspect, and the view offset that frames the screen. */
export type SplashCamera = { readonly x: number; readonly y: number; readonly z: number; readonly fov: number; readonly aspect: number; readonly offset: ViewOffset };

/**
 * The camera for a view. Its full frustum is symmetric about the axis and just holds the screen; the view offset then
 * picks the screen out of it. The screen's bounds on the launch plane are the view's own, so the launch plane maps to
 * the screen exactly as `lagoonToScreen` does.
 */
export function splashCamera(v: Pick<SplashView, 'camera'>): SplashCamera {
  const { left, right, top, bottom } = v.camera;
  const halfHigh = Math.max(top - EYE_Y, EYE_Y - bottom), halfWide = Math.max(right, -left);
  return {
    x: 0, y: EYE_Y, z: CAMERA_DISTANCE,
    fov: (2 * Math.atan(halfHigh / CAMERA_DISTANCE) * 180) / Math.PI,
    aspect: halfWide / halfHigh,
    offset: { fullWidth: 2 * halfWide, fullHeight: 2 * halfHigh, x: halfWide + left, y: halfHigh - (top - EYE_Y), width: right - left, height: top - bottom },
  };
}

/**
 * Where to put a thing `z` H in front of the launch plane (behind it when negative) so that it is drawn exactly where
 * the lagoon point (x, y) is drawn, and how much to scale it so it is drawn at its launch-plane size.
 */
export function atDepth(x: number, y: number, z: number): { x: number; y: number; z: number; scale: number } {
  const k = (CAMERA_DISTANCE - z) / CAMERA_DISTANCE;
  return { x: x * k, y: EYE_Y + (y - EYE_Y) * k, z, scale: k };
}

/** Where a world point is drawn, as a lagoon point: the eye's line through it meets the launch plane there. `atDepth`'s inverse. */
export function onLaunchPlane(x: number, y: number, z: number): { x: number; y: number } {
  const k = CAMERA_DISTANCE / (CAMERA_DISTANCE - z);
  return { x: x * k, y: EYE_Y + (y - EYE_Y) * k };
}

/**
 * The waterline plane (Amendment 1): through the waterline on the launch plane (y = 0, z = 0) and the camera's eye
 * (0, `EYE_Y`, `CAMERA_DISTANCE`), so it holds every point drawn on the screen's waterline. three keeps the side its
 * normal points to: D·y − eyeY·z ≥ 0, everything drawn on or above the screen's waterline. Every whole-object material
 * carries it, so no pixel of a whole fruit or puffer fish is ever drawn below the waterline, in either pass.
 */
export function waterlinePlane(): { readonly normal: readonly [number, number, number]; readonly constant: 0 } {
  const len = Math.hypot(CAMERA_DISTANCE, EYE_Y);
  return { normal: [0, CAMERA_DISTANCE / len, -EYE_Y / len], constant: 0 };
}

/** Whether a world point is kept by the waterline plane: drawn on or above the screen's waterline. */
export function aboveWaterline(x: number, y: number, z: number): boolean {
  const { normal: n } = waterlinePlane();
  return n[0] * x + n[1] * y + n[2] * z >= -1e-12;
}
