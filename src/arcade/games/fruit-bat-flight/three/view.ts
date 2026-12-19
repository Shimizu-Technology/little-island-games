import type { PerspectiveCamera } from 'three';

/**
 * Shared contract units:
 * 1 playfield height (H) = WORLD_H 3D units.
 * y = 0 is the leaf tops (world y = 0); y = 1 is the soft cloud layer (world y = WORLD_H).
 * x grows forward along the flight (+x in world space).
 */
export const WORLD_H = 10;

/** Shared contract: the Islander's touch oval is 0.06 H wide and 0.06 H tall. */
export const ISLANDER_OVAL_W = 0.06;
export const ISLANDER_OVAL_H = 0.06;

/** Spec top flight speed: W6-8 / Endless 0.28 H/s plus 3.5% Dawn Canopy tailwind pulse. */
export const MAX_BASE_SPEED_H = 0.28;
export const MAX_TAILWIND_FACTOR = 1.035;
export const MAX_FLIGHT_SPEED_H = MAX_BASE_SPEED_H * MAX_TAILWIND_FACTOR;

/** Spec lookahead rule: the next tree must be on screen at least 1.5 s before it arrives. */
export const MIN_LOOKAHEAD_SECONDS = 1.5;

/** Widest trunk the rules make (H). */
export const WIDEST_TRUNK_H = 0.09;

/** How much of the widest trunk must already show at the right edge 1.5 s before it arrives. */
export const LOOKAHEAD_TRUNK_SHOWING = 1 / 3;

/**
 * Required visible distance ahead of the Islander's centre (in H). A tree "arrives" when its near edge
 * meets the front of the touch oval; 1.5 s earlier at top speed, at least a third of the widest trunk
 * must already be on screen.
 */
export const REQUIRED_AHEAD_H =
  ISLANDER_OVAL_W * 0.5 + MAX_FLIGHT_SPEED_H * MIN_LOOKAHEAD_SECONDS + WIDEST_TRUNK_H * LOOKAHEAD_TRUNK_SHOWING;

/**
 * Fraction of the widest trunk on screen 1.5 s before it arrives, for a view (1 = all of it).
 * Reported per screen size in the PR.
 */
export function lookaheadTrunkShowing(view: { aheadH: number }): number {
  const nearEdge = ISLANDER_OVAL_W * 0.5 + MAX_FLIGHT_SPEED_H * MIN_LOOKAHEAD_SECONDS;
  return Math.max(0, Math.min(1, (view.aheadH - nearEdge) / WIDEST_TRUNK_H));
}

/** Visible distance ahead (H) of an Islander drawn at screen fraction `x`. */
const aheadFor = (aspect: number, x: number, fill: number) => (1 - x) * (aspect / fill);

/** Framing ranges from spec-fruit-bat.md, issue #187 and the p2.03 review. */
export const PORTRAIT_FILL = 0.7;
export const PORTRAIT_FILL_MIN = 0.7;
export const PORTRAIT_FILL_MAX = 0.75;
export const LANDSCAPE_FILL_MIN = 0.8;
export const LANDSCAPE_FILL_NOMINAL = 0.85;

/**
 * Portrait playfield top (screen fraction). With a 59 px notch the header (8 + 44 + 8 px) and score row
 * (6 + 34 + 6 + 6 px) end at 171 px of 844 (0.203); the highest opening edge (0.94 H) sits at
 * 0.165 + 0.70 * 0.06 = 0.207, just below them.
 */
export const PORTRAIT_PLAYFIELD_TOP = 0.165;
export const LANDSCAPE_PLAYFIELD_TOP = 0.02;
/** At least this share of the screen's height shows leaves below the playfield. */
export const LEAVES_MIN_SCREEN = 0.02;

export const PORTRAIT_ISLANDER_X_MIN = 0.28;
export const PORTRAIT_ISLANDER_X_NOMINAL = 0.29;
export const PORTRAIT_ISLANDER_X_MAX = 0.3;
export const WIDE_ISLANDER_X_MAX = 0.4;
/** Below this the lookahead rule lowers the fill instead of pushing the Islander further left. */
export const ISLANDER_X_FLOOR = 0.22;

