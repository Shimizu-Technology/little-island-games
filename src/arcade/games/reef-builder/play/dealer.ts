/**
 * Deterministic kind dealer for Reef Builder 3D (RB1.05 #579 + Make Ten number dealer RB1.06 #580).
 *
 * Worlds 1–6 and Free Play ("The tray and the kind dealer", spec steps 1–5):
 * 1. Draw three corals from the active pool using `nextRandom`.
 * 2. Prove via depth-first search (with canonical `clearReefLines` applied after each placement)
 *    that some ordering places all three corals. Stop at the first valid sequence found, or after
 *    at most 2,000 tried placements (unproved if capped).
 * 3. Retry up to 12 draws (at most 12 × 2,000 = 24,000 tried placements in one deal).
 * 4. If none of the 12 draws is proved and at least 3 spaces are open, deal three Polyps.
 * 5. Otherwise report `{ kind: "full" }` so the engine triggers a tide or out-of-hearts ending.
 *
 * Make Ten Reef ("The number dealer", spec lines 605–608):
 * - Whenever >= 3 spaces are open, proves every fresh 3-number tray placeable in some order
 *   using the same 2,000-placement / 12-draw DFS with `targetSum`.
 * - Guarantees at least one tray number can finish a 10-line whenever some number 1..9 could.
 * - After 12 failed draws (including with 1–2 open spaces when no draw clears enough room),
 *   falls back to three 1s, which fit any open space; returns `{ kind: "full" }` only when 0
 *   spaces are open (64 numbers).
 *
 * Pure deterministic module: zero screen, store, renderer, choose or 2D-game imports; never reads
 * a clock or uses unseeded randomness.
 */
import { nextRandom } from "../../../types";
import { clearReefLines } from "./clear";
import { BOARD_CELLS, BOARD_SIZE, CORALS, POLYP_INDEX, TRAY_SIZE } from "./corals";
import { MAKE_TEN_SUM } from "./levels3d";
import { canPlaceCoralAt, type Reef3DTrayPiece } from "./state";

/** Maximum number of seeded 3-coral draws attempted before falling back. */
export const KIND_DEALER_MAX_DRAWS = 12 as const;

/** Maximum tried placements explored by one DFS tray proof. */
export const KIND_DEALER_MAX_PLACEMENTS = 2_000 as const;

/** Hard upper bound on tried placements across a single kind-dealer call (12 × 2,000). */
export const KIND_DEALER_MAX_TOTAL_PLACEMENTS = KIND_DEALER_MAX_DRAWS * KIND_DEALER_MAX_PLACEMENTS;

/** Number range dealt on Make Ten Polyps (1..9). */
export const MAKE_TEN_MIN_VALUE = 1 as const;
export const MAKE_TEN_MAX_VALUE = 9 as const;
const MAKE_TEN_VALUE_COUNT = MAKE_TEN_MAX_VALUE - MAKE_TEN_MIN_VALUE + 1;

export type Reef3DTrayProofOptions = {
  /** Override max tried placements per proof (defaults to 2,000). */
  readonly maxPlacements?: number;
  /** Optional Make Ten line-sum target (omitted for Worlds 1–6 and Free Play). */
  readonly targetSum?: number;
};

export type Reef3DTrayProof = {
  /** True when some ordering of all non-null pieces can be placed with clears applied after each. */
  readonly placeable: boolean;
  /** Number of candidate placements explored by the DFS (always <= `maxPlacements`). */
  readonly triedPlacements: number;
  /** True when the search hit the tried-placement cap without proving placeability. */
  readonly capped: boolean;
};

export type KindDealResult =
  | {
      readonly kind: "dealt";
      readonly seed: number;
      readonly pieces: Reef3DTrayPiece[];
      /** Number of seeded draws attempted (1..12). */
      readonly draws: number;
      /** Cumulative placements explored across draws (always <= 24,000 with default limits). */
      readonly triedPlacements: number;
      /** True when all 12 draws failed proof and the 3-Polyp fallback was dealt. */
      readonly fallback: boolean;
    }
  | {
      readonly kind: "full";
      readonly seed: number;
      readonly draws: number;
      readonly triedPlacements: number;
    };

