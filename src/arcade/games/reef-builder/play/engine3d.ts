/**
 * Reef Builder 3D pure core rules engine (RB1.04 #578 + RB1.05 #579).
 *
 * Pure deterministic rules for Worlds 1–6 (`w1-1`..`w6-8`) and Free Play (`"endless"`):
 * - deterministic board state creation on top of RB1.02's 14 corals, 3D level table and validator;
 * - 8×8 coral placement with symmetric half-space edge forgiveness (`Math.round` on fractional
 *   top-left in spaces; up to and including 0.5 space off any edge lands, past 0.5 does not);
 * - Helper's forgiving drop (searches only the 8 adjacent spots around a blocked on-board rounded
 *   spot, nearest legal spot by Euclidean distance to fractional top-left, ties to larger row then
 *   smaller column, never reaching > 0.5 space off the board);
 * - simultaneous line clearing at 0 ms via RB1.02's `applyReefClear` / `clearReefLines`
 *   (zero second copy of clear logic);
 * - trapped fish freeing (once per fish, origin kept) and next-fish arrival;
 * - streak tracking (up on clearing drop, holds through 2 non-clearing drops, ends on 3rd or on
 *   a tide, displays from 2, capped at 999);
 * - scoring with multi-line, streak and Clean Reef bonuses capped at 99,999,999;
 * - Free Play pool growth (7 at 0 lines, +1 every 10 lines up to 14 at 70 lines);
 * - the deterministic kind dealer (spec steps 1–5: 3 seeded draws, DFS proof with clears up to
 *   2,000 tried placements, up to 12 draws, 3-Polyp fallback when >= 3 open spaces, else full reef);
 * - hearts and gentle tides (3 hearts, 5 with Helper; dimmed unplaceable tray corals while another
 *   fits; 3 fullest rows washed excluding rocks with ties to larger row; post-tide kind tray
 *   guaranteed placeable; stars: 1 finish, 2 <= 1 tide, 3 0 tides, 0 out-of-hearts / Free Play);
 * - mid-round Helper toggle (keeps spent tides, +2 hearts on, out-of-hearts at once if turned off
 *   with >= 3 tides spent, latches `helped = true`);
 * - timeline beside the settled round (`Reef3DRuntime`): 0.6 s hold + 0.9 s tide (1.5 s lock),
 *   1.2 s win lock, 0.6 s hold + 1.0 s calm settle (1.6 s out-of-hearts lock), Free Play Finish
 *   after any clear in flight, zero input lockout during clears / 150 ms tray bud / 90 ms float
 *   home, Pause freeze (letting an active 90 ms float home finish going home), and exact integer-ms
 *   time-slicing determinism while keeping `validReef3DState(runtime.round)` true at every moment.
 *
 * Zero screen, store, renderer, `choose.ts` or 2D-game imports. Never uses unseeded randomness or
 * reads a clock: randomness uses `nextRandom` and elapsed time arrives only as explicit steps.
 * Make Ten Reef (`learn-1`..`learn-8`) lands in RB1.06; the planning bot for "Show a fit" lands
 * in RB1.08.
 */
import { type ArcadeEngine, type ArcadeResult } from "../../../types";
import { applyReefClear, type ReefClearResult } from "./clear";
import {
  BOARD_CELLS,
  BOARD_SIZE,
  CORALS,
  ROCK_VALUE,
  TRAY_SIZE,
  W1_OPENING_CORALS,
} from "./corals";
import {
  createPolypFallbackTray,
  dealKindReef3DTray,
  KIND_DEALER_MAX_DRAWS,
  KIND_DEALER_MAX_PLACEMENTS,
  KIND_DEALER_MAX_TOTAL_PLACEMENTS,
  proveReef3DTray,
  type KindDealResult,
  type Reef3DTrayProof,
  type Reef3DTrayProofOptions,
} from "./dealer";
import { reef3DLevel, type Reef3DLevel } from "./levels3d";
import {
  canPlaceCoralAt,
  effectiveReef3DPool,
  hasLegalReef3DMove,
  REEF_3D_MAX_STREAK,
  REEF_3D_SCORE_CAP,
  REEF_3D_STATE_VERSION,
  rulesForReef3DLevel,
  validReef3DState,
  type Reef3DLevelId,
  type Reef3DState,
  type Reef3DTrayPiece,
} from "./state";

export {
  createPolypFallbackTray,
  dealKindReef3DTray,
  KIND_DEALER_MAX_DRAWS,
  KIND_DEALER_MAX_PLACEMENTS,
  KIND_DEALER_MAX_TOTAL_PLACEMENTS,
  proveReef3DTray,
  type KindDealResult,
  type Reef3DTrayProof,
  type Reef3DTrayProofOptions,
};

/** Opening coral cells for Worlds 1–6: row 7, columns 0–2 (spaces 56–58). */
export const OPENING_CORAL_CELLS = [56, 57, 58] as const;

/** Opening trapped fish space for Worlds 1–6: row 7, column 1 (space 57). */
export const OPENING_FISH_CELL = 57 as const;

/** Number of fullest rows washed by a gentle tide when a reef fills. */
export const TIDE_WASH_ROWS = 3 as const;

/** Minimum streak count at which the streak badge displays. */
export const STREAK_DISPLAY_MIN = 2 as const;

/** Number of consecutive non-clearing drops that hold an active streak before the next ends it. */
export const STREAK_HOLD_DROPS = 2 as const;

/** Timeline durations in exact integer milliseconds. */
export const REEF_3D_FLOAT_HOME_MS = 90 as const;
export const REEF_3D_TRAY_BUD_MS = 150 as const;
export const REEF_3D_TIDE_HOLD_MS = 600 as const;
export const REEF_3D_TIDE_WASH_MS = 900 as const;
export const REEF_3D_TIDE_LOCK_MS = 1500 as const;
export const REEF_3D_WIN_LOCK_MS = 1200 as const;
export const REEF_3D_OVER_HOLD_MS = 600 as const;
export const REEF_3D_OVER_SETTLE_MS = 1000 as const;
export const REEF_3D_OVER_LOCK_MS = 1600 as const;
export const REEF_3D_CLEAR_MS = 750 as const;
export const REEF_3D_CLEAN_REEF_MS = 1200 as const;

const FORGIVING_DIST_EPS = 1e-12;

export type Reef3DInput =
  | { readonly type: "place"; readonly slot: number; readonly row: number; readonly col: number }
  | { readonly type: "helper"; readonly enabled: boolean }
  | { readonly type: "finish" }
  | { readonly type: "tick" };

export type Reef3DMove = {
  readonly slot: number;
  readonly row: number;
  readonly col: number;
};

export type Reef3DResolvedDrop = {
  /** Final legal integer top-left row (0..7). */
  readonly row: number;
  /** Final legal integer top-left column (0..7). */
  readonly col: number;
  /** True when Helper's forgiving drop redirected from a blocked on-board rounded spot. */
  readonly forgiven: boolean;
};

export type Reef3DPlacementPreview = {
  /** Resolved integer top-left row on the 8×8 board (0..7). */
  readonly row: number;
  /** Resolved integer top-left column on the 8×8 board (0..7). */
  readonly col: number;
  /** True when Helper's forgiving drop redirected from a blocked rounded spot. */
  readonly forgiven: boolean;
  /** Board indices occupied by the newly placed coral (space = 8r + c). */
  readonly cells: number[];
  /** Simultaneous line-clear result from RB1.02's `applyReefClear`. */
  readonly clear: ReefClearResult;
  /** True when this clear leaves zero coral on non-rock spaces (rocks ignored). */
  readonly cleanReef: boolean;
  /** Streak count after this drop (0..999). */
  readonly nextStreak: number;
  /** Consecutive non-clearing drops after this drop (0..2). */
  readonly nextEmptyDrops: number;
  /** Points earned by this drop (capped at 99,999,999). */
  readonly points: number;
  readonly nextBoard: number[];
  readonly nextAppearance: number[];
  readonly nextFish: number[];
};

export type Reef3DScoreInput = {
  readonly cells: number;
  readonly lines: number;
  readonly fish: number;
  /** Streak value after this drop (0..999). */
  readonly streak: number;
  readonly cleanReef: boolean;
};

/** Pre-tide visual snapshot held beside the settled round during the 0.6 s hold and 0.9 s wash. */
export type Reef3DTideSnapshot = {
  readonly preBoard: readonly number[];
  readonly preAppearance: readonly number[];
  readonly preFish: readonly number[];
  readonly prePieces: readonly (Reef3DTrayPiece | null)[];
  readonly preStreak: number;
  readonly washedRows: readonly number[];
  readonly washedCells: readonly number[];
  readonly washedFish: readonly number[];
};

