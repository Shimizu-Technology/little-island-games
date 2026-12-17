/**
 * Companion: Kiko hops a row behind the Islander and one column to the side (spec: Kiko). He joins
 * the scene in p1.09. The scene builds `Companion` with the 3D scene and the outfit chosen for the
 * round, updates it every drawn frame and disposes it with the round, so that ticket fills in this
 * module alone. Until then it draws nothing.
 */
import type { Scene } from 'three';
import type { OutfitId } from '../../../progress';
import type { CrossingView } from '../crossing/engine';

export class Companion {
  constructor(
    protected readonly scene: Scene,
    protected readonly outfit: OutfitId,
  ) {}
  /** One drawn frame: where the Islander is, seconds since the last frame (0 while paused), the scene's clock and Reduce Motion. */
  update(_view: CrossingView, _dt: number, _clock: number, _reduced: boolean): void {}
  dispose(): void {}
}
