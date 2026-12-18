/**
 * Which Fruit Bat Flight a level plays (spec: "The off switch", "Two steps on"). A world in this set
 * plays the new 3D flight, with its own cards, goals, words and Pause meter; every other world keeps
 * today's 2D flight and everything around it. The set is the only switch and it ships empty: step 1
 * (the family checkpoint) adds 'w1' and 'endless' to it (play/switch.ts), a one-line change. Tests
 * switch worlds on through the set itself, as Crab Crossing's and Rail Parade's do.
 *
 * A world the new rules don't yet describe (flight/levels.ts) keeps the old game even when listed.
 *
 * The whole game (the closet and its gliders, the shelf and Home icon, the tagline and the hero line)
 * follows the same set: it changes only at step 2 (the gate build), when every world, Number Canopy
 * and Endless are listed (`flightWholeGame`). There is still one set to turn on.
 */
import { worldIds, type ArcadeLevel, type WorldId } from '../../../types';
import { flightLevel, type FlightLevel } from '../flight/levels';
import { FLIGHT_3D as SWITCH, flightWholeGame } from './switch';

/** The switch itself lives in play/switch.ts, which imports nothing; this is the same set. */
export const FLIGHT_3D = SWITCH as ReadonlySet<WorldId | 'endless'>;

/** Every mode of the game: all six worlds, Number Canopy and Endless. */
export const FLIGHT_EVERY_MODE: readonly (WorldId | 'endless')[] = [...worldIds, 'endless'];
/** Step 2 of the off switch: every mode is in FLIGHT_3D (play/switch.ts). */
export { flightWholeGame };

/** The new game's own level for this one, or null when the old 2D flight plays it. */
export function flight3DLevel(level: Pick<ArcadeLevel, 'id' | 'world'>): FlightLevel | null {
  return FLIGHT_3D.has(level.world) ? flightLevel(level.id) ?? null : null;
}
export const playsFlight3D = (level: Pick<ArcadeLevel, 'id' | 'world'> | 'endless') =>
  level === 'endless' ? FLIGHT_3D.has('endless') : flight3DLevel(level) !== null;
