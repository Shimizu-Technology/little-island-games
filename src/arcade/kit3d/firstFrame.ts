import { createContext, useContext, useLayoutEffect } from 'react';

/**
 * How a round's board says its first picture is still to come (`firstFrame` in plays.tsx). Called during the board's
 * first commit, in a layout effect, it asks the shared screen to keep the view the round started from on screen; the
 * function it returns says that picture is drawn, and is called once the frame has been sent, or as the board goes.
 * Called later than that it asks for nothing, and what it returns does nothing.
 */
export type FirstFrameHold = () => () => void;

/** Given by the shared screen around a round's board only: every GLStage inside reports its first frame through it. */
export const FirstFrame = createContext<FirstFrameHold | null>(null);

/**
 * For a board that loads its 3D code when the round starts (`React.lazy`): put this in its Suspense fallback. The
 * round's first commit is then the fallback's, and this asks the screen to wait while the code loads; as the board
 * replaces it, its GLStage asks in that same commit, so the view stays until the first picture is drawn (or the
 * screen's limit). Draws nothing.
 */
export function FirstFrameWait(): null {
  const hold = useContext(FirstFrame);
  useLayoutEffect(() => (hold ? hold() : undefined), [hold]);
  return null;
}
