/**
 * Which world draws Fruit Splash: the simple stand-in board until the 3D lagoon arrives (splash p1.14), which adds
 * `'lagoon'` here. This is the only switch between them; the board asks it for its world.
 */
import { StandInWorld } from './StandInWorld';
import type { SplashWorld } from './world';

export const SPLASH_WORLD: 'stand-in' = 'stand-in';

/** The world one round draws with. */
export const createSplashWorld = (): SplashWorld => {
  switch (SPLASH_WORLD) {
    case 'stand-in':
      return new StandInWorld();
  }
};
