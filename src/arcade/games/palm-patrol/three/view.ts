import type { OrthographicCamera } from 'three';

/**
 * Palm Patrol's fixed grove camera and full-bleed framing (spec-palm-patrol.md, "One set of measurements,
 * camera and full-bleed framing"). Pure: no three objects are made here, so every number is testable
 * without a screen.
 *
 * Units: 1 world unit = 1 logical unit (u). The logical playfield is 360 x 600 u, x to the right and
 * y down the screen. A logical point (x, y) hovering at altitude `alt` sits at the world position
 * (x, alt, (y + alt * cos θ) / sin θ), so the orthographic camera draws it at exactly (x, y) whatever
 * its altitude, and its contact shadow on the sand (alt = 0) lands at y + alt * cos θ.
 *
 * Screen sizes and safe insets are logical points (pt): the unit of React Native layout and
 * `useSafeAreaInsets`, never device pixels. The framing rules compare against 450 pt and subtract a
 * 48 pt HUD bar and 8 pt side pads, so pixel sizes frame wrongly. GLStage hands its frame callback
 * the drawing buffer in pixels: divide by the pixel ratio first (`screenPointsFromPixels`).
 */

/** Logical playfield, the same on every device and orientation. */
export const PLAYFIELD_W = 360;
export const PLAYFIELD_H = 600;

/** Fixed orthographic camera: 70° elevation, 0° yaw. No pan, zoom or shake. */
export const CAMERA_ELEVATION_DEG = 70;
export const CAMERA_YAW_DEG = 0;
const EL = (CAMERA_ELEVATION_DEG * Math.PI) / 180;
export const SIN_EL = Math.sin(EL);
export const COS_EL = Math.cos(EL);
/** Camera distance from its target along the view line (orthographic, so only clipping depends on it). */
export const CAMERA_DISTANCE = 3000;
export const CAMERA_NEAR = 1;
export const CAMERA_FAR = 6000;

/** Where things stand inside the playfield (logical units). */
export const SHIELD_Y = 450;
export const SHIELD_XS = [72, 180, 288] as const;
/** Half the width a leaf shield guards: today's rule bounces a beetle within 38 u + its own half width. */
export const SHIELD_HALF_W = 38;
export const DEFENSE_Y = 500;
export const ISLANDER_Y = 515;
export const RAIL_MIN_X = 28;
export const RAIL_MAX_X = 332;
/** Collision boxes: standard beetle 36 x 42 u, Crown 1.5x (54 x 63 u), husk radius 6 u. */
export const BEETLE_HALF_W = 18;
export const BEETLE_HALF_H = 21;
export const CROWN_SCALE = 1.5;
export const CROWN_HALF_W = BEETLE_HALF_W * CROWN_SCALE;
export const CROWN_HALF_H = BEETLE_HALF_H * CROWN_SCALE;
export const HUSK_RADIUS = 6;
/** Husks launch from y = 495; Twin Toss pairs sit at clamp(launcher, 38, 322) +/- 14. */
export const HUSK_LAUNCH_Y = 495;
export const TWIN_TOSS_HALF_GAP = 14;
export const TWIN_TOSS_CENTER_MIN = 38;
export const TWIN_TOSS_CENTER_MAX = 322;

/** Safe-area framing constants, in logical points. */
export const HUD_BAR_PT = 48;
export const SIDE_PAD_PT = 8;
/** Share of spare vertical space put above the playfield; the other 75% goes below, for the thumb. */
export const SPARE_ABOVE = 0.25;
/** Phones on their side no taller than this move the header and HUD into the side margins. */
export const SHORT_LANDSCAPE_MAX_H = 450;

/** Top and bottom safe-area insets in logical points, as `useSafeAreaInsets` gives them. */
export type SafeInsets = { readonly top: number; readonly bottom: number };

/**
 * A drawing-buffer size in device pixels (what GLStage's frame callback receives) as the logical
 * points groveFraming expects. `pixelRatio` is React Native's `PixelRatio.get()`.
 */
export function screenPointsFromPixels(widthPx: number, heightPx: number, pixelRatio: number): { width: number; height: number } {
  const r = pixelRatio > 0 ? pixelRatio : 1;
  return { width: widthPx / r, height: heightPx / r };
}

export type GroveFraming = {
  readonly width: number;
  readonly height: number;
  readonly insets: SafeInsets;
  /** Short landscape phone: the header and wave/hearts/score HUD sit in the side margins. */
  readonly sideHud: boolean;
  /** Space reserved at the top for the overlaid bar (pt). */
  readonly topHud: number;
  readonly availW: number;
  readonly availH: number;
  readonly binding: 'width' | 'height';
  /** Points per logical unit. */
  readonly scale: number;
  /** The 360 x 600 playfield on screen (pt). */
  readonly boxWidth: number;
  readonly boxHeight: number;
  readonly boxLeft: number;
  readonly boxTop: number;
  /** Each side margin (pt). */
  readonly sideMargin: number;
  /** Playfield share of the screen width and height (0..1). */
  readonly coverageW: number;
  readonly coverageH: number;
  /** The Islander's centre (pt from the top, and share of the height). */
  readonly islanderY: number;
  readonly islanderYFraction: number;
  /** Clear beach below the Islander's centre, above the bottom safe area (pt and share of the height). */
  readonly thumbRoom: number;
  readonly thumbRoomFraction: number;
  /** A standard beetle's 36 u width on screen (pt). */
  readonly beetleWidth: number;
  /** The whole screen in logical units at sand level: the scenery must cover all of it. */
  readonly viewLeft: number;
  readonly viewRight: number;
  readonly viewTop: number;
  readonly viewBottom: number;
};

const NO_INSETS: SafeInsets = { top: 0, bottom: 0 };

