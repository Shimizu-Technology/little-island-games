/**
 * The round's arena as a device lays it out. ArcadeScreen reads the arena's laid-out size as it mounts (its host's
 * rect on native, its offsets on the web) and mounts the board only once it has one, or once the arena's onLayout
 * says it (hub/lesson-first-frame). The test renderer's hosts have no layout and never fire onLayout, so a screen test
 * that plays a round gives the arena's host the size a device would read: by default the window less its safe areas and
 * the header's 62, the screen's own first guess, so the board gets the size these tests always gave it.
 */
type Size = { width: number; height: number };
type Insets = { top: number; bottom: number; left: number; right: number };

/** The arena's size on a window, less its safe areas and the round header's 62 (ArcadeScreen's first guess). */
export const arenaOf = (window: Size, insets: Insets): Size =>
  ({ width: window.width - insets.left - insets.right, height: window.height - insets.top - insets.bottom - 62 });

/**
 * A createNodeMock whose arena host reads `size` (read as it is asked, for tests that turn the window), and whose
 * other hosts are `inner`'s (none by default, as the renderer's own).
 */
export const arenaHost = <E extends object = { props: unknown }>(size: Size | (() => Size), inner?: (element: E) => unknown) => (element: E): unknown => {
  const base = inner ? inner(element) : null;
  if ((element as { props?: { testID?: string } | null }).props?.testID !== 'arcade-arena') return base;
  const read = () => (typeof size === 'function' ? size() : size);
  const host = base && typeof base === 'object' ? base : {};
  return Object.defineProperties(host, {
    getBoundingClientRect: { configurable: true, value: () => ({ left: 0, top: 0, x: 0, y: 0, ...read() }) },
    offsetWidth: { configurable: true, get: () => read().width },
    offsetHeight: { configurable: true, get: () => read().height },
  });
};
