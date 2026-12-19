/** What the flight's HUD shows. React re-renders only when one of these changes, never per frame. */
import type { FlightState } from '../flight/engine';
import type { FlightLevel } from '../flight/levels';
import { COUNT_TICKS } from '../flight/tuning';
import { tailwindStep, type FlightTailwindData } from '../three/frame';

export type FlightHud = {
  passed: number;
  /** Trees to pass; null in Endless. */
  target: number | null;
  golden: number;
  /** Golden fruit for the third star; null in Endless. */
  fruitGoal: number | null;
  score: number;
  hearts: number;
  max: number;
  /** "Tap to fly": hovering before the first tap or after a hit, and back from a pause. */
  tapToFly: boolean;
  /** The 3, 2, 1 count after a pause. */
  count: 3 | 2 | 1 | null;
  /** The engine has ended the flight (landing out of hearts included). */
  over: boolean;
  /**
   * For Reduce Motion's still cues where the board's HUD shows them (play/StillCue.tsx): the gust's way while
   * it is coming or blowing (null in calm), whether it blows, and the tailwind's step (null for none).
   */
  gust: 1 | -1 | null;
  gustBlowing: boolean;
  tailwindStep: 0 | 1 | 2 | null;
};
export type HudGoals = { target: number | null; fruitGoal: number | null };
export const hudGoals = (level: FlightLevel | 'endless'): HudGoals =>
  level === 'endless' ? { target: null, fruitGoal: null } : { target: level.target, fruitGoal: level.fruitGoal };

const countOf = (s: FlightState): 3 | 2 | 1 | null => (s.phase === 'count' ? (Math.min(3, Math.ceil((s.count / COUNT_TICKS) * 3)) as 3 | 2 | 1) : null);
const over = (s: FlightState) => s.phase === 'landing' || s.phase === 'cleared' || s.phase === 'over' || s.phase === 'stopped';
const tapToFly = (s: FlightState) => s.phase === 'start' || s.phase === 'hover' || s.phase === 'ready';
const gustOf = (s: FlightState) => (s.wind && s.wind.mode !== 'calm' ? s.wind.dir : null);
const stepOf = (t: FlightTailwindData | null) => (t ? tailwindStep(t) : null);

/** `tailwind` is the pulse the flight shows (FlightRun.tailwind()). */
export function hudOf(s: FlightState, goals: HudGoals, tailwind: FlightTailwindData | null = null): FlightHud {
  return {
    passed: s.passed,
    target: goals.target,
    golden: s.golden,
    fruitGoal: goals.fruitGoal,
    score: s.score,
    hearts: s.lives.hearts,
    max: s.lives.maxHearts,
    tapToFly: tapToFly(s),
    count: countOf(s),
    over: over(s),
    gust: gustOf(s),
    gustBlowing: s.wind?.mode === 'blowing',
    tailwindStep: stepOf(tailwind),
  };
}
/** True when `s` would show something `hud` does not. Reads the state; builds nothing. */
export function hudChanged(hud: FlightHud, s: FlightState, tailwind: FlightTailwindData | null = null): boolean {
  return (
    hud.passed !== s.passed ||
    hud.golden !== s.golden ||
    hud.score !== s.score ||
    hud.hearts !== s.lives.hearts ||
    hud.max !== s.lives.maxHearts ||
    hud.tapToFly !== tapToFly(s) ||
    hud.count !== countOf(s) ||
    hud.over !== over(s) ||
    hud.gust !== gustOf(s) ||
    hud.gustBlowing !== (s.wind?.mode === 'blowing') ||
    hud.tailwindStep !== stepOf(tailwind)
  );
}
