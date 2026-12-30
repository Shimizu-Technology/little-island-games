import type { OrthographicCamera } from 'three';
import { BOARD_SIZE } from '../play/corals';
import { reefBandCharacterScale, reef3DSidewaysSlotHeight, reef3DSidewaysTrayScale, reefWideColumn } from '../play/traySize';

/**
 * Reef Builder's fixed Little Lagoon camera and the stage's screen framing (spec-reef-builder.md,
 * "The reef, our coral set and the look" and "Screen layout"). Pure: no three objects are made here.
 *
 * World units: one reef space is 1 unit wide. Column c (0..7, 0 on the left) has its centre at
 * x = c - 3.5. Row r (0..7, 0 the far rim at the top) has its centre at y = (3.5 - r) / cos(10°).
 * The sand faces of the 64 spaces lie in the plane z = 0, with +z toward the camera.
 *
 * Camera: orthographic, 0° yaw, looking 10° down. A vertical distance d in the reef's plane
 * projects to d · cos(10°) on screen, so the rows are spaced 1 / cos(10°) apart and every projected
 * space is an exact square. The pose depends only on the framing: it never pans, zooms or shakes.
 *
 * Screen sizes, insets and rectangles are logical points (pt), never device pixels.
 */

export const REEF_ROWS = BOARD_SIZE;
export const REEF_COLS = BOARD_SIZE;

export const CAMERA_PITCH_DEG = 10;
const PITCH = (CAMERA_PITCH_DEG * Math.PI) / 180;
export const SIN_PITCH = Math.sin(PITCH);
export const COS_PITCH = Math.cos(PITCH);
/** World spacing between row centres: the 1 / cos(10°) pitch compensation. */
export const ROW_STRETCH = 1 / COS_PITCH;
export const CAMERA_DISTANCE = 400;
export const CAMERA_NEAR = 1;
export const CAMERA_FAR = 1400;

/** The shared "controls" bar (Back and Pause) a 3D round shows under the top safe area. */
export const CONTROLS_BAR_PT = 48;
/** The band's score line across its top. The Islander and Pip stay below it. */
export const SCORE_LINE_PT = 28;
export const BAND_MIN_PT = 76;
export const BAND_MAX_PT = 104;
/** Gap between the board and the tray (upright). */
export const TRAY_GAP_PT = 12;
/** A tray slot is 1.9 spaces tall, and tray corals are drawn at 0.45 of a space. */
export const TRAY_SLOT_SPACES = 1.9;
export const TRAY_SCALE = 0.45;
/** The band's two buttons (Show a fit on the left, Finish on the right), their inset and gap. */
export const BAND_BUTTON_PT = 44;
export const BAND_INSET_PT = 12;
export const BAND_GAP_PT = 8;
/** The Islander's head and shoulders take this much of the band's lower part, and Pip's resting spot this much. */
export const ISLANDER_SPOT_PT = 64;
export const PIP_SPOT_PT = 36;

export type ReefInsets = { readonly top: number; readonly bottom: number; readonly left: number; readonly right: number };
export type Rect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

/**
 * Where the stage draws the reef, the band and the tray. RB1.07's layout solver owns the full set of
 * rules (text sizes, every window); `reefStageLayout` below follows the spec's formulas closely
 * enough to draw and test the stage, and the world accepts any layout of this shape.
 */
export type ReefStageLayout = {
  readonly width: number;
  readonly height: number;
  readonly insets: ReefInsets;
  readonly orientation: 'upright' | 'sideways';
  /** Space size on screen (pt). Spaces are exactly square. */
  readonly cell: number;
  /** The 8 × 8 spaces on screen. */
  readonly board: Rect;
  /** The band: the score line on top, then the Islander, Pip, the streak badge and the two buttons. */
  readonly band: Rect;
  /** The tray's three equal slots. */
  readonly tray: Rect;
  /** Tray corals' size as a share of a space: 0.45 when left out (0.7 on a sideways phone). */
  readonly trayScale?: number;
  readonly traySlots?: readonly Rect[];
  /** The Islander's head-and-shoulders spot centre (x, pt). */
  readonly islanderX: number;
  /** Pip swims between these two x positions (pt), its centre always inside them. */
  readonly pipFrom: number;
  readonly pipTo: number;
};

