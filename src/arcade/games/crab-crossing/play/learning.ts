/**
 * Learning rows: Number Lagoon's walkways and number stones (spec: Number Lagoon). No counting
 * level is played by the 3D crossing yet. The scene builds `LearningRows` with the 3D scene,
 * updates it every drawn frame with the view and the rows it draws, and disposes it with the
 * round; `LearningHud.tsx` is its place in the board's HUD. p1.10 fills both in. The scene already
 * knows when a level counts, so later pieces (drift, the idle bird, Kiko) can stay away from it.
 */
import type { Scene } from 'three';
import type { CrossingView } from '../crossing/engine';
import type { VisibleRowBounds } from '../three/camera';

/** True on a counting level: no drift, no idle cue, no traffic. */
export const countingLevel = (view: Pick<CrossingView, 'counting'>) => view.counting;

export class LearningRows {
  constructor(protected readonly scene: Scene) {}
  /** One drawn frame: the view, and the first and last row the scene draws. */
  update(_view: CrossingView, _rows: Readonly<VisibleRowBounds>): void {}
  dispose(): void {}
}
