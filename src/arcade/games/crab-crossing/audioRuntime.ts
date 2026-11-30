import { useContext, useEffect, useRef, useCallback } from 'react';
import { createAudioPlayer } from 'expo-audio';
import { AudioPreferences } from '../../../components/Audio';
import { feel } from '../../../components/feel';
import { createVoicePool } from '../../voicePool';
import type { ArcadeTone } from '../../audio';
import type { CrabCue } from './presentation';
import { emitCrabCues } from './audioCues';
/** The shared Crab bank has no bonk entry. Keep its local voices scoped to this board. */
export function useCrabCues(onTone: ArcadeTone, active: boolean, reduced: boolean) {
  const prefs = useContext(AudioPreferences);
  const bank = useRef<ReturnType<typeof createVoicePool> | null>(null);
  useEffect(() => {
    const pool = createVoicePool(() => createAudioPlayer(require('../../../../assets/arcade/kit/bonk.wav'), { updateInterval: 50 }), 2);
    bank.current = pool;
    return () => { bank.current = null; pool.dispose(); };
  }, []);
  const enabled = active && prefs.sound !== false && prefs.effects !== false;
  useEffect(() => { bank.current?.setEnabled(enabled); }, [enabled, prefs.epoch]);
  return useCallback((cues: CrabCue[]) => {
    if (!active) return;
    emitCrabCues(onTone, cues, () => {
      if (enabled) { bank.current?.play(); feel('heavy', { reduceMotion: reduced }); }
    });
  }, [active, enabled, onTone, reduced]);
}
