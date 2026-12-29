import { createElement, lazy, type ComponentType } from 'react';

/** A component that loads its code the first time it draws, as `React.lazy` does, and can be told to start sooner. */
export type PreloadableLazy<P extends object> = ComponentType<P> & {
  /** Starts loading the code now, once; again after a load that failed. Resolves when it is in. */
  preload(): Promise<void>;
  /** Whether the code is in: drawn now, the component never suspends. */
  readonly loaded: boolean;
};

/**
 * `React.lazy` for a 3D board or lesson that the screen may load ahead of time (`preloadBoard`/`preloadLesson` on the
 * play entry, plays.tsx). Before its code is in it draws exactly as `React.lazy(load)` does, under the same Suspense
 * fallback. Once `preload()` (or an earlier draw) has brought the code in, it draws the loaded component straight away,
 * so its Suspense boundary never suspends: no fallback, no retry for React to schedule, and nothing a moving lesson's
 * updates can hold back (FirstFrameRetry, firstFrame.ts). A load that fails is forgotten, so the next preload or draw
 * tries again, and the draw that failed shows its error boundary as `React.lazy` would.
 */
export function preloadableLazy<P extends object>(load: () => Promise<{ default: ComponentType<P> }>): PreloadableLazy<P> {
  let Loaded: ComponentType<P> | null = null;
  let pending: Promise<{ default: ComponentType<P> }> | null = null;
  const start = () => (pending ??= load().then(
    (m) => { Loaded = m.default; return m; },
    // React.lazy keeps a failed load for good, so a fresh one stands in for the next draw.
    (error: unknown) => { pending = null; Lazy = lazy(start); throw error; },
  ));
  let Lazy = lazy(start);
  // Each draw picks again: before the code is in, nothing under it has mounted (a suspended first draw keeps no state),
  // and once it is in every draw takes the loaded component, so a mounted one never changes type.
  function Preloadable(props: P) {
    return Loaded ? createElement(Loaded, props) : createElement(Lazy as unknown as ComponentType<P>, props);
  }
  return Object.defineProperties(Preloadable, {
    preload: { value: () => start().then(() => undefined) },
    loaded: { get: () => Loaded !== null },
  }) as PreloadableLazy<P>;
}
