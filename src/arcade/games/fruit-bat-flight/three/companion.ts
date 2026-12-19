import { Group } from 'three';
import type { SceneMaterials } from '../../../kit3d/paint';
import type { FlightSlot } from './frame';

/** Why Tavi cheers (#193): every 10 trees, a level's last tree, or passing the child's own best in Endless. */
export type FlightCheerReason = 'ten-trees' | 'last-tree' | 'own-best';

/** The companion's own field in the scene frame. */
export type FlightCompanionExtra = {
  /** Latest cheer and when it started (scene clock), or null. A new clock means a new cheer. */
  readonly cheer: { readonly clock: number; readonly reason: FlightCheerReason } | null;
  /** The next opening to fly through (H), from the rules' own view; null once the flight has ended. */
  readonly next?: FlightNextOpening | null;
};
/** An opening as the rules count it (H): its tree's centre and width, the opening's middle and height. */
export type FlightNextOpening = { readonly x: number; readonly width: number; readonly openingY: number; readonly openingHeight: number };

/**
 * Slot for Tavi the Mariana fruit bat (p2.09). Gets the whole scene frame (trees and fruit, so he never
 * covers the next opening, its golden fruit or a trail), the view, the rider's placement and the step.
 * p2.09 supplies it through `FlightWorldOptions.companion` (three/tavi.ts) without editing FlightWorld; this
 * empty slot stays for a world built without him.
 */
export type FlightCompanionSlot = FlightSlot<FlightCompanionExtra> & {
  /** Where the companion is drawn this frame (world units, its centre), or null when it isn't: the still cues keep clear of it. */
  drawnAt?(): { readonly x: number; readonly y: number } | null;
};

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
