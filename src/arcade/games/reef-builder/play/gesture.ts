/**
 * Reef Builder 3D pure drag-and-tap gesture maths (RB1.07, issue #581; spec: "Drag, landing
 * light and drop", "Picking up clear of the board", "Helper").
 *
 * Pure functions from touch points, layout and engine state to lift, drawn coral position,
 * landing light, two-tap selection/placement, and engine inputs. Never reads a clock or
 * unseeded randomness, imports zero screen/store/renderer/2D modules, and delegates all landing
 * and forgiving-drop resolution to RB1.05's `resolveDropSpot` (never copied).
 */
import { BOARD_SIZE, CORALS, type CoralShape } from "./corals";
import { makeTenPastTenAt, resolveDropSpot, type Reef3DRuntimeInput } from "./engine3d";
import type { Reef3DLayout, Reef3DRect } from "./layout";
import type { Reef3DState } from "./state";

/** Strict movement threshold in points separating a tap (< 8 pt) from a drag (>= 8 pt). */
export const REEF3D_DRAG_THRESHOLD_PT = 8;
/** Picked-up coral scale relative to a board space (1.00×, lifted immediately from the layout's tray scale). */
export const REEF3D_PICKUP_SCALE = 1;

export type Reef3DGestureBoardState = Pick<
  Reef3DState,
  "board" | "pieces" | "rules" | "helper" | "status"
>;

export type Reef3DGridCell = {
  readonly row: number;
  readonly col: number;
};

export type Reef3DLandingLight = {
  /** Resolved legal integer top-left row on the 8×8 board (0..7). */
  readonly row: number;
  /** Resolved legal integer top-left column on the 8×8 board (0..7). */
  readonly col: number;
  /** True when Helper's forgiving drop redirected from a blocked rounded spot. */
  readonly forgiven: boolean;
  /** Exact board cells illuminated by the landing light. */
  readonly cells: readonly Reef3DGridCell[];
};

export type Reef3DLiftedPose = {
  /** Drawn scale relative to a board space (`1.00`). */
  readonly scale: typeof REEF3D_PICKUP_SCALE;
  /** Bounding box of the lifted coral in screen points. */
  readonly rect: Reef3DRect;
  /** Coral's bottom edge (`fingerY - layout.lift`). */
  readonly bottomY: number;
  /** Fractional top-left row in board-space units. */
  readonly fractionalRow: number;
  /** Fractional top-left column in board-space units. */
  readonly fractionalCol: number;
};

export type Reef3DActiveDrag = {
  readonly fingerId: number;
  readonly slot: number;
  /** Helper flag captured when the drag started (Helper toggles apply on the next drag). */
  readonly helper: boolean;
  readonly startX: number;
  readonly startY: number;
  readonly fingerX: number;
  readonly fingerY: number;
  /** Horizontal offset from the lifted coral's left edge to the fingertip, kept constant 1:1. */
  readonly grabOffsetX: number;
  /** True once Euclidean distance from touch-down reaches >= 8 pt (no time limit). */
  readonly dragActivated: boolean;
  /** Current lifted pose at 1.00× scale, exact 1:1 follow with zero smoothing. */
  readonly pose: Reef3DLiftedPose;
  /** Landing light: strictly null until `dragActivated` is true, then from `resolveDropSpot`. */
  readonly landing: Reef3DLandingLight | null;
};

export type Reef3DBoardTapTouch = {
  readonly fingerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly row: number;
  readonly col: number;
  readonly movedTooFar: boolean;
};

export type Reef3DTapTarget = Reef3DLandingLight & {
  /** Tray slot selected for two-tap placement. */
  readonly slot: number;
  /** Board space the child first tapped to preview this glow. */
  readonly anchorRow: number;
  readonly anchorCol: number;
};

export type Reef3DGestureState = {
  /** Single owning finger id, or null when idle. A second finger is always ignored. */
  readonly activeFinger: number | null;
  readonly drag: Reef3DActiveDrag | null;
  readonly boardTap: Reef3DBoardTapTouch | null;
  /** Selected tray slot for two-tap placement (set on a < 8 pt tray tap). */
  readonly selectedSlot: number | null;
  /** Showing two-tap landing light awaiting a second tap on the same space or glow. */
  readonly tapTarget: Reef3DTapTarget | null;
};

export type Reef3DCancelReason = "pause" | "background" | "turn" | "sheet" | "tide";