/** Pre-ending visual snapshot held beside the settled round during the 1.6 s out-of-hearts lock. */
export type Reef3DOverSnapshot = {
  readonly board: readonly number[];
  readonly appearance: readonly number[];
  readonly fish: readonly number[];
  readonly pieces: readonly (Reef3DTrayPiece | null)[];
  /** Hearts shown during the 0.6 s hold (1 for a last-heart full reef; 0 after Helper turned off with >= 3 tides). */
  readonly holdHearts: number;
};

export type Reef3DClearAnim = {
  readonly remainingMs: number;
  readonly durationMs: number;
  readonly rows: readonly number[];
  readonly cols: readonly number[];
  readonly cells: readonly number[];
  readonly freedFish: readonly number[];
  readonly cleanReef: boolean;
};

export type Reef3DTrayBudAnim = {
  readonly remainingMs: number;
  readonly durationMs: number;
};

export type Reef3DFloatHomeAnim = {
  readonly slot: number;
  readonly remainingMs: number;
  readonly durationMs: number;
};

export type Reef3DDrag = {
  readonly slot: number;
  /** Helper flag captured when the drag started (spec: Helper changes take effect on the next drag). */
  readonly helper: boolean;
};

export type Reef3DStage =
  | { readonly kind: "playing" }
  | {
      readonly kind: "tide";
      readonly phase: "hold";
      readonly remainingMs: number;
      readonly washMs: number;
      readonly snapshot: Reef3DTideSnapshot;
    }
  | {
      readonly kind: "tide";
      readonly phase: "wash";
      readonly remainingMs: number;
      readonly snapshot: Reef3DTideSnapshot;
    }
  | {
      readonly kind: "ending";
      readonly reason: "cleared";
      readonly remainingMs: number;
      readonly durationMs: number;
    }
  | {
      readonly kind: "ending";
      readonly reason: "over";
      readonly phase: "hold";
      readonly remainingMs: number;
      readonly settleMs: number;
      readonly snapshot: Reef3DOverSnapshot;
    }
  | {
      readonly kind: "ending";
      readonly reason: "over";
      readonly phase: "settle";
      readonly remainingMs: number;
      readonly snapshot: Reef3DOverSnapshot;
    }
  | {
      readonly kind: "ending";
      readonly reason: "stopped";
      readonly remainingMs: number;
      readonly durationMs: number;
    }
  | { readonly kind: "ended"; readonly reason: "cleared" | "over" | "stopped" };

export type Reef3DTimeline = {
  /** Active unpaused milliseconds elapsed since creation (frozen while paused). */
  readonly playTimeMs: number;
  readonly stage: Reef3DStage;
  readonly paused: boolean;
  /**
   * True when Helper was turned off with >= 3 tides spent while paused or during a tide:
   * nothing plays under Pause, any in-progress tide finishes its remaining time first after
   * Resume, and then the normal 1.6 s out-of-hearts ending runs.
   */
  readonly pendingOver: boolean;
  /**
   * True when `resumeReef3DRuntime` opened into a replayed ending (`cleared` or `over`) whose
   * `ending-start` event has not been emitted yet; emitted once on the first unpaused step/resume.
   */
  readonly pendingEndingStart: boolean;
  readonly drag: Reef3DDrag | null;
  /** Non-blocking clear-in-flight animation (zero input lockout). */
  readonly clear: Reef3DClearAnim | null;
  /** Non-blocking 150 ms tray bud animation (zero input lockout). */
  readonly trayBud: Reef3DTrayBudAnim | null;
  /** Non-blocking 90 ms float-home animations (continue to completion even if Pause opens). */
  readonly floatHomes: readonly Reef3DFloatHomeAnim[];
};

export type Reef3DRuntime = {
  /** Settled round record that always satisfies `validReef3DState`. */
  readonly round: Reef3DState;
  /** Engine-only timeline beside the round (never stored in the saved record). */
  readonly timeline: Reef3DTimeline;
};

export type Reef3DRuntimeInput =
  | { readonly type: "step"; readonly ms: number }
  | { readonly type: "pick"; readonly slot: number }
  | { readonly type: "place"; readonly slot: number; readonly row: number; readonly col: number }
  | { readonly type: "cancel-drag" }
  | { readonly type: "pause" }
  | { readonly type: "resume" }
  | { readonly type: "helper"; readonly enabled: boolean }
  | { readonly type: "finish" };

export type Reef3DEvent =
  | { readonly kind: "pick"; readonly at: number; readonly slot: number }
  | {
      readonly kind: "place";
      readonly at: number;
      readonly slot: number;
      readonly row: number;
      readonly col: number;
      readonly cells: readonly number[];
      readonly forgiven: boolean;
      readonly points: number;
      readonly streak: number;
      readonly cleanReef: boolean;
    }
  | { readonly kind: "drag-cancelled"; readonly at: number; readonly slot: number }
  | { readonly kind: "float-home-start"; readonly at: number; readonly slot: number; readonly durationMs: number }
  | { readonly kind: "float-home-done"; readonly at: number; readonly slot: number }
  | {
      readonly kind: "clear-start";
      readonly at: number;
      readonly rows: readonly number[];
      readonly cols: readonly number[];
      readonly cells: readonly number[];
      readonly freedFish: readonly number[];
      readonly cleanReef: boolean;
      readonly durationMs: number;
    }
  | { readonly kind: "clear-done"; readonly at: number }
  | { readonly kind: "tray-bud-start"; readonly at: number; readonly durationMs: number }
  | { readonly kind: "tray-bud-done"; readonly at: number }
  | { readonly kind: "tide-hold-start"; readonly at: number; readonly durationMs: number; readonly totalLockMs: number }
  | {
      readonly kind: "tide-wash-start";
      readonly at: number;
      readonly durationMs: number;
      readonly washedRows: readonly number[];
      readonly hearts: number;
      readonly tides: number;
    }
  | { readonly kind: "tide-done"; readonly at: number }
  | { readonly kind: "over-settle-start"; readonly at: number; readonly durationMs: number }
  | {
      readonly kind: "ending-start";
      readonly at: number;
      readonly reason: "cleared" | "over" | "stopped";
      readonly durationMs: number;
      readonly result: ArcadeResult;
    }
  | {
      readonly kind: "result-ready";
      readonly at: number;
      readonly reason: "cleared" | "over" | "stopped";
      readonly result: ArcadeResult;
    }
  | { readonly kind: "helper-changed"; readonly at: number; readonly enabled: boolean; readonly hearts: number }
  | { readonly kind: "paused"; readonly at: number }
  | { readonly kind: "resumed"; readonly at: number };

export type Reef3DDisplay = {
  readonly board: readonly number[];
  readonly appearance: readonly number[];
  readonly fish: readonly number[];
  readonly pieces: readonly (Reef3DTrayPiece | null)[];
  readonly dimmed: readonly [boolean, boolean, boolean];
  readonly hearts: number;
  readonly streak: number;
  readonly washingRows: readonly number[];
  readonly locked: boolean;
  readonly paused: boolean;
};

/**
 * Snaps a fractional top-left axis coordinate to an integer board coordinate using `Math.round`,
 * preserving exact symmetry on both edges: up to and including 0.5 space off either the near edge
 * (`-0.5 -> 0`) or the far edge (`maxValid + 0.5 -> maxValid`) lands; anything past 0.5 does not.
 */
export function snapDropAxis(coord: number, maxValid: number): number {
  if (!Number.isFinite(coord)) return Number.NaN;
  if (coord > maxValid && coord <= maxValid + 0.5) return maxValid;
  const rounded = Math.round(coord);
  return rounded === 0 ? 0 : rounded;
}

/**
 * Snaps fractional top-left `(row, col)` in spaces for `piece` to integer board coordinates.
 * Returns `null` if the coral shape is unknown or either coordinate is non-finite.
 */
export function snapDropSpot(
  piece: Pick<Reef3DTrayPiece, "shape">,
  row: number,
  col: number,
): { readonly row: number; readonly col: number } | null {
  const coral = CORALS[piece.shape];
  if (!coral || !Number.isFinite(row) || !Number.isFinite(col)) return null;
  return {
    row: snapDropAxis(row, BOARD_SIZE - coral.rows),
    col: snapDropAxis(col, BOARD_SIZE - coral.cols),
  };
}

/**
 * Resolves a fractional top-left drop position `(row, col)` for `piece` on `state`:
 * - Enforces symmetric 0.5-space edge forgiveness (`snapDropSpot`). Any spot whose rounded
 *   coral lies off the board returns `null`, with or without Helper.
 * - If the rounded on-board spot is legal, returns it (`forgiven: false`).
 * - If the rounded on-board spot is blocked by coral or a rock and Helper is active, searches
 *   only the 8 adjacent on-board spots around the rounded spot and picks the legal spot nearest
 *   to the fractional top-left `(row, col)` by Euclidean distance, breaking ties by larger row `r`
 *   then smaller column `c` (`forgiven: true`).
 */
