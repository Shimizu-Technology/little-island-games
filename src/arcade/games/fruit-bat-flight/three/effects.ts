import { Group } from 'three';
import type { SceneMaterials } from '../../../kit3d/paint';
import type { FlightFruitKind, FlightSlot } from './frame';

/** A tree hit (#192: leaf burst, wobble and soft bump at the trunk). */
export type FlightHitEvent = {
  /** Scene clock when it happened; a new clock means a new hit. */
  readonly clock: number;
  /** Where the Islander touched (H). */
  readonly x: number;
  readonly y: number;
  /** Centre of the tree that was hit (H). */
  readonly treeX: number;
};

/** A collected fruit (#192: sparkle; trail fruit rising along a line). */
export type FlightCollectEvent = {
  readonly clock: number;
  readonly x: number;
  readonly y: number;
  readonly kind: FlightFruitKind;
  /** Position in the current trail line, 0 for golden fruit. */
  readonly inLine: number;
};

/** A gentle touch that is not a hit (#192: cloud nudge, leaf brush, soft landing). */
export type FlightSoftTouchEvent = {
  readonly clock: number;
  readonly kind: 'cloud' | 'leaves' | 'landing';
  readonly x: number;
  readonly y: number;
};

/** The effects slot's own field in the scene frame. Protection comes from the rider placement. */
export type FlightEffectsExtra = {
  readonly hit: FlightHitEvent | null;
  readonly collected: FlightCollectEvent | null;
  readonly soft?: FlightSoftTouchEvent | null;
};

/**
 * Slot for flight effects (p2.08): hit bursts, fruit sparkles, soft cloud and leaf touches, and the
 * protection blink (a steady outline under Reduce Motion, from `frame.reducedMotion`).
 */
export type FlightEffectsSlot = FlightSlot<FlightEffectsExtra>;

export function createEmptyEffectsSlot(_materials: SceneMaterials): FlightEffectsSlot {
  const root = new Group();
  root.name = 'flight-effects-slot';
  return {
    root,
    update() {},
    dispose() {
      root.clear();
    },
  };
}
