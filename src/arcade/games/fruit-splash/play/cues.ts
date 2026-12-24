/**
 * What a round's moments feel like, drawing and vibration only (splash p1.15; spec-fruit-splash "Controls and access").
 * Pure: the board reads the engine's counters and its count, and nothing here is a rule.
 *
 * - **Vibration:** a light tap (`'tap'`) on a slice and on a big splash, one a frame; none for a miss or a puffer fish
 *   (`splashFeel`). The board vibrates it itself through the app's feel helper (play/haptics.ts, as Tall Order does),
 *   only while the app's haptics setting is on and never under Reduce Motion (#553 settled the same for Tall Order).
 * - **Cues:** a slice and a big splash also send the arcade's cue (`onTone(key, false)`, src/arcade/audio.ts), with no
 *   vibration of its own, so nothing vibrates twice. These keys have no clip yet: the round's sounds come with
 *   splash p1.17, under the same keys.
 * - **The 3, 2, 1 count** pops in at each number and settles; under Reduce Motion it never moves, and the number still
 *   changes.
 */
import type { Feel } from '../../../../components/feel';
import type { SplashState } from '../splash/engine';
import { COUNT_TICKS } from '../splash/tuning';

/** The arcade cue a slice sends, and a big splash's. */
export const SLICE_CUE = 'splash-slice', BIG_SPLASH_CUE = 'splash-big';

export type Counters = Pick<SplashState, 'sliced' | 'bigSplashes' | 'puffed' | 'missed'>;

/**
 * The cues for what changed between two looks at the round: a big splash's, a slice's, both, or none. A puffer fish
 * sliced or a fruit missed sends nothing. None of them vibrates (`splashFeel` does that).
 */
export function splashCues(before: Counters, after: Counters): string[] {
  const out: string[] = [];
  if (after.bigSplashes > before.bigSplashes) out.push(BIG_SPLASH_CUE);
  if (after.sliced > before.sliced) out.push(SLICE_CUE);
  return out;
}

/**
 * The vibration for what changed between two looks at the round: a light tap for a slice or a big splash, once even when
 * both come on one frame; none for a puffer fish, a miss, or nothing new.
 */
export function splashFeel(before: Counters, after: Counters): Feel | null {
  return after.bigSplashes > before.bigSplashes || after.sliced > before.sliced ? 'tap' : null;
}

/** How big the count's number pops in, and how it settles over the first part of each number. */
export const COUNT_POP = 1.3;
/**
 * The count's scale on this tick: `COUNT_POP` as each number shows, settling to 1. Always 1 under Reduce Motion, and
 * when no count shows. Rounded to 0.02, so the board redraws it only a few times a number.
 */
export function countScale(s: Pick<SplashState, 'hold' | 'count'>, reduced: boolean): number {
  if (reduced || s.hold !== 'count' || s.count <= 0) return 1;
  const left = (s.count * 3) / COUNT_TICKS, into = Math.ceil(left) - left;
  const settle = Math.max(0, 1 - into / 0.6);
  return Math.round((1 + (COUNT_POP - 1) * settle * settle) * 50) / 50;
}
