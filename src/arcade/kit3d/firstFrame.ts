import { createContext } from 'react';

/**
 * How a round's board says its first picture is still to come (`firstFrame` in plays.tsx). Called during the board's
 * first commit, in a layout effect, it asks the shared screen to keep the view the round started from on screen; the
 * function it returns says that picture is drawn, and is called once the frame has been sent, or as the board goes.
 * Called later than that it asks for nothing, and what it returns does nothing.
 */
export type FirstFrameHold = () => () => void;

/** Given by the shared screen around a round's board only: every GLStage inside reports its first frame through it. */
export const FirstFrame = createContext<FirstFrameHold | null>(null);
