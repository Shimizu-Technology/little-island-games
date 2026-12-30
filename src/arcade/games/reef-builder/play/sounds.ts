/**
 * The arcade loads this bank only for a selected 3D Reef level. The map and 2D rounds
 * use the original clips and reef-loop. The 3D wash uses the same volume and playback
 * rules as the shared loop.
 *
 * The clips are synthesized offline by scripts/art/reef-premium-sounds.mjs.
 */
import type { GameSounds } from '../../../gameSounds';
import { plays3D } from './choose';

export {
  REEF3D_TONES, REEF3D_STREAK_STEPS, REEF3D_CHIME_STEPS, reef3DChimeTone, reef3DStreakTone,
  reef3DClearFeel, reef3DCues, reef3DVibrate, type Reef3DTone, type Reef3DCue,
} from './cues';

export const reefGameSounds: GameSounds = {
  forLevel: plays3D,
  tones: {
    'reef3d-pick': () => require('../../../../../assets/arcade/reef-sfx/pick.wav'),
    'reef3d-place': () => require('../../../../../assets/arcade/reef-sfx/place.wav'),
    'reef3d-chime-1': () => require('../../../../../assets/arcade/reef-sfx/chime-1.wav'),
    'reef3d-chime-2': () => require('../../../../../assets/arcade/reef-sfx/chime-2.wav'),
    'reef3d-chime-3': () => require('../../../../../assets/arcade/reef-sfx/chime-3.wav'),
    'reef3d-chime-4': () => require('../../../../../assets/arcade/reef-sfx/chime-4.wav'),
    'reef3d-streak-1': () => require('../../../../../assets/arcade/reef-sfx/streak-1.wav'),
    'reef3d-streak-2': () => require('../../../../../assets/arcade/reef-sfx/streak-2.wav'),
    'reef3d-streak-3': () => require('../../../../../assets/arcade/reef-sfx/streak-3.wav'),
    'reef3d-streak-4': () => require('../../../../../assets/arcade/reef-sfx/streak-4.wav'),
    'reef3d-streak-5': () => require('../../../../../assets/arcade/reef-sfx/streak-5.wav'),
    'reef3d-streak-6': () => require('../../../../../assets/arcade/reef-sfx/streak-6.wav'),
    'reef3d-clean': () => require('../../../../../assets/arcade/reef-sfx/clean.wav'),
    'reef3d-tide': () => require('../../../../../assets/arcade/reef-sfx/tide.wav'),
    'reef3d-pip': () => require('../../../../../assets/arcade/reef-sfx/pip.wav'),
  },
  // A pick-up and a placing come one after another, quickly: two voices each, so neither waits for a rewind.
  paired: ['reef3d-pick', 'reef3d-place'],
  music: () => require('../../../../../assets/arcade/reef-sfx/lagoon-wash.wav'),
};
