import type React from 'react';
import type { Direction } from '../../grid/rules';
/** The touch area over the 3D garden. Each platform feeds the same pure gesture layer. */
export type ParadeSurfaceProps = {
  children?: React.ReactNode;
  active: boolean;
  /** Constant for the round, so a new chick never re-renders the gesture. */
  label: string;
  down: (id: number, x: number, y: number) => void;
  move: (id: number, x: number, y: number) => void;
  up: (id: number) => void;
  cancel: (id: number | null) => void;
  /** A screen reader's directional action: turn without a touch. */
  turn: (direction: Direction) => void;
  /** A screen reader's activation: "Tap to go". */
  go: () => void;
};
export const SURFACE_ACTIONS = [
  { name: 'activate', label: 'Go' },
  { name: 'up', label: 'Turn up' },
  { name: 'right', label: 'Turn right' },
  { name: 'down', label: 'Turn down' },
  { name: 'left', label: 'Turn left' },
] as const;
export const ACTION_DIRECTION: Record<string, Direction> = { up: 'up', right: 'right', down: 'down', left: 'left' };
/**
 * The surface's screen-reader props, the same on the phone and in the Node fallback. iOS sends a VoiceOver double tap to
 * `onAccessibilityTap` alone and never runs the "activate" action for it; without a handler there it touches the middle
 * of the garden instead. Android never calls `onAccessibilityTap` and sends "activate", so one double tap goes once on either.
 */
export function readerProps(p: Pick<ParadeSurfaceProps, 'turn' | 'go'>) {
  return {
    accessible: true, accessibilityRole: 'button', accessibilityActions: [...SURFACE_ACTIONS],
    onAccessibilityTap: () => surfaceAction('activate', p),
    onAccessibilityAction: (e: { nativeEvent: { actionName: string } }) => surfaceAction(e.nativeEvent.actionName, p),
  } as const;
}
/** Runs a screen reader's action on the surface. */
export function surfaceAction(name: string, p: Pick<ParadeSurfaceProps, 'turn' | 'go'>) {
  if (name === 'activate') return p.go();
  const d = ACTION_DIRECTION[name];
  if (d) p.turn(d);
}

/** One native touch event, as the gesture's UI-thread callbacks receive it. */
export type TouchKind = 'down' | 'move' | 'up' | 'cancel' | 'finalize';
export type TouchPoint = { id: number; absoluteX: number; absoluteY: number };
export type ManagerStep = 'activate' | 'end' | 'fail' | null;

/**
 * The gesture manager's step for one touch event: the first finger begins and activates it, it ends
 * when the last finger lifts, and the system taking the touch fails it.
 */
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
  for (const p of points) out.push(p.id, p.absoluteX, p.absoluteY);
  return out;
}

export type TouchHandlers = Pick<ParadeSurfaceProps, 'down' | 'move' | 'up' | 'cancel'>;

/** Hands one native touch event to the round on the JS thread. A finalize lets go of everything. */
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
