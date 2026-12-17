/** What the HUD shows. React re-renders only when one of these changes, never per frame. */
import type { CrossingState } from '../crossing/engine';
import { crossingLevel } from '../crossing/levels';

export type CrossingHud = {
  row: number;
  /** Rows to reach; 0 in Endless. */
  distance: number;
  shells: number;
  shellGoal: number;
  hearts: number;
  max: number;
  bumps: number;
  over: boolean;
};
export function hudOf(s: CrossingState): CrossingHud {
  const level = s.level === 'endless' ? null : crossingLevel(s.level);
  return {
    row: s.furthest,
    distance: level?.distance ?? 0,
    shells: s.shells,
    shellGoal: level?.shellGoal ?? 0,
    hearts: s.lives.hearts,
    max: s.lives.maxHearts,
    bumps: s.lives.hit,
    over: s.phase !== 'play',
  };
}
export const sameHud = (a: CrossingHud, b: CrossingHud) => {
  for (const k in a) if (a[k as keyof CrossingHud] !== b[k as keyof CrossingHud]) return false;
  return true;
};