export function createPolypFallbackTray(): Reef3DTrayPiece[] {
  return Array.from({ length: TRAY_SIZE }, (_, slot) => ({
    shape: POLYP_INDEX,
    value: 1,
    color: slot + 1,
    source: "dealt" as const,
  }));
}

function drawPlainTray(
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

function countOpenSpaces(board: readonly number[]): number {
  let open = 0;
  for (let i = 0; i < board.length; i++) {
    if (board[i] === 0) open++;
  }
  return open;
}

/**
 * Depth-first search proving whether all non-null pieces in `pieces` can be placed on `board`
 * in some order, applying canonical `clearReefLines` after each placement.
 * Stops at the first valid sequence found, or once `maxPlacements` (default 2,000) tried
 * placements have been explored.
 */
export function proveReef3DTray(
  board: readonly number[],
  pieces: readonly (Pick<Reef3DTrayPiece, "shape" | "value"> | null)[],
  rocks: readonly number[],
  options: Reef3DTrayProofOptions = {},
): Reef3DTrayProof {
  if (board.length !== BOARD_CELLS) {
    return { placeable: false, triedPlacements: 0, capped: false };
  }

  const activePieces = pieces.filter(
    (piece): piece is Pick<Reef3DTrayPiece, "shape" | "value"> => piece !== null,
  );
  if (activePieces.length === 0) {
    return { placeable: true, triedPlacements: 0, capped: false };
  }

  const maxPlacements = Math.max(0, Math.floor(options.maxPlacements ?? KIND_DEALER_MAX_PLACEMENTS));
  const targetSum = options.targetSum;
  let triedPlacements = 0;
  let capped = false;

  const fullMask = (1 << activePieces.length) - 1;

  function search(currentBoard: readonly number[], remainingMask: number, remainingCount: number): boolean {
    // Deduplicate identical (shape, value) pieces at the same DFS level: trying either first is equivalent.
    const seenKeys = new Set<number>();

    for (let i = 0; i < activePieces.length; i++) {
      const bit = 1 << i;
      if ((remainingMask & bit) === 0) continue;

      const piece = activePieces[i];
      const coral = CORALS[piece.shape];
      if (!coral) return false;

      const dedupeKey = piece.shape * 16 + piece.value;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      const maxRow = BOARD_SIZE - coral.rows;
      const maxCol = BOARD_SIZE - coral.cols;

      for (let row = 0; row <= maxRow; row++) {
        for (let col = 0; col <= maxCol; col++) {
          let fits: boolean;
          if (targetSum === undefined) {
            // Fast path equivalent to `canPlaceCoralAt` without per-probe array allocation:
            // `row`/`col` are already clamped to `[0, BOARD_SIZE - coral.rows/cols]` and rocks hold
            // `ROCK_VALUE` (9 !== 0), so empty-space checks match `canPlaceCoralAt` identically.
            fits = true;
            for (let k = 0; k < coral.cells.length; k++) {
              const [dr, dc] = coral.cells[k];
              if (currentBoard[(row + dr) * BOARD_SIZE + (col + dc)] !== 0) {
                fits = false;
                break;
              }
            }
          } else {
            fits = canPlaceCoralAt(currentBoard, piece, row, col, rocks, targetSum);
          }

          if (!fits) continue;

          if (triedPlacements >= maxPlacements) {
            capped = true;
            return false;
          }
          triedPlacements++;

          if (remainingCount === 1) {
            return true;
          }

          const nextBoard = currentBoard.slice();
          for (let k = 0; k < coral.cells.length; k++) {
            const [dr, dc] = coral.cells[k];
            nextBoard[(row + dr) * BOARD_SIZE + (col + dc)] = piece.value;
          }

          const cleared = clearReefLines(nextBoard, { rocks, targetSum });
          if (cleared.cells.length > 0) {
            for (let k = 0; k < cleared.cells.length; k++) {
              nextBoard[cleared.cells[k]] = 0;
            }
          }

          if (search(nextBoard, remainingMask ^ bit, remainingCount - 1)) {
            return true;
          }
          if (capped) return false;
        }
      }
    }

    return false;
  }

  const placeable = search(board, fullMask, activePieces.length);
  return { placeable, triedPlacements, capped };
}

/**
 * Deals a fresh 3-coral tray using the kind dealer (spec steps 1–5):
 * draws up to 12 seeded trays from `0..poolSize - 1`, proves each with `proveReef3DTray`
 * (cap 2,000 placements per proof), falls back to three Polyps if >= 3 spaces are open,
 * and otherwise returns `{ kind: "full" }`.
 */
export function dealKindReef3DTray(
  board: readonly number[],
  seed: number,
  poolSize: number,
  rocks: readonly number[],
  options: Reef3DTrayProofOptions & { readonly maxDraws?: number } = {},
): KindDealResult {
  const maxDraws = Math.max(1, Math.floor(options.maxDraws ?? KIND_DEALER_MAX_DRAWS));
  let currentSeed = seed >>> 0;
  let totalTried = 0;

  for (let draw = 1; draw <= maxDraws; draw++) {
    const candidate = drawPlainTray(currentSeed, poolSize);
    currentSeed = candidate.seed;

    const proof = proveReef3DTray(board, candidate.pieces, rocks, options);
    totalTried += proof.triedPlacements;

    if (proof.placeable) {
      return {
        kind: "dealt",
        seed: currentSeed,
        pieces: candidate.pieces,
        draws: draw,
        triedPlacements: totalTried,
        fallback: false,
      };
    }
  }

  if (countOpenSpaces(board) >= TRAY_SIZE) {
    return {
      kind: "dealt",
      seed: currentSeed,
      pieces: createPolypFallbackTray(),
      draws: maxDraws,
      triedPlacements: totalTried,
      fallback: true,
    };
  }

  return {
    kind: "full",
    seed: currentSeed,
    draws: maxDraws,
    triedPlacements: totalTried,
  };
}

export type MakeTenDealOptions = Reef3DTrayProofOptions & {
  /** Override max draws before falling back to three 1s (defaults to 12). */
  readonly maxDraws?: number;
  /** Optional fixed value for slot 0 (used for Make Ten's opening 6). */
  readonly pinFirstValue?: number;
};

/** Fallback Make Ten tray after 12 failed draws: three Polyp 1s (each fits any open space). */
export function createMakeTenFallbackTray(): Reef3DTrayPiece[] {
  return createPolypFallbackTray();
}

/**
 * Returns the sorted unique Make Ten numbers (`1..9`) that can legally be placed on at least
 * one open space on `board` to complete a row or column summing to `targetSum` with `>= 2`
 * numbers, while keeping both the touched row and column sums `<= targetSum`.
 */
export function makeTenFinishingValues(
  board: readonly number[],
  rocks: readonly number[] = [],
  targetSum: number = MAKE_TEN_SUM,
): number[] {
  if (board.length !== BOARD_CELLS) return [];
  const rockSet = rocks.length > 0 ? new Set<number>(rocks) : null;

  const rowSum = new Array<number>(BOARD_SIZE).fill(0);
  const rowCount = new Array<number>(BOARD_SIZE).fill(0);
  const colSum = new Array<number>(BOARD_SIZE).fill(0);
  const colCount = new Array<number>(BOARD_SIZE).fill(0);

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const idx = r * BOARD_SIZE + c;
      if (rockSet?.has(idx)) continue;
      const val = board[idx];
      if (val > 0) {
        rowSum[r] += val;
        rowCount[r]++;
        colSum[c] += val;
        colCount[c]++;
      }
    }
  }

  const found = new Set<number>();
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const idx = r * BOARD_SIZE + c;
      if (board[idx] !== 0 || rockSet?.has(idx)) continue;

      const vRow = targetSum - rowSum[r];
      if (
        rowCount[r] >= 1 &&
        vRow >= MAKE_TEN_MIN_VALUE &&
        vRow <= MAKE_TEN_MAX_VALUE &&
        colSum[c] + vRow <= targetSum
      ) {
        found.add(vRow);
      }

      const vCol = targetSum - colSum[c];
      if (
        colCount[c] >= 1 &&
        vCol >= MAKE_TEN_MIN_VALUE &&
        vCol <= MAKE_TEN_MAX_VALUE &&
        rowSum[r] + vCol <= targetSum
      ) {
        found.add(vCol);
      }
    }
  }

  return [...found].sort((a, b) => a - b);
}