export type Reef3DTouchEvent =
  | {
      readonly kind: "down";
      readonly fingerId: number;
      readonly x: number;
      readonly y: number;
      readonly timeMs?: number;
    }
  | {
      readonly kind: "move";
      readonly fingerId: number;
      readonly x: number;
      readonly y: number;
      readonly timeMs?: number;
    }
  | {
      readonly kind: "up";
      readonly fingerId: number;
      readonly x: number;
      readonly y: number;
      readonly timeMs?: number;
    }
  | {
      readonly kind: "cancel";
      readonly fingerId?: number;
      readonly timeMs?: number;
    }
  | {
      readonly kind: "external-cancel";
      readonly reason: Reef3DCancelReason;
      readonly timeMs?: number;
    };

export type Reef3DGestureEngineInput = Extract<
  Reef3DRuntimeInput,
  { readonly type: "pick" | "place" | "cancel-drag" }
>;

export type Reef3DGestureOutcome =
  | "ignored"
  | "picked"
  | "dragging"
  | "selected"
  | "tap-preview"
  | "placed"
  | "float-home"
  | "cancelled";

export type Reef3DGestureStep = {
  readonly state: Reef3DGestureState;
  /** Exact input for RB1.05's runtime engine, or null when the engine needs nothing. */
  readonly engineInput: Reef3DGestureEngineInput | null;
  readonly outcome: Reef3DGestureOutcome;
};

export const REEF3D_IDLE_GESTURE: Reef3DGestureState = {
  activeFinger: null,
  drag: null,
  boardTap: null,
  selectedSlot: null,
  tapTarget: null,
};

export function createReef3DGestureState(): Reef3DGestureState {
  return REEF3D_IDLE_GESTURE;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/**
 * Returns the tray slot index (`0 | 1 | 2`) containing `(x, y)`, or `null` outside the tray.
 * Vertically inclusive on top and bottom edges so touches at slot top, centre and bottom all hit;
 * horizontally half-open on shared boundaries between slots so no point hits two slots.
 */
export function reef3DSlotAt(layout: Reef3DLayout, x: number, y: number): number | null {
  const slots = layout.tray.slots;
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    const inY = y >= s.y && y <= s.y + s.height;
    const inX = i === slots.length - 1 ? x >= s.x && x <= s.x + s.width : x >= s.x && x < s.x + s.width;
    if (inX && inY) return i;
  }
  return null;
}

/**
 * Returns the board space `{ row, col }` (`0..7`) containing `(x, y)`, or `null` outside the board.
 */
export function reef3DBoardSpaceAt(
  layout: Reef3DLayout,
  x: number,
  y: number,
): Reef3DGridCell | null {
  const b = layout.board;
  if (x < b.x || x >= b.x + b.width || y < b.y || y >= b.y + b.height) return null;
  const col = clamp(Math.floor((x - b.x) / layout.space), 0, BOARD_SIZE - 1);
  const row = clamp(Math.floor((y - b.y) / layout.space), 0, BOARD_SIZE - 1);
  return { row, col };
}

/**
 * Pick-up clearance metric `d = (fingerY - L - boardBottom) / c` (spec: "Picking up clear of the
 * board"). A coral is clear of snapping vertically when `d > 0.5`; `d <= 0.5` means its bottom
 * edge starts within snapping distance of the board at pick-up.
 */
export function reef3DPickupClearanceD(layout: Reef3DLayout, fingerY: number): number {
  const boardBottom = layout.board.y + layout.board.height;
  return (fingerY - layout.lift - boardBottom) / layout.space;
}

/** Bounding rectangle of `coral` at rest in tray `slot` (at `layout.tray.scale`, centred). */
export function reef3DTrayCoralRect(
  layout: Reef3DLayout,
  slot: number,
  coral: Pick<CoralShape, "rows" | "cols">,
): Reef3DRect {
  const slotRect = layout.tray.slots[slot];
  const cell = layout.space * layout.tray.scale;
  const width = coral.cols * cell;
  const height = coral.rows * cell;
  return {
    x: slotRect.x + (slotRect.width - width) / 2,
    y: slotRect.y + (slotRect.height - height) / 2,
    width,
    height,
  };
}

/**
 * Sideways grab offset kept from touch-down: maps where the fingertip touched horizontally on the
 * tray coral (clamped to `[0, 1]`) onto the lifted `1.00×` coral width so the touched column stays
 * directly over the finger throughout the drag.
 */
export function reef3DGrabOffsetX(
  layout: Reef3DLayout,
  slot: number,
  coral: Pick<CoralShape, "rows" | "cols">,
  fingerX: number,
): number {
  const rest = reef3DTrayCoralRect(layout, slot, coral);
  const fraction = rest.width > 0 ? clamp((fingerX - rest.x) / rest.width, 0, 1) : 0.5;
  return fraction * coral.cols * layout.space;
}

