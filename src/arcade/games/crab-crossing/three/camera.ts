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
export const FORWARD_TAU = 0.48;
export const SIDEWAYS_TAU = 0.075;
export const KEEP_IN_VIEW_TAU = 0.08;
export const DRIFT_SPEED = 0.45;
export const DRIFT_IDLE_DELAY = 1.2;

const DEG = Math.PI / 180;
const EL = CAMERA_ELEVATION_DEG * DEG;
const YAW = CAMERA_YAW_DEG * DEG;
const SIN_EL = Math.sin(EL);
const COS_EL = Math.cos(EL);
const SIN_YAW = Math.sin(YAW);
const COS_YAW = Math.cos(YAW);
const TAN_YAW = Math.tan(YAW);

/** Vertical screen units per world row along a vertical screen scanline (sin(el) / cos(yaw)). */
export const ROW_PITCH_VERT = SIN_EL / COS_YAW;

/** Blend sideways follow partway along the forward diagonal so fast hopping stays near center-X. */
const LATERAL_DIAG_BLEND = 0.5;
const ALIGNED_ROW_FACTOR = COS_YAW * COS_YAW + LATERAL_DIAG_BLEND * SIN_YAW * SIN_YAW;
const CAMERA_DISTANCE = 40;

/**
 * Shared contract coordinate transform:
 * column 0..8 -> world x = col - 4; rows count up forward -> world z = -row.
 */
export function gridToWorld(row: number, col: number, y = 0): [number, number, number] {
  return [col - CENTER_COLUMN, y, -row];
}

