/**
 * The keyboard focus when one screen opens over another, on the web (src/components/webScreenFocus.ts), on a small
 * stand-in for the page: two stack screens side by side, as Expo Router's web stack draws them. Opening the next screen
 * marks the one it leaves `aria-hidden` and `display: none` while the button that opened it still holds the focus. The
 * browser checks for focus under `aria-hidden` only after the page's own changes have settled, and warns ("Blocked
 * aria-hidden on an element because its descendant retained focus") if it finds any: so does this stand-in.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Record_ = { target: El; oldValue: string | null };
class El {
  attrs = new Map<string, string>(); kids: El[] = []; parentElement: El | null = null; display = 'flex'; visibility = 'visible';
  constructor(public page: Page, public tag = 'div', attrs: Record<string, string> = {}) { for (const [k, v] of Object.entries(attrs)) this.attrs.set(k, v); }
  get children() { return this.kids; }
  add(kid: El) { this.kids.push(kid); kid.parentElement = this; return kid; }
  contains(other: Element | El | null): boolean { for (let e = other as El | null; e; e = e.parentElement) if (e === this) return true; return false; }
  getAttribute(k: string) { return this.attrs.get(k) ?? null; }
  hasAttribute(k: string) { return this.attrs.has(k); }
  setAttribute(k: string, v: string) { const oldValue = this.getAttribute(k); this.attrs.set(k, v); this.page.changed(this, k, oldValue); }
  closest(selector: string): El | null {
    const test = selector === '[aria-hidden="true"]' ? (e: El) => e.getAttribute('aria-hidden') === 'true'
      : selector === '[inert]' ? (e: El) => e.hasAttribute('inert') : null;
    if (!test) throw new Error(`unexpected selector ${selector}`);
    for (let e: El | null = this; e; e = e.parentElement) if (test(e)) return e;
    return null;
  }
  /** Only the two lists the helper asks for. */
  querySelectorAll(selector: string): El[] {
    const heading = selector.includes('h1'), all: El[] = [];
    const match = (e: El) => heading
      ? /^h[1-6]$/.test(e.tag) || e.getAttribute('role') === 'heading'
      : e.tag === 'button' || e.getAttribute('role') === 'button';
    const walk = (e: El) => { for (const k of e.kids) { if (match(k)) all.push(k); walk(k); } };
    walk(this);
    return all;
  }
  get shown(): boolean { return this.display !== 'none' && this.visibility !== 'hidden' && !this.hasAttribute('inert') && (!this.parentElement || this.parentElement.shown); }
  focus() { if (this.shown && !this.hasAttribute('disabled') && (this.tag === 'button' || this.hasAttribute('tabindex'))) this.page.activeElement = this; }
  blur() { if (this.page.activeElement === this) this.page.activeElement = this.page.body; }
}
class Page {
  body = new El(this, 'body'); activeElement: El = this.body; watcher: ((records: Record_[]) => void) | null = null; warnings: string[] = [];
  changed(target: El, attribute: string, oldValue: string | null) {
    if (attribute === 'aria-hidden' && this.watcher) { const tell = this.watcher; queueMicrotask(() => tell([{ target, oldValue }])); }
  }
  /** What the browser does once the page's changes have settled. */
  check() {
    const hidden = this.activeElement.closest('[aria-hidden="true"]');
    if (hidden) this.warnings.push('Blocked aria-hidden on an element because its descendant retained focus.');
    // A focused element no longer drawn loses the focus to the body.
    if (!this.activeElement.shown) this.activeElement = this.body;
  }
}

let page: Page, stack: El;
const settle = async () => { await new Promise(done => setTimeout(done, 0)); page.check(); };
/** A screen as the stack draws one, with a header row of buttons and then the given content. */
function screen(build: (s: El) => void) { const s = stack.add(new El(page)); build(s); return s; }
/** What the stack does on the web when the next screen opens: the one left is hidden and no longer drawn. */
function open(from: El, to: El) { from.display = 'none'; from.setAttribute('aria-hidden', 'true'); to.display = 'flex'; }