/**
 * Computes the lifted `1.00×` coral pose for fingertip `(fingerX, fingerY)` and `grabOffsetX`.
 * - Bottom edge is strictly `fingerY - layout.lift` (never below the fingertip).
 * - Horizontal position is strictly `fingerX - grabOffsetX` (1:1 follow, zero smoothing).
 */
export function reef3DLiftedPose(
  layout: Reef3DLayout,
  coral: Pick<CoralShape, "rows" | "cols">,
  fingerX: number,
  fingerY: number,
  grabOffsetX: number,
): Reef3DLiftedPose {
  const width = coral.cols * layout.space;
  const height = coral.rows * layout.space;
  const bottomY = fingerY - layout.lift;
  const x = fingerX - grabOffsetX;
  const y = bottomY - height;
  return {
    scale: REEF3D_PICKUP_SCALE,
    rect: { x, y, width, height },
    bottomY,
    fractionalRow: (y - layout.board.y) / layout.space,
    fractionalCol: (x - layout.board.x) / layout.space,
  };
}

/**
 * Resolves the landing light for `piece` at fractional board top-left `(fractionalRow, fractionalCol)`
 * by calling RB1.05's `resolveDropSpot` directly (symmetric 0.5-space edge forgiveness and Helper's
 * 8-neighbour forgiving drop). Returns `null` where the coral cannot land.
 */
export function reef3DResolveLanding(
  state: Pick<Reef3DState, "board" | "rules" | "helper">,
  piece: { readonly shape: number; readonly value: number },
  fractionalRow: number,
  fractionalCol: number,
  helperOverride?: boolean,
): Reef3DLandingLight | null {
  const resolved = resolveDropSpot(state, piece, fractionalRow, fractionalCol, helperOverride);
  if (!resolved) return null;
  const coral = CORALS[piece.shape];
  if (!coral) return null;
  return {
    row: resolved.row,
    col: resolved.col,
    forgiven: resolved.forgiven,
    cells: coral.cells.map(([dr, dc]) => ({
      row: resolved.row + dr,
      col: resolved.col + dc,
    })),
  };
}

/**
 * Cancels any active drag silently (Pause, background, turning/resize, sheet opening, or tide).
 * Returns the coral home with nothing placed and clears finger ownership.
 */
export function cancelReef3DGesture(gesture: Reef3DGestureState): Reef3DGestureStep {
  if (gesture.drag !== null) {
    return {
      state: {
        activeFinger: null,
        drag: null,
        boardTap: null,
        selectedSlot: gesture.selectedSlot,
        tapTarget: null,
      },
      engineInput: { type: "cancel-drag" },
      outcome: "cancelled",
    };
  }
  if (gesture.activeFinger !== null || gesture.boardTap !== null) {
    return {
      state: {
        activeFinger: null,
        drag: null,
        boardTap: null,
        selectedSlot: gesture.selectedSlot,
        tapTarget: gesture.tapTarget,
      },
      engineInput: null,
      outcome: "cancelled",
    };
  }
  return { state: gesture, engineInput: null, outcome: "ignored" };
}

function isOnTapTarget(target: Reef3DTapTarget, cell: Reef3DGridCell): boolean {
  if (target.anchorRow === cell.row && target.anchorCol === cell.col) return true;
  return target.cells.some((c) => c.row === cell.row && c.col === cell.col);
}

/**
 * Pure reducer for Reef Builder 3D touch events.
 *
 * Rules enforced:
 * - Single-finger ownership: while one finger owns a gesture, all events from other fingers are ignored.
 * - Immediate pick-up: touch-down on a non-empty tray slot lifts at once to 1.00× at `layout.lift`
 *   above the finger, keeping the sideways grab offset and following 1:1 with zero smoothing.
 * - Strict 8 pt dead zone with no time limit: movement `< 8 pt` never shows a landing light and
 *   lifting `< 8 pt` floats the coral home and leaves it selected (counts as a tap).
 * - Drag drop (`>= 8 pt`): lifting with a landing light or over a past-ten space emits `{ type: "place", slot, row, col, mode: "drag" }`
 *   with fractional coordinates so RB1.05's `resolveDropSpot` settles the exact same spot (including
 *   forgiven drops); lifting with no landing light emits `{ type: "cancel-drag" }` (silent float home).
 * - Two-tap placement: tapping a tray coral selects it; first tap on a board space shows the landing
 *   light; second tap on the same space or glow places it; tap elsewhere moves the glow.
 * - Drag cancel (`cancel` or `external-cancel`): sends the coral home silently with nothing placed.
 */