/**
 * Telephoto side-view perspective camera at z = 56:
 * keeps perspective edge shift on 3D trunks (radius <= 0.45) well under 0.5% of H at the
 * Islander's depth while preserving lush multi-layer 3D depth parallax behind z = 0.
 */
export const CAMERA_Z = 56;
/** The front row of the leaf floor (world units in front of the playfield). */
export const FLOOR_FRONT_Z = 0.65;
export const CAMERA_NEAR = 1;
export const CAMERA_FAR = 260;

/** Spec nose angle curve: up 20° within 0.1 s; from 0.5 s after tap eases to 30° down at most. */
export const LIFT_PITCH_UP_DEG = 20;
export const LIFT_PITCH_RISE_SECONDS = 0.1;
export const DIVE_DELAY_SECONDS = 0.5;
export const DIVE_EASE_SECONDS = 0.35;
export const MAX_PITCH_DOWN_DEG = -30;

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export type FlightView = {
  readonly width: number;
  readonly height: number;
  readonly aspect: number;
  readonly landscape: boolean;
  /** Fraction of screen height filled by the playfield (y = 0..1). */
  readonly playfieldFillY: number;
  /** Screen-space Y of the soft cloud layer (y = 1), 0 = top, 1 = bottom. */
  readonly playfieldTopScreenY: number;
  /** Screen-space Y of the leaf tops (y = 0), 0 = top, 1 = bottom. */
  readonly playfieldBottomScreenY: number;
  /** Screen-space X of the Islander's centre, 0 = left, 1 = right. */
  readonly islanderScreenX: number;
  /** Visible vertical span of the entire screen at z = 0, in playfield heights (H). */
  readonly visibleHeightH: number;
  /** Visible horizontal span of the entire screen at z = 0, in playfield heights (H). */
  readonly visibleWidthH: number;
  /** Visible distance behind the Islander (to the left screen edge), in H. */
  readonly behindH: number;
  /** Visible distance ahead of the Islander (to the right screen edge), in H. */
  readonly aheadH: number;
  /** Visible vertical span of the entire screen at z = 0, in 3D world units. */
  readonly visibleWorldHeight: number;
  /** Visible horizontal span of the entire screen at z = 0, in 3D world units. */
  readonly visibleWorldWidth: number;
  /** Fixed camera Y in world units (never follows Islander Y, never zooms, never shakes). */
  readonly cameraY: number;
  /** Fixed camera Z in world units. */
  readonly cameraZ: number;
  /** Vertical field of view in degrees for PerspectiveCamera. */
  readonly vfovDeg: number;
  /** True when the 1.5 s lookahead rule overrode nominal portrait framing ranges. */
  readonly lookaheadOverride: boolean;
};

export type MutableFlightView = {
  width: number;
  height: number;
  aspect: number;
  landscape: boolean;
  playfieldFillY: number;
  playfieldTopScreenY: number;
  playfieldBottomScreenY: number;
  islanderScreenX: number;
  visibleHeightH: number;
  visibleWidthH: number;
  behindH: number;
  aheadH: number;
  visibleWorldHeight: number;
  visibleWorldWidth: number;
  cameraY: number;
  cameraZ: number;
  vfovDeg: number;
  lookaheadOverride: boolean;
};

export function createFlightViewScratch(): MutableFlightView {
  return {
    width: 390,
    height: 844,
    aspect: 390 / 844,
    landscape: false,
    playfieldFillY: PORTRAIT_FILL,
    playfieldTopScreenY: PORTRAIT_PLAYFIELD_TOP,
    playfieldBottomScreenY: PORTRAIT_PLAYFIELD_TOP + PORTRAIT_FILL,
    islanderScreenX: PORTRAIT_ISLANDER_X_NOMINAL,
    visibleHeightH: 1 / PORTRAIT_FILL,
    visibleWidthH: (390 / 844) / PORTRAIT_FILL,
    behindH: 0,
    aheadH: 0,
    visibleWorldHeight: WORLD_H / PORTRAIT_FILL,
    visibleWorldWidth: ((390 / 844) / PORTRAIT_FILL) * WORLD_H,
    cameraY: 0,
    cameraZ: CAMERA_Z,
    vfovDeg: 15,
    lookaheadOverride: false,
  };
}

