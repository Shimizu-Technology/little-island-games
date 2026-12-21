/**
 * Which Palm Patrol a level plays (spec: "Off switch (`PALM_3D`) lifecycle"). A world in this set plays
 * the 3D grove, with its own cards, goals and rules; every other world, Number Grove and Endless keep
 * today's 2D board, cards and rules. For the gate build (PP1.16) the set holds every world, Number Grove and
 * Endless.
 * Every question here takes the set to read, so a test can pass its own set, an empty one included, without
 * changing the exported one.
 * The set itself lives in `switch.ts`, which imports nothing; it is re-exported here, so every import keeps working.
 */
import type { ArcadeLevel, WorldId } from '../../../types';
import { patrolLevel, type PatrolLevel } from '../patrol/levels';
import type { GroveLevel } from '../patrol/numberGrove';
import { numberGrove3D } from './numberGrove';
import { provedPool } from './seeds';
import { PALM_3D as SWITCH } from './switch';

export type PalmSwitch = ReadonlySet<WorldId | 'endless'>;

/** The switch from `switch.ts`, the very same set, typed by world id here, where the world ids are known. */
export const PALM_3D = SWITCH as PalmSwitch;

/**
 * The 3D grove's own level for this one (an arcade level, or a Number Grove level with its facts), or null when
 * today's 2D board plays it.
 */
export function palm3DLevel(level: Pick<ArcadeLevel, 'id' | 'world'>, on: PalmSwitch = PALM_3D): PatrolLevel | GroveLevel | null {
  if (!on.has(level.world)) return null;
  if (level.world === 'learn') return numberGrove3D(level);
  const own = patrolLevel(level.id);
  // Only a level with proved seeds is served in 3D.
  return own && provedPool(own).length ? own : null;
}

/** True when this level, or Endless, plays the 3D grove. */
export function playsPalm3D(level: Pick<ArcadeLevel, 'id' | 'world'> | 'endless', on: PalmSwitch = PALM_3D): boolean {
  return level === 'endless' ? on.has('endless') && provedPool('endless').length > 0 : palm3DLevel(level, on) !== null;
}
