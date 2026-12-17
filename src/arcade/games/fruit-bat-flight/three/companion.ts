import { Group } from 'three';
import type { SceneMaterials } from '../../../kit3d/paint';
import type { FlightView } from './view';

export type FlightCompanionFrame = {
  readonly islanderX: number;
  readonly islanderY: number;
  readonly clock: number;
  readonly reducedMotion: boolean;
};

/**
 * Reserved module slot for Tavi the Mariana fruit bat (p2.09).
 * Mounts cleanly into `FlightWorld.scene` at a safe distance behind and above the Islander so
 * Tavi never touches the Islander or covers the next opening. p2.09 provides the implementation
 * without refactoring `FlightWorld`.
 */
export type FlightCompanionSlot = {
  readonly root: Group;
  update(frame: FlightCompanionFrame, view: FlightView, dt: number): void;
  dispose(): void;
};

export function createEmptyCompanionSlot(_materials: SceneMaterials): FlightCompanionSlot {
  const root = new Group();
  root.name = 'flight-companion-slot';
  return {
    root,
    update() {
      // Populated by p2.09 (Tavi the Mariana fruit bat).
    },
    dispose() {
      root.clear();
    },
  };
}
