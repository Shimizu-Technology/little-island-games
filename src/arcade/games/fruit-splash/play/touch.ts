import type React from 'react';
/**
 * The touch surface under every control (design note §1, rule 1). Each platform reports `(kind, id, x, y)` in points
 * from the surface's top-left: native multi-touch (Surface.native.tsx), web pointers with capture, where a mouse is a
 * pointer and needs button 0 (Surface.web.tsx), and a plain view in Node (Surface.tsx). The score and Finish are
 * siblings drawn above the surface, never its children, so a touch that starts on a control never reaches it.
 */
export type SplashSurfaceProps = {
  children?: React.ReactNode;
  active: boolean;
  label: string;
  down: (id: number, x: number, y: number) => void;
  move: (id: number, x: number, y: number) => void;
  up: (id: number) => void;
  cancel: (id: number | null) => void;
  /** A screen reader's activation: the tap that resumes a paused round. */
  tap: () => void;
};
export { feedTouches, managerStep, packTouches, type TouchKind, type TouchPoint } from '../../beach-ball/play/touch';