export function resolveDropSpot(
  state: Pick<Reef3DState, "board" | "rules" | "helper">,
  piece: Pick<Reef3DTrayPiece, "shape" | "value">,
  row: number,
  col: number,
  helperOverride?: boolean,
): Reef3DResolvedDrop | null {
  const coral = CORALS[piece.shape];
  if (!coral) return null;
  const snapped = snapDropSpot(piece, row, col);
  if (!snapped) return null;

  const maxRow = BOARD_SIZE - coral.rows;
  const maxCol = BOARD_SIZE - coral.cols;
  if (snapped.row < 0 || snapped.row > maxRow || snapped.col < 0 || snapped.col > maxCol) {
    return null;
  }

  if (canPlaceCoralAt(state.board, piece, snapped.row, snapped.col, state.rules.rocks, state.rules.targetSum)) {
    return { row: snapped.row, col: snapped.col, forgiven: false };
  }

  const helper = helperOverride ?? state.helper;
  if (!helper) return null;

  // In Make Ten, Helper only redirects from an occupied space, never from a past-ten sum refusal.
  if (state.rules.targetSum !== undefined) {
    let blockedByOccupancy = false;
    for (const [dr, dc] of coral.cells) {
      if (state.board[(snapped.row + dr) * BOARD_SIZE + (snapped.col + dc)] !== 0) {
        blockedByOccupancy = true;
        break;
      }
    }
    if (!blockedByOccupancy) return null;
  }

  let bestRow = -1;
  let bestCol = -1;
  let bestDistSq = Number.POSITIVE_INFINITY;

  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = snapped.row + dr;
      const nc = snapped.col + dc;
      if (nr < 0 || nr > maxRow || nc < 0 || nc > maxCol) continue;
      if (!canPlaceCoralAt(state.board, piece, nr, nc, state.rules.rocks, state.rules.targetSum)) continue;

      const dRow = nr - row;
      const dCol = nc - col;
      const distSq = dRow * dRow + dCol * dCol;

      const strictlyCloser = distSq < bestDistSq - FORGIVING_DIST_EPS;
      const tied = Math.abs(distSq - bestDistSq) <= FORGIVING_DIST_EPS;
      const winsTie = tied && (nr > bestRow || (nr === bestRow && nc < bestCol));

      if (bestRow === -1 || strictlyCloser || winsTie) {
        bestRow = nr;
        bestCol = nc;
        bestDistSq = distSq;
      }
    }
  }

  if (bestRow === -1) return null;
  return { row: bestRow, col: bestCol, forgiven: true };
}

/**
 * Flags each tray slot that holds a coral with zero legal placements on `state.board` right now.
 * Empty (`null`) slots are `false`.
 */
export function dimmedTraySlots(
  state: Pick<Reef3DState, "board" | "pieces" | "rules">,
): [boolean, boolean, boolean] {
  const dimmed: [boolean, boolean, boolean] = [false, false, false];
  for (let i = 0; i < TRAY_SIZE; i++) {
    const piece = state.pieces[i];
    if (!piece) continue;
    dimmed[i] = !hasLegalReef3DMove(state.board, [piece], state.rules.rocks, state.rules.targetSum);
  }
  return dimmed;
}

/**
 * Returns the badge display number for `streak`, or `null` when below the display threshold (2).
 * Capped at `REEF_3D_MAX_STREAK` (999).
 */
export function streakDisplayCount(streak: number): number | null {
  if (!Number.isFinite(streak) || streak < STREAK_DISPLAY_MIN) return null;
  return Math.min(REEF_3D_MAX_STREAK, Math.floor(streak));
}

/**
 * Advances `(streak, emptyDrops)` after a drop that cleared `clearedLines` lines.
 * - Clearing drop (`clearedLines > 0`): streak rises by 1 (capped at 999), `emptyDrops` resets to 0.
 * - Non-clearing drop: holds active streak through 2 empty drops (`emptyDrops` 0->1->2), ends on 3rd (back to 0).
 */
export function nextReef3DStreak(
  streak: number,
  emptyDrops: number,
  clearedLines: number,
): { readonly streak: number; readonly emptyDrops: number } {
  if (clearedLines > 0) {
    return { streak: Math.min(REEF_3D_MAX_STREAK, streak + 1), emptyDrops: 0 };
  }
  if (streak <= 0) return { streak: 0, emptyDrops: 0 };
  if (emptyDrops < STREAK_HOLD_DROPS) {
    return { streak, emptyDrops: emptyDrops + 1 };
  }
  return { streak: 0, emptyDrops: 0 };
}

/**
 * Computes points awarded for a single drop following the spec formula literally:
 * `cells * 10 + lines * 80 + fish * 50 + (lines >= 2 ? lines * 40 : 0) + (streak >= 2 ? (streak - 1) * 40 : 0) + (cleanReef ? 400 : 0)`
 * where `streak` is the value after this drop, capped at `99,999,999`.
 */
export function scoreReef3DDrop(input: Reef3DScoreInput): number {
  const base = input.cells * 10 + input.lines * 80 + input.fish * 50;
  const multiLineBonus = input.lines >= 2 ? input.lines * 40 : 0;
  const streakBonus = input.streak >= STREAK_DISPLAY_MIN ? (input.streak - 1) * 40 : 0;
  const cleanReefBonus = input.cleanReef ? 400 : 0;
  return Math.min(REEF_3D_SCORE_CAP, Math.max(0, base + multiLineBonus + streakBonus + cleanReefBonus));
}

/**
 * Existing next-fish arrival rule: when no fish is currently on the board, or on every 3rd drop
 * (`movesBeforeDrop % 3 === 2`), a new fish arrives on the first placed cell of the coral before
 * line clears are evaluated (so clearing that line on the same drop frees the fish immediately).
 */
export function nextFishWithArrival(
  fish: readonly number[],
  movesBeforeDrop: number,
  firstPlacedCell: number,
): number[] {
  if (fish.length > 0 && movesBeforeDrop % 3 !== 2) return [...fish];
  return [...fish, firstPlacedCell];
}

/**
 * Washes all coral from the `rowCount` fullest rows (excluding rocks from fullness counts;
 * ties break to the larger row index). Rocks stay untouched; trapped fish in washed rows
 * swim off uncounted.
 */
export function washFullestRows(
  board: readonly number[],
  appearance: readonly number[],
  fish: readonly number[],
  rocks: readonly number[],
  rowCount: number = TIDE_WASH_ROWS,
): {
  readonly board: number[];
  readonly appearance: number[];
  readonly fish: number[];
  readonly washedRows: number[];
  readonly washedCells: number[];
  readonly washedFish: number[];
} {
  const rockSet = new Set<number>(rocks);
  const counts = Array.from({ length: BOARD_SIZE }, (_, row) => {
    let coral = 0;
    for (let col = 0; col < BOARD_SIZE; col++) {
      const idx = row * BOARD_SIZE + col;
      if (!rockSet.has(idx) && board[idx] > 0) coral++;
    }
    return { row, coral };
  });

  counts.sort((a, b) => (b.coral !== a.coral ? b.coral - a.coral : b.row - a.row));
  const washedRows = counts.slice(0, rowCount).map((entry) => entry.row);
  const washedSet = new Set<number>(washedRows);

  const nextBoard = [...board];
  const nextAppearance = [...appearance];
  const washedCells: number[] = [];
  for (const row of washedRows) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      const idx = row * BOARD_SIZE + col;
      if (!rockSet.has(idx) && nextBoard[idx] > 0) {
        nextBoard[idx] = 0;
        nextAppearance[idx] = -1;
        washedCells.push(idx);
      }
    }
  }

  const nextFish: number[] = [];
  const washedFish: number[] = [];
  for (const idx of fish) {
    if (washedSet.has(Math.floor(idx / BOARD_SIZE))) washedFish.push(idx);
    else nextFish.push(idx);
  }
  return { board: nextBoard, appearance: nextAppearance, fish: nextFish, washedRows, washedCells, washedFish };
}

function resolveLevel(level: Reef3DLevel | Reef3DLevelId): Reef3DLevel | "endless" {
  if (level === "endless") return "endless";
  if (typeof level === "string") {
    const found = reef3DLevel(level);
    if (!found) throw new Error(`Unknown Reef Builder 3D level: ${level}`);
    return found;
  }
  return level;
}

