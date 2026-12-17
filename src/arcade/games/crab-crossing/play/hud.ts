/** What the HUD shows. React re-renders only when one of these changes, never per frame. */
import type { CrossingState } from '../crossing/engine';
import type { CrossingLevel } from '../crossing/levels';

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
/** The round's fixed goals, read once when it starts. */
export type HudGoals = { distance: number; shellGoal: number };
export const hudGoals = (level: CrossingLevel | 'endless'): HudGoals =>
  level === 'endless' ? { distance: 0, shellGoal: 0 } : { distance: level.distance, shellGoal: level.shellGoal };

export function hudOf(s: CrossingState, goals: HudGoals): CrossingHud {
  return {
    row: s.furthest,
    distance: goals.distance,
    shells: s.shells,
    shellGoal: goals.shellGoal,
    hearts: s.lives.hearts,
    max: s.lives.maxHearts,
    bumps: s.lives.hit,
    over: s.phase !== 'play',
  };
}
/** True when `s` would show something `hud` does not. Reads the state; builds nothing. */
export const hudChanged = (hud: CrossingHud, s: CrossingState) =>
  hud.row !== s.furthest ||
  hud.shells !== s.shells ||
  hud.hearts !== s.lives.hearts ||
  hud.max !== s.lives.maxHearts ||
  hud.bumps !== s.lives.hit ||
  hud.over !== (s.phase !== 'play');

/**
 * Whether a level's row count has room for the word "ROWS" beside it. Five hearts, the longest
 * count ("88/90") and the shells leave none on a phone, or with larger text; the bar under the
 * count shows the way to go there, and the count's spoken label always says "row".
 */
export const showsRowsWord = (width: number, fontScale: number) => width / Math.min(1.3, Math.max(1, fontScale)) >= 430;
