/**
 * Number Canopy's 3D stage (p2.10, and the ride, #465), built in one place so the board (CanopyBoard.tsx) and the
 * scene tests draw exactly the same forest. Number Canopy keeps Sunset Forest's scenery. Tavi carries the Islander to
 * the rings in the saddle the outfit maps to, through the raised forest, as Sunset Forest's board does.
 */
import type { Atmosphere } from '../../../../atmosphere/palette';
import type { IslanderLook } from '../../../../islander/look';
import type { GliderDesign } from '../three/glider';
import { createRaisedRingsSlot } from '../three/rings';
import { FlightStage } from './scene';

export function createCanopyStage(look: IslanderLook, atmosphere: Atmosphere | undefined, gliderDesign: GliderDesign): FlightStage {
  // In the raised light the rings' faces take a little light of their own, so the numbers read clearly.
  return new FlightStage({ world: 'w1', look, atmosphere, rings: createRaisedRingsSlot, gliderDesign });
}
