/**
 * Single canonical rock-line clear rule for Reef Builder 3D.
 *
 * Rules, previews, hints, state validation and welcome-back settlement all call
 * `clearReefLines` directly so there is never a second copy of the clear logic.
 *
 * Behaviour:
 * - All 8 rows and all 8 columns are evaluated simultaneously against the board snapshot.
 * - Normal worlds & Free Play (no `targetSum`): a line clears when it contains at least one
 *   non-rock space and every non-rock space in it holds coral (`board[i] > 0`). Rocks stay in
 *   place and are never returned in `cells`.
 * - Make Ten (`targetSum` defined, e.g. 10): a line clears when its non-rock occupied spaces
 *   hold at least 2 numbers summing to exactly `targetSum`. Only occupied non-rock spaces clear.
 * - Crossing spaces appear once in `cells` (sorted ascending).
 * - Trapped fish on cleared coral spaces are reported once each in `freedFish` with their
 *   original board index preserved.
 */
import { BOARD_CELLS, BOARD_SIZE } from "./corals";
import {
  boardOccupancyBits,
  hasFullWorldLineBits,
  isMakeTenLineComplete,
  summarizeMakeTenLine,
} from "./rulesFast";

export type ReefClearOptions = {
  /** Permanent rock cell indices on the board (pass `[]` for rockless reefs). */
  readonly rocks: readonly number[];
  readonly targetSum?: number;
  readonly fish?: readonly number[];
};

export type ReefClearResult = {
  /** Cleared row indices (0..7), ascending. */
  readonly rows: number[];
  /** Cleared column indices (0..7), ascending. */
  readonly cols: number[];
  /** Total lines cleared (`rows.length + cols.length`). */
  readonly count: number;
  /** Unique cleared coral cell indices (0..63), ascending. Never includes rocks. */
  readonly cells: number[];
  /** Trapped fish freed by this clear, reported once each with their origin index preserved. */
  readonly freedFish: number[];
};

export type SettledReefClear = {
  readonly board: number[];
  readonly appearance: number[];
  readonly fish: number[];
  readonly clear: ReefClearResult;
  /** True when at least one line cleared, no `targetSum` is active, and zero coral remains on non-rock spaces. */
  readonly cleanReef: boolean;
};

/**
 * Finds all simultaneously completing rows and columns on an 8×8 reef board.
 * Does not mutate its inputs.
 */
export function clearReefLines(board: readonly number[], options: ReefClearOptions): ReefClearResult {
  const rockSet = new Set<number>(options.rocks);
  const targetSum = options.targetSum;
  const rows: number[] = [];
  const cols: number[] = [];
  const clearedSet = new Set<number>();

  if (board.length !== BOARD_CELLS) {
    return { rows: [], cols: [], count: 0, cells: [], freedFish: [] };
  }

  if (targetSum === undefined) {
    const occ = boardOccupancyBits(board, options.rocks);
    if (!hasFullWorldLineBits(occ.lo, occ.hi)) {
      return { rows: [], cols: [], count: 0, cells: [], freedFish: [] };
    }
  }

  if (targetSum !== undefined) {
    const mtRockSet = options.rocks.length > 0 ? rockSet : null;
    for (let i = 0; i < BOARD_SIZE; i++) {
      for (const axis of ["row", "col"] as const) {
        const line = summarizeMakeTenLine(board, mtRockSet, axis, i);
        if (isMakeTenLineComplete(line.count, line.sum, targetSum)) {
          if (axis === "col") cols.push(i);
          else rows.push(i);
          for (const idx of line.cells) clearedSet.add(idx);
        }
      }
    }
  } else {
    for (let i = 0; i < BOARD_SIZE; i++) {
      for (const vertical of [false, true]) {
        const coralCells: number[] = [];
        let nonRockCount = 0;

        for (let j = 0; j < BOARD_SIZE; j++) {
          const idx = vertical ? j * BOARD_SIZE + i : i * BOARD_SIZE + j;
          if (rockSet.has(idx)) continue;
          nonRockCount++;
          if (board[idx] > 0) coralCells.push(idx);
        }

        if (nonRockCount > 0 && coralCells.length === nonRockCount) {
          if (vertical) cols.push(i);
          else rows.push(i);
          for (const idx of coralCells) clearedSet.add(idx);
        }
      }
    }
  }

  const cells = [...clearedSet].sort((a, b) => a - b);
  const freedFish: number[] = [];
  if (options.fish && clearedSet.size > 0) {
    const seenFish = new Set<number>();
    for (const origin of options.fish) {
      if (clearedSet.has(origin) && !seenFish.has(origin)) {
        seenFish.add(origin);
        freedFish.push(origin);
      }
    }
  }

  return {
    rows,
    cols,
    count: rows.length + cols.length,
    cells,
    freedFish,
  };
}

/**
 * Applies `clearReefLines` to copies of `board`, `appearance` and `fish`, leaving rocks
 * untouched and never mutating its inputs.
 */
export function applyReefClear(
  board: readonly number[],
  appearance: readonly number[],
  fish: readonly number[],
  options: Omit<ReefClearOptions, "fish">,
): SettledReefClear {
  const clear = clearReefLines(board, { ...options, fish });
  const nextBoard = [...board];
  const nextAppearance = [...appearance];

  for (const idx of clear.cells) {
    nextBoard[idx] = 0;
    nextAppearance[idx] = -1;
  }

  const freedSet = new Set<number>(clear.freedFish);
  const nextFish = clear.freedFish.length > 0 ? fish.filter((origin) => !freedSet.has(origin)) : [...fish];

  const rockSet = new Set<number>(options.rocks);
  const cleanReef =
    options.targetSum === undefined &&
    clear.count > 0 &&
    nextBoard.every((value, idx) => rockSet.has(idx) || value === 0);

  return {
    board: nextBoard,
    appearance: nextAppearance,
    fish: nextFish,
    clear,
    cleanReef,
  };
}
