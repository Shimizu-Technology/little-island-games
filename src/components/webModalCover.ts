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
 * An inert page with no sheet over it would be frozen, so while it is covered every open sheet is watched, whether or
 * not it ever took the focus, and any change to one checks again.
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
  const check = () => {
    const root = covered;
    if (!root) return;
    // A cover drawn inside the screen itself (a picture puzzle's "pass the device") is part of the screen, not a sheet.
    const sheets = [...page.querySelectorAll(MODAL)].filter((modal) => !root.contains(modal));
    for (const sheet of sheets) {
      // A sheet closes by leaving the page's body, or by emptying the element it was drawn in, which stays.
      let home: Element = sheet;
      while (home.parentElement && home.parentElement !== page.body) home = home.parentElement;
      watch.observe(home, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-modal"] });
    }
    if (sheets.length) return;
    const back = opener;
    covered = opener = null;
    watch.disconnect();
    root.removeAttribute("inert");
    root.removeAttribute("aria-hidden");
    if ((!page.activeElement || page.activeElement === page.body) && back?.isConnected) back.focus?.();
  };
  const watch = new MutationObserver(check);
  const focused = (target: Element | null, from: HTMLElement | null) => {
    const root = page.getElementById("root"), modal = target?.closest?.(MODAL);
    if (covered || !root || !modal?.isConnected || root.contains(modal)) return;
    covered = root;
    opener = from && root.contains(from) ? from : null;
    root.setAttribute("inert", "");
    root.setAttribute("aria-hidden", "true");
    watch.observe(page.body, { childList: true });
    check();
  };
  page.addEventListener("focusin", (event) => focused(event.target as Element | null, event.relatedTarget as HTMLElement | null));
  // A sheet that is open as the app starts takes the focus before this listens.
  focused(page.activeElement, null);
}
