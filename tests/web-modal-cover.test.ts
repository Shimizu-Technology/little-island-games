/**
 * The web's cover for the screen under an open sheet (src/components/webModalCover.ts), on a small stand-in for the
 * page: only what the cover touches, with the browser's rules that shape it. A part that turns inert loses its focus to
 * the body and takes none, and so does an element that leaves the page.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type FocusIn = { target: El; relatedTarget: El | null };
type Watch = { tell: () => void; deep: boolean };
class El {
  attrs = new Map<string, string>(); kids: El[] = []; parentElement: El | null = null;
  constructor(public page: Page, attrs: Record<string, string> = {}) { for (const [k, v] of Object.entries(attrs)) this.attrs.set(k, v); }
  get isConnected(): boolean { return this === this.page.body || !!this.parentElement?.isConnected; }
  add(kid: El) { this.kids.push(kid); kid.parentElement = this; this.page.changed(this); return kid; }
  remove() {
    const from = this.parentElement!;
    if (this.contains(this.page.activeElement)) this.page.activeElement = this.page.body;
    from.kids = from.kids.filter(k => k !== this); this.parentElement = null; this.page.changed(from);
  }
  contains(other: El | null): boolean { for (let e = other; e; e = e.parentElement) if (e === this) return true; return false; }
  closest(selector: string): El | null { for (let e: El | null = this; e; e = e.parentElement) if (selector === '[aria-modal="true"]' && e.attrs.get('aria-modal') === 'true') return e; return null; }
  setAttribute(k: string, v: string) { this.attrs.set(k, v); if (k === 'inert' && this.contains(this.page.activeElement)) this.page.activeElement = this.page.body; }
  removeAttribute(k: string) { this.attrs.delete(k); if (k === 'aria-modal') this.page.changed(this, true); }
  get inert(): boolean { return this.attrs.has('inert') || !!this.parentElement?.inert; }
  focus() {
    if (this.inert || !this.isConnected) return;
    const from = this.page.activeElement === this.page.body ? null : this.page.activeElement;
    this.page.activeElement = this;
    for (const listen of this.page.listeners) listen({ target: this, relatedTarget: from });
  }
}
class Page {
  listeners: ((event: FocusIn) => void)[] = []; watched = new Map<El, Watch>();
  body = new El(this); activeElement: El = this.body;
  /** Tells whoever watches `el`, or watches everything inside something around it. An attribute is only told that second way. */
  changed(el: El, attribute = false) {
    for (let e: El | null = el; e; e = e.parentElement) { const w = this.watched.get(e); if (w && (w.deep || (e === el && !attribute))) queueMicrotask(w.tell); }
  }
  addEventListener(type: string, listen: (event: FocusIn) => void) { if (type === 'focusin') this.listeners.push(listen); }
  getElementById(id: string) { return this.body.kids.find(k => k.attrs.get('id') === id) ?? null; }
  querySelectorAll(selector: string) { const all: El[] = [], walk = (e: El) => { if (e.closest(selector) === e) all.push(e); e.kids.forEach(walk); }; walk(this.body); return all; }
}

let page: Page, root: El, pause: El;
const settle = () => new Promise(done => setTimeout(done, 0));
const cover = () => ({ inert: root.attrs.has('inert'), ariaHidden: root.attrs.get('aria-hidden') });
const COVERED = { inert: true, ariaHidden: 'true' }, OPEN = { inert: false, ariaHidden: undefined };
/** A sheet as react-native-web draws one: an element added to the body for good, and the modal inside it while it shows. */
function sheet() {
  const home = page.body.add(new El(page));
  let shown: El | null = null;
  return {
    open() { shown = new El(page); shown.add(new El(page, { 'aria-modal': 'true' })).add(new El(page)); home.add(shown); },
    focus() { shown!.kids[0].kids[0].focus(); },
    close() { shown!.remove(); shown = null; },
    leave() { home.remove(); },
    unmark() { shown!.kids[0].removeAttribute('aria-modal'); },
  };
}

