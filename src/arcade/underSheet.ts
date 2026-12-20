/**
 * The screen under an open sheet, on iOS and Android: nothing to add. There `accessibilityElementsHidden` and
 * `importantForAccessibility` hide it, and a native modal keeps touches and focus to itself. The web's is
 * underSheet.web.ts. This one calls no hooks, and a platform only ever loads its own file.
 */
export function useUnderSheet(_open: boolean): { "aria-hidden": true; inert: true } | undefined {
  return undefined;
}
