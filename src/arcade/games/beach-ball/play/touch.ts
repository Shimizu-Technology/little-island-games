import type React from 'react';
/**
 * The touch area over the 3D beach (spec-beach-ball: "Controls, touch ownership, and return physics").
 * Each platform feeds the same pure layer: every finger's id and its position in points from the
 * board's top-left corner. The rules decide which seat a finger claims and ignore an extra finger on a
 * half that already has one.
 */
export type BeachSurfaceProps = {
  children?: React.ReactNode;
  active: boolean;
  /** This stays the same for the whole match, so a new score never redraws the gesture. */
  label: string;
  down: (id: number, x: number, y: number) => void;
  move: (id: number, x: number, y: number) => void;
  up: (id: number) => void;
  cancel: (id: number | null) => void;
  /** A screen reader's activation: "Tap to continue". */
  tap: () => void;
  /** A screen reader's adjust actions slide the child's paddle one step left or right. */
  slide: (dir: -1 | 1) => void;
};
export const SURFACE_ACTIONS = [
  { name: 'activate', label: 'Continue' },
  { name: 'increment', label: 'Slide right' },
  { name: 'decrement', label: 'Slide left' },
] as const;
/** Runs a screen reader's action on the surface. */
export function surfaceAction(name: string, p: Pick<BeachSurfaceProps, 'tap' | 'slide'>) {
  if (name === 'activate') p.tap();
  else if (name === 'increment') p.slide(1);
  else if (name === 'decrement') p.slide(-1);
}

/** One native touch event, as the gesture's UI-thread callbacks receive it. */
export type TouchKind = 'down' | 'move' | 'up' | 'cancel' | 'finalize';
/** A touch as the gesture reports it, with x and y from the surface's own top-left corner. */
export type TouchPoint = { id: number; x: number; y: number };
export type ManagerStep = 'activate' | 'end' | 'fail' | null;

/** The first finger begins and activates the gesture, the last one lifting ends it, and the system taking it fails it. */
export function managerStep(kind: TouchKind, changed: number, all: number): ManagerStep {
  'worklet';
  if (kind === 'down') return all <= changed ? 'activate' : null;
  if (kind === 'up') return all <= changed ? 'end' : null;
  if (kind === 'cancel') return 'fail';
  return null;
}

/** Packs one event's touches as id, x, y triples, so they cross to the JS thread together and in order. */
export function packTouches(points: readonly TouchPoint[]): number[] {
  'worklet';
  const out: number[] = [];
  for (const p of points) out.push(p.id, p.x, p.y);
  return out;
}

export type TouchHandlers = Pick<BeachSurfaceProps, 'down' | 'move' | 'up' | 'cancel'>;

/** Hands one native touch event to the match on the JS thread. A finalize lets go of every finger. */
export function feedTouches(to: TouchHandlers, kind: TouchKind, packed: readonly number[]) {
  if (kind === 'finalize') {
    to.cancel(null);
    return;
  }
  for (let i = 0; i + 2 < packed.length; i += 3) {
    const id = packed[i];
    if (kind === 'down') to.down(id, packed[i + 1], packed[i + 2]);
    else if (kind === 'move') to.move(id, packed[i + 1], packed[i + 2]);
    else if (kind === 'up') to.up(id);
    else to.cancel(id);
  }
}
