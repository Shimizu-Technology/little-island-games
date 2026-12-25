/**
 * Fruit Splash's sound clips for the arcade player, registered by the game's id in src/arcade/gameSounds.ts (splash
 * p1.17). Each loader runs only when Fruit Splash opens, so no other game loads these clips. The files are made by
 * scripts/art/splash-sounds.mjs from play/soundBank.ts and play offline from the app's own assets.
 *
 * The slice has four voices (`fast`) and the big splash and Flip's cheer two each (`paired`), from the closest each can
 * come again in a served round (play/sounds.ts); the toss splash and the puffer's puff have one.
 */
import type { GameSounds } from '../../../gameSounds';
import { SPLASH_FAST, SPLASH_PAIRED } from './sounds';

export const splashGameSounds: GameSounds = {
  tones: {
    'splash-toss': () => require('../../../../../assets/arcade/splash-sfx/toss.wav'),
    'splash-slice': () => require('../../../../../assets/arcade/splash-sfx/slice.wav'),
    'splash-big': () => require('../../../../../assets/arcade/splash-sfx/big.wav'),
    'splash-puff': () => require('../../../../../assets/arcade/splash-sfx/puff.wav'),
    'splash-cheer': () => require('../../../../../assets/arcade/splash-sfx/cheer.wav'),
  },
  fast: SPLASH_FAST,
  paired: SPLASH_PAIRED,
};