/**
 * Creates a deterministic initial `Reef3DState` for Worlds 1–6 or Free Play (`"endless"`).
 * - Worlds 1–6: rocks placed at `ROCK_VALUE`, opening coral at row 7 cols 0–2 (spaces 56–58),
 *   trapped fish at space 57; World 1 deals its fixed opening tray (Trio across, Block 2×2, Nook └);
 *   Worlds 2–6 and Free Play deal through the kind dealer (`dealKindReef3DTray`).
 * - Free Play: empty 8×8 board, no rocks, no starting coral or fish, pool starting at 7.
 */
export function createReef3D(
  level: Reef3DLevel | Reef3DLevelId,
  seed: number,
  helper = false,
): Reef3DState {
  const resolved = resolveLevel(level);
  if (resolved !== "endless" && resolved.targetSum !== undefined) {
    throw new Error(`Make Ten Reef (${resolved.id}) is not enabled in core arcade engine yet (RB1.06).`);
  }

  const rules = rulesForReef3DLevel(resolved);
  const board = Array<number>(BOARD_CELLS).fill(0);
  const fish: number[] = [];

  if (resolved !== "endless") {
    for (const rockIdx of rules.rocks) board[rockIdx] = ROCK_VALUE;
    for (const idx of OPENING_CORAL_CELLS) board[idx] = 1;
    fish.push(OPENING_FISH_CELL);
  }

  const appearance = board.map((value, i) => (value > 0 ? (i + value) % 4 : -1));
  const initialSeed = seed >>> 0;

  let nextSeed: number;
  let pieces: Reef3DTrayPiece[];
  if (resolved !== "endless" && resolved.world === "w1") {
    nextSeed = initialSeed;
    pieces = W1_OPENING_CORALS.map((shape, slot) => ({
      shape,
      value: 1,
      color: slot + 1,
      source: "dealt" as const,
    }));
  } else {
    const dealt = dealKindReef3DTray(board, initialSeed, rules.pool, rules.rocks, {
      targetSum: rules.targetSum,
    });
    nextSeed = dealt.seed;
    pieces = dealt.kind === "dealt" ? dealt.pieces : createPolypFallbackTray();
  }

  return {
    version: REEF_3D_STATE_VERSION,
    level: resolved === "endless" ? "endless" : resolved.id,
    rules,
    board,
    appearance,
    fish,
    pieces,
    seed: nextSeed,
    helper,
    helped: helper,
    hearts: helper ? rules.helperHearts : rules.hearts,
    tides: 0,
    streak: 0,
    emptyDrops: 0,
    moves: 0,
    lines: 0,
    rescued: 0,
    score: 0,
    pastTen: 0,
    status: "playing",
    lastClear: [],
    lastFishCells: [],
    lastPoints: 0,
  };
}

/**
 * Shared placement, clear and scoring preview used by rules, landing light and hints.
 * Accepts fractional or integer top-left coordinates, applies symmetric 0.5-space edge
 * forgiveness and Helper's forgiving drop via `resolveDropSpot`, and evaluates simultaneous
 * clearing via RB1.02's `applyReefClear`. Returns `null` when illegal.
 */
export function previewReef3DPlacement(
  state: Reef3DState,
  piece: Pick<Reef3DTrayPiece, "shape" | "value" | "color">,
  row: number,
  col: number,
  helperOverride?: boolean,
): Reef3DPlacementPreview | null {
  const resolved = resolveDropSpot(state, piece, row, col, helperOverride);
  if (!resolved) return null;

  const coral = CORALS[piece.shape];
  const placedBoard = [...state.board];
  const placedAppearance = [...state.appearance];
  const cells: number[] = [];

  for (const [dr, dc] of coral.cells) {
    const idx = (resolved.row + dr) * BOARD_SIZE + (resolved.col + dc);
    placedBoard[idx] = piece.value;
    placedAppearance[idx] = piece.color;
    cells.push(idx);
  }

  const fishWithArrival = nextFishWithArrival(state.fish, state.moves, cells[0]);
  const settled = applyReefClear(placedBoard, placedAppearance, fishWithArrival, {
    rocks: state.rules.rocks,
    targetSum: state.rules.targetSum,
  });

  const { streak: nextStreak, emptyDrops: nextEmptyDrops } = nextReef3DStreak(
    state.streak,
    state.emptyDrops,
    settled.clear.count,
  );
  const points = scoreReef3DDrop({
    cells: cells.length,
    lines: settled.clear.count,
    fish: settled.clear.freedFish.length,
    streak: nextStreak,
    cleanReef: settled.cleanReef,
  });

  return {
    row: resolved.row,
    col: resolved.col,
    forgiven: resolved.forgiven,
    cells,
    clear: settled.clear,
    cleanReef: settled.cleanReef,
    nextStreak,
    nextEmptyDrops,
    points,
    nextBoard: settled.board,
    nextAppearance: settled.appearance,
    nextFish: settled.fish,
  };
}

/** Enumerates every legal `(slot, row, col)` placement on the current board in canonical order. */
export function legalReef3DMoves(state: Reef3DState, slot?: number): Reef3DMove[] {
  const moves: Reef3DMove[] = [];
  for (let i = 0; i < state.pieces.length; i++) {
    const piece = state.pieces[i];
    if (!piece || (slot !== undefined && slot !== i)) continue;
    for (let row = 0; row < BOARD_SIZE; row++) {
      for (let col = 0; col < BOARD_SIZE; col++) {
        if (canPlaceCoralAt(state.board, piece, row, col, state.rules.rocks, state.rules.targetSum)) {
          moves.push({ slot: i, row, col });
        }
      }
    }
  }
  return moves;
}

/**
 * Interim one-step hint helper, built directly on `legalReef3DMoves` and `previewReef3DPlacement`
 * so hints and rules share the exact same placement, clear and scoring engine. "Show a fit" uses
 * the planning bot (RB1.08), which replaces this interim ranking.
 */
export function hintReef3DMove(
  state: Reef3DState,
): (Reef3DMove & { readonly preview: Reef3DPlacementPreview }) | null {
  if (state.status !== "playing") return null;
  let best: (Reef3DMove & { readonly preview: Reef3DPlacementPreview }) | null = null;
  for (const move of legalReef3DMoves(state)) {
    const piece = state.pieces[move.slot];
    if (!piece) continue;
    const preview = previewReef3DPlacement(state, piece, move.row, move.col, false);
    if (!preview) continue;
    if (
      !best ||
      preview.clear.count > best.preview.clear.count ||
      (preview.clear.count === best.preview.clear.count &&
        preview.clear.freedFish.length > best.preview.clear.freedFish.length) ||
      (preview.clear.count === best.preview.clear.count &&
        preview.clear.freedFish.length === best.preview.clear.freedFish.length &&
        preview.points > best.preview.points)
    ) {
      best = { ...move, preview };
    }
  }
  return best;
}

/**
 * Applies a mid-round Helper toggle to a playing `Reef3DState`:
 * - spent tides are kept;
 * - turning Helper on adds `helperHearts - hearts` (2) hearts and latches `helped = true`;
 * - turning Helper off with `tides >= rules.hearts` (3 or more) ends the round out of hearts at once;
 * - otherwise subtracts 2 hearts while keeping `helped = true`.
 */
export function applyReef3DHelper(state: Reef3DState, enabled: boolean): Reef3DState {
  if (state.status !== "playing" || state.helper === enabled) return state;

  if (enabled) {
    const hearts = state.rules.hearts === 0 ? 0 : state.rules.helperHearts - state.tides;
    return {
      ...state,
      helper: true,
      helped: true,
      hearts,
    };
  }

  if (state.rules.hearts > 0 && state.tides >= state.rules.hearts) {
    return {
      ...state,
      helper: false,
      helped: true,
      hearts: 0,
      status: "over",
    };
  }

  const hearts = state.rules.hearts === 0 ? 0 : state.rules.hearts - state.tides;
  return {
    ...state,
    helper: false,
    helped: true,
    hearts,
  };
}

type SettledDropResult = {
  readonly nextState: Reef3DState;
  readonly preview: Reef3DPlacementPreview;
  readonly refilled: boolean;
  readonly outcome: "playing" | "cleared" | "tide" | "over";
  readonly tideSnapshot?: Reef3DTideSnapshot;
  readonly overSnapshot?: Reef3DOverSnapshot;
};

/**
 * Single canonical drop-settlement step shared by `reduceReef3D` and `reduceReef3DRuntime`.
 * Settles placement, clears, score, kind-dealer refill, win priority, gentle tide and out-of-hearts
 * so the resulting `Reef3DState` is always valid under `validReef3DState`.
 */
