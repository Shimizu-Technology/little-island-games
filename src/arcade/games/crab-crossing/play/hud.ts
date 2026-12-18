/** What the HUD shows. React re-renders only when one of these changes, never per frame. */
import { crossingView, type CrossingState, type StonePosition } from '../crossing/engine';
import type { CrossingLevel } from '../crossing/levels';

export type CrossingLagoonHud = {
  readonly numbers: readonly number[];
  readonly patternSoFar: readonly number[];
  readonly solved: number;
  readonly total: number;
  readonly nextStones: readonly { readonly col: number; readonly value: number; readonly position: StonePosition }[];
  readonly ahead: number | null;
  readonly wrong: number;
  readonly helper: boolean;
};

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
  counting: boolean;
  lagoon: CrossingLagoonHud | null;
};
/** The round's fixed goals, read once when it starts. */
export type HudGoals = { distance: number; shellGoal: number; counting: boolean };
export const hudGoals = (level: CrossingLevel | 'endless'): HudGoals =>
  level === 'endless'
    ? { distance: 0, shellGoal: 0, counting: false }
    : { distance: level.distance, shellGoal: level.shellGoal, counting: level.counting };

export function hudOf(s: CrossingState, goals: HudGoals): CrossingHud {
  let lagoon: CrossingLagoonHud | null = null;
  if (goals.counting) {
    const v = crossingView(s).lagoon;
    if (v) {
      lagoon = {
        numbers: v.numbers,
        patternSoFar: v.patternSoFar,
        solved: v.solved,
        total: v.total,
        nextStones: v.nextStones.map((st) => ({ col: st.col, value: st.value, position: st.position })),
        ahead: v.ahead,
        wrong: v.wrong,
        helper: s.helper,
      };
    }
  }
  return {
    row: s.furthest,
    distance: goals.distance,
    shells: s.shells,
    shellGoal: goals.shellGoal,
    hearts: s.lives.hearts,
    max: s.lives.maxHearts,
    bumps: s.lives.hit,
    over: s.phase !== 'play',
    counting: goals.counting,
    lagoon,
  };
}
/** True when `s` would show something `hud` does not. Reads the state; builds nothing. */
export function hudChanged(hud: CrossingHud, s: CrossingState): boolean {
  if (
    hud.row !== s.furthest ||
    hud.shells !== s.shells ||
    hud.hearts !== s.lives.hearts ||
    hud.max !== s.lives.maxHearts ||
    hud.bumps !== s.lives.hit ||
    hud.over !== (s.phase !== 'play')
  ) {
    return true;
  }
  if (!hud.counting || !hud.lagoon) return false;
  if (hud.lagoon.wrong !== s.wrong || hud.lagoon.helper !== s.helper) return true;
  const nextAhead = crossingView(s).lagoon?.ahead ?? null;
  return hud.lagoon.ahead !== nextAhead;
}

/**
 * Whether a level's row count has room for the word "ROWS" beside it. Five hearts, the longest
 * count ("88/90") and the shells leave none on a phone, or with larger text; the bar under the
 * count shows the way to go there, and the count's spoken label always says "row".
 */
export const showsRowsWord = (width: number, fontScale: number) => width / Math.min(1.3, Math.max(1, fontScale)) >= 430;
/**
 * The number on Endless's BEST pill: the best saved for the name on the card until the Islander
 * passes it, then the row they have reached, live. The saved best and the mark on the ground keep
 * the saved row until the round ends. No saved best shows no pill.
 */
export const shownBest = (saved: number | null, row: number): number | null => (saved ? Math.max(saved, row) : null);
