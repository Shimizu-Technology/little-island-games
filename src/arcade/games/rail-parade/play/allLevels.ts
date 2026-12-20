/**
 * Every Rail Parade level the arcade lists, in its own order: the six worlds, then Clever Chicks.
 * Each one is the 3D parade's own level (parade/levels.ts). Imports only level data, so the game list
 * can read it without loading the garden.
 */
import { allLevelIds } from '../../../types';
import { paradeLevel, type ParadeLevel } from '../parade/levels';

export const allParadeLevels: readonly ParadeLevel[] = allLevelIds.map((id) => {
  const level = paradeLevel(id);
  if (!level) throw new Error(`Rail Parade has no level ${id}`);
  return level;
});
