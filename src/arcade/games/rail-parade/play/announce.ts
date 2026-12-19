/**
 * Speaking to a screen reader (spec: VoiceOver), as Crab Crossing's `announce.ts` does. iOS needs an
 * announcement (a live region reaches only Android), so the parade's words go through
 * `announceForAccessibility`, and only while a screen reader is on.
 *
 * The web can't tell: React Native Web 0.21 answers `isScreenReaderEnabled()` with `true` for every
 * visitor, and its `announceForAccessibility` does nothing. So on the web the board takes no screen
 * reader to be running: the pad follows the "Show arrows" switch alone, and no words are sent to an
 * announcement that would go nowhere. A web screen reader still reads the board's labels and its
 * "Tap to go" and count live regions, and can switch the pad on from the Pause sheet.
 */
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/** True while VoiceOver or TalkBack is running; always false on the web, which can't tell. */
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

export const announce = (words: string) => {
  if (words) AccessibilityInfo?.announceForAccessibility?.(words);
};
