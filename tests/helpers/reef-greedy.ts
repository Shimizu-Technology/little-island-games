/**
 * A greedy one-step chooser for Reef Builder 3D engine tests: the legal move that clears the most lines, then frees the
 * most fish, then scores the most, the first such in `legalReef3DMoves` order. It is a test bot only. Helper's
 * "Show a fit" uses the planning bot (`showReef3DFit` in play/hint.ts, RB1.08); this is the engine's old one-step
 * hint rule, kept here when RB1.12 took it out of the engine, so the tests that drove rounds with it (and the replay
 * digest that hashes its choices) play exactly the same drops. The engine has no such export any more.
 */
import {
  legalReef3DMoves,
  previewReef3DPlacement,
  type Reef3DMove,
  type Reef3DPlacementPreview,
} from "../../src/arcade/games/reef-builder/play/engine3d";
import type { Reef3DState } from "../../src/arcade/games/reef-builder/play/state";

export function greedyReef3DMove(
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
