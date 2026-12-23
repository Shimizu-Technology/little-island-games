/**
 * One world draws a round: the stand-in board now (StandInWorld.ts) and the 3D lagoon from splash p1.14. The board
 * picks it with `SPLASH_WORLD` (choose.ts), so replacing the stand-in changes that constant and nothing in splash/.
 */
import type { WebGLRenderer } from 'three';
import type { SplashFrame } from './frame';

export interface SplashWorld {
  update(frame: SplashFrame): void;
  render(renderer: WebGLRenderer): void;
  dispose(): void;
}
