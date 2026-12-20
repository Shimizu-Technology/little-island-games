import type { OrthographicCamera } from 'three';

/**
 * Canoe Cargo's fixed harbor camera and screen framing (spec-canoe-cargo.md, "View, camera and
 * screen-space layout"). Pure: no three objects are made here, so every number is testable without
 * a screen.
 *
 * World units: one hold cell is 1 unit wide. Column c (0..8) has its centre at x = c - 4. Row r
 * (0 at the top, 13 at the bottom; -3..-1 is the ceiling buffer above the rim) has its centre at
 * y = (6.5 - r) / cos(8°), and the hold's cells lie in the plane z = 0, with +z toward the camera.
 *
 * Camera: orthographic, 0° yaw, looking 8° down. A vertical distance d in the hold plane projects
 * to d · cos(8°) on screen, so the rows are spaced 1 / cos(8°) apart and every projected cell is an
 * exact 1:1 square. The pose depends only on the framing: no pan, no zoom, no shake.
 *
 * Screen sizes, insets and the header (`overlayTop`) are logical points (pt), the unit of React
 * Native layout and `useSafeAreaInsets`, never device pixels.
 */

export const HOLD_COLS = 9;
export const HOLD_ROWS = 14;
/** Rows above the rim a bundle may use while turning (the engine's ceiling buffer). */
export const CEILING_ROWS = 3;

export const CAMERA_PITCH_DEG = 8;
export const CAMERA_YAW_DEG = 0;
const PITCH = (CAMERA_PITCH_DEG * Math.PI) / 180;
export const SIN_PITCH = Math.sin(PITCH);
export const COS_PITCH = Math.cos(PITCH);
/** World spacing between row centres: the 1 / cos(8°) pitch compensation. */
export const ROW_STRETCH = 1 / COS_PITCH;
/** Camera distance from the hold centre along its view line (orthographic: only clipping depends on it). */
export const CAMERA_DISTANCE = 400;
export const CAMERA_NEAR = 1;
export const CAMERA_FAR = 1400;

// ---------------------------------------------------------------------------------------------
// Framing rules. Each constant is the spec framing table's own margin for a size class; the
// table rows are reproduced by `tests/cargo-harbor-view.test.ts`, not stored here.
// ---------------------------------------------------------------------------------------------

/** Screens whose shorter side is at least this are tablets (iPad mini 6 is 744 pt). */
export const TABLET_MIN_SIDE = 600;
/**
 * Gap under the header before the hold (landscape) or the dock band (tablet portrait). A phone in
 * portrait starts its dock band flush under the header.
 */
export const HEADER_GAP_PT = 2;
/** Portrait dock band height (Deck, Islander and Poko, Next) by phone width; tablets use the most. */
export const DOCK_BAND_PT = { narrowPhone: 84, phone: 92, widePhone: 96, tablet: 110 } as const;
export const DOCK_BAND_MIN_PT = 84;
export const DOCK_BAND_MAX_PT = 110;
/** Phones at least this wide get the `phone` band, and at least `WIDE_PHONE_MIN_W` the `widePhone` band. */
export const PHONE_MIN_W = 390;
export const WIDE_PHONE_MIN_W = 430;
/** Smallest clear thumb zone under the portrait hold, as a share of the screen height. */
export const THUMB_MIN_SHARE = { phone: 0.115, tablet: 0.137 } as const;
/** The portrait thumb zone the spec allows (share of the height, buttons off). */
export const THUMB_RANGE = [0.11, 0.17] as const;
/**
 * In portrait, the hold plus its side margins spans at least this many cells across the width:
 * 10.75 keeps a 9-cell hold at 83.7% of the width; with the button bar on, 11.36 (79.2%).
 */
