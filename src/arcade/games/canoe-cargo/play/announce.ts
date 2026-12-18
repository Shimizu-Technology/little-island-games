/**
 * Speaking to a screen reader (spec: "Controls, accessibility and sound", VoiceOver), as Palm Patrol
 * and Rail Parade do. iOS does not read a live region by itself, so the hold's words go through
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

/** Says `words` to the screen reader, and nothing for empty words. */
export const announce = (words: string) => {
  if (words) AccessibilityInfo?.announceForAccessibility?.(words);
};
