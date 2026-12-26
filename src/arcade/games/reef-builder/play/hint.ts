/**
 * Helper's "Show a fit" hint chooser for Reef Builder 3D (RB1.08, #582).
 *
 * Pure function of the current round state that delegates directly to the shared
 * deterministic planning bot (`planReef3DTray` in `bot.ts`) and returns its exact
 * first move for the current tray:
 * - In Worlds 1–6 and Free Play: returns the tray coral and board spot chosen as the
 *   first step of the planning bot's best full-tray sequence.
 * - In Make Ten Reef: returns a number and space that make ten whenever any legal
 *   ten-maker exists in the current tray (which is also the planning bot's own first
 *   move), and otherwise the planning bot's choice; never returns a past-ten refusal.
 * - Returns `null` when the round is not playing or no tray coral fits anywhere.
 *
 * Zero screen, store, renderer, `choose.ts` or 2D-game imports. Never reads a clock or
 * uses unseeded randomness.
 */
import { type Reef3DPlacementPreview } from "./engine3d";
import { type Reef3DState } from "./state";
import {
  planReef3DTray,
  realReef3DEngine,
  type Reef3DBotEngine,
  type Reef3DBotMove,
} from "./bot";

export type Reef3DFitHint = Reef3DBotMove & {
  /** Exact placement, clear and score preview from the real pure engine. */
  readonly preview: Reef3DPlacementPreview;
};

/**
 * Pure "Show a fit" chooser: returns the planning bot's own first move for the current
 * tray (`slot`, `row`, `col`, `space`, and engine `preview`), or `null` when the round is
 * not playing or no tray coral fits anywhere on the reef.
 */
export function showReef3DFit(
  state: Reef3DState,
  engine: Reef3DBotEngine = realReef3DEngine,
): Reef3DFitHint | null {
  if (state.status !== "playing") return null;

  const plan = planReef3DTray(state, engine);
  if (plan.moves.length === 0) return null;

  const first = plan.moves[0];
  const piece = state.pieces[first.slot];
  if (!piece) return null;

  const preview = engine.preview(state, piece, first.row, first.col, false);
  if (!preview) return null;

  return {
    slot: first.slot,
    row: preview.row,
    col: preview.col,
    space: first.space,
    preview,
  };
}
