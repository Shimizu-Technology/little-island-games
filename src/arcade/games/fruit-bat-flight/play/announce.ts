/**
 * Speaking to a screen reader (spec: Controls and access), as each 3D game does in its own `announce.ts`. iOS
 * needs an announcement (a live region reaches only Android), so the flight's words go through
 * `announceForAccessibility`, and only while VoiceOver or TalkBack is on.
 *
 * The web can't tell: react-native-web answers `isScreenReaderEnabled()` with `true` for every visitor, and its
 * `announceForAccessibility` does nothing. So on the web the board takes no screen reader to be running and asks
 * nothing of it: the forest's own label, the HUD's labels and the ring buttons speak for themselves.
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
