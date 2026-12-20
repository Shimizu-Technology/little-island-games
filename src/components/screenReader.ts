/**
 * Whether a screen reader is running, and how to speak to it. One place, so every screen gives the same answer.
 *
 * The web can't tell: react-native-web 0.21 answers `isScreenReaderEnabled()` with `true` for every visitor, and its
 * `announceForAccessibility` does nothing. Believing it would give everyone the screen-reader version of a board (no
 * dragging in Word Search, no larger cells in Sudoku). So on the web no screen reader is taken to be running, and
 * a board has to work for one through its labels, roles and keys.
 */
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/** True while VoiceOver or TalkBack is running; always false on the web. */
export function useScreenReader(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let live = true;
    void AccessibilityInfo?.isScreenReaderEnabled?.().then((value) => { if (live) setOn(value); }).catch(() => undefined);
    const sub = AccessibilityInfo?.addEventListener?.('screenReaderChanged', setOn);
    return () => {
      live = false;
      sub?.remove();
    };
  }, []);
  return on;
}

/** Says `words` to the screen reader, and nothing for empty words. iOS needs this: VoiceOver does not read a live region by itself. */
export const announce = (words: string) => {
  if (words) AccessibilityInfo?.announceForAccessibility?.(words);
};
