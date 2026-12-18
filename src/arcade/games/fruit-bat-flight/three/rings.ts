import { Group } from 'three';
import type { SceneMaterials } from '../../../kit3d/paint';
import type { FlightSlot } from './frame';

export type FlightRingIndex = 0 | 1 | 2;

/** The rings slot's own field in the scene frame (#194, Number Canopy). */
export type FlightRingsExtra = {
  /** Where the three rings stand along the flight (H). */
  readonly x: number;
  /** The number on each ring, top to bottom as `heights`. */
  readonly numbers: readonly [number, number, number];
  /** Ring centres (H). */
  readonly heights: readonly [number, number, number];
  /** The ring the glider is heading for, or null when nothing is chosen yet. */
  readonly chosen: FlightRingIndex | null;
  /** The ring flown through and whether it was right (a wrong ring pops gently), or null. */
  readonly result?: { readonly index: FlightRingIndex; readonly right: boolean; readonly clock: number } | null;
};

/** Slot for Number Canopy's three answer rings (p2.10), isolated from the forest. */
export type FlightRingsSlot = FlightSlot<FlightRingsExtra>;

export function createEmptyRingsSlot(_materials: SceneMaterials): FlightRingsSlot {
  const root = new Group();
  root.name = 'flight-rings-slot';
  return {
    root,
    update() {},
    dispose() {
      root.clear();
    },
  };
}
