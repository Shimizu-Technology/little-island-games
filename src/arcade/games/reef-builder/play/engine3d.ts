/**
 * Reef Builder 3D pure core rules engine (part 1: RB1.04, issue #578).
 *
 * Pure deterministic rules for Worlds 1–6 (`w1-1`..`w6-8`) and Free Play (`"endless"`):
 * - deterministic board state creation on top of RB1.02's 14 corals, 3D level table and validator;
 * - 8×8 coral placement with symmetric half-space edge forgiveness (`Math.round` on fractional
 *   top-left in spaces; up to and including 0.5 space off any edge lands, past 0.5 does not);
 * - simultaneous line clearing at 0 ms via RB1.02's `applyReefClear` / `clearReefLines`
 *   (zero second copy of clear logic);
 * - trapped fish freeing (once per fish, origin kept) and next-fish arrival;
 * - streak tracking (up on clearing drop, holds through 2 non-clearing drops, ends on 3rd,
 *   displays from 2, capped at 999);
 * - scoring with multi-line, streak and Clean Reef bonuses capped at 99,999,999;
 * - Free Play pool growth (7 at 0 lines, +1 every 10 lines up to 14 at 70 lines).
 *
 * Zero screen, store, renderer, `choose.ts` or 2D-game imports. Never uses unseeded randomness or
 * reads a clock: randomness uses `nextRandom` and elapsed time is passed in through `stepReef3D`.
 *
 * Part-1 stand-ins owned by RB1.05 (#579): `dealReef3DTray` (plain uniform draw), `resolveFullReef`
 * (zero-time full-reef resolution so RB1.02's `validReef3DState` holds on every reachable state),
 * `reef3DResult`'s stars calculation, and immediate `finish`. RB1.05 replaces these with the kind
 * dealer, timed hold/tide/ending locks, Pause freeze and Helper forgiving drop / mid-round toggle.
 * Make Ten Reef (`learn-1`..`learn-8`) lands in RB1.06; the planning bot for "Show a fit" lands
 * in RB1.08.
 */
import { nextRandom, type ArcadeEngine, type ArcadeResult } from "../../../types";
import { applyReefClear, type ReefClearResult } from "./clear";
import {
  BOARD_CELLS,
  BOARD_SIZE,
  CORALS,
  POLYP_INDEX,
  ROCK_VALUE,
  TRAY_SIZE,
  W1_OPENING_CORALS,
} from "./corals";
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

export type Reef3DInput =
  | { readonly type: "place"; readonly slot: number; readonly row: number; readonly col: number }
  | { readonly type: "finish" }
  | { readonly type: "tick" };

export type Reef3DMove = {
  readonly slot: number;
  readonly row: number;
  readonly col: number;
};