function settleReef3DDrop(
  state: Reef3DState,
  slot: number,
  row: number,
  col: number,
  helperOverride?: boolean,
): SettledDropResult | null {
  if (state.status !== "playing" || !Number.isInteger(slot)) return null;
  if (slot < 0 || slot >= state.pieces.length) return null;

  const piece = state.pieces[slot];
  if (!piece) return null;

  const preview = previewReef3DPlacement(state, piece, row, col, helperOverride);
  if (!preview) return null;

  const nextLines = state.lines + preview.clear.count;
  const nextRescued = state.rescued + preview.clear.freedFish.length;
  const nextScore = Math.min(REEF_3D_SCORE_CAP, state.score + preview.points);
  const remainingPieces = state.pieces.map((p, i) => (i === slot ? null : p));

  let next: Reef3DState = {
    ...state,
    board: preview.nextBoard,
    appearance: preview.nextAppearance,
    fish: preview.nextFish,
    pieces: remainingPieces,
    streak: preview.nextStreak,
    emptyDrops: preview.nextEmptyDrops,
    moves: state.moves + 1,
    lines: nextLines,
    rescued: nextRescued,
    score: nextScore,
    lastClear: [...preview.clear.cells],
    lastFishCells: [...preview.clear.freedFish],
    lastPoints: preview.points,
  };

  // A drop reaching the level's target always wins, even if no remaining tray coral fits.
  if (next.rules.target !== null && next.lines >= next.rules.target) {
    return {
      nextState: { ...next, status: "cleared" },
      preview,
      refilled: false,
      outcome: "cleared",
    };
  }

  let refilled = false;
  let dealerFull = false;

  // Refill tray only when all 3 slots are empty, using the kind dealer at `nextLines`.
  if (next.pieces.every((p) => p === null)) {
    const activePool = effectiveReef3DPool(next.level, next.rules, next.lines);
    const dealt = dealKindReef3DTray(next.board, next.seed, activePool, next.rules.rocks, {
      targetSum: next.rules.targetSum,
    });
    if (dealt.kind === "dealt") {
      next = { ...next, seed: dealt.seed, pieces: dealt.pieces };
      refilled = true;
    } else {
      // Unreachable guard on valid settled 8×8 reefs (every non-rock row keeps >= 1 open space after clears,
      // so >= 8 spaces are always open and the 3-Polyp fallback fits); kept to match spec step 5 defensively.
      next = { ...next, seed: dealt.seed, pieces: [null, null, null] };
      dealerFull = true;
    }
  }

  // Full reef check: either the kind dealer could not fit even 3 Polyps, or no remaining piece fits.
  if (dealerFull || !hasLegalReef3DMove(next.board, next.pieces, next.rules.rocks, next.rules.targetSum)) {
    if (next.hearts <= 1) {
      const overSnapshot: Reef3DOverSnapshot = {
        board: next.board,
        appearance: next.appearance,
        fish: next.fish,
        pieces: next.pieces,
        holdHearts: 1,
      };
      return {
        nextState: { ...next, hearts: 0, status: "over" },
        preview,
        refilled: false,
        outcome: "over",
        overSnapshot,
      };
    }

    const preTidePieces = next.pieces;
    const washed = washFullestRows(next.board, next.appearance, next.fish, next.rules.rocks);
    const activePool = effectiveReef3DPool(next.level, next.rules, next.lines);
    const postDeal = dealKindReef3DTray(washed.board, next.seed, activePool, next.rules.rocks, {
      targetSum: next.rules.targetSum,
    });

    if (postDeal.kind === "full") {
      // Unreachable defensive guard: every world has at most 1 rock per row, so washing 3 rows opens >= 21
      // spaces and the kind dealer always deals a fitting tray; never emit an invalid state on synthetic inputs.
      const overSnapshot: Reef3DOverSnapshot = {
        board: next.board,
        appearance: next.appearance,
        fish: next.fish,
        pieces: preTidePieces,
        holdHearts: 1,
      };
      return {
        nextState: { ...next, hearts: 0, status: "over" },
        preview,
        refilled: false,
        outcome: "over",
        overSnapshot,
      };
    }

    const tideSnapshot: Reef3DTideSnapshot = {
      preBoard: next.board,
      preAppearance: next.appearance,
      preFish: next.fish,
      prePieces: preTidePieces,
      preStreak: next.streak,
      washedRows: washed.washedRows,
      washedCells: washed.washedCells,
      washedFish: washed.washedFish,
    };

    const postTideState: Reef3DState = {
      ...next,
      board: washed.board,
      appearance: washed.appearance,
      fish: washed.fish,
      pieces: postDeal.pieces,
      seed: postDeal.seed,
      hearts: next.hearts - 1,
      tides: next.tides + 1,
      streak: 0,
      emptyDrops: 0,
    };

    return {
      nextState: postTideState,
      preview,
      refilled: false,
      outcome: "tide",
      tideSnapshot,
    };
  }

  return {
    nextState: next,
    preview,
    refilled,
    outcome: "playing",
  };
}

/**
 * Pure deterministic reducer on the saved round record (`Reef3DState`).
 * Never mutates `state`; every reachable output state satisfies `validReef3DState`.
 * For full timed holds, tides, endings, locks, tray bud, float home and Pause freeze,
 * drive `reduceReef3DRuntime` / `stepReef3DRuntime`.
 */
export function reduceReef3D(state: Reef3DState, input: Reef3DInput): Reef3DState {
  if (!input || typeof input !== "object" || state.status !== "playing") return state;
  if (input.type === "tick") return state;
  if (input.type === "helper") return applyReef3DHelper(state, input.enabled);
  if (input.type === "finish") {
    return state.level === "endless" ? { ...state, status: "stopped" } : state;
  }
  if (input.type !== "place") return state;

  const settled = settleReef3DDrop(state, input.slot, input.row, input.col);
  return settled ? settled.nextState : state;
}

/**
 * Stateless `ArcadeEngine.step` entry point on `Reef3DState`.
 * For timed phases and time-slicing simulation, use `stepReef3DRuntime` on `Reef3DRuntime`.
 */
export function stepReef3D(state: Reef3DState, input: Reef3DInput, dt: number): Reef3DState {
  void dt;
  return reduceReef3D(state, input);
}

/**
 * Computes the terminal `ArcadeResult` once the round has settled to a terminal status, or `null`
 * while playing.
 * Stars (Worlds 1–6): 3 for 0 tides, 2 for <= 1 tide, 1 for finish with >= 2 tides, 0 when out of hearts.
 * Free Play always awards 0 level stars and keeps its score.
 */
export function reef3DResult(state: Reef3DState): ArcadeResult | null {
  if (state.status === "playing") return null;
  const cleared = state.status === "cleared";
  const outcome: ArcadeResult["outcome"] = cleared
    ? "cleared"
    : state.status === "stopped"
      ? "stopped"
      : "game-over";

  let stars: 0 | 1 | 2 | 3 = 0;
  if (cleared && state.level !== "endless") {
    if (state.tides === 0) {
      stars = 3;
    } else if (state.tides <= 1) {
      stars = 2;
    } else {
      stars = 1;
    }
  }

  return {
    cleared,
    outcome,
    stars,
    score: state.score,
    facts: { fish: state.rescued },
    detail: `${state.lines} line${state.lines === 1 ? "" : "s"} · ${state.rescued} fish · ${state.moves} move${state.moves === 1 ? "" : "s"}`,
  };
}

export const reef3DEngine: ArcadeEngine<Reef3DState, Reef3DInput, Reef3DLevel> = {
  create: createReef3D,
  step: stepReef3D,
  reduce: reduceReef3D,
  result: reef3DResult,
  validate: validReef3DState,
};

// ---------------------------------------------------------------------------
// Engine-level timeline beside the settled round (RB1.05, #579)
// ---------------------------------------------------------------------------

/** Returns true when gameplay input is locked (1.5 s tide, 1.2 s win, 1.6 s out-of-hearts, pending Finish/over, or ended). */
export function isReef3DInputLocked(runtime: Reef3DRuntime): boolean {
  return runtime.timeline.stage.kind !== "playing" || runtime.timeline.pendingOver;
}

/**
 * Returns the `ArcadeResult` once the ending lock has completed (`stage.kind === "ended"`),
 * or `null` while playing or while an ending lock is still running.
 * Use `reef3DResult(runtime.round)` for the fixed result captured at ending start (`onEnd`).
 */
export function reef3DResultReady(runtime: Reef3DRuntime): ArcadeResult | null {
  if (runtime.timeline.stage.kind !== "ended") return null;
  return reef3DResult(runtime.round);
}

/**
 * Computes what the board should render right now, combining the settled `round` with the active
 * timeline stage (pre-tide board + dimmed tray during the 0.6 s hold, washed rows during the 0.9 s
 * wash, dimmed unplaceable tray slots during play, and lock/pause flags).
 */
