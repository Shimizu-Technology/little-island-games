import { Group } from 'three';
import type { SceneMaterials } from '../../../kit3d/paint';
import type { FlightView } from './view';

export type FlightEffectsFrame = {
  readonly islanderX: number;
  readonly islanderY: number;
  readonly clock: number;
  readonly reducedMotion: boolean;
  readonly protected?: boolean;
};

/**
 * Reserved module slot for flight visual effects (p2.08):
 * leaf bursts on tree hit, fruit collection sparkles, soft cloud/leaf nudges, and steady
 * protection cue under Reduce Motion. p2.08 plugs in here without touching `FlightWorld`.
 */
export type FlightEffectsSlot = {
  readonly root: Group;
  update(frame: FlightEffectsFrame, view: FlightView, dt: number): void;
  dispose(): void;
};

export function createEmptyEffectsSlot(_materials: SceneMaterials): FlightEffectsSlot {
  const root = new Group();
  root.name = 'flight-effects-slot';
  return {
    root,
    update() {
      // Populated by p2.08 (hit bursts, sparkles, protection visuals).
    },
    dispose() {
      root.clear();
    },
  };
}
