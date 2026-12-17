import { Group } from 'three';
import type { SceneMaterials } from '../../../kit3d/paint';
import type { FlightView } from './view';

export type FlightRingsFrame = {
  readonly islanderX: number;
  readonly clock: number;
  readonly reducedMotion: boolean;
};

/**
 * Reserved module slot for Number Canopy floating answer rings (p2.10).
 * Keeps math-world ring geometry and highlighting isolated from the core flying forest.
 */
export type FlightRingsSlot = {
  readonly root: Group;
  update(frame: FlightRingsFrame, view: FlightView, dt: number): void;
  dispose(): void;
};

export function createEmptyRingsSlot(_materials: SceneMaterials): FlightRingsSlot {
  const root = new Group();
  root.name = 'flight-rings-slot';
  return {
    root,
    update() {
      // Populated by p2.10 (Number Canopy floating math rings).
    },
    dispose() {
      root.clear();
    },
  };
}
