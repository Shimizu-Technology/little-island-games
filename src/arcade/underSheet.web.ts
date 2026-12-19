import { useEffect, useState } from "react";

/**
 * The screen under an open sheet, on the web. Every sheet there is a browser modal drawn outside the screen, and
 * `accessibilityElementsHidden` and `importantForAccessibility` do nothing (react-native-web 0.21 drops them), so a
 * screen reader could still read the screen and Tab could still reach it. While a sheet is open the screen is `inert`
 * (no Tab, no click, nothing for a screen reader) and `aria-hidden`, both of which react-native-web 0.21 passes to the
 * page.
 *
 * Both wait until the sheet holds the keyboard focus. The browser drops focus from an element that turns inert, and
 * the modal remembers what had focus only as it opens; made inert sooner, the button that opened the sheet would lose
 * its focus first and nothing would get it back. Both go in the same moment the sheet closes, so the modal can return
 * focus to that button as it does without them.
 */
export function useUnderSheet(open: boolean): { "aria-hidden": true; inert: true } | undefined {
  const [inSheet, setInSheet] = useState(false);
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const check = () => { if (document.activeElement?.closest('[aria-modal="true"]')) setInSheet(true); };
    check();
    document.addEventListener("focusin", check);
    return () => { document.removeEventListener("focusin", check); setInSheet(false); };
  }, [open]);
  return open && inSheet ? { "aria-hidden": true, inert: true } : undefined;
}
