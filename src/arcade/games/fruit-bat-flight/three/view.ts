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

/**
 * Required visible distance ahead of the Islander's centre (in H) so a tree's leading edge enters
 * the right edge of the screen at least 1.5 s before reaching the Islander's front touch edge
 * (with a small safety margin).
 */
export const REQUIRED_AHEAD_H = MAX_FLIGHT_SPEED_H * MIN_LOOKAHEAD_SECONDS + ISLANDER_OVAL_W * 0.5 + 0.005;

/** Framing ranges from spec-fruit-bat.md and issue #187. */
export const PORTRAIT_FILL_MIN = 0.7;
export const PORTRAIT_FILL_NOMINAL = 0.73;
export const PORTRAIT_FILL_MAX = 0.75;
export const LANDSCAPE_FILL_MIN = 0.8;
export const LANDSCAPE_FILL_NOMINAL = 0.85;

export const PORTRAIT_ISLANDER_X_MIN = 0.28;
export const PORTRAIT_ISLANDER_X_NOMINAL = 0.29;
export const PORTRAIT_ISLANDER_X_MAX = 0.3;
export const WIDE_ISLANDER_X_MAX = 0.4;

/**
 * Telephoto side-view perspective camera at z = 56:
 * keeps perspective edge shift on 3D trunks (radius <= 0.45) well under 0.5% of H at the
 * Islander's depth while preserving lush multi-layer 3D depth parallax behind z = 0.
 */
export const CAMERA_Z = 56;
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
    playfieldFillY: PORTRAIT_FILL_NOMINAL,
    playfieldTopScreenY: 0.08,
    playfieldBottomScreenY: 0.81,
    islanderScreenX: PORTRAIT_ISLANDER_X_NOMINAL,
    visibleHeightH: 1 / PORTRAIT_FILL_NOMINAL,
    visibleWidthH: (390 / 844) / PORTRAIT_FILL_NOMINAL,
    behindH: 0,
    aheadH: 0,
    visibleWorldHeight: WORLD_H / PORTRAIT_FILL_NOMINAL,
    visibleWorldWidth: ((390 / 844) / PORTRAIT_FILL_NOMINAL) * WORLD_H,
    cameraY: 0,
    cameraZ: CAMERA_Z,
    vfovDeg: 15,
    lookaheadOverride: false,
  };
}

/**
 * Pure function of screen size (width, height) returning the fixed side-view framing.
 *
 * Rules (issue #187 & spec-fruit-bat.md):
 * - Portrait: playfield fills 70-75% of screen height (leaves below), Islander at 28-30% from left.
 * - Landscape: playfield fills >= 80% of screen height (draws behind header to screen edges),
 *   Islander up to 40% from left.
 * - Lookahead wins: the next tree must appear at least 1.5 s ahead at 0.28 H/s + 3.5% tailwind;
 *   if nominal ranges cannot provide enough lookahead, lookahead overrides them cleanly.
 *
 * Pass `out` (from `createFlightViewScratch()`) in hot loops to avoid allocations.
 */
export function flightView(width: number, height: number, out?: MutableFlightView): FlightView {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const aspect = safeW / safeH;
  const landscape = safeW > safeH;

  let playfieldFillY = landscape ? LANDSCAPE_FILL_NOMINAL : PORTRAIT_FILL_NOMINAL;
  let islanderScreenX: number;
  if (landscape) {
    // Smoothly shift from 33% on near-square iPads up to 38% on wide phones (always <= 40%).
    const t = Math.max(0, Math.min(1, (aspect - 1) / 1.1));
    islanderScreenX = 0.33 + t * 0.05;
  } else {
    // Narrow portrait phones lean toward 28-29%; wider portrait tablets sit cleanly at 30%.
    const t = Math.max(0, Math.min(1, (aspect - 0.48) / 0.25));
    islanderScreenX = Math.min(
      PORTRAIT_ISLANDER_X_MAX,
      PORTRAIT_ISLANDER_X_NOMINAL + t * (PORTRAIT_ISLANDER_X_MAX - PORTRAIT_ISLANDER_X_NOMINAL),
    );
  }

  let lookaheadOverride = false;
  let aheadH = (1 - islanderScreenX) * (aspect / playfieldFillY);

  if (aheadH < REQUIRED_AHEAD_H) {
    if (!landscape) {
      // First stay inside allowed portrait ranges: ease fillY down to 0.70 and islanderScreenX down to 0.28.
      const neededFillAtNominalX = (aspect * (1 - islanderScreenX)) / REQUIRED_AHEAD_H;
      if (neededFillAtNominalX >= PORTRAIT_FILL_MIN) {
        playfieldFillY = Math.min(playfieldFillY, neededFillAtNominalX);
      } else {
        playfieldFillY = PORTRAIT_FILL_MIN;
        const neededXAtMinFill = 1 - (REQUIRED_AHEAD_H * playfieldFillY) / aspect;
        if (neededXAtMinFill >= PORTRAIT_ISLANDER_X_MIN) {
          islanderScreenX = Math.min(islanderScreenX, neededXAtMinFill);
        } else {
          // Ultra-narrow screen where portrait ranges cannot meet 1.5 s: the 1.5 s rule wins.
          islanderScreenX = PORTRAIT_ISLANDER_X_MIN;
          playfieldFillY = (aspect * (1 - islanderScreenX)) / REQUIRED_AHEAD_H;
          lookaheadOverride = true;
        }
      }
    } else {
      // Landscape always meets 1.5 s easily, but guard degenerate near-square ratios too.
      const neededFill = (aspect * (1 - islanderScreenX)) / REQUIRED_AHEAD_H;
      if (neededFill < playfieldFillY) {
        playfieldFillY = neededFill;
        if (playfieldFillY < LANDSCAPE_FILL_MIN) {
          lookaheadOverride = true;
        }
      }
    }
    aheadH = (1 - islanderScreenX) * (aspect / playfieldFillY);
  }

  // Portrait leaves a small soft sky/cloud band above y = 1 (~8%) and lush forest canopy below y = 0 (~19-22%).
  // Landscape fills behind the header to the top edge (~2% cloud rim) and leaves ~13% canopy floor below.
  const playfieldTopScreenY = landscape ? 0.02 : 0.08;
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
