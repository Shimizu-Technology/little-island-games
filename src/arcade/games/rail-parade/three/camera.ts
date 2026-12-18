/**
 * Rail Parade's fixed view: an orthographic camera tilted 65° above the garden, square on (no yaw),
 * that never scrolls, zooms or shakes. It is a pure function of the screen size, the garden's
 * size and whether the arrow pad is shown (spec: View and camera, and its framing table).
 *
 * Modelled on Crab Crossing's `crab-crossing/three/camera.ts`, but Rail Parade's own: the whole
 * garden is always on screen, so there is no follow, drift or keep-in-view.
 *
 * Screen units are points, (0, 0) at the top left. World units are squares (see `frame.ts`).
 */
import type { OrthographicCamera } from 'three';

export const CAMERA_ELEVATION_DEG = 65;
export const CAMERA_YAW_DEG = 0;
const EL = (CAMERA_ELEVATION_DEG * Math.PI) / 180;
export const SIN_EL = Math.sin(EL);
export const COS_EL = Math.cos(EL);

/** The slim top bar drawn over the garden: about 9.5% of the screen's height (spec: ~9–10% H). */
export const HEADER_SHARE = 0.095;
/** Share of the screen's width the playable garden fills when width-bound (spec: 84–90% W, 86–92% learning). */
export const ARCADE_WIDTH_SHARE = 0.87;
export const LEARN_WIDTH_SHARE = 0.89;
/** Share of the screen's height the playable garden fills when height-bound (spec: 75–82% H). */
export const HEIGHT_SHARE = 0.785;

/**
 * How far the drawn garden reaches past its playable squares, in squares on screen: the tallest
 * character standing on the far row (the Islander in the tallest hat), the fence and its ink line on
 * the other three sides (FENCE_GAP 0.39, plus the post's pointed cap and its ink: 0.489).
 * `tests/rail-garden-scene.test.ts` measures the real models against them.
 */
export const TOP_REACH = 1.35;
export const BOTTOM_REACH = 0.49;
export const SIDE_REACH = 0.49;

/** Room the optional arrow pad takes: a band along the bottom in portrait, down the right side in landscape. */
export const PAD_BAND_PORTRAIT = 196;
export const PAD_BAND_LANDSCAPE = 224;

const CAMERA_DISTANCE = 40;
/** The smallest square ever drawn, in points: keeps a degenerate screen's camera finite. */
const MIN_CELL = 1e-3;

export type Rect = { readonly x: number; readonly y: number; readonly w: number; readonly h: number };

export type RailViewInput = {
  readonly width: number;
  readonly height: number;
  readonly cols: number;
  readonly rows: number;
  readonly arrows: boolean;
  /** Clever Chicks frames its 10×10 garden a little closer. */
  readonly learning?: boolean;
  /** Override the top bar's height in points (defaults to HEADER_SHARE of the height). */
  readonly header?: number;
  /** Room kept clear at the bottom, such as the home indicator, in points. */
  readonly bottomInset?: number;
};

export type RailFraming = {
  readonly width: number;
  readonly height: number;
  readonly cols: number;
  readonly rows: number;
  readonly elevationDeg: number;
  readonly yawDeg: number;
  /** Whether this is Clever Chicks' closer framing. */
  readonly learning: boolean;
  /** Points per square across the screen (a square's drawn depth is cell × sin 65°). */
  readonly cell: number;
  /** The playable garden's ground on screen. */
  readonly board: Rect;
  /** Where the arrow pad goes when shown, else null. */
  readonly pad: Rect | null;
  readonly header: number;
  /** The orthographic camera, in world units. */
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly near: number;
  readonly far: number;
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
};