export type Reef3DPlacementPreview = {
  /** Snapped integer top-left row on the 8×8 board (0..7). */
  readonly row: number;
  /** Snapped integer top-left column on the 8×8 board (0..7). */
  readonly col: number;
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
 * Part-1 stand-in owned by RB1.05 (#579): plain uniform 3-coral draw from `0..poolSize - 1`
 * using `nextRandom`, with colour following tray slot (`1, 2, 3`). Replaced by the kind dealer
 * in RB1.05.
 */
export function dealReef3DTray(
  seed: number,
  poolSize: number,
): { readonly seed: number; readonly pieces: Reef3DTrayPiece[] } {
  let nextSeed = seed >>> 0;
  const pieces: Reef3DTrayPiece[] = [];
  for (let slot = 0; slot < TRAY_SIZE; slot++) {
    let roll: number;
    [nextSeed, roll] = nextRandom(nextSeed);
    const shape = Math.floor(roll * poolSize);
    pieces.push({
      shape,
      value: 1,
      color: slot + 1,
      source: "dealt",
    });
  }
  return { seed: nextSeed, pieces };
}

function polypFallbackTray(): Reef3DTrayPiece[] {
  return Array.from({ length: TRAY_SIZE }, (_, slot) => ({
    shape: POLYP_INDEX,
    value: 1,
    color: slot + 1,
    source: "dealt" as const,
  }));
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
  for (const row of washedRows) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      const idx = row * BOARD_SIZE + col;
      if (!rockSet.has(idx) && nextBoard[idx] > 0) {
        nextBoard[idx] = 0;
        nextAppearance[idx] = -1;
      }
    }
  }

  const nextFish = fish.filter((idx) => !washedSet.has(Math.floor(idx / BOARD_SIZE)));
  return { board: nextBoard, appearance: nextAppearance, fish: nextFish, washedRows };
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
 *   trapped fish at space 57; World 1 deals its fixed opening tray (Trio across, Block 2×2, Nook └).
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
    const dealt = dealReef3DTray(initialSeed, rules.pool);
    nextSeed = dealt.seed;
    pieces = dealt.pieces;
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
 * Shared placement, clear and scoring preview used by both rules and hints.
 * Accepts fractional or integer top-left coordinates and applies symmetric 0.5-space edge
 * forgiveness before checking bounds, existing coral and rocks via `canPlaceCoralAt`, and
 * simultaneous clearing via RB1.02's `applyReefClear`. Returns `null` when illegal.
 */
export function previewReef3DPlacement(
  state: Reef3DState,
  piece: Pick<Reef3DTrayPiece, "shape" | "value" | "color">,
  row: number,
  col: number,
): Reef3DPlacementPreview | null {
  const snapped = snapDropSpot(piece, row, col);
  if (!snapped) return null;
  if (!canPlaceCoralAt(state.board, piece, snapped.row, snapped.col, state.rules.rocks, state.rules.targetSum)) {
    return null;
  }

  const coral = CORALS[piece.shape];
  const placedBoard = [...state.board];
  const placedAppearance = [...state.appearance];
  const cells: number[] = [];

  for (const [dr, dc] of coral.cells) {
    const idx = (snapped.row + dr) * BOARD_SIZE + (snapped.col + dc);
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
    row: snapped.row,
    col: snapped.col,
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
 * Interim one-step hint helper for part 1, built directly on `legalReef3DMoves` and
 * `previewReef3DPlacement` so hints and rules share the exact same placement, clear and scoring
 * engine. "Show a fit" uses the planning bot (RB1.08), which replaces this interim ranking.
 */
export function hintReef3DMove(
  state: Reef3DState,
): (Reef3DMove & { readonly preview: Reef3DPlacementPreview }) | null {
  if (state.status !== "playing") return null;
  let best: (Reef3DMove & { readonly preview: Reef3DPlacementPreview }) | null = null;
  for (const move of legalReef3DMoves(state)) {
    const piece = state.pieces[move.slot];
    if (!piece) continue;
    const preview = previewReef3DPlacement(state, piece, move.row, move.col);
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
 * Part-1 stand-in owned by RB1.05 (#579): resolves a full reef immediately (zero-time) using the
 * spec's tide/heart outcomes so every reachable state satisfies RB1.02's `validReef3DState`.
 * RB1.05 replaces the plain draw with the kind dealer and times the 0.6 s hold / 0.9 s tide /
 * 1.0 s settle phases.
 */
function resolveFullReef(state: Reef3DState): Reef3DState {
  if (state.hearts <= 1) {
    return {
      ...state,
      hearts: 0,
      status: "over",
    };
  }

  const washed = washFullestRows(state.board, state.appearance, state.fish, state.rules.rocks);
  const activePool = effectiveReef3DPool(state.level, state.rules, state.lines);
  const dealt = dealReef3DTray(state.seed, activePool);
  const pieces = hasLegalReef3DMove(washed.board, dealt.pieces, state.rules.rocks, state.rules.targetSum)
    ? dealt.pieces
    : polypFallbackTray();

  return {
    ...state,
    board: washed.board,
    appearance: washed.appearance,
    fish: washed.fish,
    pieces,
    seed: dealt.seed,
    hearts: state.hearts - 1,
    tides: state.tides + 1,
    streak: 0,
    emptyDrops: 0,
  };
}

/**
 * Pure deterministic reducer for Reef Builder 3D core rules.
 * Never mutates `state`; every reachable output state satisfies `validReef3DState`.
 */
export function reduceReef3D(state: Reef3DState, input: Reef3DInput): Reef3DState {
  if (!input || typeof input !== "object" || state.status !== "playing") return state;
  if (input.type === "tick") return state;
  // Part-1 stand-in owned by RB1.05 (#579): immediate Free Play Finish (RB1.05 sequences it after any clear in flight).
  if (input.type === "finish") {
    return state.level === "endless" ? { ...state, status: "stopped" } : state;
  }
  if (input.type !== "place" || !Number.isInteger(input.slot)) return state;
  if (input.slot < 0 || input.slot >= state.pieces.length) return state;

  const piece = state.pieces[input.slot];
  if (!piece) return state;

  const preview = previewReef3DPlacement(state, piece, input.row, input.col);
  if (!preview) return state;

  const nextLines = state.lines + preview.clear.count;
  const nextRescued = state.rescued + preview.clear.freedFish.length;
  const nextScore = Math.min(REEF_3D_SCORE_CAP, state.score + preview.points);
  const remainingPieces = state.pieces.map((p, i) => (i === input.slot ? null : p));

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
    return { ...next, status: "cleared" };
  }

  // Refill tray only when all 3 slots are empty, reading Free Play's active pool at `nextLines`.
  if (next.pieces.every((p) => p === null)) {
    const activePool = effectiveReef3DPool(next.level, next.rules, next.lines);
    const dealt = dealReef3DTray(next.seed, activePool);
    next = { ...next, seed: dealt.seed, pieces: dealt.pieces };
  }

  // If no remaining tray coral fits anywhere, resolve the full reef via the spec's tide/heart rule
  // so every reachable state strictly passes `validReef3DState`.
  if (!hasLegalReef3DMove(next.board, next.pieces, next.rules.rocks, next.rules.targetSum)) {
    next = resolveFullReef(next);
  }

  return next;
}

/**
 * Time-stepped entry point for deterministic simulation.
 * Part 1 has no timers, so `stepReef3D` ignores elapsed time `dt` and time-slicing invariance
 * holds by construction (RB1.05 introduces timed hold/tide/ending phases and tests slicing over them).
 */
export function stepReef3D(state: Reef3DState, input: Reef3DInput, dt: number): Reef3DState {
  void dt;
  return reduceReef3D(state, input);
}

/**
 * Computes the terminal `ArcadeResult` once the round has ended, or `null` while playing.
 * Star rules here are a part-1 stand-in owned by RB1.05 (#579) alongside tide and ending locks.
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
