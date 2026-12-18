/**
 * A garden as data (spec: Grid model, "What makes each world different"). The engine reads only
 * these numbers, so later worlds are new data, not new rules.
 */
import { opposite, type Direction } from "../../grid/rules";
import { ENDLESS_STEP_COUNT, ENDLESS_STEP_DROP, ENDLESS_STEP_EVERY, ENDLESS_STEP_START, HELPER_STEP } from "./tuning";

export { opposite, type Direction };
/** A square of the garden: shared contract terms. */
export type Square = { col: number; row: number };
export type ParadeGarden = {
  readonly cols: number;
  readonly rows: number;
  readonly hedges: readonly Square[];
  /** The brown tree snake's patrol row and length, or null for none. */
  readonly snake: { readonly row: number; readonly span: number } | null;
  /** Where the parade waits for the first swipe: Islander first, in a straight line, facing `direction`. */
  readonly start: { readonly body: readonly Square[]; readonly direction: Direction };
  /** A teaching first mango (World 1, level 1); otherwise the first mango is scattered. */
  readonly firstPickup: Square | null;
  /** Chicks to the nest; null in Endless, which never clears. */
  readonly target: number | null;
  /** Steady step time of a level in ms; null for Endless's chick-count curve. */
  readonly stepMs: number | null;
  /**
   * Clever Chicks only: the number or letter tiles to gather in order, and the pictured word on a
   * spelling level (null when counting). Absent in every arcade garden.
   */
  readonly learn?: { readonly sequence: readonly string[]; readonly word: string | null };
};

export const DELTA: Record<Direction, Square> = {
  up: { col: 0, row: -1 },
  right: { col: 1, row: 0 },
  down: { col: 0, row: 1 },
  left: { col: -1, row: 0 },
};
export const FOUR: readonly Direction[] = ["up", "right", "down", "left"];
export const toward = (a: Square, d: Direction): Square => ({ col: a.col + DELTA[d].col, row: a.row + DELTA[d].row });
export const same = (a: Square, b: Square) => a.col === b.col && a.row === b.row;
export const inside = (g: Pick<ParadeGarden, "cols" | "rows">, p: Square) => p.col >= 0 && p.row >= 0 && p.col < g.cols && p.row < g.rows;
export const manhattan = (a: Square, b: Square) => Math.abs(a.col - b.col) + Math.abs(a.row - b.row);
/** The direction from a to an orthogonal neighbour b, or null. */
export function heading(a: Square, b: Square): Direction | null {
  for (const d of FOUR) if (same(toward(a, d), b)) return d;
  return null;
}
export const holds = (cells: readonly Square[], p: Square) => cells.some((c) => same(c, p));
export const isHedge = (g: ParadeGarden, p: Square) => holds(g.hedges, p);

/** Base step time for the garden at this chick count, before Helper. Steady inside a level. */
export function baseStepMs(g: ParadeGarden, collected: number): number {
  if (g.stepMs !== null) return g.stepMs;
  return ENDLESS_STEP_START - ENDLESS_STEP_DROP * Math.min(ENDLESS_STEP_COUNT, Math.floor(collected / ENDLESS_STEP_EVERY));
}
export const stepMsFor = (g: ParadeGarden, collected: number, helper: boolean) => {
  const base = baseStepMs(g, collected);
  return helper ? Math.round(base * HELPER_STEP) : base;
};

/** Every open square, as squares not hedged. */
export function openSquares(g: ParadeGarden): Square[] {
  const out: Square[] = [];
  for (let row = 0; row < g.rows; row++) for (let col = 0; col < g.cols; col++) if (!isHedge(g, { col, row })) out.push({ col, row });
  return out;
}
