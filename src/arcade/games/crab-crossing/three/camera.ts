import type { OrthographicCamera } from 'three';

/** Nine walkable columns (0..8), left to right facing forward; column 4 is the middle. */
export const PLAYFIELD_COLUMNS = 9;
export const CENTER_COLUMN = 4;

/** Spec camera geometry: orthographic 46° elevation, 20° yaw, 16 rows portrait / 10 landscape. */
export const CAMERA_ELEVATION_DEG = 46;
export const CAMERA_YAW_DEG = 20;
export const PORTRAIT_ROWS = 16;
export const LANDSCAPE_ROWS = 10;

/** Screen-space framing & pacing constants (spec.md). */
export const REST_SCREEN_Y = 0.755;
export const DRIFT_STOP_SCREEN_Y = 0.8;
export const KEEP_IN_VIEW_TRIGGER_Y = 0.85;
export const KEEP_IN_VIEW_TARGET_Y = 0.8;
/** Maximum screen-Y allowed for the Islander's feet on the first frame of a large jump back. */
export const KEEP_IN_VIEW_MAX_FEET_Y = 0.94;
export const FORWARD_TAU = 0.47;
export const SIDEWAYS_TAU = 0.075;
export const KEEP_IN_VIEW_TAU = 0.08;
export const DRIFT_SPEED = 0.45;
export const DRIFT_IDLE_DELAY = 1.2;

/**
 * Target horizontal lean within the screen's middle third [1/3, 2/3]:
 * at columns 0 and 8 the Islander sits near 0.365 / 0.635 so the view leans toward
 * the middle of the lane and reveals more oncoming traffic while staying inside the middle third.
 */
export const MIDDLE_THIRD_MIN_X = 1 / 3;
export const MIDDLE_THIRD_MAX_X = 2 / 3;
const SIDE_LEAN_OFFSET = 0.135;
const MIDDLE_THIRD_MARGIN = 0.002;

const DEG = Math.PI / 180;
const EL = CAMERA_ELEVATION_DEG * DEG;
const YAW = CAMERA_YAW_DEG * DEG;
const SIN_EL = Math.sin(EL);
const COS_EL = Math.cos(EL);
export const CAMERA_SIN_YAW = Math.sin(YAW);
export const CAMERA_COS_YAW = Math.cos(YAW);
const TAN_YAW = Math.tan(YAW);

/** Vertical screen units per world row along a vertical screen scanline (sin(el) / cos(yaw)). */
export const ROW_PITCH_VERT = SIN_EL / CAMERA_COS_YAW;
export const CAMERA_SIN_EL = SIN_EL;
export const CAMERA_COS_EL = COS_EL;

const CAMERA_DISTANCE = 40;

const _projScratch = { screenX: 0, screenY: 0 };
const _nextScratch: MutableCrossingCameraState = { camRow: 0, camCol: 0, sideOffset: 0, retreating: false };

/**
 * Shared contract coordinate transform:
 * column 0..8 -> world x = col - 4; rows count up forward -> world z = -row.
 * Pass `out` in hot loops to reuse a scratch tuple without allocating.
 */
export function gridToWorld(
  row: number,
  col: number,
  y = 0,
  out?: [number, number, number],
): [number, number, number] {
  if (out) {
    out[0] = col - CENTER_COLUMN;
    out[1] = y;
    out[2] = -row;
    return out;
  }
  return [col - CENTER_COLUMN, y, -row];
}

export type CrossingCameraInput = {
  /** Islander's eased row as drawn by the view (decimal during hops). */
  row: number;
  /** Islander's eased column as drawn by the view (decimal, 0..8). */
  col: number;
  /** Seconds elapsed since the last player input. */
  idleTime: number;
  /** Helper mode disables forward drift. */
  helper: boolean;
  /** Reduce Motion disables forward drift and cuts instead of sliding during keep-in-view. */
  reducedMotion: boolean;
  /** Number Lagoon (counting levels) disables forward drift. */
  countingLevel: boolean;
  /** Viewport width in pixels (must be > 0). */
  width: number;
  /** Viewport height in pixels (must be > 0). */
  height: number;
};

