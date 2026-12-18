import type { OrthographicCamera } from 'three';
import { BALL_R, COURT_H, COURT_W, PADDLE_Y, screenToCourt, type BeachFraming } from '../play/framing';

/**
 * Beach Ball's fixed straight-down camera and the court-to-world mapping (spec-beach-ball.md, "One set
 * of measurements, straight-down 3D camera, and full-bleed framing"). Pure: no three object is made
 * here, so every number is checked in plain tests without a screen.
 *
 * Units: one world unit is one logical court unit (u). The court is 360 x 600 u with x to the right and
 * y down the screen. A court point (x, y) at altitude `alt` sits at the world position (x, alt, y). The
 * camera looks straight down (90 degrees) with no perspective, so a point is drawn at its (x, y) at any
 * altitude: the mapping is 1:1 and both ends of the court look exactly the same.
 */

export { BALL_R, COURT_H, COURT_W, PADDLE_Y };

/** The camera looks straight down from this height (orthographic, so only clipping depends on it). */
export const CAMERA_ELEVATION_DEG = 90;
export const CAMERA_HEIGHT = 2000;
export const CAMERA_NEAR = 1;
export const CAMERA_FAR = 4000;

/** Paddle widths: 86 u normally, 116 u with Helper on. Bibi's paddle is always 86 u. */
export const PADDLE_W_NORMAL = 86;
export const PADDLE_W_HELPER = 116;
/** The paddle is a 20 u thick capsule with 10 u round caps. */
export const PADDLE_THICK = 20;
export const PADDLE_CAP_R = 10;
/** Each paddle's front contact face (Seat 0 at y = 525 u, Seat 1 at y = 75 u). */
export const PADDLE_FRONT_Y: readonly [number, number] = [PADDLE_Y[0] - PADDLE_CAP_R, PADDLE_Y[1] + PADDLE_CAP_R];
/** Each paddle's back edge, where the Islander's hands rest (Seat 0 at y = 545 u, Seat 1 at y = 55 u). */
export const PADDLE_BACK_Y: readonly [number, number] = [PADDLE_Y[0] + PADDLE_CAP_R, PADDLE_Y[1] - PADDLE_CAP_R];
/** The ball's centre touches a paddle on these lines (Seat 0 at y = 511 u, Seat 1 at y = 89 u). */
export const CONTACT_Y: readonly [number, number] = [PADDLE_FRONT_Y[0] - BALL_R, PADDLE_FRONT_Y[1] + BALL_R];

/** The protective tide-pool float ring: radius 30 u at y = 300 u, so a ball centre bounces at 44 u. */
export const RING_R = 30;
export const RING_Y = 300;
export const RING_HOME_X = 180;
export const RING_HIT_R = RING_R + BALL_R;

/** Drawn shapes must agree with the rules' collision shapes within 1 u (0.17% of the court height). */
export const ALIGN_TOLERANCE_U = 1;

/** A court point at altitude `alt` in world space: (x, alt, y). */
export function courtToWorld(x: number, y: number, alt = 0, out?: [number, number, number]): [number, number, number] {
  if (out) { out[0] = x; out[1] = alt; out[2] = y; return out; }
  return [x, alt, y];
}

/** Where the straight-down camera draws a world point, in court units. Altitude never moves it. */
export function worldToCourt(wx: number, _wy: number, wz: number, out?: { x: number; y: number }): { x: number; y: number } {
  if (out) { out.x = wx; out.y = wz; return out; }
  return { x: wx, y: wz };
}

export type BeachCameraPose = {
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  /** Screen up is world -z, so a larger court y is lower on the screen. */
  readonly up: readonly [number, number, number];
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly near: number;
  readonly far: number;
  readonly zoom: 1;
  readonly elevationDeg: number;
};

/**
 * The orthographic pose for a framing. It is a pure function of the screen alone, never of the balls,
 * the paddles or the clock, so there is no pan, no zoom and no shake. The frustum covers the whole
 * screen edge to edge (the framing's full-bleed `view`), and court (x, y) lands on the framing's screen
 * point for it.
 */
export function beachCameraPose(f: BeachFraming): BeachCameraPose {
  const v = f.view;
  const cx = (v.left + v.right) / 2, cy = (v.top + v.bottom) / 2;
  const halfW = (v.right - v.left) / 2, halfH = (v.bottom - v.top) / 2;
  return {
    position: [cx, CAMERA_HEIGHT, cy],
    target: [cx, 0, cy],
    up: [0, 0, -1],
    left: -halfW, right: halfW, top: halfH, bottom: -halfH,
    near: CAMERA_NEAR, far: CAMERA_FAR, zoom: 1,
    elevationDeg: CAMERA_ELEVATION_DEG,
  };
}

