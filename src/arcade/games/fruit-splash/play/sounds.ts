/**
 * Which of Fruit Splash's own sounds (play/soundBank.ts) a drawn frame plays (splash p1.17), read from what the engine's
 * counters say changed since the frame before. Pure: nothing here is a rule.
 *
 * - **Toss splash:** each toss as it leaves the waves (`tossed` goes up), on the tick its first fruit launches.
 * - **Slice:** a fruit split. A cut is judged at the start of a frame, on the engine's tick then, as the touches are
 *   applied (play/run.ts), and the board plays the frame's sounds straight after that same frame's step, so a slice is
 *   heard in the frame its cut was judged in, within SLICE_LATE_MS at any frame rate down to 20 a second.
 * - **Puffer puff:** a puffer fish sliced.
 * - **Big splash and Flip's cheer:** both on the one `bigSplash` event a chain raises as it closes (design note §1,
 *   rule 7; `bigSplashes` goes up with it), the close-time bonus already paid.
 * - **Round's end:** no sound of its own. The result card opens after the end beat (play/endBeat.ts: run.ts calls
 *   `onEnd` at the last cut, then `onDone`), and the arcade screen's shared result chime plays then.
 *
 * A miss and a swipe that cuts nothing play nothing. Each sound plays at most once a frame, however many of its moments
 * the frame holds, so four fingers cutting at once never stack four copies into one loud clip.
 */
import type { SplashState } from '../splash/engine';
import { SPLASH_CLIPS, type SplashClip } from './soundBank';

/** A slice is heard within this many milliseconds of the tick its cut is judged on. */
export const SLICE_LATE_MS = 50;

/** The arcade player's key for one of the bank's clips. */
export const splashTone = (clip: SplashClip) => `splash-${clip}` as const;
/** Every key the bank registers, one per clip. */
export const SPLASH_TONES = SPLASH_CLIPS.map(splashTone);
export const TOSS_TONE = splashTone('toss');
export const SLICE_TONE = splashTone('slice');
export const PUFF_TONE = splashTone('puff');
export const BIG_SPLASH_TONE = splashTone('big');
export const CHEER_TONE = splashTone('cheer');

/**
 * How many voices each sound needs, from the closest its moments come in every round a level or Free Play can serve,
 * Helper off, on or switched (tests/splash-sound-gaps.test.ts works them out from the real tosses):
 *
 * - **Slice: four** (`fast`). At most 4 fruit can be cut inside any 0.8 s, so at most 4 slice frames come while one
 *   slice clip (0.16 s) plays and its voice rewinds.
 * - **Big splash and Flip's cheer: four each** (`fast`). A chain's last two fruit are cut at most 0.6 s before it
 *   closes (`2 * CHAIN_TICKS + 1` ticks: up to 0.3 s between them, then up to 0.3 s more), and at most 6 fruit can be
 *   cut inside any 1.3 s, so at most 3 big splashes close inside the 0.7 s one of these clips (0.6 s and 0.5 s) and its
 *   rewind take. In served Free Play with Helper on, three close inside 0.5 s (tests/splash-sound-files.test.tsx
 *   plays that case).
 * - **Toss splash and puffer puff: one each.** Tosses leave at least 1.8 s apart, and a puffer fish comes at most once
 *   in any 0.5 s.
 */
export const SPLASH_FAST: readonly string[] = [SLICE_TONE, BIG_SPLASH_TONE, CHEER_TONE];
export const SPLASH_PAIRED: readonly string[] = [];

/** What the sounds read: the engine's counters. */
export type Heard = Pick<SplashState, 'tossed' | 'sliced' | 'puffed' | 'missed' | 'bigSplashes'>;

/** The sounds for what changed between two looks at the round, in the order they come in a frame. */
export function splashTones(before: Heard, after: Heard, out: string[] = []): string[] {
  out.length = 0;
  if (after.tossed > before.tossed) out.push(TOSS_TONE);
  if (after.sliced > before.sliced) out.push(SLICE_TONE);
  if (after.puffed > before.puffed) out.push(PUFF_TONE);
  if (after.bigSplashes > before.bigSplashes) out.push(BIG_SPLASH_TONE, CHEER_TONE);
  return out;
}
