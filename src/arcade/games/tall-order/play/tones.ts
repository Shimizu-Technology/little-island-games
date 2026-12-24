/**
 * Tall Order's sound clips for the arcade player, registered by the game's id in src/arcade/gameSounds.ts (order p1.13).
 * Each loader runs only when Tall Order opens, so no other game loads these clips. The files are made by
 * scripts/art/order-sounds.mjs from play/soundBank.ts and play offline from the app's own assets.
 *
 * Each catch has two voices (`paired`): in Free Play a pair's two fruit can be the same kind and land closer together
 * (about 0.24 s) than a catch clip lasts (0.26 s), and a second voice starts the second catch at once instead of waiting
 * for the first to finish and rewind. Every other cue has one voice: none comes again before its clip has ended.
 */
import type { GameSounds } from '../../../gameSounds';

export const orderGameSounds: GameSounds = {
  tones: {
    'order-catch-mango': () => require('../../../../../assets/arcade/order-sfx/catch-mango.wav'),
    'order-catch-banana': () => require('../../../../../assets/arcade/order-sfx/catch-banana.wav'),
    'order-catch-papaya': () => require('../../../../../assets/arcade/order-sfx/catch-papaya.wav'),
    'order-catch-starfruit': () => require('../../../../../assets/arcade/order-sfx/catch-starfruit.wav'),
    'order-catch-breadfruit': () => require('../../../../../assets/arcade/order-sfx/catch-breadfruit.wav'),
    'order-catch-lime': () => require('../../../../../assets/arcade/order-sfx/catch-lime.wav'),
    'order-settle': () => require('../../../../../assets/arcade/order-sfx/settle.wav'),
    'order-bounce': () => require('../../../../../assets/arcade/order-sfx/bounce.wav'),
    'order-ribbon': () => require('../../../../../assets/arcade/order-sfx/ribbon.wav'),
    'order-rio': () => require('../../../../../assets/arcade/order-sfx/rio.wav'),
    'order-cheer': () => require('../../../../../assets/arcade/order-sfx/cheer.wav'),
  },
  paired: ['order-catch-mango', 'order-catch-banana', 'order-catch-papaya', 'order-catch-starfruit', 'order-catch-breadfruit', 'order-catch-lime'],
};
