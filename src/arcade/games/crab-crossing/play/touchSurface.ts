import type React from 'react';
import type { Direction } from '../../grid/rules';
/** The touch area over the 3D view. Each platform feeds the same pure gesture layer. */
export type CrossingSurfaceProps = {
  children?: React.ReactNode;
  active: boolean;
  /** Constant for the round: the HUD announces the row, so a new row never re-renders the gesture. */
  label: string;
  down: (id: number, x: number, y: number, time: number) => void;
  move: (id: number, x: number, y: number, time: number) => void;
  up: (id: number) => void;
  cancel: (id: number | null) => void;
  /** VoiceOver and keyboard activation: hop without a touch. */
  hop: (direction: Direction) => void;
};
export const SURFACE_ACTIONS = [
  { name: 'activate', label: 'Hop forward' },
  { name: 'left', label: 'Hop left' },
  { name: 'right', label: 'Hop right' },
  { name: 'back', label: 'Hop back' },
] as const;
export const ACTION_DIRECTION: Record<string, Direction> = { activate: 'up', left: 'left', right: 'right', back: 'down' };

/** One native touch event, as the gesture's UI-thread callbacks receive it. */
export type TouchKind = 'down' | 'move' | 'up' | 'cancel' | 'finalize';
export type TouchPoint = { id: number; absoluteX: number; absoluteY: number };
/** What the gesture's manager does after a touch event, on the UI thread where it is allowed to. */
export type ManagerStep = 'activate' | 'end' | 'fail' | null;

/**
 * The manager's step for one touch event. The first finger begins and activates the gesture; it
 * ends only when the last finger lifts, so a second finger never cuts the first one short; the
 * system taking the touch fails it. `all` counts every finger in the event, the lifted ones too.
 */
export function managerStep(kind: TouchKind, changed: number, all: number): ManagerStep {
  'worklet';
  if (kind === 'down') return all <= changed ? 'activate' : null;
  if (kind === 'up') return all <= changed ? 'end' : null;
  if (kind === 'cancel') return 'fail';
  return null;
}

/**
 * Packs one event's touches as id, x, y triples: plain numbers cross to the JS thread cheaply and
 * in one call, so the round sees the touches of an event together and events in the order they came.
 */
export function packTouches(points: readonly TouchPoint[]): number[] {
  'worklet';
  const out: number[] = [];
  for (const p of points) out.push(p.id, p.absoluteX, p.absoluteY);
  return out;
}

export type TouchHandlers = Pick<CrossingSurfaceProps, 'down' | 'move' | 'up' | 'cancel'>;

/**
 * Hands one native touch event to the round on the JS thread. `time` was read on the UI thread when
 * the touch arrived. A finalize lets go of everything; it comes after the lift that ended the
 * gesture, so it never takes back the hop that lift made.
 */
export function feedTouches(to: TouchHandlers, kind: TouchKind, packed: readonly number[], time: number) {
  if (kind === 'finalize') {
    to.cancel(null);
    return;
  }
  for (let i = 0; i + 2 < packed.length; i += 3) {
    const id = packed[i];
    if (kind === 'down') to.down(id, packed[i + 1], packed[i + 2], time);
    else if (kind === 'move') to.move(id, packed[i + 1], packed[i + 2], time);
    else if (kind === 'up') to.up(id);
    else to.cancel(id);
  }
}
