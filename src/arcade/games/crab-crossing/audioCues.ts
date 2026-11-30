import type { ArcadeTone } from '../../audio';
import type { CrabCue } from './presentation';
/** Legacy callbacks keep their string/boolean API; richer callbacks add pitched chimes. */
export function emitCrabCues(onTone: ArcadeTone, cues: CrabCue[], bonk?: () => void) {
  for (const cue of cues) {
    if (cue.combo !== undefined) onTone.play?.(cue.key, { combo: cue.combo, haptic: false });
    else if (cue.key === 'bonk' && bonk) { onTone('bonk', false); bonk(); }
    else onTone(cue.key, true);
  }
}