function drawMakeTenTray(
  seed: number,
  finishers: readonly number[],
  pinFirstValue?: number,
): { readonly seed: number; readonly pieces: Reef3DTrayPiece[] } {
  let nextSeed = seed >>> 0;
  const values: number[] = [0, 0, 0];

  const drawOneToNine = (): number => {
    let roll: number;
    [nextSeed, roll] = nextRandom(nextSeed);
    return MAKE_TEN_MIN_VALUE + Math.floor(roll * MAKE_TEN_VALUE_COUNT);
  };

  if (pinFirstValue !== undefined) {
    values[0] = pinFirstValue;
    if (finishers.length > 0 && !finishers.includes(pinFirstValue)) {
      let slotRoll: number;
      let valRoll: number;
      [nextSeed, slotRoll] = nextRandom(nextSeed);
      [nextSeed, valRoll] = nextRandom(nextSeed);
      const finisherSlot = 1 + Math.floor(slotRoll * (TRAY_SIZE - 1));
      values[finisherSlot] = finishers[Math.floor(valRoll * finishers.length)];
      for (let slot = 1; slot < TRAY_SIZE; slot++) {
        if (slot !== finisherSlot) values[slot] = drawOneToNine();
      }
    } else {
      for (let slot = 1; slot < TRAY_SIZE; slot++) {
        values[slot] = drawOneToNine();
      }
    }
  } else if (finishers.length > 0) {
    let slotRoll: number;
    let valRoll: number;
    [nextSeed, slotRoll] = nextRandom(nextSeed);
    [nextSeed, valRoll] = nextRandom(nextSeed);
    const finisherSlot = Math.floor(slotRoll * TRAY_SIZE);
    values[finisherSlot] = finishers[Math.floor(valRoll * finishers.length)];
    for (let slot = 0; slot < TRAY_SIZE; slot++) {
      if (slot !== finisherSlot) values[slot] = drawOneToNine();
    }
  } else {
    for (let slot = 0; slot < TRAY_SIZE; slot++) {
      values[slot] = drawOneToNine();
    }
  }

  const pieces: Reef3DTrayPiece[] = values.map((value, slot) => ({
    shape: POLYP_INDEX,
    value,
    color: slot + 1,
    source: "dealt",
  }));

  return { seed: nextSeed, pieces };
}

