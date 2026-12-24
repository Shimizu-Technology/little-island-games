/**
 * What a round's moments feel like, drawing and vibration only (splash p1.15; spec-fruit-splash "Controls and access").
 * Pure: the board reads the engine's counters and its count, and nothing here is a rule.
 *
 * - **Vibration:** a light tap on a slice and on a big splash; none for a miss or a puffer fish. The board sends each as
 *   the arcade's own cue (`onTone(key, true)`, src/arcade/audio.ts), which vibrates through the app's feel helper
 *   (src/components/feel.ts) only while the app's sound and game-sound switches are on, never while a sheet is open,
 *   never on the web, and never under Reduce Motion, as every other arcade game's vibration (#553 settled the same for
 *   Tall Order). These keys have no clip yet: the round's sounds come with splash p1.17, under the same keys.
 * - **The 3, 2, 1 count** pops in at each number and settles; under Reduce Motion it never moves, and the number still
 *   changes.
 */
import type { SplashState } from '../splash/engine';
import { COUNT_TICKS } from '../splash/tuning';

/** The arcade cue a slice sends, and a big splash's. */
export const SLICE_CUE = 'splash-slice', BIG_SPLASH_CUE = 'splash-big';

export type Counters = Pick<SplashState, 'sliced' | 'bigSplashes' | 'puffed' | 'missed'>;
export type Cue = { readonly key: string; readonly haptic: boolean };

/**
 * The cues for what changed between two looks at the round: a big splash's, a slice's, both, or none. Only one of them
 * vibrates (the big splash's when both come on one frame), so a frame never taps twice. A puffer fish sliced or a fruit
 * missed sends nothing.
 */
export function splashCues(before: Counters, after: Counters): Cue[] {
  const big = after.bigSplashes > before.bigSplashes, slice = after.sliced > before.sliced;
  const out: Cue[] = [];
  if (big) out.push({ key: BIG_SPLASH_CUE, haptic: true });
  if (slice) out.push({ key: SLICE_CUE, haptic: !big });
  return out;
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
