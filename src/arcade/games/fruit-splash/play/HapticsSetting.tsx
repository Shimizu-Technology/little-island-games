/**
 * Reads the app's haptics setting for the board (play/haptics.ts `splashHaptics`), from the family's save as the store
 * gives it to AudioPreferences. The board loads this the first time a round shows, beside the round and never in its
 * way: until it has loaded, or if it can't, the setting reads as off and nothing vibrates.
 */
import { useContext, useLayoutEffect } from 'react';
import { AudioPreferences } from '../../../../components/Audio';
import { splashHaptics } from './haptics';

export default function HapticsSetting({ onChange }: { onChange: (on: boolean) => void }) {
  const on = splashHaptics(useContext(AudioPreferences));
  useLayoutEffect(() => { onChange(on); }, [on, onChange]);
  return null;
}