export function applyBeachCamera(camera: OrthographicCamera, pose: BeachCameraPose): void {
  camera.left = pose.left;
  camera.right = pose.right;
  camera.top = pose.top;
  camera.bottom = pose.bottom;
  camera.near = pose.near;
  camera.far = pose.far;
  camera.zoom = pose.zoom;
  camera.up.set(pose.up[0], pose.up[1], pose.up[2]);
  camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
  camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

/**
 * Where a world point is drawn on screen (pt) by a pose, as the orthographic projection computes it.
 * The camera looks along -y with screen up along -z, so screen x follows world x and screen y follows
 * world z, and the height never matters.
 */
export function projectToScreen(f: BeachFraming, pose: BeachCameraPose, wx: number, _wy: number, wz: number): { x: number; y: number } {
  const ndcX = (wx - pose.position[0] - (pose.left + pose.right) / 2) / ((pose.right - pose.left) / 2);
  const ndcY = (pose.position[2] - wz - (pose.top + pose.bottom) / 2) / ((pose.top - pose.bottom) / 2);
  return ndcToScreen(f, ndcX, ndcY);
}

/** A normalised device coordinate (-1..1, y up) as a screen point (pt). */
export function ndcToScreen(f: BeachFraming, ndcX: number, ndcY: number): { x: number; y: number } {
  return { x: ((ndcX + 1) / 2) * f.width, y: ((1 - ndcY) / 2) * f.height };
}

/** A normalised device coordinate as a court point (u), through the framing's screen mapping. */
export function ndcToCourt(f: BeachFraming, ndcX: number, ndcY: number): { x: number; y: number } {
  const s = ndcToScreen(f, ndcX, ndcY);
  return screenToCourt(f, s.x, s.y);
}

/** Where a seat's paddle may slide: [width / 2, 360 - width / 2]. */
export function clampPaddleX(x: number, width: number): number {
  const half = width / 2;
  return Math.min(COURT_W - half, Math.max(half, Number.isFinite(x) ? x : COURT_W / 2));
}

/** The rules' collision capsule for a paddle: two 10 u caps around (x +/- (width / 2 - 10), PADDLE_Y). */
export type PaddleHitbox = {
  readonly seat: 0 | 1;
  readonly cx: number;
  readonly cy: number;
  readonly halfW: number;
  readonly halfH: number;
  readonly capR: number;
  readonly capXs: readonly [number, number];
};

export function paddleHitbox(seat: 0 | 1, x: number, width: number): PaddleHitbox {
  const inner = width / 2 - PADDLE_CAP_R;
  return { seat, cx: x, cy: PADDLE_Y[seat], halfW: width / 2, halfH: PADDLE_CAP_R, capR: PADDLE_CAP_R, capXs: [x - inner, x + inner] };
}

/** A drawn outline in court units. */
export type DrawnBounds = { readonly minX: number; readonly maxX: number; readonly minY: number; readonly maxY: number };

/** A collision shape's centre and half extents in court units. */
export type ShapeBox = { readonly cx: number; readonly cy: number; readonly halfW: number; readonly halfH: number };

/**
 * How far a drawn outline is from a collision shape: the larger of its centre's offset and its half
 * extents' difference, along either axis. Zero means the drawing covers the shape exactly.
 */
export function alignmentError(drawn: DrawnBounds, shape: ShapeBox): number {
  const cx = (drawn.minX + drawn.maxX) / 2, cy = (drawn.minY + drawn.maxY) / 2;
  const hw = (drawn.maxX - drawn.minX) / 2, hh = (drawn.maxY - drawn.minY) / 2;
  return Math.max(Math.abs(cx - shape.cx), Math.abs(cy - shape.cy), Math.abs(hw - shape.halfW), Math.abs(hh - shape.halfH));
}

/** How far a drawn centre is from a logical point, in court units. */
export function centreError(drawn: DrawnBounds, x: number, y: number): number {
  return Math.max(Math.abs((drawn.minX + drawn.maxX) / 2 - x), Math.abs((drawn.minY + drawn.maxY) / 2 - y));
}

/** True when a drawn outline agrees with a collision shape within the 1 u tolerance. */
export const aligned = (drawn: DrawnBounds, shape: ShapeBox) => alignmentError(drawn, shape) <= ALIGN_TOLERANCE_U;
