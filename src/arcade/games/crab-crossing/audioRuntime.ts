import { useContext, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { createAudioPlayer } from 'expo-audio';
import { AudioPreferences } from '../../../components/Audio';
import { feel } from '../../../components/feel';
import { createVoicePool } from '../../voicePool';
import type { ArcadeTone } from '../../audio';
import type { CrabCue } from './presentation';
import { emitCrabCues } from './audioCues';
/** The shared Crab bank has no bonk entry. Keep its local voices scoped to enabled play. */
export function useCrabCues(onTone: ArcadeTone, active: boolean, reduced: boolean) {
  const prefs = useContext(AudioPreferences);
  const bank = useRef<ReturnType<typeof createVoicePool> | null>(null);
  const enabled = active && prefs.sound !== false && prefs.effects !== false;
  const live = useRef({ active, enabled, reduced, onTone });
  useLayoutEffect(() => {
    live.current = { active, enabled, reduced, onTone };
    return () => { live.current = { ...live.current, active: false, enabled: false }; };
  }, [active, enabled, reduced, onTone]);
  useEffect(() => {
    if (!enabled) return;
    const pool = createVoicePool(() => createAudioPlayer(require('../../../../assets/arcade/kit/bonk.wav'), { updateInterval: 50 }), 2);
    bank.current = pool;
    return () => {
      bank.current = null;
      pool.setEnabled(false); // Stop tails and discard queued attacks before releasing handles.
      pool.dispose();
    };
  }, [enabled, prefs.epoch]);
  return useCallback((cues: CrabCue[]) => {
    const current = live.current;
    if (!current.active) return;
    emitCrabCues(current.onTone, cues, () => {
      if (current.enabled && bank.current) {
        bank.current.play();
        feel('heavy', { reduceMotion: current.reduced });
      }
    });
  }, []);
}