export const PORTRAIT_SPAN_CELLS = { off: 10.75, on: 11.36 } as const;
/** Optional portrait button bar and the clear room it keeps under itself on a phone with no home indicator. */
export const BUTTON_BAR_PT = 56;
export const BUTTON_THUMB_PT = 63;
/** Number Voyage's fixed portrait live row-sum band, taken out of the hold (never out of the thumb zone). */
export const SUM_BAND_PT = 44;
/** Landscape: the smallest margin under a phone's hold (share of height), and a tablet hold's tallest share. */
export const LANDSCAPE_BOTTOM_SHARE = { phone: 0.0455, tablet: 0 } as const;
export const LANDSCAPE_MAX_HOLD_SHARE = { phone: 1, tablet: 0.839 } as const;
/** Padding inside each dock and between dock items. */
export const DOCK_PAD_PT = 8;
export const DOCK_GAP_PT = 8;
/** The carved walls and bamboo gunwales stand this many cells outside the hold's cells on each side. */
export const FRAME_CELLS = 0.62;
/** In portrait the dock deck shows above the gunwale rim: feet stand this many cells above the hold's top edge. */
export const RIM_CELLS = 0.62;

/** Right-dock and portrait-card sizes (pt). */
export const DOCK_SIZES = {
  targetPill: 34,
  stats: 44,
  finish: 44,
  /** 2 rows of buttons (44 pt) with a 6 pt gap and 4 pt padding top and bottom. */
  buttons: 102,
  /** Number Voyage card: up to 4 completed rows of 20 pt, 4 pt apart, 4 pt padding. */
  sumRow: 20,
  sumRowGap: 4,
  sumPad: 4,
  /** `portraitNext` is the compact Next card in the portrait dock band; `next` is the landscape right-dock card. */
  minWidth: { target: 96, next: 128, portraitNext: 96, deck: 96, sums: 140, stats: 120, finish: 120, buttons: 148, pier: 96 },
} as const;

export type HarborMode = 'normal' | 'endless' | 'number-voyage';
export type HarborInsets = { readonly top: number; readonly bottom: number; readonly left: number; readonly right: number };
export type Rect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
/**
 * Something the board draws over the harbor: a card, a button, the hint, the sums, Finish or the slim bar
 * (play/covers.ts). The rectangle is the room its text may grow into. `brief`, for the hint and the slim bar, is what
 * it takes at the usual text size. Of those two only the hint is under the hold, and it goes once the first bundle lands.
 */
export type HarborCover = Rect & { readonly brief?: Rect };
export type DockItemId = 'deck' | 'next' | 'target' | 'sums' | 'stats' | 'finish' | 'buttons' | 'pier';
export type DockItem = { readonly id: DockItemId; readonly rect: Rect; readonly minWidth: number };
/** A screen spot for a character: feet at (x, footY), and the tallest it may stand (pt). */
export type StandSpot = { readonly x: number; readonly footY: number; readonly height: number };

export type HarborFraming = {
  readonly width: number;
  readonly height: number;
  readonly insets: HarborInsets;
  readonly overlayTop: number;
  readonly showButtons: boolean;
  readonly mode: HarborMode;
  readonly orientation: 'portrait' | 'landscape';
  readonly sizeClass: 'phone' | 'tablet';
  /** Bottom of the header plus its gap: where the dock band (portrait) or hold (landscape) starts. */
  readonly top: number;
  /** Portrait dock band height (0 in landscape). */
  readonly dockBand: number;
  /** Cell size on screen (pt). Cells are exactly square. */
  readonly cell: number;
  /** The 9 x 14 hold cells on screen. */
  readonly hold: Rect;
  /** Clear room under everything the board draws, to the screen's bottom edge (pt). */
  readonly bottom: number;
  /** Portrait Number Voyage live row-sum band, immediately under the hold. */
  readonly sumBand: Rect | null;
  /** Portrait optional button bar. */
  readonly buttonBar: Rect | null;
  readonly coverageW: number;
  readonly coverageH: number;
  /** Space beside the hold on each side (pt): landscape flanks, portrait side margins. */
  readonly flank: number;
  /** Where each dock's items may go (the flank inside its safe inset and padding). */
  readonly leftDock: Rect;
  readonly rightDock: Rect;
  readonly items: readonly DockItem[];
  /** The timber pier the Islander and Poko stand on. */
  readonly pier: Rect;
  readonly islander: StandSpot;
  readonly poko: StandSpot;
};

const NO_INSETS: HarborInsets = { top: 0, bottom: 0, left: 0, right: 0 };
const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Next card height for a cell size: two (or three compact) bundles in preview. */
export function nextCardHeight(cell: number): number {
  return clamp(Math.round(cell * 3.1), 52, 96);
}