export function reef3DDisplay(runtime: Reef3DRuntime): Reef3DDisplay {
  const { round, timeline } = runtime;
  const { stage, paused } = timeline;

  if (stage.kind === "tide") {
    const snap = stage.snapshot;
    const allDimmed: [boolean, boolean, boolean] = [
      snap.prePieces[0] !== null,
      snap.prePieces[1] !== null,
      snap.prePieces[2] !== null,
    ];
    if (stage.phase === "hold") {
      return {
        board: snap.preBoard,
        appearance: snap.preAppearance,
        fish: snap.preFish,
        pieces: snap.prePieces,
        dimmed: allDimmed,
        // Spec :498: the heart is spent after the 0.6 s hold, so during hold show settled hearts + 1
        // (still tracking any mid-tide Helper switch); wash then shows `round.hearts` in step with `tide-wash-start`.
        hearts: round.hearts + 1,
        streak: snap.preStreak,
        washingRows: [],
        locked: true,
        paused,
      };
    }
    return {
      board: round.board,
      appearance: round.appearance,
      fish: round.fish,
      pieces: snap.prePieces,
      dimmed: allDimmed,
      hearts: round.hearts,
      streak: 0,
      washingRows: snap.washedRows,
      locked: true,
      paused,
    };
  }

  if (stage.kind === "ending" && stage.reason === "over") {
    const snap = stage.snapshot;
    const allDimmed: [boolean, boolean, boolean] = [
      snap.pieces[0] !== null,
      snap.pieces[1] !== null,
      snap.pieces[2] !== null,
    ];
    return {
      board: snap.board,
      appearance: snap.appearance,
      fish: snap.fish,
      pieces: snap.pieces,
      dimmed: allDimmed,
      hearts: stage.phase === "hold" ? snap.holdHearts : 0,
      streak: round.streak,
      washingRows: [],
      locked: true,
      paused,
    };
  }

  return {
    board: round.board,
    appearance: round.appearance,
    fish: round.fish,
    pieces: round.pieces,
    dimmed: dimmedTraySlots(round),
    hearts: round.hearts,
    streak: round.streak,
    washingRows: [],
    locked: stage.kind !== "playing" || timeline.pendingOver,
    paused,
  };
}

/** Creates a fresh Reef 3D runtime (settled round + timeline beside it, opening tray budding 150 ms). */
export function createReef3DRuntime(
  level: Reef3DLevel | Reef3DLevelId,
  seed: number,
  helper = false,
): Reef3DRuntime {
  const round = createReef3D(level, seed, helper);
  return {
    round,
    timeline: {
      playTimeMs: 0,
      stage: { kind: "playing" },
      paused: false,
      pendingOver: false,
      pendingEndingStart: false,
      drag: null,
      clear: null,
      trayBud: { remainingMs: REEF_3D_TRAY_BUD_MS, durationMs: REEF_3D_TRAY_BUD_MS },
      floatHomes: [],
    },
  };
}

/**
 * Resumes a validated `Reef3DState` (such as a device record or converted v2 round from `fromSavedReef`).
 *
 * Resume rules by settled round status:
 * - `playing` (including a round saved mid-tide): already settled on the post-tide board, so it resumes
 *   straight into `playing` (never into a half-done tide).
 * - `cleared`: opens into the normal 1.2 s win ending lock (`pendingEndingStart: true` emits `ending-start`
 *   once when the ending begins), covering both spec :682's welcome-back clear win and a quit mid-win.
 * - `over`: opens into the normal 1.6 s out-of-hearts ending from the start (0.6 s dimmed-tray hold +
 *   1.0 s calm settle, `pendingEndingStart: true` emits `ending-start` once when the ending begins),
 *   covering both a quit while the over ending was pending under Pause and a quit mid out-of-hearts ending.
 *   A device record only exists if the round was never credited, so `onEnd` fixes the result once.
 * - `stopped` (Free Play Finish): resumes directly as `ended` with its saved score ready immediately.
 */
export function resumeReef3DRuntime(savedRound: Reef3DState): Reef3DRuntime {
  if (!validReef3DState(savedRound)) {
    throw new Error("Cannot resume an invalid Reef3DState.");
  }
  let stage: Reef3DStage;
  let pendingEndingStart = false;
  if (savedRound.status === "cleared") {
    stage = {
      kind: "ending",
      reason: "cleared",
      remainingMs: REEF_3D_WIN_LOCK_MS,
      durationMs: REEF_3D_WIN_LOCK_MS,
    };
    pendingEndingStart = true;
  } else if (savedRound.status === "over") {
    stage = {
      kind: "ending",
      reason: "over",
      phase: "hold",
      remainingMs: REEF_3D_OVER_HOLD_MS,
      settleMs: REEF_3D_OVER_SETTLE_MS,
      snapshot: {
        board: savedRound.board,
        appearance: savedRound.appearance,
        fish: savedRound.fish,
        pieces: savedRound.pieces,
        // Match the live ending: a last-heart full reef keeps its last heart showing through the
        // 0.6 s hold (fewer tides spent than the round's hearts); a Helper-off ending shows 0.
        holdHearts:
          savedRound.rules.hearts > 0 &&
          savedRound.tides < (savedRound.helper ? savedRound.rules.helperHearts : savedRound.rules.hearts)
            ? 1
            : 0,
      },
    };
    pendingEndingStart = true;
  } else if (savedRound.status === "stopped") {
    stage = { kind: "ended", reason: "stopped" };
  } else {
    stage = { kind: "playing" };
  }

  return {
    round: savedRound,
    timeline: {
      playTimeMs: 0,
      stage,
      paused: false,
      pendingOver: false,
      pendingEndingStart,
      drag: null,
      clear: null,
      trayBud: null,
      floatHomes: [],
    },
  };
}

function upsertFloatHome(
  list: readonly Reef3DFloatHomeAnim[],
  slot: number,
): readonly Reef3DFloatHomeAnim[] {
  const filtered = list.filter((entry) => entry.slot !== slot);
  filtered.push({
    slot,
    remainingMs: REEF_3D_FLOAT_HOME_MS,
    durationMs: REEF_3D_FLOAT_HOME_MS,
  });
  filtered.sort((a, b) => a.slot - b.slot);
  return filtered;
}

function removeFloatHome(
  list: readonly Reef3DFloatHomeAnim[],
  slot: number,
): readonly Reef3DFloatHomeAnim[] {
  if (!list.some((entry) => entry.slot === slot)) return list;
  return list.filter((entry) => entry.slot !== slot);
}

function nextDueMs(timeline: Reef3DTimeline): number | null {
  let min: number | null = null;
  const offer = (ms: number) => {
    if (ms > 0 && (min === null || ms < min)) min = ms;
  };

  for (const fh of timeline.floatHomes) offer(fh.remainingMs);
  if (timeline.paused) return min;

  if (timeline.trayBud) offer(timeline.trayBud.remainingMs);
  if (timeline.clear) offer(timeline.clear.remainingMs);
  if (timeline.stage.kind === "tide" || timeline.stage.kind === "ending") {
    offer(timeline.stage.remainingMs);
  }
  return min;
}

function flushPendingEndingStart(
  round: Reef3DState,
  timeline: Reef3DTimeline,
  events: Reef3DEvent[],
): Reef3DTimeline {
  if (timeline.paused || !timeline.pendingEndingStart || timeline.stage.kind !== "ending") {
    return timeline;
  }
  const durationMs =
    timeline.stage.reason === "over"
      ? REEF_3D_OVER_LOCK_MS
      : timeline.stage.reason === "cleared"
        ? REEF_3D_WIN_LOCK_MS
        : timeline.stage.durationMs;
  events.push({
    kind: "ending-start",
    at: timeline.playTimeMs,
    reason: timeline.stage.reason,
    durationMs,
    result: reef3DResult(round)!,
  });
  return { ...timeline, pendingEndingStart: false };
}