export type CrossingCameraState = {
  /** Anchor row that projects to REST_SCREEN_Y when aligned horizontally. */
  readonly camRow: number;
  /** Anchor column tracking the Islander along the row so sideways hops keep constant screenY. */
  readonly camCol: number;
  /** Pure screen-right camera offset (world units along screen-right R); never affects screenY. */
  readonly sideOffset?: number;
  /** True while the keep-in-view rule is easing the camera back toward 80%. */
  readonly retreating: boolean;
};

export type MutableCrossingCameraState = {
  camRow: number;
  camCol: number;
  sideOffset: number;
  retreating: boolean;
};

export type CrossingCameraPose = {
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly frustumWidth: number;
  readonly frustumHeight: number;
  readonly rowsVisible: number;
  readonly elevationDeg: number;
  readonly yawDeg: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly near: number;
  readonly far: number;
};

export type MutableCrossingCameraPose = {
  position: [number, number, number];
  target: [number, number, number];
  frustumWidth: number;
  frustumHeight: number;
  rowsVisible: number;
  elevationDeg: number;
  yawDeg: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  near: number;
  far: number;
};

export type VisibleRowBounds = {
  minRow: number;
  maxRow: number;
};

export function createCameraPoseScratch(): MutableCrossingCameraPose {
  return {
    position: [0, 0, 0],
    target: [0, 0, 0],
    frustumWidth: 0,
    frustumHeight: 0,
    rowsVisible: PORTRAIT_ROWS,
    elevationDeg: CAMERA_ELEVATION_DEG,
    yawDeg: CAMERA_YAW_DEG,
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    near: 0.1,
    far: 120,
  };
}

/**
 * The counting camera, for Number Lagoon only: set this to false and the counting levels use the
 * crossing camera again. Crossing levels and Endless never read anything below it.
 */
export const COUNTING_CAMERA: boolean = true;
/** World units across that hold all three signs, and the Islander on any walkway square. */
const COUNTING_WIDTH = 7.35;
/** Where the middle sign stands, in screen units right of column 4 on the Islander's row: 1.4 rows on, along the yaw. */
const SIGNS_CENTRE = 1.4 * CAMERA_SIN_YAW;
/** Half the span of the three signs as drawn, and of the Islander: crouched, in the widest hair, with room for the camera to catch up. */
const SIGNS_HALF = 2.52;
const ISLANDER_HALF = 0.44;
/**
 * The Islander rests at 74% down the screen rather than 75.5%, so the stone just answered stays clear of the
 * arrows, and Helper's arrow stays under the progress bar on a phone on its side.
 */
const COUNTING_REST_Y = 0.74;

export function rowsVisibleForViewport(width: number, height: number, countingLevel = false): number {
  const rows = width > height ? LANDSCAPE_ROWS : PORTRAIT_ROWS;
  // A tall phone shows more rows, so that it is wide enough for every sign.
  return COUNTING_CAMERA && countingLevel ? Math.max(rows, (COUNTING_WIDTH * height) / (width * ROW_PITCH_VERT)) : rows;
}

/**
 * The counting camera's centre, in screen units right of column 4 on the Islander's row. It stays on
 * the signs, and moves only when the Islander would leave the screen at the ends of the walkway.
 */
function countingCentre(col: number, frustumWidth: number): number {
  const half = frustumWidth / 2,
    at = (col - CENTER_COLUMN) * CAMERA_COS_YAW,
    onIslander = Math.max(at + ISLANDER_HALF - half, Math.min(at - ISLANDER_HALF + half, SIGNS_CENTRE));
  return Math.max(SIGNS_CENTRE + SIGNS_HALF - half, Math.min(SIGNS_CENTRE - SIGNS_HALF + half, onIslander));
}

