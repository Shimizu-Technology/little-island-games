import { Group } from 'three';
import type { SceneMaterials } from '../../../kit3d/paint';
import type { FlightSlot } from './frame';

/** Why Tavi cheers (#193): every 10 trees, a level's last tree, or passing the child's own best in Endless. */
export type FlightCheerReason = 'ten-trees' | 'last-tree' | 'own-best';

/** The companion's own field in the scene frame. */
export type FlightCompanionExtra = {
  /** Latest cheer and when it started (scene clock), or null. A new clock means a new cheer. */
  readonly cheer: { readonly clock: number; readonly reason: FlightCheerReason } | null;
};

/**
 * Slot for Tavi the Mariana fruit bat (p2.09). Gets the whole scene frame (trees and fruit, so he never
 * covers the next opening, its golden fruit or a trail), the view, the rider's placement and the step.
 * p2.09 supplies the implementation through `FlightWorldOptions.companion` without editing FlightWorld.
 */
export type FlightCompanionSlot = FlightSlot<FlightCompanionExtra>;

export function createEmptyCompanionSlot(_materials: SceneMaterials): FlightCompanionSlot {
  const root = new Group();
  root.name = 'flight-companion-slot';
  return {
    root,
    update() {},
    dispose() {
      root.clear();
    },
  };
}
