/**
 * Number Canopy's 3D stage (p2.10, and the ride, #465), built in one place so the board (CanopyBoard.tsx) and the
 * scene tests draw exactly the same forest. Number Canopy keeps Sunset Forest's scenery. With 'learn' in RIDE_LOOK,
 * Tavi carries the Islander to the rings in the saddle the outfit maps to (the stage reads the switch for 'learn' from
 * its rings: play/scene.ts), through the raised forest, as Sunset Forest's board does. With 'learn' out of the
 * switch, the stage and the forest are today's: the glider, Tavi alongside, today's light and today's rings.
 */
import type { Atmosphere } from '../../../../atmosphere/palette';
import type { IslanderLook } from '../../../../islander/look';
import type { GliderDesign } from '../three/glider';
import { createRaisedRingsSlot, createRingsSlot } from '../three/rings';
import { FlightStage } from './scene';
import { RIDE_LOOK } from './switch';

export function createCanopyStage(look: IslanderLook, atmosphere: Atmosphere | undefined, gliderDesign: GliderDesign): FlightStage {
  const raised = RIDE_LOOK.has('learn');
  // In the raised light the rings' faces take a little light of their own, so the numbers read as clearly as today.
  return new FlightStage({ world: 'w1', look, atmosphere, rings: raised ? createRaisedRingsSlot : createRingsSlot, gliderDesign, raised });
}