/** However far the counting camera still has to ease, the whole Islander is on screen as they hop to either end. */
function clampSideOffsetToIslander(row: number, camRow: number, sideOffset: number, frustumWidth: number, col: number): number {
  const reach = frustumWidth / 2 - ISLANDER_HALF,
    at = (col - CENTER_COLUMN) * CAMERA_COS_YAW + (row - camRow) * CAMERA_SIN_YAW;
  return Math.max(at - reach, Math.min(at + reach, sideOffset));
}

function frustumWidthForViewport(width: number, height: number, rowsVisible: number): number {
  const frustumHeight = rowsVisible * ROW_PITCH_VERT;
  const aspect = Math.max(0.1, width) / Math.max(0.1, height);
  return frustumHeight * aspect;
}

/** Target horizontal screen offset (world units from screen center) leaning toward column 4 near edges. */
function desiredScreenOffsetX(col: number, frustumWidth: number): number {
  const norm = Math.max(-1, Math.min(1, (col - CENTER_COLUMN) / CENTER_COLUMN));
  return norm * SIDE_LEAN_OFFSET * frustumWidth;
}

/** Clamp pure screen-right offset so (row, col) never leaves the screen's middle third [1/3, 2/3]. */
function clampSideOffsetToMiddleThird(
  row: number,
  camRow: number,
  sideOffset: number,
  frustumWidth: number,
): number {
  const maxSx = (0.5 - MIDDLE_THIRD_MIN_X - MIDDLE_THIRD_MARGIN) * frustumWidth;
  // When camCol === col, sx = (row - camRow) * sin(yaw) - sideOffset.
  const baseSx = (row - camRow) * CAMERA_SIN_YAW;
  const sx = baseSx - sideOffset;
  if (sx > maxSx) return baseSx - maxSx;
  if (sx < -maxSx) return baseSx + maxSx;
  return sideOffset;
}

const COS_YAW_SQ = CAMERA_COS_YAW * CAMERA_COS_YAW;

/**
 * Exact camRow that places (row, col, y = 0) at `targetY` down the screen
 * when camCol === col (independent of pure screen-right `sideOffset`).
 */
function camRowForScreenY(row: number, targetY: number, rowsVisible: number): number {
  return row + ((targetY - REST_SCREEN_Y) * rowsVisible) / COS_YAW_SQ;
}

function writeCameraState(
  camRow: number,
  camCol: number,
  sideOffset: number,
  retreating: boolean,
  out?: MutableCrossingCameraState,
): CrossingCameraState {
  if (out) {
    out.camRow = camRow;
    out.camCol = camCol;
    out.sideOffset = sideOffset;
    out.retreating = retreating;
    return out;
  }
  return { camRow, camCol, sideOffset, retreating };
}

/** Create the initial camera state framed cleanly on the Islander at the caught-up rest position. */
export function createCrossingCamera(input: Pick<CrossingCameraInput, 'row' | 'col'>): CrossingCameraState {
  return { camRow: input.row, camCol: input.col, sideOffset: 0, retreating: false };
}

/**
 * Compute exact integer row bounds visible to the camera, accounting for elevation, yaw,
 * pure screen-right `sideOffset`, viewport width, tallest foreground props (bottom margin -2.1)
 * and top-corner reach including sunken lagoon strips and crossing post shadows (+0.9).
 */
export function visibleRowBounds(
  camRow: number,
  rowsVisible: number,
  frustumWidth: number,
  out?: VisibleRowBounds,
  sideOffset = 0,
): VisibleRowBounds {
  const yawReach = (frustumWidth * 0.5) * CAMERA_SIN_YAW;
  const sideShift = sideOffset * CAMERA_SIN_YAW;
  const minRow = Math.ceil(camRow - (1 - REST_SCREEN_Y) * rowsVisible - yawReach + sideShift - 2.1);
  // +0.90 covers sunken strip front faces (y=-0.38 -> +0.85) and crossing post shadows (z=+0.62+0.22=+0.84).
  const maxRow = Math.floor(camRow + REST_SCREEN_Y * rowsVisible + yawReach + sideShift + 0.9);
  if (out) {
    out.minRow = minRow;
    out.maxRow = maxRow;
    return out;
  }
  return { minRow, maxRow };
}