beforeEach(async () => {
  page = new Page();
  stack = page.body.add(new El(page, 'div', { id: 'root' })).add(new El(page));
  vi.stubGlobal('document', page);
  vi.stubGlobal('getComputedStyle', (e: El) => ({ display: e.display, visibility: e.visibility }));
  vi.stubGlobal('MutationObserver', class {
    constructor(private tell: (records: Record_[]) => void) {}
    observe(_el: El, how: { attributeFilter?: string[]; attributeOldValue?: boolean }) {
      expect(how.attributeFilter).toEqual(['aria-hidden']);
      expect(how.attributeOldValue).toBe(true);
      page.watcher = this.tell;
    }
  });
  vi.resetModules();
  (await import('../src/components/webScreenFocus')).ensureWebScreenFocus();
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('the focus when the next screen opens, on the web', () => {
  it('goes to the new screen\'s first heading before the old screen is hidden from the reader, so the browser never warns', async () => {
    let visit!: El, home!: El, title!: El;
    const from = screen(s => { visit = s.add(new El(page, 'button')); });
    const to = screen(s => { s.display = 'none'; home = s.add(new El(page, 'div')).add(new El(page, 'button')); title = s.add(new El(page, 'h1', { role: 'heading' })); });
    visit.focus();
    open(from, to);
    await settle();
    expect(page.warnings).toEqual([]);
    expect(page.activeElement).toBe(title);
    // Focusable for this only: Tab still starts at the screen's first control.
    expect(title.getAttribute('tabindex')).toBe('-1');
    expect(page.activeElement).not.toBe(home);
  });

  it('keeps a heading\'s own tab stop, and skips a heading the new screen hides from the reader', async () => {
    let visit!: El, shown!: El;
    const from = screen(s => { visit = s.add(new El(page, 'button')); });
    const to = screen(s => {
      s.add(new El(page, 'div', { 'aria-hidden': 'true' })).add(new El(page, 'h2', { tabindex: '-1' }));
      shown = s.add(new El(page, 'h2', { tabindex: '0' }));
    });
    visit.focus();
    open(from, to);
    await settle();
    expect(page.activeElement).toBe(shown);
    expect(shown.getAttribute('tabindex')).toBe('0');
    expect(page.warnings).toEqual([]);
  });

  it('goes to the first control of a screen with no heading, and leaves the hidden screen when there is neither', async () => {
    let visit!: El, play!: El;
    const a = screen(s => { visit = s.add(new El(page, 'button')); });
    const b = screen(s => { play = s.add(new El(page, 'div', { role: 'button', tabindex: '0' })); });
    visit.focus();
    open(a, b);
    await settle();
    expect(page.activeElement).toBe(play);
    const c = screen(() => {});
    open(b, c);
    await settle();
    expect(page.activeElement).toBe(page.body);
    expect(page.warnings).toEqual([]);
  });

  it('skips a heading or control that is not drawn, inert or disabled, for the first one that takes the focus', async () => {
    let visit!: El, real!: El;
    const from = screen(s => { visit = s.add(new El(page, 'button')); });
    const to = screen(s => {
      const gone = s.add(new El(page, 'div')); gone.display = 'none'; gone.add(new El(page, 'h1'));
      const unseen = s.add(new El(page, 'h2')); unseen.visibility = 'hidden';
      s.add(new El(page, 'div', { inert: '' })).add(new El(page, 'h2'));
      s.add(new El(page, 'button', { disabled: '' }));
      s.add(new El(page, 'div', { role: 'button', 'aria-disabled': 'true', tabindex: '0' }));
      real = s.add(new El(page, 'button'));
    });
    visit.focus();
    open(from, to);
    await settle();
    expect(page.activeElement).toBe(real);
    expect(page.warnings).toEqual([]);
  });

  it('goes to the screen that is drawn, not a sibling that is neither hidden from the reader nor drawn', async () => {
    let visit!: El, title!: El;
    const from = screen(s => { visit = s.add(new El(page, 'button')); });
    screen(s => { s.display = 'none'; s.add(new El(page, 'h1')); });
    const to = screen(s => { title = s.add(new El(page, 'h1')); });
    visit.focus();
    open(from, to);
    await settle();
    expect(page.activeElement).toBe(title);
  });

  it('leaves the focus where a new screen put it as it opened', async () => {
    let visit!: El, field!: El;
    const from = screen(s => { visit = s.add(new El(page, 'button')); });
    const to = screen(s => { s.add(new El(page, 'h1')); field = s.add(new El(page, 'button')); });
    visit.focus();
    open(from, to);
    field.focus();
    await settle();
    expect(page.activeElement).toBe(field);
  });

  it('leaves alone a part of a screen marked aria-hidden while it is still drawn, and a screen already hidden', async () => {
    let inner!: El;
    const part = screen(s => { inner = s.add(new El(page, 'button')); });
    screen(s => { s.add(new El(page, 'h1')); });
    inner.focus();
    part.setAttribute('aria-hidden', 'true');
    await new Promise(done => setTimeout(done, 0));
    expect(page.activeElement).toBe(inner);
    part.display = 'none';
    part.setAttribute('aria-hidden', 'true');
    await new Promise(done => setTimeout(done, 0));
    expect(page.activeElement).toBe(inner);
  });

  it('is started with the app\'s other web helpers, watches once, and does nothing without a page', async () => {
    expect(readFileSync('src/app/_layout.tsx', 'utf8')).toMatch(/^\s+ensureWebScreenFocus\(\);$/m);
    const watcher = page.watcher;
    (await import('../src/components/webScreenFocus')).ensureWebScreenFocus();
    expect(page.watcher).toBe(watcher);
    vi.stubGlobal('document', undefined);
    vi.resetModules();
    await expect(import('../src/components/webScreenFocus').then(m => m.ensureWebScreenFocus())).resolves.toBeUndefined();
  });
});
