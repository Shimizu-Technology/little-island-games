/**
 * The screen under an open sheet, on iOS and Android: nothing to add. There `accessibilityElementsHidden` and
 * `importantForAccessibility` hide it, and a native modal keeps touches and focus to itself (underSheet.web.ts is the web's).
 */
export function underSheet(_open: boolean): { "aria-hidden": true; inert: true } | undefined {
  return undefined;
}