/**
 * Project a world grid point (row, col, y) to normalised screen coordinates:
 * screenX in [0, 1] left-to-right, screenY in [0, 1] top-to-bottom.
 * Matches Three.js OrthographicCamera projection from `cameraPose` identically.
 */
export function projectGridPoint(
  state: CrossingCameraState,
  row: number,
  col: number,
  width: number,
  height: number,
  y = 0,
  out?: { screenX: number; screenY: number },
  countingLevel = false,
): { screenX: number; screenY: number } {
  const rowsVisible = rowsVisibleForViewport(width, height, countingLevel);
  const frustumHeight = rowsVisible * ROW_PITCH_VERT;
  const aspect = Math.max(0.1, width) / Math.max(0.1, height);
  const frustumWidth = frustumHeight * aspect;
  const dr = row - state.camRow;
  const dc = col - state.camCol;
  const sideOffset = state.sideOffset ?? 0;
  // Screen-right basis R = (cos(yaw), 0, -sin(yaw)) applied to (dc, y, -dr) minus pure screen-right shift.
  const sx = dc * CAMERA_COS_YAW + dr * CAMERA_SIN_YAW - sideOffset;
  // Screen-up basis U = (-sin(yaw)*sin(el), cos(el), -cos(yaw)*sin(el)) is orthogonal to R (zero sideOffset effect).
  const syOffset = -dc * CAMERA_SIN_YAW * SIN_EL + y * COS_EL + dr * CAMERA_COS_YAW * SIN_EL;
  const screenX = 0.5 + sx / frustumWidth;
  const screenY = REST_SCREEN_Y - syOffset / frustumHeight;
  if (out) {
    out.screenX = screenX;
    out.screenY = screenY;
    return out;
  }
  return { screenX, screenY };
}

/**
 * Pure camera step function. Given previous camera state, plain frame input and elapsed time `dt`,
 * returns the next camera state obeying every rule in spec.md:
 * - Exponential forward catch-up (tau ~0.47 s), never moving backward except under keep-in-view.
 * - Gentle forward drift at 0.45 rows/s after idling until Islander reaches 80%, then stops.
 *   Drift is disabled with Helper, Reduce Motion, and Number Lagoon.
 * - Keep-in-view: if Islander would sit lower than 85% down the screen (hit, hop back, rotation),
 *   keeps the whole Islander on screen from the first frame and eases back within 0.4 s until they
 *   sit at 80% (or cuts immediately with Reduce Motion).
 * - Sideways follow within 0.3 s keeping the Islander in the middle third and leaning toward the
 *   middle of the lane near columns 0 and 8 via a pure screen-right offset so sideways hops never
 *   shift the Islander vertically on screen or move the camera backward.
 *
 * Number Lagoon's own framing (`COUNTING_CAMERA`) swaps the sideways follow for `countingCentre`.
 *
 * Pass `out` to reuse a scratch state object without allocating; `prev` is never mutated unless
 * the caller explicitly passes `out === prev`.
 */