function advanceTimeline(
  runtime: Reef3DRuntime,
  ms: number,
  events: Reef3DEvent[],
): Reef3DRuntime {
  let round = runtime.round;
  let timeline = flushPendingEndingStart(round, runtime.timeline, events);
  if (ms === 0) {
    return timeline === runtime.timeline ? runtime : { round, timeline };
  }
  let remaining = ms;

  while (remaining > 0) {
    const due = nextDueMs(timeline);
    if (due === null) {
      if (!timeline.paused) {
        timeline = { ...timeline, playTimeMs: timeline.playTimeMs + remaining };
      }
      break;
    }

    const delta = Math.min(remaining, due);
    remaining -= delta;

    const nextPlayTime = timeline.paused ? timeline.playTimeMs : timeline.playTimeMs + delta;

    // 1. Float-home timers always tick (even while Pause is open, so the coral finishes going home).
    let nextFloatHomes: Reef3DFloatHomeAnim[] = [];
    const doneFloatSlots: number[] = [];
    for (const fh of timeline.floatHomes) {
      const left = fh.remainingMs - delta;
      if (left <= 0) doneFloatSlots.push(fh.slot);
      else nextFloatHomes.push({ ...fh, remainingMs: left });
    }
    for (const slot of doneFloatSlots) {
      events.push({ kind: "float-home-done", at: nextPlayTime, slot });
    }

    if (timeline.paused) {
      timeline = {
        ...timeline,
        floatHomes: nextFloatHomes,
      };
      continue;
    }

    // 2. Non-blocking tray bud timer.
    let nextTrayBud = timeline.trayBud;
    if (nextTrayBud) {
      const left = nextTrayBud.remainingMs - delta;
      if (left <= 0) {
        nextTrayBud = null;
        events.push({ kind: "tray-bud-done", at: nextPlayTime });
      } else {
        nextTrayBud = { ...nextTrayBud, remainingMs: left };
      }
    }

    // 3. Non-blocking clear-in-flight timer.
    let nextClear = timeline.clear;
    if (nextClear) {
      const left = nextClear.remainingMs - delta;
      if (left <= 0) {
        nextClear = null;
        events.push({ kind: "clear-done", at: nextPlayTime });
      } else {
        nextClear = { ...nextClear, remainingMs: left };
      }
    }

    // 4. Locking stage timer (tide hold/wash, win/over/finish endings).
    let nextStage = timeline.stage;
    let nextPendingOver = timeline.pendingOver;
    if (nextStage.kind === "tide") {
      const left = nextStage.remainingMs - delta;
      if (left <= 0) {
        if (nextStage.phase === "hold") {
          events.push({
            kind: "tide-wash-start",
            at: nextPlayTime,
            durationMs: nextStage.washMs,
            washedRows: nextStage.snapshot.washedRows,
            hearts: round.hearts,
            tides: round.tides,
          });
          nextStage = {
            kind: "tide",
            phase: "wash",
            remainingMs: nextStage.washMs,
            snapshot: nextStage.snapshot,
          };
        } else {
          events.push({ kind: "tide-done", at: nextPlayTime });
          if (nextPendingOver) {
            // Helper was turned off with >= 3 tides spent while this tide was running:
            // now that the tide's remaining time finished, run the normal 1.6 s out-of-hearts ending.
            nextPendingOver = false;
            const result = reef3DResult(round)!;
            nextStage = {
              kind: "ending",
              reason: "over",
              phase: "hold",
              remainingMs: REEF_3D_OVER_HOLD_MS,
              settleMs: REEF_3D_OVER_SETTLE_MS,
              snapshot: {
                board: round.board,
                appearance: round.appearance,
                fish: round.fish,
                pieces: round.pieces,
                holdHearts: 0,
              },
            };
            events.push({
              kind: "ending-start",
              at: nextPlayTime,
              reason: "over",
              durationMs: REEF_3D_OVER_LOCK_MS,
              result,
            });
          } else {
            nextStage = { kind: "playing" };
            nextTrayBud = { remainingMs: REEF_3D_TRAY_BUD_MS, durationMs: REEF_3D_TRAY_BUD_MS };
            events.push({ kind: "tray-bud-start", at: nextPlayTime, durationMs: REEF_3D_TRAY_BUD_MS });
          }
        }
      } else {
        nextStage = { ...nextStage, remainingMs: left };
      }
    } else if (nextStage.kind === "ending") {
      const left = nextStage.remainingMs - delta;
      if (left <= 0) {
        if (nextStage.reason === "over" && nextStage.phase === "hold") {
          events.push({
            kind: "over-settle-start",
            at: nextPlayTime,
            durationMs: nextStage.settleMs,
          });
          nextStage = {
            kind: "ending",
            reason: "over",
            phase: "settle",
            remainingMs: nextStage.settleMs,
            snapshot: nextStage.snapshot,
          };
        } else {
          const reason = nextStage.reason;
          nextStage = { kind: "ended", reason };
          events.push({
            kind: "result-ready",
            at: nextPlayTime,
            reason,
            result: reef3DResult(round)!,
          });
        }
      } else {
        nextStage = { ...nextStage, remainingMs: left };
      }
    }

    timeline = {
      ...timeline,
      playTimeMs: nextPlayTime,
      stage: nextStage,
      pendingOver: nextPendingOver,
      clear: nextClear,
      trayBud: nextTrayBud,
      floatHomes: nextFloatHomes,
    };
  }

  return timeline === runtime.timeline && round === runtime.round ? runtime : { round, timeline };
}

/**
 * Pure deterministic reducer for the full Reef 3D runtime (saved round + timeline beside it).
 * Returns the next runtime state and an ordered list of events. When an input has no effect,
 * returns the exact same `runtime` object and an empty event list.
 */