/**
 * Pure function of screen size (width, height) returning the fixed side-view framing.
 *
 * - Portrait: the playfield fills 70% of the height from 0.165 down (header and score row above, leaves
 *   below), the Islander 28-30% from the left.
 * - Landscape: the playfield fills 85% (drawn behind the header to the edges), the Islander up to 40% across.
 * - Lookahead wins: 1.5 s before a tree arrives at 0.28 H/s plus 3.5%, a third of the widest trunk shows.
 *   Portrait first moves the Islander left (not below 22%), then lowers the fill.
 *
 * - `clearTop` (p2.04): the share of the screen's height, from the top, that the header and HUD cover.
 *   The playfield starts below it; in landscape the fill gives way first, down to 80%. Leaves always
 *   show below the playfield, so on a screen too short for both the playfield rises back into the band.
 *
 * Pass `out` (from `createFlightViewScratch()`) in hot loops to avoid allocations.
 */
export function flightView(width: number, height: number, out?: MutableFlightView, clearTop = 0): FlightView {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const aspect = safeW / safeH;
  const landscape = safeW > safeH;

  let playfieldFillY = landscape ? LANDSCAPE_FILL_NOMINAL : PORTRAIT_FILL;
  let islanderScreenX: number;
  if (landscape) {
    // From 33% on near-square iPads up to 38% on wide phones (always <= 40%).
    const t = Math.max(0, Math.min(1, (aspect - 1) / 1.1));
    islanderScreenX = 0.33 + t * 0.05;
  } else {
    const t = Math.max(0, Math.min(1, (aspect - 0.48) / 0.25));
    islanderScreenX = Math.min(
      PORTRAIT_ISLANDER_X_MAX,
      PORTRAIT_ISLANDER_X_NOMINAL + t * (PORTRAIT_ISLANDER_X_MAX - PORTRAIT_ISLANDER_X_NOMINAL),
    );
  }

  let lookaheadOverride = false;
  if (aheadFor(aspect, islanderScreenX, playfieldFillY) < REQUIRED_AHEAD_H) {
    lookaheadOverride = true;
    const neededX = 1 - (REQUIRED_AHEAD_H * playfieldFillY) / aspect;
    if (neededX >= ISLANDER_X_FLOOR) {
      islanderScreenX = neededX;
    } else {
      islanderScreenX = ISLANDER_X_FLOOR;
      playfieldFillY = (aspect * (1 - islanderScreenX)) / REQUIRED_AHEAD_H;
    }
  }
  const clear = Number.isFinite(clearTop) ? Math.max(0, Math.min(1, clearTop)) : 0;
  let playfieldTopScreenY = Math.max(landscape ? LANDSCAPE_PLAYFIELD_TOP : PORTRAIT_PLAYFIELD_TOP, clear);
  // A lower fill only shows more ahead, so the lookahead rule still holds.
  if (landscape) playfieldFillY = Math.max(LANDSCAPE_FILL_MIN, Math.min(playfieldFillY, 1 - LEAVES_MIN_SCREEN - playfieldTopScreenY));
  playfieldTopScreenY = Math.min(playfieldTopScreenY, 1 - LEAVES_MIN_SCREEN - playfieldFillY);
  const aheadH = aheadFor(aspect, islanderScreenX, playfieldFillY);

  const playfieldBottomScreenY = playfieldTopScreenY + playfieldFillY;

  const visibleHeightH = 1 / playfieldFillY;
  const visibleWidthH = visibleHeightH * aspect;
  const behindH = islanderScreenX * visibleWidthH;
  const visibleWorldHeight = visibleHeightH * WORLD_H;
  const visibleWorldWidth = visibleWidthH * WORLD_H;
  const cameraY = (playfieldBottomScreenY - 0.5) * visibleWorldHeight;
  const vfovDeg = 2 * Math.atan((visibleWorldHeight * 0.5) / CAMERA_Z) * RAD_TO_DEG;

  const target = out ?? createFlightViewScratch();
  target.width = safeW;
  target.height = safeH;
  target.aspect = aspect;
  target.landscape = landscape;
  target.playfieldFillY = playfieldFillY;
  target.playfieldTopScreenY = playfieldTopScreenY;
  target.playfieldBottomScreenY = playfieldBottomScreenY;
  target.islanderScreenX = islanderScreenX;
  target.visibleHeightH = visibleHeightH;
  target.visibleWidthH = visibleWidthH;
  target.behindH = behindH;
  target.aheadH = aheadH;
  target.visibleWorldHeight = visibleWorldHeight;
  target.visibleWorldWidth = visibleWorldWidth;
  target.cameraY = cameraY;
  target.cameraZ = CAMERA_Z;
  target.vfovDeg = vfovDeg;
  target.lookaheadOverride = lookaheadOverride;
  return target;
}

