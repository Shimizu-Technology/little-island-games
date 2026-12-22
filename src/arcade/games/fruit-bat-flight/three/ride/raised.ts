/** PROTOTYPE (p1.21): World 1's raised look. */
import type { FlightWorld } from '../FlightWorld';
import type { FlightSceneFrame } from '../frame';

export function createRaisedLook(_world: FlightWorld): { update(frame: FlightSceneFrame, step: number): void; dispose(): void } {
  return { update() {}, dispose() {} };
}
