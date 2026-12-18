/**
 * Which levels the crossing plays: the six worlds, Number Lagoon and Endless, every one of them.
 * Pieces that sit outside the game (the Pause sheet's extras) ask here before they show.
 */
import type { ArcadeLevel, WorldId } from '../../../types';
import { crossingLevel, type CrossingLevel } from '../crossing/levels';

export const CROSSING_3D: ReadonlySet<WorldId | 'endless'> = new Set<WorldId | 'endless'>(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);

/** The crossing's own level for this one, or null for an id it has no level for. */
export function crossing3DLevel(level: Pick<ArcadeLevel, 'id' | 'world'>): CrossingLevel | null {
  return CROSSING_3D.has(level.world) ? crossingLevel(level.id) ?? null : null;
}
export const playsCrossing3D = (level: Pick<ArcadeLevel, 'id' | 'world'> | 'endless') =>
  level === 'endless' ? CROSSING_3D.has('endless') : crossing3DLevel(level) !== null;
