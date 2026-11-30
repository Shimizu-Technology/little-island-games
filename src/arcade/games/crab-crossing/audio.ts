import { useCallback } from 'react';
import type { ArcadeTone } from '../../audio';
import type { CrabCue } from './presentation';
import { emitCrabCues } from './audioCues';
export { emitCrabCues } from './audioCues';
/** Node fallback. Metro selects the platform audio hook. */
export function useCrabCues(onTone: ArcadeTone, active: boolean, _reduced: boolean) {
  return useCallback((cues: CrabCue[]) => { if (active) emitCrabCues(onTone, cues); }, [active, onTone]);
}