/** Number Voyage sum card height: four rows (buttons off) or a 2 x 2 grid (buttons on). */
export function sumCardHeight(grid: boolean): number {
  const rows = grid ? 2 : 4;
  return rows * DOCK_SIZES.sumRow + (rows - 1) * DOCK_SIZES.sumRowGap + 2 * DOCK_SIZES.sumPad;
}

function portraitBand(width: number, tablet: boolean): number {
  if (tablet) return DOCK_BAND_PT.tablet;
  return width < PHONE_MIN_W ? DOCK_BAND_PT.narrowPhone : width < WIDE_PHONE_MIN_W ? DOCK_BAND_PT.phone : DOCK_BAND_PT.widePhone;
}

/** Stack dock items down a column from `y`, `DOCK_GAP_PT` apart, each as wide as the column allows (capped). */
function stack(column: Rect, ids: readonly { id: DockItemId; height: number }[], cap = 240): DockItem[] {
  const w = Math.min(column.width, cap), x = column.x + (column.width - w) / 2;
  let y = column.y;
  return ids.map(({ id, height }) => {
    const item: DockItem = { id, rect: rect(x, y, w, height), minWidth: DOCK_SIZES.minWidth[id] };
    y += height + DOCK_GAP_PT;
    return item;
  });
}

/**
 * Pure framing from the screen, its safe insets, the measured header height (`overlayTop`, 62 pt on
 * phones), the optional button setting and the mode. All in logical points.
 *
 * Portrait: header, dock band, hold, (Number Voyage sum band), thumb zone. The hold is as large as
 * the thumb zone and side margins allow; the sum band and button bar take their room out of the
 * hold, never out of the thumb zone. Landscape: the hold is centred between two timber docks and
 * fills the height under the header; the Number Voyage sum card and the buttons sit in the right
 * dock, so they take nothing from the hold.
 */
