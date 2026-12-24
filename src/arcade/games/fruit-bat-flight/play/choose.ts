/**
 * Which Fruit Bat Flight a level plays (spec: "The off switch", "Two steps on"). A world in this set
 * plays the new 3D flight, with its own cards, goals, words and Pause meter; every other world keeps
 * today's 2D flight and everything around it. The set is the only switch and it ships at step 2 (the
 * gate build), with every world, 'learn' and 'endless' in it (play/switch.ts); emptying it switches all
 * off. Tests switch worlds on through the set itself, as Crab Crossing's and Rail Parade's do.
 *
 * The new rules describe every world (flight/levels.ts, #189), so listing a world is what turns it on. Its
 * levels and proved data load on the first 3D level asked for, never while the set leaves the world out.
 *
 * The whole game (the closet and its saddles, the shelf and Home icon, the tagline and the hero line)
 * follows the same set: it changes only at step 2 (the gate build), when every world, Number Canopy
 * and Endless are listed (`flightWholeGame`), as they are as shipped. There is still one set to turn on.
 */
import { worldIds, type ArcadeLevel, type WorldId } from '../../../types';
import { canopyLevel, type CanopyLevel } from '../flight/canopy';
import { FLYING_WORLDS, flightLevel, type FlightLevel } from '../flight/levels';
import { FLIGHT_3D as SWITCH, flightWholeGame } from './switch';

/** The switch itself lives in play/switch.ts, which imports nothing; this is the same set. */
export const FLIGHT_3D = SWITCH as ReadonlySet<WorldId | 'endless'>;

/** Every mode of the game: all six worlds, Number Canopy and Endless. */
export const FLIGHT_EVERY_MODE: readonly (WorldId | 'endless')[] = [...worldIds, 'endless'];
/** Step 2 of the off switch: every mode is in FLIGHT_3D (play/switch.ts). */
export { flightWholeGame };

/** The new game's own level for this one, or null when the old 2D flight plays it. Number Canopy has its own (canopy3DLevel). */
export function flight3DLevel(level: Pick<ArcadeLevel, 'id' | 'world'>): FlightLevel | null {
  return level.world !== 'learn' && FLIGHT_3D.has(level.world) ? flightLevel(level.id) ?? null : null;
}
/** Number Canopy's new level (p2.10: choose a ring) once 'learn' is in the set, or null when today's math world plays it. */
export function canopy3DLevel(level: Pick<ArcadeLevel, 'id' | 'world'>): CanopyLevel | null {
  return level.world === 'learn' && FLIGHT_3D.has('learn') ? canopyLevel(level.id) ?? null : null;
}
/**
 * Whether a level plays the new game, read from the switch alone: it never builds a level, so the proved data stays
 * off the app's start (#371; dares.ts asks this about W1-6 as it loads). The new rules describe every flying world
 * and Number Canopy, so this is the same answer flight3DLevel and canopy3DLevel give (tests/flight-play-switch.test.ts).
 */
export const playsFlight3D = (level: Pick<ArcadeLevel, 'id' | 'world'> | 'endless') =>
  level === 'endless' ? FLIGHT_3D.has('endless') : FLIGHT_3D.has(level.world) && (level.world === 'learn' || (FLYING_WORLDS as readonly string[]).includes(level.world));

/**
 * The worlds Endless flies through, 25 trees each, in order from Sunset Forest (spec: Endless). Each
 * world's scenery follows that world's own switch: as shipped at step 2 every world is on, so Endless
 * travels through all six, then starts again; at the checkpoint only Sunset Forest was on, so Endless
 * stayed in Sunset Forest.
 */
export function endlessScenery(): readonly WorldId[] {
  const on = FLYING_WORLDS.filter(w => FLIGHT_3D.has(w));
  return on.length ? on : ['w1'];
}
