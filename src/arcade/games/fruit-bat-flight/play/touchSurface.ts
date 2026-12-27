import type React from 'react';
/** The touch area over the forest. Every platform turns a finger going down into one tap. */
export type FlightSurfaceProps = {
  children?: React.ReactNode;
  active: boolean;
  /** Constant for the round, so it never re-renders the gesture. */
  label: string;
  /** Called once for each finger that goes down, and for a screen reader's activation. */
  tap: () => void;
};
export const SURFACE_ACTIONS = [{ name: 'activate', label: 'Lift' }] as const;
/**
 * The surface's screen-reader props, the same on the phone and in the Node fallback. iOS sends a VoiceOver double tap to
 * `onAccessibilityTap` alone and never runs the "activate" action for it; without a handler there it touches the middle
 * of the forest instead. Android never calls `onAccessibilityTap` and sends "activate", so one double tap lifts once on
 * either, and neither does anything while the flight is not playing.
 */
export function readerProps({ active, tap }: Pick<FlightSurfaceProps, 'active' | 'tap'>) {
  return {
    accessible: true, accessibilityRole: 'button', accessibilityActions: [...SURFACE_ACTIONS],
    onAccessibilityTap: () => { if (active) tap(); },
    onAccessibilityAction: (e: { nativeEvent: { actionName: string } }) => { if (active && e.nativeEvent.actionName === 'activate') tap(); },
  } as const;
}

/** One finger-down event's taps: each finger that went down is a tap, in the order they came. */
export function tapsFor(changed: number, tap: () => void) {
  for (let i = 0; i < changed; i++) tap();
}
