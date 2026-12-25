const HEADING = 'h1, h2, h3, h4, h5, h6, [role="heading"]';
const CONTROL = 'button, a[href], input, select, textarea, [role="button"], [role="link"], [tabindex]:not([tabindex="-1"])';
const pages = new WeakSet<Document>();

/**
 * The keyboard focus when one screen opens over another, on the web. The stack hides the screen it leaves with
 * `aria-hidden` (and `display: none`) while the button that opened the next one still holds the focus. The browser then
 * refuses the `aria-hidden` and warns ("Blocked aria-hidden on an element because its descendant retained focus"), and
 * the focus falls to the page's body, so a screen reader starts again from the top of nothing in particular.
 *
 * As soon as a screen holding the focus is hidden from view, before the browser next checks, the focus moves to the
 * screen shown beside it: its first heading (made focusable for this, out of the Tab order), or else its first
 * control that is drawn and enabled (one the browser refuses to focus is skipped for the next). With neither, the
 * focus just leaves the hidden screen. A screen that took the focus itself as it opened
 * keeps it. A part of a screen marked `aria-hidden` while it is still drawn is not a screen leaving, and is left alone.
 *
 * One watcher covers every screen. It does nothing on iOS and Android, where the navigator moves the reader itself.
 */
export function ensureWebScreenFocus(): void {
  if (typeof document === "undefined" || typeof MutationObserver === "undefined" || typeof getComputedStyle === "undefined" || !document.body) return;
  const page = document;
  if (pages.has(page)) return;
  pages.add(page);
  new MutationObserver(records => {
    for (const { target, oldValue } of records) {
      const hidden = target as HTMLElement, focus = page.activeElement as HTMLElement | null;
      if (oldValue === "true" || hidden.getAttribute?.("aria-hidden") !== "true" || !focus || focus === page.body || !hidden.contains(focus) || getComputedStyle(hidden).display !== "none") continue;
      const shown = [...(hidden.parentElement?.children ?? [])].find(screen => screen !== hidden && screen.getAttribute("aria-hidden") !== "true" && getComputedStyle(screen).display !== "none") as HTMLElement | undefined;
      // Drawn and reachable: not inside anything hidden from the reader, inert, or not drawn at all.
      const drawn = (el: HTMLElement) => {
        if (el.closest('[aria-hidden="true"]') || el.closest("[inert]")) return false;
        for (let e: HTMLElement | null = el; e && e !== shown?.parentElement; e = e.parentElement) {
          const style = getComputedStyle(e);
          if (style.display === "none" || style.visibility === "hidden") return false;
        }
        return true;
      };
      const enabled = (el: HTMLElement) => !el.hasAttribute("disabled") && el.getAttribute("aria-disabled") !== "true";
      const headings = shown ? [...shown.querySelectorAll<HTMLElement>(HEADING)].filter(drawn) : [];
      const controls = shown ? [...shown.querySelectorAll<HTMLElement>(CONTROL)].filter(el => drawn(el) && enabled(el)) : [];
      for (const next of [...headings, ...controls]) {
        if (headings.includes(next) && !next.hasAttribute("tabindex")) next.setAttribute("tabindex", "-1");
        next.focus({ preventScroll: true });
        if (page.activeElement === next) break;
      }
      if (hidden.contains(page.activeElement)) focus.blur();
    }
  }).observe(page.body, { subtree: true, attributes: true, attributeFilter: ["aria-hidden"], attributeOldValue: true });
}