export function harborFraming(
  width: number,
  height: number,
  safeAreaInsets: HarborInsets = NO_INSETS,
  overlayTop = 62,
  showButtons = false,
  mode: HarborMode = 'normal',
): HarborFraming {
  const W = Math.max(1, width), H = Math.max(1, height);
  const insets: HarborInsets = {
    top: Math.max(0, safeAreaInsets.top), bottom: Math.max(0, safeAreaInsets.bottom),
    left: Math.max(0, safeAreaInsets.left), right: Math.max(0, safeAreaInsets.right),
  };
  const header = Math.max(0, overlayTop);
  const tablet = Math.min(W, H) >= TABLET_MIN_SIDE;
  const sizeClass = tablet ? 'tablet' : 'phone';
  const landscape = W > H;
  const voyage = mode === 'number-voyage';
  const base = { width: W, height: H, insets, overlayTop: header, showButtons, mode, sizeClass } as const;

  if (!landscape) {
    const top = insets.top + header + (tablet ? HEADER_GAP_PT : 0);
    const dockBand = portraitBand(W, tablet);
    const holdTop = top + dockBand;
    const thumbOff = Math.max(insets.bottom, THUMB_MIN_SHARE[sizeClass] * H);
    const thumbMin = showButtons ? Math.max(thumbOff, insets.bottom + BUTTON_BAR_PT + BUTTON_THUMB_PT) : thumbOff;
    const span = showButtons ? PORTRAIT_SPAN_CELLS.on : PORTRAIT_SPAN_CELLS.off;
    // The Normal hold for this button setting fixes the thumb zone...
    const normalCell = Math.max(1, Math.min(W / span, (H - holdTop - thumbMin) / HOLD_ROWS));
    const normalHoldH = normalCell * HOLD_ROWS;
    const bottom = H - holdTop - normalHoldH;
    // ...and Number Voyage's fixed sum band comes out of the hold.
    const holdH = voyage ? Math.max(HOLD_ROWS, normalHoldH - SUM_BAND_PT) : normalHoldH;
    const cell = holdH / HOLD_ROWS, holdW = cell * HOLD_COLS;
    const hold = rect((W - holdW) / 2, holdTop, holdW, holdH);
    const sumBand = voyage ? rect(insets.left + DOCK_PAD_PT, holdTop + holdH, W - insets.left - insets.right - 2 * DOCK_PAD_PT, SUM_BAND_PT) : null;
    const underHold = holdTop + holdH + (sumBand ? SUM_BAND_PT : 0);
    const buttonBar = showButtons ? rect(insets.left + DOCK_PAD_PT, underHold + DOCK_GAP_PT, W - insets.left - insets.right - 2 * DOCK_PAD_PT, BUTTON_BAR_PT) : null;
    // Dock band: Deck (Hold) on the left, the pier with the Islander and Poko in the middle, Next on the right.
    const band = rect(insets.left + DOCK_PAD_PT, top + DOCK_PAD_PT / 2, W - insets.left - insets.right - 2 * DOCK_PAD_PT, dockBand - DOCK_PAD_PT);
    const card = clamp(Math.round(band.width * 0.26), 96, 150);
    const deck = rect(band.x, band.y, card, band.height);
    const next = rect(band.x + band.width - card, band.y, card, band.height);
    const pier = rect(deck.x + card + DOCK_GAP_PT, top, next.x - DOCK_GAP_PT - (deck.x + card + DOCK_GAP_PT), dockBand);
    const items: DockItem[] = [
      { id: 'deck', rect: deck, minWidth: DOCK_SIZES.minWidth.deck },
      { id: 'pier', rect: pier, minWidth: DOCK_SIZES.minWidth.pier },
      { id: 'next', rect: next, minWidth: DOCK_SIZES.minWidth.portraitNext },
    ];
    const footY = holdTop - RIM_CELLS * cell;
    const standH = (footY - top) * 0.92;
    return {
      ...base, orientation: 'portrait', top, dockBand, cell, hold, bottom, sumBand, buttonBar,
      coverageW: holdW / W, coverageH: holdH / H, flank: hold.x,
      leftDock: band, rightDock: band, items, pier,
      // Top-centre pier: the Islander just left of centre, feet on the deck at the hold's rim;
      // Poko perches on a piling to their right, a little higher and smaller.
      islander: { x: pier.x + pier.width * 0.4, footY, height: standH },
      poko: { x: pier.x + pier.width * 0.8, footY: footY - standH * 0.2, height: standH * 0.58 },
    };
  }

  // Landscape: side docks.
  const top = insets.top + header + HEADER_GAP_PT;
  // A tablet never lets a taller header (Dynamic Type) push the hold into the home indicator.
  const bottomMin = Math.max(LANDSCAPE_BOTTOM_SHARE[sizeClass] * H, sizeClass === 'tablet' ? insets.bottom : 0);
  const holdH = Math.max(HOLD_ROWS, Math.min(H - top - bottomMin, LANDSCAPE_MAX_HOLD_SHARE[sizeClass] * H));
  const cell = holdH / HOLD_ROWS, holdW = cell * HOLD_COLS;
  const hold = rect((W - holdW) / 2, top, holdW, holdH);
  const flank = hold.x;
  const frame = FRAME_CELLS * cell;
  const leftDock = rect(insets.left + DOCK_PAD_PT, top, flank - insets.left - 2 * DOCK_PAD_PT - frame, holdH);
  const rightDock = rect(hold.x + holdW + frame + DOCK_PAD_PT, top, flank - insets.right - 2 * DOCK_PAD_PT - frame, holdH);
  const next = nextCardHeight(cell);
  const right: { id: DockItemId; height: number }[] = [];
  if (voyage) right.push({ id: 'target', height: DOCK_SIZES.targetPill });
  right.push({ id: 'next', height: next });
  if (voyage) right.push({ id: 'sums', height: sumCardHeight(showButtons) });
  else right.push({ id: 'stats', height: DOCK_SIZES.stats });
  if (mode === 'endless') right.push({ id: 'finish', height: DOCK_SIZES.finish });
  if (showButtons) right.push({ id: 'buttons', height: DOCK_SIZES.buttons });
  const deckItem = stack(leftDock, [{ id: 'deck', height: next }])[0];
  const pierTop = deckItem.rect.y + deckItem.rect.height + DOCK_GAP_PT;
  const pier = rect(leftDock.x, pierTop, leftDock.width, top + holdH - pierTop);
  const items = [deckItem, { id: 'pier' as const, rect: pier, minWidth: DOCK_SIZES.minWidth.pier }, ...stack(rightDock, right)];
  // Left timber pier: the Islander stands on its deck; Poko perches on a piling at the hold's side.
  const deckY = top + holdH * 0.9;
  const standH = Math.min(pier.height * 0.78, deckY - pierTop, 4.5 * cell);
  return {
    ...base, orientation: 'landscape', top, dockBand: 0, cell, hold, bottom: H - top - holdH, sumBand: null, buttonBar: null,
    coverageW: holdW / W, coverageH: holdH / H, flank, leftDock, rightDock, items, pier,
    islander: { x: pier.x + pier.width * 0.45, footY: deckY, height: standH },
    poko: { x: pier.x + pier.width * 0.82, footY: deckY - standH * 0.18, height: standH * 0.5 },
  };
}

