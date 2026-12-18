import { Group } from 'three';
import type { SceneMaterials } from '../../../kit3d/paint';
import type { FlightFruitKind, FlightSlot } from './frame';
import type { FlightRiderRig } from './glider';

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
  /** Everything collected this frame: a golden fruit and a trail fruit can come together. */
  readonly collected: readonly FlightCollectEvent[];
  readonly soft?: FlightSoftTouchEvent | null;
};

/**
 * Slot for flight effects (p2.08): hit bursts, fruit sparkles, soft cloud and leaf touches, and the
 * protection blink (a steady outline under Reduce Motion, from `frame.reducedMotion`).
 *
 * It is given the rider's rig. The world poses the rig afresh every frame before this slot updates, so the
 * slot may then turn the glider mount (a wobble) or hide `root` (a blink) without putting it back.
 */
export type FlightEffectsSlot = FlightSlot<FlightEffectsExtra>;

export function createEmptyEffectsSlot(_materials: SceneMaterials, _rider: FlightRiderRig): FlightEffectsSlot {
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
