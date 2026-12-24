/**
 * The modes of Fruit Bat Flight and the worlds Endless flies through. Every world, Number Canopy and Endless play the
 * 3D flight: the 2D flight was retired (p1.13, issue #197).
 */
import { worldIds, type WorldId } from '../../../types';
import { FLYING_WORLDS } from '../flight/levels';

/** Every mode of the game: all six worlds, Number Canopy and Endless. */
export const FLIGHT_EVERY_MODE: readonly (WorldId | 'endless')[] = [...worldIds, 'endless'];

/** The worlds Endless flies through, 25 trees each, in order from Sunset Forest (spec: Endless), then again. */
export function endlessScenery(): readonly WorldId[] {
  return FLYING_WORLDS;
}
