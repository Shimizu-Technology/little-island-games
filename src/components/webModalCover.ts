const MODAL = '[aria-modal="true"]';
const covering = new WeakSet<Document>();

/**
 * The screen under an open sheet, on the web. Every sheet there is a browser modal drawn beside the page's `#root`,
 * and the props that hide a covered screen on a phone do nothing (react-native-web 0.21 drops them), so a screen
 * reader could still read the screen and Tab could still reach it. From the moment a sheet takes the keyboard focus
 * until no sheet is left, `#root` is `inert` (no Tab, no click, nothing for a screen reader) and `aria-hidden`.
 *
 * Then focus goes back to the button that opened the first sheet, unless something else took it. A modal can't do
 * that itself here: the browser refuses focus inside an inert page, and when one sheet replaces another (Pause, then
 * How to play) the button that opened the second went with the first.
 *
 * One listener covers every sheet, so a screen adds nothing for it. It does nothing on iOS and Android, where a
 * native modal keeps touches and focus to itself.
 */
export function ensureWebModalCover(): void {
  if (typeof document === "undefined" || typeof MutationObserver === "undefined" || !document.body) return;
  const page = document;
  if (covering.has(page)) return;
  covering.add(page);
  let covered: HTMLElement | null = null, opener: HTMLElement | null = null;
  const sheetOpen = (root: HTMLElement) => [...page.querySelectorAll(MODAL)].some((modal) => !root.contains(modal));
  const watch = new MutationObserver(() => {
    if (!covered || sheetOpen(covered)) return;
    const back = opener;
    covered.removeAttribute("inert");
    covered.removeAttribute("aria-hidden");
    covered = opener = null;
    watch.disconnect();
    if ((!page.activeElement || page.activeElement === page.body) && back?.isConnected) back.focus();
  });
  page.addEventListener("focusin", (event) => {
    const root = page.getElementById("root"), modal = (event.target as Element | null)?.closest?.(MODAL);
    // A cover drawn inside the screen itself (a picture puzzle's "pass the device") is part of the screen.
    if (!root || !modal || root.contains(modal)) return;
    if (!covered) {
      const from = event.relatedTarget as HTMLElement | null;
      opener = from && root.contains(from) ? from : null;
      covered = root;
      root.setAttribute("inert", "");
      root.setAttribute("aria-hidden", "true");
      // A sheet closes by leaving the page's body, or by emptying the element it was drawn in, which stays.
      watch.observe(page.body, { childList: true });
    }
    let home: Element = modal;
    while (home.parentElement && home.parentElement !== page.body) home = home.parentElement;
    watch.observe(home, { childList: true });
  });
}
