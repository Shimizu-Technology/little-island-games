import { WALL_THICK } from './pieces';
import { HOLD_COLS, harborCameraPose, type HarborFraming } from './view';

/**
 * Where the dock stands: a deck across the top of the hold in portrait, and a timber pier on the left in landscape.
 * The harbor builds it from these numbers, and the scenery keeps clear of it with the same ones.
 */

/** Dock posts stand this far apart (cells); each of the two rows holds at most this many (Poko's post takes one slot of the pool's 24). */
export const PILING_STEP = 2.4;
export const DOCK_PILINGS_PER_ROW = 11;
/** The pier in landscape ends just outside the hold's wall: this far outside its cells. */
const PIER_END = WALL_THICK + 0.3;

/** The deck's left and right ends in world x. */
export function dockSpan(f: HarborFraming): { readonly left: number; readonly right: number } {
  const p = harborCameraPose(f);
  return { left: p.left - 2, right: f.orientation === 'portrait' ? p.right + 2 : -(HOLD_COLS / 2 + PIER_END) };
}

/** World x of each dock post in a row; a very wide window spaces them out to fit the pool. */
export function pilingXs(f: HarborFraming): number[] {
  const { left, right } = dockSpan(f), first = left + 1.2, last = right - 0.4, out: number[] = [];
  const step = Math.max(PILING_STEP, (last - first) / (DOCK_PILINGS_PER_ROW - 1));
  for (let i = 0, x = first; i < DOCK_PILINGS_PER_ROW && x <= last + 1e-6; i++, x = first + i * step) out.push(x);
  return out;
}

/** Screen x of each dock post (pt). */
export const dockPosts = (f: HarborFraming) => pilingXs(f).map(x => f.hold.x + f.hold.width / 2 + x * f.cell);
