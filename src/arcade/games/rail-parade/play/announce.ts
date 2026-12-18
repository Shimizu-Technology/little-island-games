/**
 * Speaking to a screen reader (spec: VoiceOver), as Crab Crossing's `announce.ts` does. iOS needs an
 * announcement (a live region reaches only Android), so the parade's words go through
 * `announceForAccessibility`, and only while a screen reader is on.
 */
import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** True while VoiceOver or TalkBack is running. */
export function useScreenReader(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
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