/** The garden's framing on this screen: every number is fixed for a given size and arrows switch. */
export function railFraming(input: RailViewInput): RailFraming {
  const width = Math.max(1, input.width), height = Math.max(1, input.height);
  const { cols, rows, arrows } = input;
  const landscape = width > height;
  const header = input.header ?? Math.round(height * HEADER_SHARE);
  const bottomInset = input.bottomInset ?? 0;
  const widthShare = input.learning ? LEARN_WIDTH_SHARE : ARCADE_WIDTH_SHARE;

  const pad: Rect | null = !arrows ? null : landscape
    ? { x: width - PAD_BAND_LANDSCAPE, y: header, w: PAD_BAND_LANDSCAPE, h: height - header - bottomInset }
    : { x: 0, y: height - bottomInset - PAD_BAND_PORTRAIT, w: width, h: PAD_BAND_PORTRAIT };
  // The region the garden may use: below the top bar and clear of the pad.
  const x0 = 0, x1 = pad && landscape ? pad.x : width;
  const y0 = header, y1 = pad && !landscape ? pad.y : height - bottomInset;

  // A tiny or not yet measured screen (0×0 before layout, or smaller than the pad and top bar)
  // still gets a usable region of at least a point, so the camera stays finite and the right way up.
  const usableW = Math.max(1, x1 - x0), usableH = Math.max(1, y1 - y0);

  const depth = rows * SIN_EL;
  const tableCell = Math.min((widthShare * width) / cols, (HEIGHT_SHARE * height) / depth);
  const fitW = usableW / (cols + 2 * SIDE_REACH);
  const fitH = usableH / (depth + TOP_REACH + BOTTOM_REACH);
  // Step back only as far as the pad needs: the table's size whenever it fits.
  const cell = Math.max(MIN_CELL, Math.min(tableCell, fitW, fitH));

  const boardW = cols * cell, boardH = depth * cell;
  const contentH = boardH + (TOP_REACH + BOTTOM_REACH) * cell;
  const board: Rect = {
    x: x0 + (usableW - boardW) / 2,
    y: y0 + (usableH - contentH) / 2 + TOP_REACH * cell,
    w: boardW,
    h: boardH,
  };

  // The ground point at the board's centre (world origin) lands at the board rect's centre.
  const cx = board.x + boardW / 2, cy = board.y + boardH / 2;
  const tx = -(cx - width / 2) / cell;
  const tz = -(cy - height / 2) / (cell * SIN_EL);
  const halfW = width / cell / 2, halfH = height / cell / 2;
  return {
    width, height, cols, rows,
    learning: !!input.learning,
    elevationDeg: CAMERA_ELEVATION_DEG,
    yawDeg: CAMERA_YAW_DEG,
    cell, board, pad, header,
    left: -halfW, right: halfW, top: halfH, bottom: -halfH,
    near: 0.1, far: 100,
    position: [tx, CAMERA_DISTANCE * SIN_EL, tz + CAMERA_DISTANCE * COS_EL],
    target: [tx, 0, tz],
  };
}

/** Where a world point lands on screen, in points; matches three's projection of `applyRailCamera`. */
export function projectPoint(f: RailFraming, x: number, y: number, z: number, out?: { x: number; y: number }) {
  const [tx, , tz] = f.target;
  const sx = f.width / 2 + (x - tx) * f.cell;
  const sy = f.height / 2 + ((z - tz) * SIN_EL - y * COS_EL) * f.cell;
  if (out) { out.x = sx; out.y = sy; return out; }
  return { x: sx, y: sy };
}

/** Unit vector from the ground toward the camera. */
export const TO_CAMERA: readonly [number, number, number] = [0, SIN_EL, COS_EL];

export function applyRailCamera(camera: OrthographicCamera, f: RailFraming): void {
  camera.left = f.left;
  camera.right = f.right;
  camera.top = f.top;
  camera.bottom = f.bottom;
  camera.near = f.near;
  camera.far = f.far;
  camera.zoom = 1;
  camera.up.set(0, 1, 0);
  camera.position.set(f.position[0], f.position[1], f.position[2]);
  camera.lookAt(f.target[0], f.target[1], f.target[2]);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
