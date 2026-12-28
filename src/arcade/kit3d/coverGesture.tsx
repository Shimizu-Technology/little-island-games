import type React from 'react';

/**
 * The round cover's own gesture (coverGesture.native.tsx). On the web the cover is inert and the page under it too, so
 * there is nothing to claim: the cover is drawn as it is.
 */
export function CoverGesture({ children }: { children: React.ReactElement }) {
  return children;
}
