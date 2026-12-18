/**
 * Which Rail Parade a level plays (spec: Off switch). A world in this set plays the 3D parade, with
 * its own cards, goals and rules; every other world keeps today's 2D board, cards and rules.
 * The set is the only switch, and it ships empty until the family asks to try Rail Parade: tests switch
 * worlds on through the set itself, as Crab Crossing's do.
 */
import type { ArcadeLevel, WorldId } from '../../../types';
import { paradeLevel, type ParadeLevel } from '../parade/levels';

export const RAIL_3D: ReadonlySet<WorldId | 'endless'> = new Set<WorldId | 'endless'>(['w1', 'endless']);

/** The new game's own level for this one, or null when the old board plays it. */
export function rail3DLevel(level: Pick<ArcadeLevel, 'id' | 'world'>): ParadeLevel | null {
  return RAIL_3D.has(level.world) ? paradeLevel(level.id) ?? null : null;
}
export const playsRail3D = (level: Pick<ArcadeLevel, 'id' | 'world'> | 'endless') =>
  level === 'endless' ? RAIL_3D.has('endless') : rail3DLevel(level) !== null;