const NO_INSETS: ReefInsets = { top: 0, bottom: 0, left: 0, right: 0 };
const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The lift: the dragged coral's bottom edge rides 8.8% of the screen height above the finger, 56 to 96 pt. */
export const liftOf = (height: number) => clamp(0.088 * height, 56, 96);

/** The Islander and Pip spots across a band, fullest case (Show a fit on the left, Finish on the right). */
function bandSpots(band: Rect) {
  const left = band.x + BAND_INSET_PT + BAND_BUTTON_PT + BAND_GAP_PT;
  const scale = reefBandCharacterScale(band.height, band.width);
  const islanderX = left + ISLANDER_SPOT_PT * scale / 2;
  const pipFrom = left + ISLANDER_SPOT_PT * scale + BAND_GAP_PT + PIP_SPOT_PT * scale / 2;
  const pipTo = Math.max(pipFrom, band.x + band.width - BAND_INSET_PT - BAND_BUTTON_PT - BAND_GAP_PT - PIP_SPOT_PT * scale / 2);
  return { islanderX, pipFrom, pipTo };
}

function upright(W: number, H: number, insets: ReefInsets): ReefStageLayout {
  const arenaW = W - insets.left - insets.right, T = insets.top + CONTROLS_BAR_PT;
  const c = Math.max(1, Math.min((0.89 * arenaW) / 8, (H - insets.bottom - T - 96) / 9.9));
  const half = (TRAY_SLOT_SPACES / 2) * c;
  const tc = Math.min(H - insets.bottom - half - 8, Math.max(0.825 * H, T + BAND_MIN_PT + 8 * c + TRAY_GAP_PT + half));
  const I = clamp(tc - half - TRAY_GAP_PT - T - 8 * c, 0, BAND_MAX_PT);
  const band = rect(insets.left, T, arenaW, I);
  const board = rect(insets.left + (arenaW - 8 * c) / 2, T + I, 8 * c, 8 * c);
  const tray = rect(insets.left, tc - half, arenaW, 2 * half);
  return { width: W, height: H, insets, orientation: 'upright', cell: c, board, band, tray, ...bandSpots(band) };
}

function sideways(W: number, H: number, insets: ReefInsets): ReefStageLayout | null {
  const arenaW = W - insets.left - insets.right, T = insets.top + CONTROLS_BAR_PT, L = liftOf(H);
  const cHeight = (H - insets.bottom - 12 - L - (T + 12)) / 8;
  const c = Math.min(cHeight, (arenaW - 56 - 320) / 8, (arenaW - 56) / 14);
  if (!(c > 0)) return null;
  const board = rect(insets.left + 16, T + 12, 8 * c, 8 * c);
  const colX = board.x + board.width + 24, colW = insets.left + arenaW - 16 - colX;
  if (colW < 320) return null;
  const top = T + 12, bottom = H - insets.bottom - 12;
  const wide = reefWideColumn(colW, bottom - top, c);
  const band = rect(colX, top, colW, wide?.bandHeight ?? BAND_MAX_PT);
  const slotH = wide?.slotHeight ?? reef3DSidewaysSlotHeight(H, c, TRAY_SLOT_SPACES * c, bottom - top - BAND_MAX_PT - 12);
  const tray = rect(colX, wide ? top + wide.trayOffset : bottom - slotH, colW, wide?.trayHeight ?? slotH);
  const trayScale = wide?.scale ?? reef3DSidewaysTrayScale(H, c, colW / 3, slotH, TRAY_SCALE);
  const traySlots = wide ? [
    rect(colX, tray.y, wide.slotWidth, slotH),
    rect(colX + wide.slotWidth, tray.y, wide.slotWidth, slotH),
    rect(colX + wide.slotWidth / 2, tray.y + slotH + wide.rowGap, wide.slotWidth, slotH),
  ] : undefined;
  return { width: W, height: H, insets, orientation: 'sideways', cell: c, board, band, tray, traySlots, trayScale, ...bandSpots(band) };
}

/**
 * The stage's framing for a screen and its safe insets: both candidates, the larger space wins, upright on a tie
 * (spec, "Choosing the layout").
 */
