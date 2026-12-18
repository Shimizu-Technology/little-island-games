/**
 * Rilla, the Guam rail, walking right behind the child's Islander in the outfit chosen for the
 * round (spec: Rilla and outfits). The garden draws her; her milestone cheers and little moments
 * belong to p1.07, which owns this file.
 */
import type { OutfitId } from '../../../progress';
import type { ParadeState } from '../parade/engine';
import type { RailGarden } from '../three/GardenWorld';

export class Rilla {
  constructor(garden: RailGarden, outfit: OutfitId) {
    garden.setOutfit(outfit);
  }
  update(_s: ParadeState, _dt: number, _reduced: boolean) {}
  dispose() {}
}