/** Convert playfield coordinates (x, y in H) to 3D world coordinates. */
export function flightToWorld(
  xH: number,
  yH: number,
  z = 0,
  out?: [number, number, number],
): [number, number, number] {
  if (out) {
    out[0] = xH * WORLD_H;
    out[1] = yH * WORLD_H;
    out[2] = z;
    return out;
  }
  return [xH * WORLD_H, yH * WORLD_H, z];
}

/** Compute the fixed camera world X for a given Islander flight X (in H). */
export function cameraWorldXForFlight(view: FlightView, islanderFlightX: number): number {
  return islanderFlightX * WORLD_H + (0.5 - view.islanderScreenX) * view.visibleWorldWidth;
}

/** Apply `FlightView` and the Islander's horizontal flight X to a Three.js PerspectiveCamera. */
export function applyFlightCamera(
  camera: PerspectiveCamera,
  view: FlightView,
  islanderFlightX: number,
): void {
  const camX = cameraWorldXForFlight(view, islanderFlightX);
  camera.fov = view.vfovDeg;
  camera.aspect = view.aspect;
  camera.near = CAMERA_NEAR;
  camera.far = CAMERA_FAR;
  camera.up.set(0, 1, 0);
  camera.position.set(camX, view.cameraY, view.cameraZ);
  camera.lookAt(camX, view.cameraY, 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

/**
 * Project a 3D world point (wx, wy, wz) to normalised screen coordinates:
 * screenX in [0, 1] left-to-right, screenY in [0, 1] top-to-bottom.
 * Matches Three.js PerspectiveCamera projection from `applyFlightCamera` identically.
 */
export function projectWorldPoint(
  view: FlightView,
  islanderFlightX: number,
  wx: number,
  wy: number,
  wz = 0,
  out?: { screenX: number; screenY: number },
): { screenX: number; screenY: number } {
  const camX = cameraWorldXForFlight(view, islanderFlightX);
  const depth = Math.max(0.01, view.cameraZ - wz);
  const scale = view.cameraZ / depth;
  const screenX = 0.5 + ((wx - camX) * scale) / view.visibleWorldWidth;
  const screenY = 0.5 - ((wy - view.cameraY) * scale) / view.visibleWorldHeight;
  if (out) {
    out.screenX = screenX;
    out.screenY = screenY;
    return out;
  }
  return { screenX, screenY };
}

/** Project a playfield point (xH, yH in H at z = 0) to normalised screen coordinates. */
export function projectFlightPoint(
  view: FlightView,
  islanderFlightX: number,
  xH: number,
  yH: number,
  out?: { screenX: number; screenY: number },
): { screenX: number; screenY: number } {
  return projectWorldPoint(view, islanderFlightX, xH * WORLD_H, yH * WORLD_H, 0, out);
}

export type VisibleFlightXBounds = {
  minX: number;
  maxX: number;
};

/** Compute visible flight X range (in H) at z = 0 with padding for trunks and trailing items. */
export function visibleFlightXBounds(
  view: FlightView,
  islanderFlightX: number,
  padH = 0.18,
  out?: VisibleFlightXBounds,
): VisibleFlightXBounds {
  const minX = islanderFlightX - view.behindH - padH;
  const maxX = islanderFlightX + view.aheadH + padH;
  if (out) {
    out.minX = minX;
    out.maxX = maxX;
    return out;
  }
  return { minX, maxX };
}

/**
 * Pure nose-angle curve (degrees, positive = nose up, negative = nose down).
 * Shared contract: the nose angle belongs to the view, derived from seconds since the last lift
 * and whether the Islander is hovering.
 *
 * Spec:
 * - Hovering: level (0°).
 * - Lift tap: pitches smoothly up to +20° within 0.1 s (starting from `fromAngleDeg`).
 * - Hold: stays at +20° until 0.5 s after the tap.
 * - Dive: from 0.5 s after the tap, eases smoothly down to -30° at most.
 */
export function flightNoseAngleDeg(
  secondsSinceLift: number,
  hovering: boolean,
  fromAngleDeg = 0,
): number {
  if (hovering) return 0;
  const t = Math.max(0, secondsSinceLift);
  if (t < LIFT_PITCH_RISE_SECONDS) {
    const u = t / LIFT_PITCH_RISE_SECONDS;
    const eased = 1 - (1 - u) * (1 - u);
    return fromAngleDeg + (LIFT_PITCH_UP_DEG - fromAngleDeg) * eased;
  }
  if (t <= DIVE_DELAY_SECONDS) {
    return LIFT_PITCH_UP_DEG;
  }
  const u = Math.min(1, (t - DIVE_DELAY_SECONDS) / DIVE_EASE_SECONDS);
  const smooth = u * u * (3 - 2 * u);
  return LIFT_PITCH_UP_DEG + (MAX_PITCH_DOWN_DEG - LIFT_PITCH_UP_DEG) * smooth;
}

/** Same nose angle curve in radians (ready for Three.js `rotation.z` when flying along +x). */
export function flightNoseAngleRad(
  secondsSinceLift: number,
  hovering: boolean,
  fromAngleDeg = 0,
): number {
  return flightNoseAngleDeg(secondsSinceLift, hovering, fromAngleDeg) * DEG_TO_RAD;
}

/** How long the nose takes to settle level when a hover starts (a few frames, never a snap). */
export const HOVER_SETTLE_SECONDS = 0.16;

/**
 * Reduce Motion's still cues, by their size on the screen (points): the gust arrow's body, tip to tail, while
 * the gust is coming and while it blows (its deep outline reaches a little further, STILL_ARROW_DRAWN), and the
 * tailwind chevron's long side, outline included, at its three steps. They are signs, so they keep these
 * sizes on every screen; the room kept round them in the leaves is STILL_CUE_PAD_PT a side.
 */
export const STILL_ARROW_PT = { coming: 24, blowing: 25 } as const;
export const STILL_CHEVRON_PT = [20, 22, 24] as const;
export const STILL_CUE_PAD_PT = 1.5;
/** The still arrow as drawn, outline included, over its body's length (three/pieces.ts windStillArrowGeometry). */
export const STILL_ARROW_DRAWN = 1.087;

/** The still cues' depth: in front of the whole front leaf floor (placed at FLOOR_FRONT_Z, reaching 1.85 with its earth) and every trunk. */
export const STILL_CUE_Z = 2.2;

/**
 * The band of leaves the screen shows below the playfield, in points from the top of the board: from where the
 * front leaves' top edge shows (below it nothing of the playfield is ever drawn) down to the bottom edge.
 */
export function leafBandPt(view: FlightView, height: number): { top: number; bottom: number } {
  const span = (view.visibleWorldHeight * (CAMERA_Z - FLOOR_FRONT_Z)) / CAMERA_Z;
  return { top: (0.5 + view.cameraY / span) * height, bottom: height };
}

/**
 * Where Reduce Motion's still cues go on this screen: in the leaves below the playfield when the band there holds
 * the biggest cue with room round it (every portrait screen), otherwise in Fruit Bat's own HUD (play/StillCue.tsx),
 * as on a phone on its side, where the header leaves only a sliver of leaves. Board and forest both ask this.
 */
export function stillCuesInLeaves(width: number, height: number, clearTop: number): boolean {
  return stillCuesFit(flightView(width, height, undefined, clearTop), height);
}
/** The same, for a view already worked out (the forest's own, each frame). */
export function stillCuesFit(view: FlightView, height: number): boolean {
  const band = leafBandPt(view, height);
  return band.bottom - band.top >= Math.max(STILL_ARROW_PT.blowing * STILL_ARROW_DRAWN, ...STILL_CHEVRON_PT) + 2 * STILL_CUE_PAD_PT;
}
