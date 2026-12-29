import { createElement, lazy, type ComponentType } from 'react';

/** A component that loads its code the first time it draws, as `React.lazy` does, and can be told to start sooner. */
export type PreloadableLazy<P extends object> = ComponentType<P> & {
  /** Starts loading the code now, once; again after a load that failed. Resolves when it is in, rejects if it fails. */
  preload(): Promise<void>;
  /** Whether the code is in: drawn now, the component never suspends. */
  readonly loaded: boolean;
};

/**
 * `React.lazy` for a 3D board or lesson that the screen may load ahead of time (`preloadBoard`/`preloadLesson` on the
 * play entry, plays.tsx). Before its code is in it draws exactly as `React.lazy(load)` does, under the same Suspense
 * fallback. Once `preload()` (or an earlier draw) has brought the code in, it draws the loaded component straight away,
 * so its Suspense boundary never suspends: no fallback, no retry for React to schedule, and nothing a moving lesson's
 * updates can hold back (FirstFrameRetry, firstFrame.ts).
 *
 * Failures. A warming load (`preload()`) that fails is never what a draw sees: it is forgotten, and a draw then, or one
 * already waiting on it, starts a fresh load of its own and suspends as `React.lazy` does. A load a draw started that
 * fails is kept, as `React.lazy` keeps it: that draw, and any draw after it, shows its error boundary, and no draw
 * starts a load again (offline, a draw that retried would retry for ever). The next `preload()` forgets that failure
 * and tries again, so the next start card, Show me or round does. `preload()` rejects with its error: a caller that
 * only warms the code catches it (the screen does, ArcadeScreen.tsx).
 */
export function preloadableLazy<P extends object>(load: () => Promise<{ default: ComponentType<P> }>): PreloadableLazy<P> {
  type Module = { default: ComponentType<P> };
  let Loaded: ComponentType<P> | null = null;
  // Started from a resolved promise, so a loader that throws at once rejects as one that fails later does.
  const loadNow = () => Promise.resolve().then(load).then((m) => { Loaded = m.default; return m; });
  // `preload()`'s load while it is out; null once it failed.
  let warming: Promise<Module> | null = null;
  // A draw's own load failed: kept for the draws after it (in `Lazy`) until the next `preload()`.
  let drawFailed = false;
  // What a draw waits on: the warming load if one is out, and should that fail, a fresh load of its own.
  const forDraw = (): Promise<Module> => {
    const own = () => loadNow().catch((error: unknown) => { drawFailed = true; throw error; });
    return warming ? warming.catch(own) : own();
  };
  let Lazy = lazy(forDraw);
  const preload = () => {
    if (Loaded) return Promise.resolve();
    // React.lazy keeps a failed load for good, so a fresh one stands in for the draws after this try.
    if (drawFailed) { drawFailed = false; Lazy = lazy(forDraw); }
    if (!warming) {
      const started = loadNow();
      warming = started;
      started.catch(() => { if (warming === started) warming = null; });
    }
    return warming.then(() => undefined);
  };
  // Each draw picks again: before the code is in, nothing under it has mounted (a suspended first draw keeps no state),
  // and once it is in every draw takes the loaded component, so a mounted one never changes type.
  function Preloadable(props: P) {
    return Loaded ? createElement(Loaded, props) : createElement(Lazy as unknown as ComponentType<P>, props);
  }
  return Object.defineProperties(Preloadable, {
    preload: { value: preload },
    loaded: { get: () => Loaded !== null },
  }) as PreloadableLazy<P>;
}
