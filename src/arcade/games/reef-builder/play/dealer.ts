/**
 * Deterministic kind dealer for Reef Builder 3D (RB1.05, issue #579).
 *
 * Implements spec steps 1–5 ("The tray and the kind dealer"):
 * 1. Draw three corals from the active pool using `nextRandom`.
 * 2. Prove via depth-first search (with canonical `clearReefLines` applied after each placement)
 *    that some ordering places all three corals. Stop at the first valid sequence found, or after
 *    at most 2,000 tried placements (unproved if capped).
 * 3. Retry up to 12 draws (at most 12 × 2,000 = 24,000 tried placements in one deal).
 * 4. If none of the 12 draws is proved and at least 3 spaces are open, deal three Polyps.
 * 5. Otherwise report `{ kind: "full" }` so the engine triggers a tide or out-of-hearts ending.
 *
 * Pure deterministic module: zero screen, store, renderer, choose or 2D-game imports; never reads
 * a clock or uses unseeded randomness.
 */
import { nextRandom } from "../../../types";
import { clearReefLines } from "./clear";
import { BOARD_CELLS, BOARD_SIZE, CORALS, POLYP_INDEX, TRAY_SIZE } from "./corals";
import { canPlaceCoralAt, type Reef3DTrayPiece } from "./state";

/** Maximum number of seeded 3-coral draws attempted before falling back. */
export const KIND_DEALER_MAX_DRAWS = 12 as const;

/** Maximum tried placements explored by one DFS tray proof. */
export const KIND_DEALER_MAX_PLACEMENTS = 2_000 as const;

/** Hard upper bound on tried placements across a single kind-dealer call (12 × 2,000). */
export const KIND_DEALER_MAX_TOTAL_PLACEMENTS = KIND_DEALER_MAX_DRAWS * KIND_DEALER_MAX_PLACEMENTS;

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