export type CrossingCameraInput = {
  /** Islander's current row (decimal during hops). */
  row: number;
  /** Islander's current column (decimal, 0..8). */
  col: number;
  /** Furthest row reached so far in this run. */
  furthestRow: number;
  /** Linear hop progress in [0, 1] owned by the rules engine (0 when standing still). */
  hopProgress: number;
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
  /** Anchor column that projects to screen center X when aligned vertically. */
  readonly camCol: number;
  /** True while the keep-in-view rule is easing the camera back toward 80%. */
  readonly retreating: boolean;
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

export function rowsVisibleForViewport(width: number, height: number): number {
  return width > height ? LANDSCAPE_ROWS : PORTRAIT_ROWS;
}

function alignedCamCol(row: number, col: number, camRow: number): number {
  return col + LATERAL_DIAG_BLEND * (row - camRow) * TAN_YAW;
}

function camRowForScreenY(row: number, targetY: number, rowsVisible: number): number {
  return row + ((targetY - REST_SCREEN_Y) * rowsVisible) / ALIGNED_ROW_FACTOR;
}

/** Create the initial camera state framed cleanly on the Islander at the caught-up rest position. */
export function createCrossingCamera(input: Pick<CrossingCameraInput, 'row' | 'col'>): CrossingCameraState {
  return { camRow: input.row, camCol: input.col, retreating: false };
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
): { screenX: number; screenY: number } {
  const rowsVisible = rowsVisibleForViewport(width, height);
  const frustumHeight = rowsVisible * ROW_PITCH_VERT;
  const aspect = Math.max(0.1, width) / Math.max(0.1, height);
  const frustumWidth = frustumHeight * aspect;
  const dr = row - state.camRow;
  const dc = col - state.camCol;
  // Screen-right basis R = (cos(yaw), 0, -sin(yaw)) applied to (dc, y, -dr).
  const sx = dc * COS_YAW + dr * SIN_YAW;
  // Screen-up basis U = (-sin(yaw)*sin(el), cos(el), -cos(yaw)*sin(el)) applied to (dc, y, -dr).
  const syOffset = -dc * SIN_YAW * SIN_EL + y * COS_EL + dr * COS_YAW * SIN_EL;
  return {
    screenX: 0.5 + sx / frustumWidth,
    screenY: REST_SCREEN_Y - syOffset / frustumHeight,
  };
}

/**
 * Pure camera step function. Given previous camera state, plain frame input and elapsed time `dt`,
 * returns the next camera state obeying every rule in spec.md:
 * - Exponential forward catch-up (tau ~0.48 s), never moving backward except under keep-in-view.
 * - Gentle forward drift at 0.45 rows/s after idling until Islander reaches 80%, then stops.
 *   Drift is disabled with Helper, Reduce Motion, and Number Lagoon.
 * - Keep-in-view: if Islander would sit lower than 85% down the screen (hit, hop back, rotation),
 *   eases back within 0.4 s until they sit at 80% (or cuts immediately with Reduce Motion).
 * - Sideways follow within 0.3 s keeping the Islander in the middle third.
 */
export function stepCrossingCamera(
  prev: CrossingCameraState,
  input: CrossingCameraInput,
  dt: number,
): CrossingCameraState {
  const step = Math.max(0, dt);
  const rowsVisible = rowsVisibleForViewport(input.width, input.height);
  const current = projectGridPoint(prev, input.row, input.col, input.width, input.height, 0);
  const targetRow80 = camRowForScreenY(input.row, KEEP_IN_VIEW_TARGET_Y, rowsVisible);

  // Trigger keep-in-view whenever Islander sits lower than 85% down the screen,
  // and continue until they sit at 80%.
  let retreating = prev.retreating || current.screenY > KEEP_IN_VIEW_TRIGGER_Y;
  if (retreating && prev.camRow <= targetRow80 + 1e-4) {
    retreating = false;
  }

  if (retreating) {
    if (input.reducedMotion) {
      const camRow = targetRow80;
      return { camRow, camCol: alignedCamCol(input.row, input.col, camRow), retreating: false };
    }
    const alpha = 1 - Math.exp(-step / KEEP_IN_VIEW_TAU);
    let camRow = prev.camRow + (targetRow80 - prev.camRow) * alpha;
    let stillRetreating = true;
    if (Math.abs(camRow - targetRow80) < 0.005) {
      camRow = targetRow80;
      stillRetreating = false;
    }
    const sideAlpha = 1 - Math.exp(-step / SIDEWAYS_TAU);
    const desiredCol = alignedCamCol(input.row, input.col, camRow);
    const camCol = prev.camCol + (desiredCol - prev.camCol) * sideAlpha;
    return { camRow, camCol, retreating: stillRetreating };
  }

  // Normal forward catch-up (monotonic forward only).
  const catchAlpha = 1 - Math.exp(-step / FORWARD_TAU);
  const catchUpRow = input.row > prev.camRow
    ? prev.camRow + (input.row - prev.camRow) * catchAlpha
    : prev.camRow;

  // Gentle forward drift while idle, stopping cleanly at 80% down the screen.
  const driftEnabled = !input.helper && !input.reducedMotion && !input.countingLevel;
  const driftLimitRow = camRowForScreenY(input.row, DRIFT_STOP_SCREEN_Y, rowsVisible);
  const driftRow = driftEnabled && input.idleTime >= DRIFT_IDLE_DELAY && prev.camRow < driftLimitRow
    ? Math.min(driftLimitRow, prev.camRow + DRIFT_SPEED * step)
    : prev.camRow;

  const camRow = Math.max(prev.camRow, catchUpRow, driftRow);
  const sideAlpha = 1 - Math.exp(-step / SIDEWAYS_TAU);
  const desiredCol = alignedCamCol(input.row, input.col, camRow);
  const camCol = prev.camCol + (desiredCol - prev.camCol) * sideAlpha;

  // Guard against any edge case where lateral follow + rotation pushes below 85% with Reduce Motion.
  const next: CrossingCameraState = { camRow, camCol, retreating: false };
  if (input.reducedMotion) {
    const after = projectGridPoint(next, input.row, input.col, input.width, input.height, 0);
    if (after.screenY > KEEP_IN_VIEW_TRIGGER_Y) {
      const cutRow = targetRow80;
      return { camRow: cutRow, camCol: alignedCamCol(input.row, input.col, cutRow), retreating: false };
    }
  }
  return next;
}

/** Convert pure camera state + viewport dimensions into an orthographic Three.js camera pose. */
export function cameraPose(state: CrossingCameraState, width: number, height: number): CrossingCameraPose {
  const rowsVisible = rowsVisibleForViewport(width, height);
  const frustumHeight = rowsVisible * ROW_PITCH_VERT;
  const aspect = Math.max(0.1, width) / Math.max(0.1, height);
  const frustumWidth = frustumHeight * aspect;

  // Shift look-at target along screen-up so (camRow, camCol) lands at REST_SCREEN_Y and center-X.
  const offsetRows = (REST_SCREEN_Y - 0.5) * rowsVisible;
  const centerRow = state.camRow + offsetRows;
  const centerCol = state.camCol - offsetRows * TAN_YAW;
  const [tx, ty, tz] = gridToWorld(centerRow, centerCol, 0);

  // Camera sits at back-right (+x, +y, +z) so forward (-z) runs up-and-right on screen.
  const px = tx + SIN_YAW * COS_EL * CAMERA_DISTANCE;
  const py = ty + SIN_EL * CAMERA_DISTANCE;
  const pz = tz + COS_YAW * COS_EL * CAMERA_DISTANCE;

  return {
    position: [px, py, pz],
    target: [tx, ty, tz],
    frustumWidth,
    frustumHeight,
    rowsVisible,
    elevationDeg: CAMERA_ELEVATION_DEG,
    yawDeg: CAMERA_YAW_DEG,
    left: -frustumWidth / 2,
    right: frustumWidth / 2,
    top: frustumHeight / 2,
    bottom: -frustumHeight / 2,
    near: 0.1,
    far: 120,
  };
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
export function cameraViewDirection(): [number, number, number] {
  return [SIN_YAW * COS_EL, SIN_EL, COS_YAW * COS_EL];
}
