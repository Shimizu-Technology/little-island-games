/**
 * Canonical Reef Builder 3D round state shape and strict `validReef3DState`.
 *
 * Every 3D state carries the round's own starting rules (`pool`, `target`, `rocks`, `hearts`,
 * `helperHearts`, optional `targetSum`, and for Free Play `maxPool` and `poolStepLines`) so
 * a future level-table or Free Play retune never invalidates an in-progress `v1` device record.
 * Each tray slot records whether it was `dealt` by the 3D dealer (must belong to the active
 * coral pool) or `converted` from a v2 session (may be any of the 14 corals). Settled boards
 * must contain zero complete lines according to `clearReefLines`.
 */
import { validLevelId, type LevelId } from "../../../types";
import { clearReefLines } from "./clear";
import { BOARD_CELLS, BOARD_SIZE, CORAL_COUNT, CORALS, ROCK_VALUE, TRAY_SIZE } from "./corals";
import { endlessPoolAtLines, MAKE_TEN_SUM, REEF_3D_FREE_PLAY, type Reef3DLevel } from "./levels3d";

export const REEF_3D_STATE_VERSION = 1 as const;
export const REEF_3D_SCORE_CAP = 99_999_999;
export const REEF_3D_MAX_STREAK = 999;

export type Reef3DLevelId = LevelId | "endless";
export type Reef3DStatus = "playing" | "cleared" | "over" | "stopped";
export type Reef3DTraySource = "dealt" | "converted";

export type Reef3DRules = {
  /** Base coral pool size (1..14; 1 for Make Ten, 7 initial for Free Play). */
  readonly pool: number;
  /** Free Play maximum coral pool size (pool..14); present for `"endless"` only. */
  readonly maxPool?: number;
  /** Free Play lines cleared per pool growth step; present for `"endless"` only. */
  readonly poolStepLines?: number;
  /** Target lines to clear (positive integer for scored levels, null for Free Play). */
  readonly target: number | null;
  /** Permanent rock cell indices on the 8×8 board (0..63), unique. */
  readonly rocks: readonly number[];
  /** Hearts with Helper off (3 for worlds & Free Play, 0 for Make Ten). */
  readonly hearts: number;
  /** Hearts with Helper on (5 for worlds & Free Play, 0 for Make Ten). */
  readonly helperHearts: number;
  /** Sum target for Make Ten Reef (10); omitted for Worlds 1–6 and Free Play. */
  readonly targetSum?: typeof MAKE_TEN_SUM;
};

export type Reef3DTrayPiece = {
  /** Coral index in `CORALS` (0..13). */
  readonly shape: number;
  /** Cell value (1 in Worlds 1–6 and Free Play, 1..9 in Make Ten). */
  readonly value: number;
  /** Coral colour index (0..3). */
  readonly color: number;
  /** Per-slot provenance: `dealt` enforces active pool; `converted` allows all 14 corals. */
  readonly source: Reef3DTraySource;
};

export type Reef3DState = {
  readonly version: typeof REEF_3D_STATE_VERSION;
  readonly level: Reef3DLevelId;
  /** Round rules snapshotted at round start so future retunes never invalidate saved records. */
  readonly rules: Reef3DRules;
  /** 64 board cells: 0 empty, 1 coral (or 1..9 in Make Ten), 9 permanent rock. */
  readonly board: number[];
  /** 64 colour appearances: -1 for empty cells, 0..3 for occupied cells. */
  readonly appearance: number[];
  /** Unique board indices (0..63) of trapped fish on non-rock coral spaces. */
  readonly fish: number[];
  /** Three tray slots, each null when placed. */
  readonly pieces: (Reef3DTrayPiece | null)[];
  /** Unsigned 32-bit PRNG state. */
  readonly seed: number;
  /** Current Helper setting for this round. */
  readonly helper: boolean;
  /** Latched true once Helper has been on at any point (or preserved from a helped v2 session). */
  readonly helped: boolean;
  /** Remaining hearts (0 in heartless modes; 0..maxHearts in hearted modes). */
  readonly hearts: number;
  /** Tides triggered so far in this round. */
  readonly tides: number;
  /** Current streak count (0..999; always 0 in Make Ten). */
  readonly streak: number;
  /** Consecutive non-clearing drops while streak > 0 (0..2; 3rd ends streak). */
  readonly emptyDrops: number;
  /** Drops placed so far. */
  readonly moves: number;
  /** Total lines cleared so far. */
  readonly lines: number;
  /** Total fish freed by cleared lines so far (counts toward dares). */
  readonly rescued: number;
  /** Cumulative score, capped at 99,999,999. */
  readonly score: number;
  /** Count of refused past-ten drops in Make Ten (0 outside Make Ten; kept separate from `helped`). */
  readonly pastTen: number;
  readonly status: Reef3DStatus;
  /** Unique coral cell indices cleared by the most recent drop or welcome-back clear. */
  readonly lastClear: number[];
  /** Unique freed fish origin indices from the most recent clear (subset of `lastClear`). */
  readonly lastFishCells: number[];
  /** Points awarded by the most recent drop or welcome-back clear. */
  readonly lastPoints: number;
};

