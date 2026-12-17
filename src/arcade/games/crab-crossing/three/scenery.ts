/**
 * Which world a row is drawn as, and how the light and the water ease between two worlds. Pure: a
 * level is one world from end to end; Endless moves on to the next world every 50 rows and starts
 * again after the last (spec: Endless). Rows keep their world for good, so a row never changes while
 * it is on screen: the next world simply arrives at the top of the view.
 */
import type { WorldId } from '../../../types';

export type Scenery = WorldId | 'endless';
/** Endless rows in each world. */
export const WORLD_ROWS = 50;
export const ENDLESS_WORLDS: readonly WorldId[] = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'];
/** The light and the water ease over this many rows to each side of their middle. */
export const EASE_ROWS = 4;
/** The light turns when about half the rows in view are the next world's: this far before its first row. */
export const LIGHT_LEAD = 5;

/** The worlds a scenery can show, in the order they arrive. */
export const sceneryWorlds = (s: Scenery): readonly WorldId[] => (s === 'endless' ? ENDLESS_WORLDS : [s]);
export const worldAtRow = (s: Scenery, row: number): WorldId =>
  s === 'endless' ? ENDLESS_WORLDS[Math.floor(Math.max(0, row) / WORLD_ROWS) % ENDLESS_WORLDS.length] : s;

/** `t` of the way from one world to the next: 0 is all `from`, 1 is all `to`. */
export type SceneryBlend = { from: WorldId; to: WorldId; t: number };
/** The blend at a decimal row, written into `out`. It is continuous: no row or frame jumps. */
export function blendAt(s: Scenery, row: number, out: SceneryBlend): SceneryBlend {
  const border = Math.round(row / WORLD_ROWS) * WORLD_ROWS;
  if (s !== 'endless' || border <= 0) {
    out.from = out.to = worldAtRow(s, row);
    out.t = 0;
    return out;
  }
  out.from = worldAtRow(s, border - 1);
  out.to = worldAtRow(s, border);
  const u = Math.min(1, Math.max(0, (row - border + EASE_ROWS) / (2 * EASE_ROWS)));
  out.t = u * u * (3 - 2 * u);
  return out;
}
/** How much of one world is in a blend, 0 to 1. */
export const shareOf = (b: Readonly<SceneryBlend>, world: WorldId) => (b.from === world ? 1 - b.t : 0) + (b.to === world ? b.t : 0);
