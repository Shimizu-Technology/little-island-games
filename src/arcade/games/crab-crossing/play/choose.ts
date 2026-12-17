/**
 * Which crab crossing a level plays. The six worlds and Endless play the 3D crossing; Number Lagoon
 * keeps the old board, cards and goals until its own ticket adds it here.
 * This set is the only switch: flipping a world is a one-line change.
 */
import type { ArcadeLevel, WorldId } from '../../../types';
import { crossingLevel, type CrossingLevel } from '../crossing/levels';

export const CROSSING_3D: ReadonlySet<WorldId | 'endless'> = new Set<WorldId | 'endless'>(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'endless']);

/** The new game's own level for this one, or null when the old board plays it. */
export function crossing3DLevel(level: Pick<ArcadeLevel, 'id' | 'world'>): CrossingLevel | null {
  return CROSSING_3D.has(level.world) ? crossingLevel(level.id) ?? null : null;
}
export const playsCrossing3D = (level: Pick<ArcadeLevel, 'id' | 'world'> | 'endless') =>
  level === 'endless' ? CROSSING_3D.has('endless') : crossing3DLevel(level) !== null;