beforeEach(async () => {
  page = new Page(); root = page.body.add(new El(page, { id: 'root' })); pause = root.add(new El(page));
  vi.stubGlobal('document', page);
  vi.stubGlobal('MutationObserver', class {
    constructor(private tell: () => void) {}
    observe(el: El, how: { subtree?: boolean }) { page.watched.set(el, { tell: this.tell, deep: !!how.subtree }); }
    disconnect() { page.watched.clear(); }
  });
  vi.resetModules();
  (await import('../src/components/webModalCover')).ensureWebModalCover();
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('the screen under an open sheet, on the web', () => {
  it('is covered once the sheet takes the focus, and not before', async () => {
    pause.focus();
    const a = sheet(); a.open(); await settle();
    expect(cover()).toEqual(OPEN);
    a.focus();
    expect(cover()).toEqual(COVERED);
  });

  it('comes back when the sheet closes, with the focus on the button that opened it', async () => {
    pause.focus();
    const a = sheet(); a.open(); a.focus(); a.close(); await settle();
    expect(cover()).toEqual(OPEN);
    expect(page.activeElement).toBe(pause);
    // And again, and when the sheet leaves the page altogether.
    a.open(); a.focus(); expect(cover()).toEqual(COVERED); a.leave(); await settle();
    expect(cover()).toEqual(OPEN);
    expect(page.activeElement).toBe(pause);
  });

  it('stays covered while one sheet replaces another, and the focus still goes back to the first button', async () => {
    pause.focus();
    const paused = sheet(), lesson = sheet();
    paused.open(); paused.focus();
    lesson.open(); paused.close(); await settle();
    expect(cover()).toEqual(COVERED);
    lesson.focus(); paused.open(); lesson.close(); await settle();
    expect(cover()).toEqual(COVERED);
    paused.focus(); paused.close(); await settle();
    expect(cover()).toEqual(OPEN);
    expect(page.activeElement).toBe(pause);
  });

  it('never stays locked when the second sheet closes without ever taking the focus', async () => {
    pause.focus();
    const a = sheet(), b = sheet();
    a.open(); a.focus();
    b.open(); a.close(); await settle();
    expect(cover()).toEqual(COVERED);
    b.close(); await settle();
    expect(cover()).toEqual(OPEN);
    expect(page.activeElement).toBe(pause);
    // One over the other, the top one closed first, then the same two swapped within one moment.
    a.open(); a.focus(); b.open(); b.focus(); b.close(); await settle();
    expect(cover()).toEqual(COVERED);
    a.close(); await settle();
    expect(cover()).toEqual(OPEN);
    a.open(); a.focus(); b.open(); a.close(); b.close(); await settle();
    expect(cover()).toEqual(OPEN);
  });

  it('comes back when only the modal mark goes, deep inside the sheet', async () => {
    const a = sheet(); a.open(); a.focus(); a.unmark(); await settle();
    expect(cover()).toEqual(OPEN);
  });

  it('is covered when a sheet held the focus before the app started listening', async () => {
    page.listeners = []; vi.resetModules();
    const a = sheet(); a.open(); a.focus();
    expect(cover()).toEqual(OPEN);
    (await import('../src/components/webModalCover')).ensureWebModalCover();
    expect(cover()).toEqual(COVERED);
    a.close(); await settle();
    expect(cover()).toEqual(OPEN);
  });

  it('leaves the focus with whatever took it as the sheet closed', async () => {
    pause.focus();
    const a = sheet(), elsewhere = page.body.add(new El(page));
    a.open(); a.focus(); elsewhere.focus(); a.close(); await settle();
    expect(cover()).toEqual(OPEN);
    expect(page.activeElement).toBe(elsewhere);
  });

  it('gives the focus to nothing when nothing had it, or when the button is gone', async () => {
    const a = sheet(); a.open(); a.focus(); a.close(); await settle();
    expect(page.activeElement).toBe(page.body);
    pause.focus(); a.open(); a.focus(); pause.remove(); a.close(); await settle();
    expect(cover()).toEqual(OPEN);
    expect(page.activeElement).toBe(page.body);
  });

  it('leaves the screen alone for a cover drawn inside it', () => {
    const pass = root.add(new El(page, { 'aria-modal': 'true' })).add(new El(page));
    pass.focus();
    expect(cover()).toEqual(OPEN);
  });

  it('is started by the app\'s root layout', () => {
    expect(readFileSync('src/app/_layout.tsx', 'utf8')).toMatch(/^\s+ensureWebModalCover\(\);$/m);
  });

  it('listens once, however often the app starts it, and does nothing without a page', async () => {
    const { ensureWebModalCover } = await import('../src/components/webModalCover');
    ensureWebModalCover();
    expect(page.listeners).toHaveLength(1);
    vi.stubGlobal('document', undefined);
    expect(() => ensureWebModalCover()).not.toThrow();
  });
});
