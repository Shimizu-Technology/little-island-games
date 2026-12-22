/**
 * Every Palm Patrol level the arcade lists, in its own order: the six worlds, then Number Grove. Each one is the
 * 3D grove's own level (patrol/levels.ts, patrol/numberGrove.ts). Imports only level data, so the game list can
 * read it without loading the grove.
 */
import { allLevelIds, type ArcadeLevel } from '../../../types';
import { patrolLevel, type PatrolLevel } from '../patrol/levels';
import { groveLevel, type GroveLevel } from '../patrol/numberGrove';

export const allPalmLevels: readonly (PatrolLevel | GroveLevel)[] = allLevelIds.map((id): PatrolLevel | GroveLevel => {
  const level = patrolLevel(id) ?? groveLevel(id);
  if (!level) throw new Error(`Palm Patrol has no level ${id}`);
  return level;
});

/** The arcade level for an id, as the arcade lists it. */
export const allPalmLevel = (id: ArcadeLevel['id']) => allPalmLevels.find(level => level.id === id);
