import type React from 'react';
import type { Direction } from '../../grid/rules';
/** The touch area over the 3D view. Each platform feeds the same pure gesture layer. */
export type CrossingSurfaceProps = {
  children?: React.ReactNode;
  active: boolean;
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
