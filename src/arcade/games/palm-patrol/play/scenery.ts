/**
 * The scenery each 3D world plays in (spec: Endless, "Scenery cycles to the next world palette every 4 waves").
 * In the checkpoint build World 1 and Endless both play in Coconut Cove; later worlds' scenery joins
 * here in its own ticket, so the board never changes for it.
 */
import type { WorldId } from '../../../types';
import { COCONUT_COVE, type GroveLook } from '../three/look';

/** The grove's look for a world or Endless. Every one is Coconut Cove until the other worlds' scenery is built. */
export function sceneryFor(world: WorldId | 'endless'): GroveLook {
  void world;
  return COCONUT_COVE;
}