export function stepCrossingCamera(
  prev: CrossingCameraState,
  input: CrossingCameraInput,
  dt: number,
  out?: MutableCrossingCameraState,
): CrossingCameraState {
  const prevRow = prev.camRow;
  const prevCol = prev.camCol;
  const prevSideOffset = prev.sideOffset ?? 0;
  const prevRetreating = prev.retreating;

  const step = Math.max(0, dt);
  const counting = COUNTING_CAMERA && input.countingLevel;
  const rowsVisible = rowsVisibleForViewport(input.width, input.height, counting);
  const frustumWidth = frustumWidthForViewport(input.width, input.height, rowsVisible);
  // Counting: the camera anchors on column 4 and holds still while the Islander walks the sand.
  const desiredSx = counting ? -countingCentre(input.col, frustumWidth) : desiredScreenOffsetX(input.col, frustumWidth);

  const targetRow80 = camRowForScreenY(input.row, KEEP_IN_VIEW_TARGET_Y, rowsVisible);

  // Trigger keep-in-view whenever Islander sits lower than 85% down the screen,
  // and continue until they sit at 80%. Judged by row alone: measuring the new column against
  // the old camera column would read a sideways hop as a drop.
  let retreating = prevRetreating || prevRow > camRowForScreenY(input.row, KEEP_IN_VIEW_TRIGGER_Y, rowsVisible);
  if (retreating && prevRow <= targetRow80 + 1e-4) {
    retreating = false;
  }

  // Zero elapsed time without an active keep-in-view cut leaves the camera state untouched.
  if (step === 0 && (!retreating || !input.reducedMotion)) {
    return writeCameraState(prevRow, prevCol, prevSideOffset, retreating, out);
  }

  // Carry the horizontal screen position continuously when updating camCol -> input.col.
  const camCol = counting ? CENTER_COLUMN : input.col;
  const carriedSideOffset = prevSideOffset - (camCol - prevCol) * CAMERA_COS_YAW;

  if (retreating) {
    if (input.reducedMotion) {
      const camRow = targetRow80;
      const sideOffset = (input.row - camRow) * CAMERA_SIN_YAW - desiredSx;
      return writeCameraState(camRow, camCol, sideOffset, false, out);
    }
    const alpha = 1 - Math.exp(-step / KEEP_IN_VIEW_TAU);
    let camRow = prevRow + (targetRow80 - prevRow) * alpha;
    // Never let a sudden multi-row jump back drop the Islander's feet off the bottom on frame 1.
    const maxFeetRow = camRowForScreenY(input.row, KEEP_IN_VIEW_MAX_FEET_Y, rowsVisible);
    if (camRow > maxFeetRow) {
      camRow = maxFeetRow;
    }
    let stillRetreating = true;
    if (Math.abs(camRow - targetRow80) < 0.005) {
      camRow = targetRow80;
      stillRetreating = false;
    }
    const sideAlpha = 1 - Math.exp(-step / SIDEWAYS_TAU);
    const targetSideOffset = (input.row - camRow) * CAMERA_SIN_YAW - desiredSx;
    let sideOffset = carriedSideOffset + (targetSideOffset - carriedSideOffset) * sideAlpha;
    sideOffset = (counting ? clampSideOffsetToIslander : clampSideOffsetToMiddleThird)(input.row, camRow, sideOffset, frustumWidth, input.col);
    return writeCameraState(camRow, camCol, sideOffset, stillRetreating, out);
  }

  // Normal forward catch-up (monotonic forward only, independent of column/lean).
  const catchAlpha = 1 - Math.exp(-step / FORWARD_TAU);
  const restRow = counting ? camRowForScreenY(input.row, COUNTING_REST_Y, rowsVisible) : input.row;
  const catchUpRow = restRow > prevRow
    ? prevRow + (restRow - prevRow) * catchAlpha
    : prevRow;

  // Gentle forward drift while idle, stopping cleanly at 80% down the screen.
  const driftEnabled = !input.helper && !input.reducedMotion && !input.countingLevel;
  const driftLimitRow = camRowForScreenY(input.row, DRIFT_STOP_SCREEN_Y, rowsVisible);
  const driftRow = driftEnabled && input.idleTime >= DRIFT_IDLE_DELAY && prevRow < driftLimitRow
    ? Math.min(driftLimitRow, prevRow + DRIFT_SPEED * step)
    : prevRow;

  const camRow = Math.max(prevRow, catchUpRow, driftRow);
  const sideAlpha = 1 - Math.exp(-step / SIDEWAYS_TAU);
  const targetSideOffset = (input.row - camRow) * CAMERA_SIN_YAW - desiredSx;
  let sideOffset = carriedSideOffset + (targetSideOffset - carriedSideOffset) * sideAlpha;
  sideOffset = (counting ? clampSideOffsetToIslander : clampSideOffsetToMiddleThird)(input.row, camRow, sideOffset, frustumWidth, input.col);

  // Guard against any edge case where rotation pushes below 85% with Reduce Motion.
  if (input.reducedMotion) {
    _nextScratch.camRow = camRow;
    _nextScratch.camCol = camCol;
    _nextScratch.sideOffset = sideOffset;
    _nextScratch.retreating = false;
    const after = projectGridPoint(_nextScratch, input.row, input.col, input.width, input.height, 0, _projScratch, counting);
    if (after.screenY > KEEP_IN_VIEW_TRIGGER_Y) {
      const cutRow = targetRow80;
      const cutSideOffset = (input.row - cutRow) * CAMERA_SIN_YAW - desiredSx;
      return writeCameraState(cutRow, camCol, cutSideOffset, false, out);
    }
  }
  return writeCameraState(camRow, camCol, sideOffset, false, out);
}

