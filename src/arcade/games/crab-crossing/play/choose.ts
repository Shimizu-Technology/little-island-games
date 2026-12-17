/**
 * Which crab crossing a level plays. World 1, Number Lagoon and Endless play the 3D crossing;
 * Worlds 2 to 6 keep the old board, cards and goals until their own tickets add them here.
 * This set is the only switch: flipping a world is a one-line change.
 */
import type { ArcadeLevel, WorldId } from '../../../types';
import { crossingLevel, type CrossingLevel } from '../crossing/levels';

export const CROSSING_3D: ReadonlySet<WorldId | 'endless'> = new Set<WorldId | 'endless'>(['w1', 'learn', 'endless']);

/** The new game's own level for this one, or null when the old board plays it. */
export function crossing3DLevel(level: Pick<ArcadeLevel, 'id' | 'world'>): CrossingLevel | null {
  return CROSSING_3D.has(level.world) ? crossingLevel(level.id) ?? null : null;
}
export const playsCrossing3D = (level: Pick<ArcadeLevel, 'id' | 'world'> | 'endless') =>
  level === 'endless' ? CROSSING_3D.has('endless') : crossing3DLevel(level) !== null;
