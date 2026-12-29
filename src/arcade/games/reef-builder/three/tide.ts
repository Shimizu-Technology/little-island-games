import { BOARD_SIZE } from "../play/corals";
import type { ReefStageLayout } from "./view";

const ENTRY = -0.25;
const EXIT = BOARD_SIZE + 1.95;
export const REEF_TIDE_STRIPS = BOARD_SIZE * 2;

// Across the travelling water, in spaces relative to the foam crest.
export const REEF_TIDE_STOPS = [
  { offset: -1.7, color: "#40B5C7", alpha: 0 },
  { offset: -1.25, color: "#40B5C7", alpha: 0.13 },
  { offset: -0.4, color: "#59CAD4", alpha: 0.2 },
  { offset: -0.17, color: "#91E3DD", alpha: 0.23 },
  { offset: -0.035, color: "#EEFFF6", alpha: 0.7 },
  { offset: 0.045, color: "#EEFFF6", alpha: 0.72 },
  { offset: 0.19, color: "#ADEDE5", alpha: 0 },
] as const;

/** Crest distance from the entering side, in spaces. The same crest carries the coral and draws the foam. */
export function reefTideFront(progress: number, row: number): number {
  return ENTRY + (EXIT - ENTRY) * progress + 0.18 * Math.sin((row / BOARD_SIZE) * 2 * Math.PI);
}

/** Only the water behind the crest can carry a coral. `row` and `col` name the cell's top-left edge. */
export function reefTideRoll(progress: number, row: number, col: number, direction: -1 | 1) {
  const entry = direction === 1 ? col : BOARD_SIZE - 1 - col;
  const travelled = Math.max(0, reefTideFront(progress, row + 0.5) - entry);
  const push = Math.min(1, travelled / (EXIT - 0.2 - entry));
  return { col: col + direction * (BOARD_SIZE - entry + 0.35) * push, size: 1 - 0.55 * push };
}

/** Screen-space water strip vertices. With reduced motion the footprint stays fixed and only its alpha changes. */
export function reefTideWater(layout: Pick<ReefStageLayout, "board" | "orientation" | "cell">, progress: number, still: boolean) {
  if (progress <= 0 || progress >= 1) return null;
  const { board, cell, orientation } = layout;
  const stillAlpha = 0.18 * Math.min(1, progress / 0.18, (1 - progress) / 0.32);
  return Array.from({ length: REEF_TIDE_STRIPS + 1 }, (_, rowIndex) => {
    const row = rowIndex / 2;
    const front = reefTideFront(progress, row);
    const y = board.y + row * cell;
    return REEF_TIDE_STOPS.map(({ offset, alpha, color }, stop) => {
      const travel = Math.max(0, Math.min(BOARD_SIZE, front + offset));
      const col = still ? BOARD_SIZE * stop / (REEF_TIDE_STOPS.length - 1) : orientation === "sideways" ? BOARD_SIZE - travel : travel;
      return { x: board.x + col * cell, y, alpha: still ? stillAlpha : alpha, color: still ? REEF_TIDE_STOPS[0].color : color };
    });
  });
}