/**
 * Convert pure camera state + viewport dimensions into an orthographic Three.js camera pose.
 * Pass `out` (from `createCameraPoseScratch()`) to avoid per-frame allocations.
 */
export function cameraPose(
  state: CrossingCameraState,
  width: number,
  height: number,
  out?: MutableCrossingCameraPose,
  countingLevel = false,
): CrossingCameraPose {
  const rowsVisible = rowsVisibleForViewport(width, height, countingLevel);
  const frustumHeight = rowsVisible * ROW_PITCH_VERT;
  const aspect = Math.max(0.1, width) / Math.max(0.1, height);
  const frustumWidth = frustumHeight * aspect;

  // Shift look-at target along screen-up so (camRow, camCol) lands at REST_SCREEN_Y and center-X.
  const offsetRows = (REST_SCREEN_Y - 0.5) * rowsVisible;
  const centerRow = state.camRow + offsetRows;
  const centerCol = state.camCol - offsetRows * TAN_YAW;
  const sideOffset = state.sideOffset ?? 0;

  const pose = out ?? createCameraPoseScratch();
  gridToWorld(centerRow, centerCol, 0, pose.target);
  // Apply horizontal lean as a pure sideways offset on screen along R = (cos(yaw), 0, -sin(yaw)).
  pose.target[0] += sideOffset * CAMERA_COS_YAW;
  pose.target[2] -= sideOffset * CAMERA_SIN_YAW;

  // Camera sits at back-right (+x, +y, +z) so forward (-z) runs up-and-right on screen.
  pose.position[0] = pose.target[0] + CAMERA_SIN_YAW * COS_EL * CAMERA_DISTANCE;
  pose.position[1] = pose.target[1] + SIN_EL * CAMERA_DISTANCE;
  pose.position[2] = pose.target[2] + CAMERA_COS_YAW * COS_EL * CAMERA_DISTANCE;
  pose.frustumWidth = frustumWidth;
  pose.frustumHeight = frustumHeight;
  pose.rowsVisible = rowsVisible;
  pose.elevationDeg = CAMERA_ELEVATION_DEG;
  pose.yawDeg = CAMERA_YAW_DEG;
  pose.left = -frustumWidth / 2;
  pose.right = frustumWidth / 2;
  pose.top = frustumHeight / 2;
  pose.bottom = -frustumHeight / 2;
  pose.near = 0.1;
  pose.far = 120;
  return pose;
}

/** Apply a computed pose to a Three.js OrthographicCamera. */
export function applyCrossingCamera(camera: OrthographicCamera, pose: CrossingCameraPose): void {
  camera.left = pose.left;
  camera.right = pose.right;
  camera.top = pose.top;
  camera.bottom = pose.bottom;
  camera.near = pose.near;
  camera.far = pose.far;
  camera.up.set(0, 1, 0);
  camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
  camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

/**
 * Unit vector pointing from the ground toward the game camera.
 * Used by eye-visibility checks and directional cues.
 */
export function cameraViewDirection(out?: [number, number, number]): [number, number, number] {
  const vx = CAMERA_SIN_YAW * COS_EL;
  const vy = SIN_EL;
  const vz = CAMERA_COS_YAW * COS_EL;
  if (out) {
    out[0] = vx;
    out[1] = vy;
    out[2] = vz;
    return out;
  }
  return [vx, vy, vz];
}
