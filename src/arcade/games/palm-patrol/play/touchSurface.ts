import type React from 'react';
/**
 * The touch area over the 3D grove (spec: "Movement, thumb clearance and touch rules"). Each platform
 * feeds the same pure layer: a finger's id and its x across the board, in points from the board's left
 * edge. The rules keep the first finger and ignore any other until it lifts.
 */
export type PatrolSurfaceProps = {
  children?: React.ReactNode;
  active: boolean;
  /** Constant for the round, so a new score never re-renders the gesture. */
  label: string;
  down: (id: number, x: number) => void;
  move: (id: number, x: number) => void;
  up: (id: number) => void;
  cancel: (id: number | null) => void;
  /** A screen reader's activation: one toss, or "Tap to continue". */
  tap: () => void;
  /** A screen reader's adjust actions: one step left or right. */
  slide: (dir: -1 | 1) => void;
};
export const SURFACE_ACTIONS = [
  { name: 'activate', label: 'Toss' },
  { name: 'increment', label: 'Slide right' },
  { name: 'decrement', label: 'Slide left' },
] as const;
/** Runs a screen reader's action on the surface. */
export function surfaceAction(name: string, p: Pick<PatrolSurfaceProps, 'tap' | 'slide'>) {
  if (name === 'activate') p.tap();
  else if (name === 'increment') p.slide(1);
  else if (name === 'decrement') p.slide(-1);
}

/** One native touch event, as the gesture's UI-thread callbacks receive it. */
export type TouchKind = 'down' | 'move' | 'up' | 'cancel' | 'finalize';
/** A touch as the gesture reports it: `x` is from the surface's own left edge. */
export type TouchPoint = { id: number; x: number };
export type ManagerStep = 'activate' | 'end' | 'fail' | null;

/** The first finger begins and activates the gesture, the last one lifting ends it, and the system taking it fails it. */
export function managerStep(kind: TouchKind, changed: number, all: number): ManagerStep {
  'worklet';
  if (kind === 'down') return all <= changed ? 'activate' : null;
  if (kind === 'up') return all <= changed ? 'end' : null;
  if (kind === 'cancel') return 'fail';
  return null;
}

/** Packs one event's touches as id, x pairs, so they cross to the JS thread together and in order. */
export function packTouches(points: readonly TouchPoint[]): number[] {
  'worklet';
  const out: number[] = [];
  for (const p of points) out.push(p.id, p.x);
  return out;
}

export type TouchHandlers = Pick<PatrolSurfaceProps, 'down' | 'move' | 'up' | 'cancel'>;

/** Hands one native touch event to the round on the JS thread. A finalize lets go of everything. */
export function feedTouches(to: TouchHandlers, kind: TouchKind, packed: readonly number[]) {
  if (kind === 'finalize') {
    to.cancel(null);
    return;
  }
  for (let i = 0; i + 1 < packed.length; i += 2) {
    const id = packed[i];
    if (kind === 'down') to.down(id, packed[i + 1]);
    else if (kind === 'move') to.move(id, packed[i + 1]);
    else if (kind === 'up') to.up(id);
    else to.cancel(id);
  }
}
