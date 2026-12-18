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

/** One finger-down event's taps: each finger that went down is a tap, in the order they came. */
export function tapsFor(changed: number, tap: () => void) {
  for (let i = 0; i < changed; i++) tap();
}
