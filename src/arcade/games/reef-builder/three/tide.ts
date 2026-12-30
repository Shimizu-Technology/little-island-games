import { BOARD_SIZE } from "../play/corals";
import type { ReefStageLayout } from "./view";

const ENTRY = -0.62;
const EXIT = BOARD_SIZE + 1.95;
const SAMPLES_PER_ROW = 4;
export const REEF_TIDE_STRIPS = BOARD_SIZE * SAMPLES_PER_ROW;
export const REEF_TIDE_BUBBLE_COUNT = 5;

// Across the travelling water, in spaces relative to the foam crest. The first stop anchors the body to the bank.
export const REEF_TIDE_STOPS = [
  { offset: 0, color: "#40B5C7", alpha: 0.16 },
  { offset: -1.3, color: "#429FD8", alpha: 0.22 },
  { offset: -0.55, color: "#53B9DD", alpha: 0.27 },
  { offset: -0.25, color: "#8BDFE4", alpha: 0.36 },
  { offset: -0.065, color: "#D9FAF0", alpha: 0.62 },
  { offset: 0.11, color: "#EEFFF6", alpha: 0.57 },
  { offset: 0.27, color: "#B5ECE9", alpha: 0 },
] as const;

type TideLayout = Pick<ReefStageLayout, "board" | "orientation" | "cell">;

/** Crest distance from the entering side, in spaces. The same crest carries the coral and draws the foam. */
export function reefTideFront(progress: number, row: number): number {
  const phase = row / BOARD_SIZE * 2 * Math.PI;
  return ENTRY + (EXIT - ENTRY) * progress + 0.4 * Math.sin(phase * 1.5) + 0.16 * Math.sin(phase * 3 + 0.35);
}

/** Only the water behind the crest can carry a coral. `row` and `col` name the cell's top-left edge. */
export function reefTideRoll(progress: number, row: number, col: number, direction: -1 | 1) {
  const entry = direction === 1 ? col : BOARD_SIZE - 1 - col;
  const travelled = Math.max(0, reefTideFront(progress, row + 0.5) - entry);
  const push = Math.min(1, travelled / (EXIT - 0.2 - entry));
  return { col: col + direction * (BOARD_SIZE - entry + 0.35) * push, size: 1 - 0.55 * push };
}

const waterX = (layout: TideLayout, travel: number) =>
  layout.board.x + (layout.orientation === "sideways" ? BOARD_SIZE - travel : travel) * layout.cell;
const drain = (progress: number) => Math.min(1, (1 - progress) / 0.24);

/** Screen-space water strips. The body fills behind the foam, then drains as it leaves. */
export function reefTideWater(layout: TideLayout, progress: number, still: boolean, washedRows: readonly number[] = []) {
  if (progress <= 0 || progress >= 1) return null;
  const { board, cell } = layout;
  const stillAlpha = 0.18 * Math.min(1, progress / 0.18, (1 - progress) / 0.32);
  return Array.from({ length: REEF_TIDE_STRIPS + 1 }, (_, rowIndex) => {
    const row = rowIndex / SAMPLES_PER_ROW;
    const front = reefTideFront(progress, row);
    const y = board.y + row * cell;
    const wash = Math.max(0, ...washedRows.map(r => 1 - Math.abs(row - r - 0.5) / 0.65));
    return REEF_TIDE_STOPS.map(({ offset, alpha, color }, stop) => {
      if (still) return { x: board.x + board.width * stop / (REEF_TIDE_STOPS.length - 1), y, alpha: stillAlpha, color: REEF_TIDE_STOPS[0].color };
      const travel = stop === 0 ? 0 : Math.max(0, Math.min(BOARD_SIZE, front + offset));
      const opacity = (stop <= 2 ? alpha + 0.12 * wash : alpha) * drain(progress);
      return { x: waterX(layout, travel), y, alpha: opacity, color };
    });
  });
}

/** Small foam bubbles just behind the crest, in screen points. No moving detail in the still tint. */
export function reefTideBubbles(layout: TideLayout, progress: number, still: boolean) {
  return Array.from({ length: REEF_TIDE_BUBBLE_COUNT }, (_, i) => {
    if (still) return { x: layout.board.x, y: layout.board.y, radius: 0, alpha: 0 };
    const row = 0.85 + i * 1.55 + 0.14 * Math.sin(Math.PI * progress);
    const edge = reefTideFront(progress, row);
    const travel = edge - 0.5 - 0.29 * (i % 3);
    const radius = layout.cell * (0.055 + 0.03 * (i % 3));
    const x = waterX(layout, travel);
    const y = layout.board.y + row * layout.cell;
    const alpha = travel > 0.15 && travel < BOARD_SIZE - 0.15 ? 0.48 * drain(progress) : 0;
    return { x, y, radius, alpha };
  });
}