/**
 * Pure framing from the screen size and its top and bottom safe insets (spec framing table), all in
 * logical points (pt), never pixels: see `screenPointsFromPixels`.
 * The playfield fits `availW = width - 16` and `availH = height - topHud - bottom`, sits centred
 * across, and puts 25% of the spare height above it and 75% below, for thumb room.
 */
export function groveFraming(width: number, height: number, insets: SafeInsets = NO_INSETS): GroveFraming {
  const w = Math.max(1, width), h = Math.max(1, height);
  const top = Math.max(0, insets.top), bottom = Math.max(0, insets.bottom);
  const sideHud = w > h && h <= SHORT_LANDSCAPE_MAX_H;
  const topHud = sideHud ? top : top + HUD_BAR_PT;
  const availW = Math.max(1, w - 2 * SIDE_PAD_PT);
  const availH = Math.max(1, h - topHud - bottom);
  const byW = availW / PLAYFIELD_W, byH = availH / PLAYFIELD_H;
  const scale = Math.min(byW, byH);
  const boxWidth = PLAYFIELD_W * scale, boxHeight = PLAYFIELD_H * scale;
  const boxLeft = (w - boxWidth) / 2;
  const boxTop = topHud + SPARE_ABOVE * (availH - boxHeight);
  const islanderY = boxTop + ISLANDER_Y * scale;
  const thumbRoom = h - bottom - islanderY;
  return {
    width: w, height: h, insets: { top, bottom }, sideHud, topHud, availW, availH,
    binding: byW <= byH ? 'width' : 'height', scale,
    boxWidth, boxHeight, boxLeft, boxTop, sideMargin: boxLeft,
    coverageW: boxWidth / w, coverageH: boxHeight / h,
    islanderY, islanderYFraction: islanderY / h, thumbRoom, thumbRoomFraction: thumbRoom / h,
    beetleWidth: 2 * BEETLE_HALF_W * scale,
    viewLeft: -boxLeft / scale, viewRight: (w - boxLeft) / scale,
    viewTop: -boxTop / scale, viewBottom: (h - boxTop) / scale,
  };
}

/** World position of a logical point at altitude `alt` (altitude-compensated: drawn exactly at (x, y)). */
export function groveToWorld(x: number, y: number, alt = 0, out?: [number, number, number]): [number, number, number] {
  const z = (y + alt * COS_EL) / SIN_EL;
  if (out) { out[0] = x; out[1] = alt; out[2] = z; return out; }
  return [x, alt, z];
}

/** Where the camera draws a world point, in logical units. */
export function worldToGrove(wx: number, wy: number, wz: number, out?: { x: number; y: number }): { x: number; y: number } {
  const y = wz * SIN_EL - wy * COS_EL;
  if (out) { out.x = wx; out.y = y; return out; }
  return { x: wx, y };
}

/** Logical y of the contact shadow on the sand under a point drawn at y, hovering at `alt`. */
export const shadowY = (y: number, alt: number) => y + alt * COS_EL;

/** A logical point on screen (pt). */
export function groveToScreen(f: GroveFraming, x: number, y: number, out?: { x: number; y: number }): { x: number; y: number } {
  const sx = f.boxLeft + x * f.scale, sy = f.boxTop + y * f.scale;
  if (out) { out.x = sx; out.y = sy; return out; }
  return { x: sx, y: sy };
}

/** A screen point (pt) in logical units. */
export function screenToGrove(f: GroveFraming, sx: number, sy: number): { x: number; y: number } {
  return { x: (sx - f.boxLeft) / f.scale, y: (sy - f.boxTop) / f.scale };
}

/** Twin Toss: where the pair of nets launches for a launcher at x (both inside [24, 336]). */
export function twinTossXs(launcherX: number): [number, number] {
  const c = Math.min(TWIN_TOSS_CENTER_MAX, Math.max(TWIN_TOSS_CENTER_MIN, launcherX));
  return [c - TWIN_TOSS_HALF_GAP, c + TWIN_TOSS_HALF_GAP];
}

export type GroveCameraPose = {
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly near: number;
  readonly far: number;
  readonly elevationDeg: number;
  readonly yawDeg: number;
};

/**
 * The orthographic pose for a framing: a pure function of the screen alone (never of the Islander,
 * the beetles or the clock), so there is no pan, zoom or shake. The frustum covers the whole screen,
 * edge to edge, and places logical (x, y) at the framing's screen point.
 */
export function groveCameraPose(f: GroveFraming): GroveCameraPose {
  const halfW = f.width / f.scale / 2, halfH = f.height / f.scale / 2;
  const cx = (f.viewLeft + f.viewRight) / 2, cy = (f.viewTop + f.viewBottom) / 2;
  const target = groveToWorld(cx, cy, 0);
  return {
    target,
    position: [target[0], target[1] + SIN_EL * CAMERA_DISTANCE, target[2] + COS_EL * CAMERA_DISTANCE],
    left: -halfW, right: halfW, top: halfH, bottom: -halfH,
    near: CAMERA_NEAR, far: CAMERA_FAR,
    elevationDeg: CAMERA_ELEVATION_DEG, yawDeg: CAMERA_YAW_DEG,
  };
}

export function applyGroveCamera(camera: OrthographicCamera, pose: GroveCameraPose): void {
  camera.left = pose.left;
  camera.right = pose.right;
  camera.top = pose.top;
  camera.bottom = pose.bottom;
  camera.near = pose.near;
  camera.far = pose.far;
  camera.zoom = 1;
  camera.up.set(0, 1, 0);
  camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
  camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

/** Unit vector from the sand toward the camera. */
export const CAMERA_TOWARD: readonly [number, number, number] = [0, SIN_EL, COS_EL];
