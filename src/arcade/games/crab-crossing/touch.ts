import type { Direction } from '../grid/rules';
export type CrabTouch = { id: number; x: number; y: number; time: number; consumed: boolean };
export function crabSwipe(dx: number, dy: number, milliseconds: number): Direction | null {
  'worklet';
  const distance = Math.max(Math.abs(dx), Math.abs(dy));
  if (distance < 12 && !(distance >= 4 && distance / Math.max(1, milliseconds) >= .55)) return null;
  return Math.abs(dx) > Math.abs(dy) ? dx < 0 ? 'left' : 'right' : dy < 0 ? 'up' : 'down';
}
export type CrabSurfaceProps = {
  children: React.ReactNode; active: boolean; label: string;
  down: (id: number, x: number, y: number, time: number) => void;
  drag: (id: number, x: number, y: number, time: number) => void;
  release: (id: number, cancelled: boolean) => void;
  accessibleHop: () => void;
};
