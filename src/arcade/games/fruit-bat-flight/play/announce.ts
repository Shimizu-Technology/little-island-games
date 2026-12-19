/**
 * Speaking to a screen reader, through the same path as Crab Crossing's 3D board (crab-crossing/play/announce.ts):
 * iOS needs an announcement (a live region reaches only Android), so the flight's words go through
 * `announceForAccessibility`, and only while VoiceOver or TalkBack is on. On the web react-native-web reports a
 * screen reader for every visitor (rail-parade/View.tsx), so the flight says nothing there: the forest's own label,
 * the HUD's labels and the ring buttons speak for themselves.
 */
import { Platform } from 'react-native';
import { announce, useScreenReader as useAnyScreenReader } from '../../crab-crossing/play/announce';

export { announce };

/** True while VoiceOver or TalkBack is running, never on the web. */
export function useScreenReader(): boolean {
  const on = useAnyScreenReader();
  return on && Platform.OS !== 'web';
}