const ALL_LINES = [0, 1, 2, 3, 4, 5, 6, 7] as const;
const EMPTY_ROCK_SET: ReadonlySet<number> = new Set();

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const hasExactKeys = (v: unknown, keys: readonly string[]): v is Record<string, unknown> =>
  isObject(v) && Object.keys(v).sort().join() === [...keys].sort().join();
const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/**
 * Validates that `board` and `appearance` are 64-cell arrays whose values and colour
 * indices match `rockSet` and `hasTargetSum`. Shared by `validReef3DState` and `fromSavedReef`.
 */
export function validReef3DBoardAndAppearance(
  board: unknown,
  appearance: unknown,
  rockSet: ReadonlySet<number>,
  hasTargetSum: boolean,
): board is number[] {
  if (!Array.isArray(board) || board.length !== BOARD_CELLS) return false;
  if (!Array.isArray(appearance) || appearance.length !== BOARD_CELLS) return false;
  for (let i = 0; i < BOARD_CELLS; i++) {
    const cell = board[i];
    const app = appearance[i];
    if (rockSet.has(i)) {
      if (cell !== ROCK_VALUE || !isInt(app, 0, 3)) return false;
    } else if (hasTargetSum) {
      if (!isInt(cell, 0, 9)) return false;
      if (cell > 0 ? !isInt(app, 0, 3) : app !== -1) return false;
    } else {
      if (cell !== 0 && cell !== 1) return false;
      if (cell > 0 ? !isInt(app, 0, 3) : app !== -1) return false;
    }
  }
  return true;
}

/**
 * Returns true when every checked row and column on `board` has a non-rock sum <= `targetSum`.
 * Shared by placement checks and settled-board validation.
 */
function lineSumsWithinTarget(
  board: readonly number[],
  targetSum: number,
  rockSet: ReadonlySet<number> = EMPTY_ROCK_SET,
  rows: readonly number[] = ALL_LINES,
  cols: readonly number[] = ALL_LINES,
): boolean {
  for (const r of rows) {
    let sum = 0;
    for (let c = 0; c < BOARD_SIZE; c++) {
      const idx = r * BOARD_SIZE + c;
      if (!rockSet.has(idx)) sum += board[idx];
    }
    if (sum > targetSum) return false;
  }
  for (const c of cols) {
    let sum = 0;
    for (let r = 0; r < BOARD_SIZE; r++) {
      const idx = r * BOARD_SIZE + c;
      if (!rockSet.has(idx)) sum += board[idx];
    }
    if (sum > targetSum) return false;
  }
  return true;
}