export function reduceReef3DRuntime(
  runtime: Reef3DRuntime,
  input: Reef3DRuntimeInput,
): { readonly state: Reef3DRuntime; readonly events: Reef3DEvent[] } {
  const events: Reef3DEvent[] = [];
  if (!input || typeof input !== "object") return { state: runtime, events };

  const { round, timeline } = runtime;
  const at = timeline.playTimeMs;

  switch (input.type) {
    case "step": {
      if (
        typeof input.ms !== "number" ||
        !Number.isInteger(input.ms) ||
        input.ms < 0 ||
        timeline.playTimeMs + input.ms > Number.MAX_SAFE_INTEGER
      ) {
        return { state: runtime, events };
      }
      return { state: advanceTimeline(runtime, input.ms, events), events };
    }

    case "pause": {
      if (timeline.paused) return { state: runtime, events };
      let floatHomes = timeline.floatHomes;
      if (timeline.drag !== null) {
        const slot = timeline.drag.slot;
        floatHomes = upsertFloatHome(floatHomes, slot);
        events.push({ kind: "drag-cancelled", at, slot });
        events.push({ kind: "float-home-start", at, slot, durationMs: REEF_3D_FLOAT_HOME_MS });
      }
      events.push({ kind: "paused", at });
      return {
        state: {
          round,
          timeline: {
            ...timeline,
            paused: true,
            drag: null,
            floatHomes,
          },
        },
        events,
      };
    }

    case "resume": {
      if (!timeline.paused) return { state: runtime, events };
      events.push({ kind: "resumed", at });
      // If Helper was turned off with >= 3 tides spent while paused (and no tide is running),
      // start the normal 1.6 s out-of-hearts ending now that the Pause sheet has closed.
      if (timeline.pendingOver && timeline.stage.kind === "playing") {
        const result = reef3DResult(round)!;
        events.push({
          kind: "ending-start",
          at,
          reason: "over",
          durationMs: REEF_3D_OVER_LOCK_MS,
          result,
        });
        return {
          state: {
            round,
            timeline: {
              ...timeline,
              paused: false,
              pendingOver: false,
              stage: {
                kind: "ending",
                reason: "over",
                phase: "hold",
                remainingMs: REEF_3D_OVER_HOLD_MS,
                settleMs: REEF_3D_OVER_SETTLE_MS,
                snapshot: {
                  board: round.board,
                  appearance: round.appearance,
                  fish: round.fish,
                  pieces: round.pieces,
                  holdHearts: 0,
                },
              },
            },
          },
          events,
        };
      }
      const resumedTimeline = flushPendingEndingStart(round, { ...timeline, paused: false }, events);
      return {
        state: {
          round,
          timeline: resumedTimeline,
        },
        events,
      };
    }

    case "helper": {
      // During a finished/ending round (win, out-of-hearts, or stopped), the Pause-sheet Helper switch
      // only updates the profile default for new rounds; this finished round stays completely untouched.
      if (round.status !== "playing") return { state: runtime, events };
      // Outside Pause, input is ignored during locks.
      if (!timeline.paused && timeline.stage.kind !== "playing") return { state: runtime, events };
      const nextRound = applyReef3DHelper(round, input.enabled);
      if (nextRound === round) return { state: runtime, events };

      events.push({
        kind: "helper-changed",
        at,
        enabled: nextRound.helper,
        hearts: nextRound.hearts,
      });

      if (nextRound.status === "over") {
        // Off with >= 3 tides spent always ends through the normal 1.6 s ending (never 0 ms):
        // - If paused or a tide is still running, defer the 1.6 s ending (`pendingOver: true`) so
        //   nothing plays under Pause and any in-progress tide finishes its remaining time first.
        // - Otherwise (unpaused, playing), enter the 1.6 s ending immediately.
        if (timeline.paused || timeline.stage.kind === "tide") {
          return {
            state: {
              round: nextRound,
              timeline: {
                ...timeline,
                drag: null,
                pendingOver: true,
              },
            },
            events,
          };
        }

        const result = reef3DResult(nextRound)!;
        events.push({
          kind: "ending-start",
          at,
          reason: "over",
          durationMs: REEF_3D_OVER_LOCK_MS,
          result,
        });
        return {
          state: {
            round: nextRound,
            timeline: {
              ...timeline,
              drag: null,
              pendingOver: false,
              stage: {
                kind: "ending",
                reason: "over",
                phase: "hold",
                remainingMs: REEF_3D_OVER_HOLD_MS,
                settleMs: REEF_3D_OVER_SETTLE_MS,
                snapshot: {
                  board: nextRound.board,
                  appearance: nextRound.appearance,
                  fish: nextRound.fish,
                  pieces: nextRound.pieces,
                  holdHearts: 0,
                },
              },
            },
          },
          events,
        };
      }

      return { state: { round: nextRound, timeline }, events };
    }

    case "pick": {
      if (timeline.paused || timeline.stage.kind !== "playing") return { state: runtime, events };
      if (timeline.drag !== null) return { state: runtime, events };
      if (!Number.isInteger(input.slot) || input.slot < 0 || input.slot >= round.pieces.length) {
        return { state: runtime, events };
      }
      if (!round.pieces[input.slot]) return { state: runtime, events };

      events.push({ kind: "pick", at, slot: input.slot });
      return {
        state: {
          round,
          timeline: {
            ...timeline,
            drag: { slot: input.slot, helper: round.helper },
            floatHomes: removeFloatHome(timeline.floatHomes, input.slot),
          },
        },
        events,
      };
    }

    case "cancel-drag": {
      if (timeline.paused || timeline.stage.kind !== "playing" || timeline.drag === null) {
        return { state: runtime, events };
      }
      const slot = timeline.drag.slot;
      events.push({ kind: "drag-cancelled", at, slot });
      events.push({ kind: "float-home-start", at, slot, durationMs: REEF_3D_FLOAT_HOME_MS });
      return {
        state: {
          round,
          timeline: {
            ...timeline,
            drag: null,
            floatHomes: upsertFloatHome(timeline.floatHomes, slot),
          },
        },
        events,
      };
    }

    case "finish": {
      if (timeline.paused || timeline.stage.kind !== "playing") return { state: runtime, events };
      if (round.status !== "playing" || round.level !== "endless") return { state: runtime, events };

      const nextRound: Reef3DState = { ...round, status: "stopped" };
      const result = reef3DResult(nextRound)!;

      let floatHomes = timeline.floatHomes;
      if (timeline.drag !== null) {
        const slot = timeline.drag.slot;
        floatHomes = upsertFloatHome(floatHomes, slot);
        events.push({ kind: "drag-cancelled", at, slot });
        events.push({ kind: "float-home-start", at, slot, durationMs: REEF_3D_FLOAT_HOME_MS });
      }

      const clearInFlightMs = timeline.clear ? timeline.clear.remainingMs : 0;
      if (clearInFlightMs > 0) {
        events.push({
          kind: "ending-start",
          at,
          reason: "stopped",
          durationMs: clearInFlightMs,
          result,
        });
        return {
          state: {
            round: nextRound,
            timeline: {
              ...timeline,
              drag: null,
              floatHomes,
              stage: {
                kind: "ending",
                reason: "stopped",
                remainingMs: clearInFlightMs,
                durationMs: clearInFlightMs,
              },
            },
          },
          events,
        };
      }

      events.push({ kind: "ending-start", at, reason: "stopped", durationMs: 0, result });
      events.push({ kind: "result-ready", at, reason: "stopped", result });
      return {
        state: {
          round: nextRound,
          timeline: {
            ...timeline,
            drag: null,
            floatHomes,
            stage: { kind: "ended", reason: "stopped" },
          },
        },
        events,
      };
    }

    case "place": {
      if (timeline.paused || timeline.stage.kind !== "playing") return { state: runtime, events };
      if (!Number.isInteger(input.slot) || input.slot < 0 || input.slot >= round.pieces.length) {
        return { state: runtime, events };
      }
      if (!round.pieces[input.slot]) return { state: runtime, events };
      if (timeline.drag !== null && timeline.drag.slot !== input.slot) {
        return { state: runtime, events };
      }

      const helperForDrop = timeline.drag !== null ? timeline.drag.helper : round.helper;
      const settled = settleReef3DDrop(round, input.slot, input.row, input.col, helperForDrop);

      if (!settled) {
        // Invalid drop: silent 90 ms float home with zero input lockout and unchanged round.
        events.push({
          kind: "float-home-start",
          at,
          slot: input.slot,
          durationMs: REEF_3D_FLOAT_HOME_MS,
        });
        return {
          state: {
            round,
            timeline: {
              ...timeline,
              drag: null,
              floatHomes: upsertFloatHome(timeline.floatHomes, input.slot),
            },
          },
          events,
        };
      }

      const { nextState, preview, refilled, outcome, tideSnapshot, overSnapshot } = settled;
      events.push({
        kind: "place",
        at,
        slot: input.slot,
        row: preview.row,
        col: preview.col,
        cells: preview.cells,
        forgiven: preview.forgiven,
        points: preview.points,
        streak: preview.nextStreak,
        cleanReef: preview.cleanReef,
      });

      let nextClear = timeline.clear;
      if (preview.clear.count > 0) {
        const durationMs = preview.cleanReef ? REEF_3D_CLEAN_REEF_MS : REEF_3D_CLEAR_MS;
        const remainingMs = nextClear ? Math.max(nextClear.remainingMs, durationMs) : durationMs;
        nextClear = {
          remainingMs,
          durationMs,
          rows: preview.clear.rows,
          cols: preview.clear.cols,
          cells: preview.clear.cells,
          freedFish: preview.clear.freedFish,
          cleanReef: preview.cleanReef,
        };
        events.push({
          kind: "clear-start",
          at,
          rows: preview.clear.rows,
          cols: preview.clear.cols,
          cells: preview.clear.cells,
          freedFish: preview.clear.freedFish,
          cleanReef: preview.cleanReef,
          durationMs,
        });
      }

      let nextTrayBud = timeline.trayBud;
      let nextStage: Reef3DStage = timeline.stage;

      if (outcome === "cleared") {
        const result = reef3DResult(nextState)!;
        nextStage = {
          kind: "ending",
          reason: "cleared",
          remainingMs: REEF_3D_WIN_LOCK_MS,
          durationMs: REEF_3D_WIN_LOCK_MS,
        };
        events.push({
          kind: "ending-start",
          at,
          reason: "cleared",
          durationMs: REEF_3D_WIN_LOCK_MS,
          result,
        });
      } else if (outcome === "tide" && tideSnapshot) {
        nextStage = {
          kind: "tide",
          phase: "hold",
          remainingMs: REEF_3D_TIDE_HOLD_MS,
          washMs: REEF_3D_TIDE_WASH_MS,
          snapshot: tideSnapshot,
        };
        events.push({
          kind: "tide-hold-start",
          at,
          durationMs: REEF_3D_TIDE_HOLD_MS,
          totalLockMs: REEF_3D_TIDE_LOCK_MS,
        });
      } else if (outcome === "over" && overSnapshot) {
        const result = reef3DResult(nextState)!;
        nextStage = {
          kind: "ending",
          reason: "over",
          phase: "hold",
          remainingMs: REEF_3D_OVER_HOLD_MS,
          settleMs: REEF_3D_OVER_SETTLE_MS,
          snapshot: overSnapshot,
        };
        events.push({
          kind: "ending-start",
          at,
          reason: "over",
          durationMs: REEF_3D_OVER_LOCK_MS,
          result,
        });
      } else if (refilled) {
        nextTrayBud = {
          remainingMs: REEF_3D_TRAY_BUD_MS,
          durationMs: REEF_3D_TRAY_BUD_MS,
        };
        events.push({
          kind: "tray-bud-start",
          at,
          durationMs: REEF_3D_TRAY_BUD_MS,
        });
      }

      return {
        state: {
          round: nextState,
          timeline: {
            ...timeline,
            stage: nextStage,
            drag: null,
            clear: nextClear,
            trayBud: nextTrayBud,
            floatHomes: removeFloatHome(timeline.floatHomes, input.slot),
          },
        },
        events,
      };
    }

    default:
      return { state: runtime, events };
  }
}

/** Advances the runtime engine by `ms` whole milliseconds. */
export function stepReef3DRuntime(
  runtime: Reef3DRuntime,
  ms: number,
): { readonly state: Reef3DRuntime; readonly events: Reef3DEvent[] } {
  return reduceReef3DRuntime(runtime, { type: "step", ms });
}
