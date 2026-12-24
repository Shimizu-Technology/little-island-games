/**
 * Tall Order's sound clips for the arcade player, registered by the game's id in src/arcade/gameSounds.ts (order p1.13).
 * Each loader runs only when Tall Order opens, so no other game loads these clips. The files are made by
 * scripts/art/order-sounds.mjs from play/soundBank.ts and play offline from the app's own assets. One voice each: no
 * clip is longer than the gap before the same cue can come again.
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
};