/**
 * Deterministic Make Ten number dealer (RB1.06, spec lines 605–608):
 * - Returns `{ kind: "full" }` only when 0 open spaces remain (64 numbers on the board).
 * - Draws up to 12 seeded 3-number trays (`1..9`), guaranteeing at least one number can finish
 *   a 10-line whenever `makeTenFinishingValues` is non-empty, and proves each tray placeable in
 *   some order via `proveReef3DTray` (default 2,000 tried placements per proof).
 * - If none of the 12 draws is proved (including when 1–2 spaces are open and no draw clears
 *   a line to open enough room), falls back to three 1s (`createMakeTenFallbackTray`), which
 *   always fit any open space.
 */
export function dealMakeTenReef3DTray(
  board: readonly number[],
  seed: number,
  rocks: readonly number[] = [],
  options: MakeTenDealOptions = {},
): KindDealResult {
  let currentSeed = seed >>> 0;
  if (board.length !== BOARD_CELLS || countOpenSpaces(board) === 0) {
    return { kind: "full", seed: currentSeed, draws: 0, triedPlacements: 0 };
  }

  const targetSum = options.targetSum ?? MAKE_TEN_SUM;
  const maxDraws = Math.max(1, Math.floor(options.maxDraws ?? KIND_DEALER_MAX_DRAWS));
  const finishers = makeTenFinishingValues(board, rocks, targetSum);
  let totalTried = 0;

  for (let draw = 1; draw <= maxDraws; draw++) {
    const candidate = drawMakeTenTray(currentSeed, finishers, options.pinFirstValue);
    currentSeed = candidate.seed;

    const proof = proveReef3DTray(board, candidate.pieces, rocks, {
      maxPlacements: options.maxPlacements,
      targetSum,
    });
    totalTried += proof.triedPlacements;

    if (proof.placeable) {
      return {
        kind: "dealt",
        seed: currentSeed,
        pieces: candidate.pieces,
        draws: draw,
        triedPlacements: totalTried,
        fallback: false,
      };
    }
  }

  return {
    kind: "dealt",
    seed: currentSeed,
    pieces: createMakeTenFallbackTray(),
    draws: maxDraws,
    triedPlacements: totalTried,
    fallback: true,
  };
}
