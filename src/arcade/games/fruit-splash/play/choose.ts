/**
 * Which world draws Fruit Splash: the 3D lagoon (splash p1.14), or the simple stand-in board the rules were first built
 * on. `SPLASH_WORLD` (stage.ts) is the only switch between them; the board asks this file for its world. Both draw the same round from the
 * same state with the same touches, so switching changes no round (tests/splash-lagoon-swap.test.tsx). The game itself
 * stays off for families while `arcadeOffIds` lists it.
 */
import type { IslanderLook } from '../../../../islander/look';
import type { OutfitId } from '../../../progress';
import { LagoonWorld } from '../three/LagoonWorld';
import { SPLASH_WORLD, type SplashStage } from './stage';
import { StandInWorld } from './StandInWorld';
import type { SplashWorld } from './world';

export { SPLASH_WORLD, type SplashStage } from './stage';

/** The world one round draws with, its Islander in the child's saved look, holding the basket chosen in the Baskets closet. */
export const createSplashWorld = (look: IslanderLook, stage: SplashStage = SPLASH_WORLD, basket?: OutfitId): SplashWorld => {
  switch (stage) {
    case 'lagoon':
      return new LagoonWorld(look, basket);
    case 'stand-in':
      return new StandInWorld();
  }
};