/** Builds the immutable rules snapshot stored inside a 3D round state for a level or Free Play. */
export function rulesForReef3DLevel(level: Reef3DLevel | "endless"): Reef3DRules {
  if (level === "endless") {
    return {
      pool: REEF_3D_FREE_PLAY.initialPool,
      maxPool: REEF_3D_FREE_PLAY.maxPool,
      poolStepLines: REEF_3D_FREE_PLAY.poolStepLines,
      target: null,
      rocks: [],
      hearts: REEF_3D_FREE_PLAY.hearts,
      helperHearts: REEF_3D_FREE_PLAY.helperHearts,
    };
  }
  return {
    pool: level.pool,
    target: level.target,
    rocks: [...level.rocks],
    hearts: level.hearts,
    helperHearts: level.helperHearts,
    ...(level.targetSum !== undefined ? { targetSum: level.targetSum } : {}),
  };
}

/** Active coral pool size for a 3D state's dealt slots, reading growth rules from the record itself. */
export function effectiveReef3DPool(
  level: Reef3DLevelId,
  rules: Pick<Reef3DRules, "pool" | "maxPool" | "poolStepLines">,
  lines: number,
): number {
  if (level !== "endless") return rules.pool;
  return endlessPoolAtLines(lines, rules.pool, rules.poolStepLines, rules.maxPool);
}

/**
 * Checks whether a coral piece can legally be placed at `(row, col)` on `board`,
 * enforcing board bounds, empty spaces, and Make Ten's `<= targetSum` line-sum rule.
 * Requires `rocks` explicitly so rock sentinels are never summed as numbers.
 */
export function canPlaceCoralAt(
  board: readonly number[],
  piece: Pick<Reef3DTrayPiece, "shape" | "value">,
  row: number,
  col: number,
  rocks: readonly number[],
  targetSum?: number,
): boolean {
  if (board.length !== BOARD_CELLS) return false;
  if (!Number.isInteger(row) || !Number.isInteger(col)) return false;
  const coral = CORALS[piece.shape];
  if (!coral) return false;

  const placed: [number, number][] = [];
  for (const [dr, dc] of coral.cells) {
    const r = row + dr;
    const c = col + dc;
    if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) return false;
    if (board[r * BOARD_SIZE + c] !== 0) return false;
    placed.push([r, c]);
  }

  if (targetSum !== undefined) {
    const next = [...board];
    const touchedRows = new Set<number>();
    const touchedCols = new Set<number>();
    for (const [r, c] of placed) {
      next[r * BOARD_SIZE + c] = piece.value;
      touchedRows.add(r);
      touchedCols.add(c);
    }
    const rockSet = rocks.length > 0 ? new Set<number>(rocks) : EMPTY_ROCK_SET;
    if (!lineSumsWithinTarget(next, targetSum, rockSet, [...touchedRows], [...touchedCols])) {
      return false;
    }
  }

  return true;
}

/** Returns true if at least one non-null piece in `pieces` has a legal placement on `board`. */
export function hasLegalReef3DMove(
  board: readonly number[],
  pieces: readonly (Pick<Reef3DTrayPiece, "shape" | "value"> | null)[],
  rocks: readonly number[],
  targetSum?: number,
): boolean {
  for (const piece of pieces) {
    if (!piece) continue;
    for (let row = 0; row < BOARD_SIZE; row++) {
      for (let col = 0; col < BOARD_SIZE; col++) {
        if (canPlaceCoralAt(board, piece, row, col, rocks, targetSum)) return true;
      }
    }
  }
  return false;
}

const STATE_KEYS = [
  "version",
  "level",
  "rules",
  "board",
  "appearance",
  "fish",
  "pieces",
  "seed",
  "helper",
  "helped",
  "hearts",
  "tides",
  "streak",
  "emptyDrops",
  "moves",
  "lines",
  "rescued",
  "score",
  "pastTen",
  "status",
  "lastClear",
  "lastFishCells",
  "lastPoints",
] as const;

const PIECE_KEYS = ["shape", "value", "color", "source"] as const;
const VALID_STATUSES: readonly Reef3DStatus[] = ["playing", "cleared", "over", "stopped"];

