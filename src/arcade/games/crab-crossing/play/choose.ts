/**
 * Which crab crossing a level plays. The six worlds, Number Lagoon and Endless all play the 3D
 * crossing, with its own cards and goals; nothing is left on the old board.
 * This set is the only switch: flipping a world is a one-line change.
 */
import type { ArcadeLevel, WorldId } from '../../../types';
import { crossingLevel, type CrossingLevel } from '../crossing/levels';

export const CROSSING_3D: ReadonlySet<WorldId | 'endless'> = new Set<WorldId | 'endless'>(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);

/** The new game's own level for this one, or null when the old board plays it. */
export function crossing3DLevel(level: Pick<ArcadeLevel, 'id' | 'world'>): CrossingLevel | null {
  return CROSSING_3D.has(level.world) ? crossingLevel(level.id) ?? null : null;
}
export const playsCrossing3D = (level: Pick<ArcadeLevel, 'id' | 'world'> | 'endless') =>
  level === 'endless' ? CROSSING_3D.has('endless') : crossing3DLevel(level) !== null;