export function reefStageLayout(width: number, height: number, insets: ReefInsets = NO_INSETS): ReefStageLayout {
  const W = Math.max(1, width), H = Math.max(1, height);
  const safe: ReefInsets = { top: Math.max(0, insets.top), bottom: Math.max(0, insets.bottom), left: Math.max(0, insets.left), right: Math.max(0, insets.right) };
  const up = upright(W, H, safe), side = sideways(W, H, safe);
  return side && side.cell > up.cell ? side : up;
}

// ---------------------------------------------------------------------------------------------
// Grid, world and screen.
// ---------------------------------------------------------------------------------------------

/** Row and column of a space index (`space = 8 · row + col`). */
export const spaceRow = (space: number) => Math.floor(space / REEF_COLS);
export const spaceCol = (space: number) => space % REEF_COLS;

/**
 * World point at depth z that the camera draws on the centre of reef space (row, col). At z = 0 it is
 * the sand face's centre; nearer or farther, y moves by z · tan(10°) so the point still lands on the space.
 */
export function cellToWorld(row: number, col: number, z = 0): [number, number, number] {
  return [col - (REEF_COLS - 1) / 2, ((REEF_ROWS - 1) / 2 - row) * ROW_STRETCH + (z * SIN_PITCH) / COS_PITCH, z];
}

function boardCentre(f: ReefStageLayout): [number, number] {
  return [f.board.x + f.board.width / 2, f.board.y + f.board.height / 2];
}

/** Where a world point is drawn on screen (pt), by the fixed camera's own geometry. */
export function worldToScreen(f: ReefStageLayout, x: number, y: number, z: number): { x: number; y: number } {
  const [bx, by] = boardCentre(f);
  return { x: bx + x * f.cell, y: by - (y * COS_PITCH - z * SIN_PITCH) * f.cell };
}

/** The world point at depth z drawn at screen point (sx, sy). */
export function screenToWorld(f: ReefStageLayout, sx: number, sy: number, z: number): [number, number, number] {
  const [bx, by] = boardCentre(f);
  const up = (by - sy) / f.cell;
  return [(sx - bx) / f.cell, (up + z * SIN_PITCH) / COS_PITCH, z];
}

/** Depth of the lagoon's surface (world y = `waterY`) where the camera sees it at screen y (pt). */
export function waterDepthAt(f: ReefStageLayout, sy: number, waterY: number): number {
  const [, by] = boardCentre(f);
  return (waterY * COS_PITCH - (by - sy) / f.cell) / SIN_PITCH;
}

/** Grid coordinates (row, col of a space centre) for a screen point (pt). */
export function screenToGrid(f: ReefStageLayout, sx: number, sy: number): { row: number; col: number } {
  return { row: (sy - f.board.y) / f.cell - 0.5, col: (sx - f.board.x) / f.cell - 0.5 };
}

export type ReefCameraPose = {
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly near: number;
  readonly far: number;
};

/**
 * The fixed camera for a framing: aimed at the reef's centre from 10° above, 0° yaw. The frustum is
 * offset (the camera is not moved) so the reef lands on its framed square, one space per `cell` pt.
 */
export function reefCameraPose(f: ReefStageLayout): ReefCameraPose {
  const [bx, by] = boardCentre(f), s = f.cell;
  return {
    position: [0, CAMERA_DISTANCE * SIN_PITCH, CAMERA_DISTANCE * COS_PITCH],
    target: [0, 0, 0],
    left: -bx / s, right: (f.width - bx) / s, top: by / s, bottom: -(f.height - by) / s,
    near: CAMERA_NEAR, far: CAMERA_FAR,
  };
}

export function applyReefCamera(camera: OrthographicCamera, f: ReefStageLayout): void {
  const p = reefCameraPose(f);
  camera.up.set(0, 1, 0);
  camera.position.set(p.position[0], p.position[1], p.position[2]);
  camera.lookAt(p.target[0], p.target[1], p.target[2]);
  camera.left = p.left; camera.right = p.right; camera.top = p.top; camera.bottom = p.bottom;
  camera.near = p.near; camera.far = p.far;
  camera.zoom = 1;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}
