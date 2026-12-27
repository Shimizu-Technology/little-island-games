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
  /** VoiceOver's "Check ahead" action: says whether the way forward is clear. */
  check: () => void;
};
/** Double-tap hops forward; the other hops and "Check ahead" are VoiceOver's actions on the game. */
export const SURFACE_ACTIONS = [
  { name: 'activate', label: 'Hop forward' },
  { name: 'left', label: 'Hop left' },
  { name: 'right', label: 'Hop right' },
  { name: 'back', label: 'Hop back' },
  { name: 'check', label: 'Check ahead' },
] as const;
export const ACTION_DIRECTION: Record<string, Direction> = { activate: 'up', left: 'left', right: 'right', back: 'down' };
/** VoiceOver hears this after the game's name: where the other hops are. */
export const SURFACE_HINT = 'Double-tap to hop forward. Hop left, right, back and Check ahead are in actions.';
/**
 * The surface's screen-reader props, the same on the phone and in the Node fallback. iOS sends a VoiceOver double tap to
 * `onAccessibilityTap` alone and never runs the "activate" action for it; without a handler there it touches the middle
 * of the surface instead. Android never calls `onAccessibilityTap` and sends "activate", so one double tap hops forward
 * once on either.
 */
export function readerProps(to: Pick<CrossingSurfaceProps, 'hop' | 'check'>) {
  return {
    accessible: true, accessibilityRole: 'button', accessibilityHint: SURFACE_HINT, accessibilityActions: [...SURFACE_ACTIONS],
    onAccessibilityTap: () => surfaceAction('activate', to),
    onAccessibilityAction: (e: { nativeEvent: { actionName: string } }) => surfaceAction(e.nativeEvent.actionName, to),
  } as const;
}
/** One VoiceOver action on the game surface. */
export function surfaceAction(name: string, to: Pick<CrossingSurfaceProps, 'hop' | 'check'>) {
  if (name === 'check') {
    to.check();
    return;
  }
  const d = ACTION_DIRECTION[name];
  if (d) to.hop(d);
}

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
