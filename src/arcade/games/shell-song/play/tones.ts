/**
 * Shell Song 3D's own sound clips for the arcade player, registered through `src/arcade/gameSounds.ts` only while
 * `SONG_3D` is non-empty (SS1.14, issue #613; spec *Sound, light and access*, ruling H12). Each loader runs only
 * at the start card of a level that plays in 3D. The map and 2D levels keep today's
 * exact 29 voices and `shell-0`..`shell-5` clips.
 *
 * The six island shell voices (`song3d-voice-0`..`song3d-voice-5`) sit in `fast` (four preloaded voices each), so
 * rapid taps and fading held notes never wait on a voice rewind. The four feedback cues (`song3d-hmm`, `song3d-wave`,
 * `song3d-sweep` and `song3d-hum`) take one voice each. All ten files are synthesized offline by
 * `scripts/art/song-premium-sounds.mjs`.
 */
import type { GameSounds } from '../../../gameSounds';
import { SONG_3D } from './choose';

/** The six rising island shell voice keys, left to right (slot 0 to slot 5). */
export const SONG3D_VOICE_TONES = [
  'song3d-voice-0',
  'song3d-voice-1',
  'song3d-voice-2',
  'song3d-voice-3',
  'song3d-voice-4',
  'song3d-voice-5',
] as const;

/** The four Shell Song 3D feedback and story cue keys. */
export const SONG3D_CUE_TONES = ['song3d-hmm', 'song3d-wave', 'song3d-sweep', 'song3d-hum'] as const;

/** When `song3d-sweep` starts inside the 1.2 s cleared ending (0 ms = on the `ending` event) and its clip length. */
export const SONG3D_SWEEP_START_OFFSET_MS = 0;
export const SONG3D_SWEEP_MS = 1050;

/** Every audio clip key Shell Song 3D registers when switched on. */
export const SONG3D_TONES = [...SONG3D_VOICE_TONES, ...SONG3D_CUE_TONES] as const;
export type Song3DTone = typeof SONG3D_TONES[number];

export const songGameSounds: GameSounds = {
  tones: {
    'song3d-voice-0': () => require('../../../../../assets/arcade/song-sfx/voice-0.wav'),
    'song3d-voice-1': () => require('../../../../../assets/arcade/song-sfx/voice-1.wav'),
    'song3d-voice-2': () => require('../../../../../assets/arcade/song-sfx/voice-2.wav'),
    'song3d-voice-3': () => require('../../../../../assets/arcade/song-sfx/voice-3.wav'),
    'song3d-voice-4': () => require('../../../../../assets/arcade/song-sfx/voice-4.wav'),
    'song3d-voice-5': () => require('../../../../../assets/arcade/song-sfx/voice-5.wav'),
    'song3d-hmm': () => require('../../../../../assets/arcade/song-sfx/hmm.wav'),
    'song3d-wave': () => require('../../../../../assets/arcade/song-sfx/wave.wav'),
    'song3d-sweep': () => require('../../../../../assets/arcade/song-sfx/sweep.wav'),
    'song3d-hum': () => require('../../../../../assets/arcade/song-sfx/hum.wav'),
  },
  fast: SONG3D_VOICE_TONES,
  forLevel: level => {
    const world = level === 'endless' ? level : level.world;
    return SONG_3D.has(world) && world !== 'learn';
  },
};
