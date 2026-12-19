/**
 * The screen under an open sheet, on the web. Every sheet there is a browser modal drawn outside the screen, and
 * `accessibilityElementsHidden` and `importantForAccessibility` do nothing (react-native-web 0.21 drops them), so a
 * screen reader could still read the screen and Tab could still reach it. While a sheet is open the screen is `inert`
 * (no Tab, no click, nothing for a screen reader) and `aria-hidden`, which react-native-web 0.21 passes to the page;
 * both go when it closes.
 */
export function underSheet(open: boolean): { "aria-hidden": true; inert: true } | undefined {
  return open ? { "aria-hidden": true, inert: true } : undefined;
}