export function reduceReef3DGesture(
  gesture: Reef3DGestureState,
  layout: Reef3DLayout,
  boardState: Reef3DGestureBoardState,
  event: Reef3DTouchEvent,
): Reef3DGestureStep {
  if (event.kind === "external-cancel") {
    return cancelReef3DGesture(gesture);
  }

  if (event.kind === "cancel") {
    if (event.fingerId !== undefined && gesture.activeFinger !== event.fingerId) {
      return { state: gesture, engineInput: null, outcome: "ignored" };
    }
    return cancelReef3DGesture(gesture);
  }

  // Non-playing rounds ignore new touches; active drags should be cancelled via external-cancel.
  if (boardState.status !== "playing") {
    return { state: gesture, engineInput: null, outcome: "ignored" };
  }

  if (event.kind === "down") {
    // One finger owns the gesture until it lifts.
    if (gesture.activeFinger !== null) {
      return { state: gesture, engineInput: null, outcome: "ignored" };
    }

    // 1. Touch-down on a non-empty tray slot -> lift immediately to 1.00×.
    const slot = reef3DSlotAt(layout, event.x, event.y);
    if (slot !== null) {
      const piece = boardState.pieces[slot];
      const coral = piece ? CORALS[piece.shape] : undefined;
      if (!piece || !coral) {
        return { state: gesture, engineInput: null, outcome: "ignored" };
      }
      const grabOffsetX = reef3DGrabOffsetX(layout, slot, coral, event.x);
      const pose = reef3DLiftedPose(layout, coral, event.x, event.y, grabOffsetX);
      return {
        state: {
          activeFinger: event.fingerId,
          drag: {
            fingerId: event.fingerId,
            slot,
            helper: boardState.helper,
            startX: event.x,
            startY: event.y,
            fingerX: event.x,
            fingerY: event.y,
            grabOffsetX,
            dragActivated: false,
            pose,
            landing: null,
          },
          boardTap: null,
          selectedSlot: gesture.selectedSlot,
          tapTarget: null,
        },
        engineInput: { type: "pick", slot },
        outcome: "picked",
      };
    }

    // 2. Touch-down on a board space while a tray coral is selected -> candidate board tap.
    if (gesture.selectedSlot !== null && boardState.pieces[gesture.selectedSlot]) {
      const space = reef3DBoardSpaceAt(layout, event.x, event.y);
      if (space !== null) {
        return {
          state: {
            ...gesture,
            activeFinger: event.fingerId,
            boardTap: {
              fingerId: event.fingerId,
              startX: event.x,
              startY: event.y,
              row: space.row,
              col: space.col,
              movedTooFar: false,
            },
          },
          engineInput: null,
          outcome: "ignored",
        };
      }
    }

    return { state: gesture, engineInput: null, outcome: "ignored" };
  }

  // Only the owning finger can drive `move` or `up`.
  if (gesture.activeFinger === null || gesture.activeFinger !== event.fingerId) {
    return { state: gesture, engineInput: null, outcome: "ignored" };
  }

  if (event.kind === "move") {
    if (gesture.drag !== null) {
      const d = gesture.drag;
      const piece = boardState.pieces[d.slot];
      const coral = piece ? CORALS[piece.shape] : undefined;
      if (!piece || !coral) {
        return cancelReef3DGesture(gesture);
      }

      const distance = Math.hypot(event.x - d.startX, event.y - d.startY);
      const dragActivated = d.dragActivated || distance >= REEF3D_DRAG_THRESHOLD_PT;
      const pose = reef3DLiftedPose(layout, coral, event.x, event.y, d.grabOffsetX);
      const landing = dragActivated
        ? reef3DResolveLanding(boardState, piece, pose.fractionalRow, pose.fractionalCol, d.helper)
        : null;

      return {
        state: {
          ...gesture,
          drag: {
            ...d,
            fingerX: event.x,
            fingerY: event.y,
            dragActivated,
            pose,
            landing,
          },
        },
        engineInput: null,
        outcome: "dragging",
      };
    }

    if (gesture.boardTap !== null) {
      const t = gesture.boardTap;
      const distance = Math.hypot(event.x - t.startX, event.y - t.startY);
      const movedTooFar = t.movedTooFar || distance >= REEF3D_DRAG_THRESHOLD_PT;
      if (movedTooFar === t.movedTooFar) {
        return { state: gesture, engineInput: null, outcome: "ignored" };
      }
      return {
        state: {
          ...gesture,
          boardTap: { ...t, movedTooFar },
        },
        engineInput: null,
        outcome: "ignored",
      };
    }

    return { state: gesture, engineInput: null, outcome: "ignored" };
  }

  // event.kind === "up"
  if (gesture.drag !== null) {
    const d = gesture.drag;
    const piece = boardState.pieces[d.slot];
    const coral = piece ? CORALS[piece.shape] : undefined;
    if (!piece || !coral) {
      return cancelReef3DGesture(gesture);
    }

    const distance = Math.hypot(event.x - d.startX, event.y - d.startY);
    const dragActivated = d.dragActivated || distance >= REEF3D_DRAG_THRESHOLD_PT;

    // Lift with strictly less than 8 pt of movement: counts as a tap -> float home and leave selected.
    if (!dragActivated) {
      return {
        state: {
          activeFinger: null,
          drag: null,
          boardTap: null,
          selectedSlot: d.slot,
          tapTarget: null,
        },
        engineInput: { type: "cancel-drag" },
        outcome: "selected",
      };
    }

    const pose = reef3DLiftedPose(layout, coral, event.x, event.y, d.grabOffsetX);
    const landing = reef3DResolveLanding(
      boardState,
      piece,
      pose.fractionalRow,
      pose.fractionalCol,
      d.helper,
    );

    const pastTen = !landing && makeTenPastTenAt(boardState, piece, pose.fractionalRow, pose.fractionalCol);
    if (landing || pastTen) {
      return {
        state: {
          activeFinger: null,
          drag: null,
          boardTap: null,
          selectedSlot: null,
          tapTarget: null,
        },
        engineInput: {
          type: "place",
          slot: d.slot,
          row: pose.fractionalRow,
          col: pose.fractionalCol,
          mode: "drag",
        },
        outcome: landing ? "placed" : "float-home",
      };
    }

    // Bad drop (no landing light showing): silent 90 ms float home, nothing placed.
    return {
      state: {
        activeFinger: null,
        drag: null,
        boardTap: null,
        selectedSlot: null,
        tapTarget: null,
      },
      engineInput: { type: "cancel-drag" },
      outcome: "float-home",
    };
  }

  if (gesture.boardTap !== null) {
    const t = gesture.boardTap;
    const distance = Math.hypot(event.x - t.startX, event.y - t.startY);
    const movedTooFar = t.movedTooFar || distance >= REEF3D_DRAG_THRESHOLD_PT;
    const slot = gesture.selectedSlot;
    const piece = slot !== null ? boardState.pieces[slot] : null;

    if (movedTooFar || slot === null || !piece) {
      return {
        state: {
          ...gesture,
          activeFinger: null,
          boardTap: null,
        },
        engineInput: null,
        outcome: "ignored",
      };
    }

    const tappedCell: Reef3DGridCell = { row: t.row, col: t.col };
    if (makeTenPastTenAt(boardState, piece, t.row, t.col)) {
      return {
        state: { ...gesture, activeFinger: null, boardTap: null, tapTarget: null },
        engineInput: { type: "place", slot, row: t.row, col: t.col, mode: "tap" },
        outcome: "tap-preview",
      };
    }

    // Second tap on the same space or on the showing glow -> place the selected coral!
    if (
      gesture.tapTarget !== null &&
      gesture.tapTarget.slot === slot &&
      isOnTapTarget(gesture.tapTarget, tappedCell)
    ) {
      const target = gesture.tapTarget;
      const stillValid = reef3DResolveLanding(boardState, piece, target.row, target.col);
      if (stillValid !== null) {
        return {
          state: {
            activeFinger: null,
            drag: null,
            boardTap: null,
            selectedSlot: null,
            tapTarget: null,
          },
          engineInput: {
            type: "place",
            slot,
            row: target.row,
            col: target.col,
            // Make Ten's confirm-twice on past-ten spaces applies to taps, not drags (R9).
            mode: "tap",
          },
          outcome: "placed",
        };
      }
    }

    // First tap on a space, or tap elsewhere -> show or move the landing light.
    const landing = reef3DResolveLanding(boardState, piece, t.row, t.col);
    return {
      state: {
        activeFinger: null,
        drag: null,
        boardTap: null,
        selectedSlot: slot,
        tapTarget: landing
          ? {
              ...landing,
              slot,
              anchorRow: t.row,
              anchorCol: t.col,
            }
          : null,
      },
      engineInput: null,
      outcome: landing ? "tap-preview" : "ignored",
    };
  }

  return {
    state: { ...gesture, activeFinger: null },
    engineInput: null,
    outcome: "ignored",
  };
}