// ---------------------------------------------------------------------------------------------
// Grid, world and screen.
// ---------------------------------------------------------------------------------------------

/**
 * World point at depth z that the camera draws on the centre of hold cell (row, col). At z = 0 it is
 * the cell centre itself; nearer or farther, y moves by z · tan(8°) so the point still lands on the
 * cell. Rows may be fractional or in the ceiling buffer.
 */
export function cellToWorld(row: number, col: number, z = 0, out?: [number, number, number]): [number, number, number] {
  const x = col - (HOLD_COLS - 1) / 2, y = ((HOLD_ROWS - 1) / 2 - row) * ROW_STRETCH + (z * SIN_PITCH) / COS_PITCH;
  if (out) { out[0] = x; out[1] = y; out[2] = z; return out; }
  return [x, y, z];
}

/** Hold-centre screen point (pt). */
function holdCentre(f: HarborFraming): [number, number] {
  return [f.hold.x + f.hold.width / 2, f.hold.y + f.hold.height / 2];
}

/** Where a world point is drawn on screen (pt), by the fixed camera's own geometry. */
export function worldToScreen(f: HarborFraming, x: number, y: number, z: number): { x: number; y: number } {
  const [hx, hy] = holdCentre(f);
  const up = y * COS_PITCH - z * SIN_PITCH;
  return { x: hx + x * f.cell, y: hy - up * f.cell };
}

/** The world point at depth z drawn at screen point (sx, sy). */
export function screenToWorld(f: HarborFraming, sx: number, sy: number, z: number): [number, number, number] {
  const [hx, hy] = holdCentre(f);
  const up = (hy - sy) / f.cell;
  return [(sx - hx) / f.cell, (up + z * SIN_PITCH) / COS_PITCH, z];
}

/** Grid coordinates (row, col of a cell centre) for a screen point (pt). */
export function screenToGrid(f: HarborFraming, sx: number, sy: number): { row: number; col: number } {
  return { row: (sy - f.hold.y) / f.cell - 0.5, col: (sx - f.hold.x) / f.cell - 0.5 };
}

export type HarborCameraPose = {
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
 * The fixed camera for a framing: aimed at the hold's centre from 8° above, 0° yaw. The frustum is
 * offset (not the camera moved) so the hold lands on its framed rectangle, one cell per `cell` pt.
 */
export function harborCameraPose(f: HarborFraming): HarborCameraPose {
  const [hx, hy] = holdCentre(f), s = f.cell;
  return {
    position: [0, CAMERA_DISTANCE * SIN_PITCH, CAMERA_DISTANCE * COS_PITCH],
    target: [0, 0, 0],
    left: -hx / s, right: (f.width - hx) / s, top: hy / s, bottom: -(f.height - hy) / s,
    near: CAMERA_NEAR, far: CAMERA_FAR,
  };
}

export function applyHarborCamera(camera: OrthographicCamera, f: HarborFraming): void {
  const p = harborCameraPose(f);
  camera.up.set(0, 1, 0);
  camera.position.set(p.position[0], p.position[1], p.position[2]);
  camera.lookAt(p.target[0], p.target[1], p.target[2]);
  camera.left = p.left; camera.right = p.right; camera.top = p.top; camera.bottom = p.bottom;
  camera.near = p.near; camera.far = p.far;
  camera.zoom = 1;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}
