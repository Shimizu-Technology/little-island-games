import { createContext, useContext, useEffect, useLayoutEffect, useReducer, useRef, type ReactNode } from 'react';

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

/** How often the screen draws a held round's board again while its code may still be loading, in ms (`FirstFrameRetry`). */
export const FIRST_FRAME_RETRY_MS = 50;

/**
 * Around a round's board while the screen holds the round for its first picture. React retries a board that was loading
 * (its Suspense boundary) at a priority that never expires and that every other update interrupts: a lesson moving
 * under the held Show me sheet updates on every display frame, so a lazily loaded board never mounted until the screen's
 * limit let the round go. While `retry()` answers true, this draws the board again every FIRST_FRAME_RETRY_MS as an
 * ordinary update, which React renders without interruption, so a board whose code has loaded mounts then. It draws
 * what `board()` returns, and nothing else changes.
 */
export function FirstFrameRetry({ board, holding, retry }: { board: () => ReactNode; holding: boolean; retry: () => boolean }): ReactNode {
  const [, again] = useReducer((n: number) => n + 1, 0);
  const asking = useRef(retry);
  useLayoutEffect(() => { asking.current = retry; }, [retry]);
  useEffect(() => {
    if (!holding) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const next = () => { timer = setTimeout(() => { if (!asking.current()) return; again(); next(); }, FIRST_FRAME_RETRY_MS); };
    next();
    return () => clearTimeout(timer);
  }, [holding]);
  return board();
}