function validRules(v: unknown, level: Reef3DLevelId): v is Reef3DRules {
  if (!isObject(v)) return false;
  const isEndless = level === "endless";
  const isLearn = !isEndless && level.startsWith("learn-");
  const expectedKeys = isEndless
    ? ["pool", "maxPool", "poolStepLines", "target", "rocks", "hearts", "helperHearts"]
    : isLearn
      ? ["pool", "target", "rocks", "hearts", "helperHearts", "targetSum"]
      : ["pool", "target", "rocks", "hearts", "helperHearts"];
  if (!hasExactKeys(v, expectedKeys)) return false;

  if (!isInt(v.pool, 1, CORAL_COUNT)) return false;
  if (isLearn && v.pool !== 1) return false;

  if (isEndless) {
    if (!isInt(v.maxPool, v.pool, CORAL_COUNT)) return false;
    if (!isInt(v.poolStepLines, 1, 999)) return false;
    if (v.target !== null) return false;
  } else {
    if (!isInt(v.target, 1, 999)) return false;
  }

  if (isLearn && v.targetSum !== MAKE_TEN_SUM) return false;

  if (!Array.isArray(v.rocks) || v.rocks.length >= BOARD_CELLS) return false;
  if (!v.rocks.every((idx) => isInt(idx, 0, BOARD_CELLS - 1))) return false;
  if (new Set(v.rocks).size !== v.rocks.length) return false;
  if ((isEndless || isLearn) && v.rocks.length !== 0) return false;

  if (!isInt(v.hearts, 0, 10) || !isInt(v.helperHearts, 0, 10)) return false;
  if (isLearn) {
    // Allow heartless (0/0) or retuned hearted Make Ten rules, checking shape & range only.
    if (v.hearts === 0 ? v.helperHearts !== 0 : v.helperHearts < v.hearts) return false;
  } else {
    if (v.hearts < 1 || v.helperHearts < v.hearts) return false;
  }

  return true;
}

/**
 * Strict runtime validator for Reef Builder 3D round states.
 *
 * Validates solely against the round's embedded `rules` (never against `reef3DLevels` or
 * `REEF_3D_FREE_PLAY` equality) so future retunes never break an in-progress `v1` record.
 */
export function validReef3DState(v: unknown): v is Reef3DState {
  if (!hasExactKeys(v, STATE_KEYS)) return false;
  if (v.version !== REEF_3D_STATE_VERSION) return false;

  if (v.level !== "endless" && !validLevelId(v.level)) return false;
  const level = v.level as Reef3DLevelId;
  const isEndless = level === "endless";
  const isLearn = !isEndless && level.startsWith("learn-");

  if (!validRules(v.rules, level)) return false;
  const rules = v.rules;
  const hasTargetSum = rules.targetSum !== undefined;
  const rockSet = new Set<number>(rules.rocks);

  // Primitive counters & flags
  if (!isInt(v.seed, 0, 0xffffffff)) return false;
  if (typeof v.helper !== "boolean" || typeof v.helped !== "boolean") return false;
  if (v.helper && !v.helped) return false;
  if (!isInt(v.hearts, 0, 10)) return false;
  if (!isInt(v.tides, 0, REEF_3D_SCORE_CAP)) return false;
  if (!isInt(v.streak, 0, REEF_3D_MAX_STREAK)) return false;
  if (!isInt(v.emptyDrops, 0, 2)) return false;
  if (!isInt(v.moves, 0, REEF_3D_SCORE_CAP)) return false;
  if (!isInt(v.lines, 0, REEF_3D_SCORE_CAP)) return false;
  if (!isInt(v.rescued, 0, REEF_3D_SCORE_CAP)) return false;
  if (!isInt(v.score, 0, REEF_3D_SCORE_CAP)) return false;
  if (!isInt(v.pastTen, 0, REEF_3D_SCORE_CAP)) return false;
  if (!isInt(v.lastPoints, 0, REEF_3D_SCORE_CAP)) return false;
  if (typeof v.status !== "string" || !VALID_STATUSES.includes(v.status as Reef3DStatus)) return false;
  const status = v.status as Reef3DStatus;

  // Mode-specific invariants for streak, emptyDrops, pastTen
  if (isLearn) {
    if (v.streak !== 0 || v.emptyDrops !== 0) return false;
  } else {
    if (v.pastTen !== 0) return false;
    if (v.streak === 0 && v.emptyDrops !== 0) return false;
  }

  // Board & appearance (shared helper)
  if (!validReef3DBoardAndAppearance(v.board, v.appearance, rockSet, hasTargetSum)) return false;
  const board = v.board;

  // Make Ten settled board invariant: every row and column sum must be <= targetSum
  // (complete lines summing to targetSum with >= 2 numbers are caught by clearReefLines below).
  if (rules.targetSum !== undefined && !lineSumsWithinTarget(board, rules.targetSum, rockSet)) {
    return false;
  }

  // Settled board must contain zero complete lines under the canonical clear rule
  if (clearReefLines(board, { rocks: rules.rocks, targetSum: rules.targetSum }).count !== 0) return false;

  // Trapped fish: unique non-rock coral cells
  if (!Array.isArray(v.fish) || new Set(v.fish).size !== v.fish.length) return false;
  if (!v.fish.every((idx) => isInt(idx, 0, BOARD_CELLS - 1) && !rockSet.has(idx) && board[idx] > 0)) return false;

  // Last clear & freed fish metadata
  if (!Array.isArray(v.lastClear) || new Set(v.lastClear).size !== v.lastClear.length) return false;
  if (!v.lastClear.every((idx) => isInt(idx, 0, BOARD_CELLS - 1) && !rockSet.has(idx))) return false;
  const lastClearSet = new Set<number>(v.lastClear as number[]);
  if (!Array.isArray(v.lastFishCells) || new Set(v.lastFishCells).size !== v.lastFishCells.length) return false;
  if (!v.lastFishCells.every((idx) => isInt(idx, 0, BOARD_CELLS - 1) && lastClearSet.has(idx))) return false;

  // Tray pieces: Make Ten slots are always Polyps (dealt or converted); worlds & Free Play
  // enforce activePool on dealt slots while accepting all 14 corals on converted slots.
  if (!Array.isArray(v.pieces) || v.pieces.length !== TRAY_SIZE) return false;
  const activePool = effectiveReef3DPool(level, rules, v.lines);
  for (const slot of v.pieces) {
    if (slot === null) continue;
    if (!hasExactKeys(slot, PIECE_KEYS)) return false;
    if (slot.source !== "dealt" && slot.source !== "converted") return false;
    if (!isInt(slot.color, 0, 3)) return false;
    if (isLearn) {
      if (slot.shape !== 0 || !isInt(slot.value, 1, 9)) return false;
    } else {
      if (slot.value !== 1) return false;
      const maxShape = slot.source === "dealt" ? activePool - 1 : CORAL_COUNT - 1;
      if (!isInt(slot.shape, 0, maxShape)) return false;
    }
  }
  const pieces = v.pieces as (Reef3DTrayPiece | null)[];

  // Hearts, tides & status consistency driven by the record's own rules.hearts
  if (rules.hearts === 0) {
    if (v.hearts !== 0) return false;
    if (status === "over" || status === "stopped") return false;
    if (status === "cleared" && v.lines < rules.target!) return false;
    if (status === "playing" && v.lines >= rules.target!) return false;
  } else {
    const maxHearts = v.helper ? rules.helperHearts : rules.hearts;
    if (v.tides >= rules.hearts && !v.helped) return false;

    if (status === "over") {
      if (v.hearts !== 0) return false;
      if (v.tides < maxHearts - 1 || v.tides > rules.helperHearts - 1) return false;
      if (!isEndless && v.lines >= rules.target!) return false;
    } else {
      if (v.hearts < 1 || v.hearts !== maxHearts - v.tides) return false;
      if (status === "cleared") {
        if (isEndless || v.lines < rules.target!) return false;
      } else if (status === "stopped") {
        if (!isEndless) return false;
      } else if (!isEndless && v.lines >= rules.target!) {
        return false;
      }
    }
  }

  // Playing rounds must have at least one piece that legally fits on the board
  if (status === "playing") {
    if (!pieces.some((p) => p !== null)) return false;
    if (!hasLegalReef3DMove(board, pieces, rules.rocks, rules.targetSum)) return false;
  }

  return true;
}
