/**
 * When Rilla cheers (spec: Rilla and outfits): at the nest, every 10 chicks in Endless, and in
 * Endless as the chosen player passes their own best on the family board. A name with no saved
 * score has no best to pass, so it gets no such cheer.
 */
import { boardName } from '../../../progress';
import type { ArcadeId } from '../../../types';
import type { ParadeState } from '../parade/engine';

/** Endless: Rilla cheers each time the count reaches another multiple of this. */
export const CHEER_EVERY = 10;

type Seen = Pick<ParadeState, 'collected' | 'score' | 'phase'>;

/**
 * The score saved on the family board for this name in Rail Parade, or null when the name has
 * none (or only 0), so there is nothing to pass.
 */
export function paradeBest(scores: readonly { game: ArcadeId; name: string; score: number }[], name: string): number | null {
  const own = boardName(name),
    saved = scores.find((s) => s.game === 'rail-parade' && s.name === own);
  return saved && saved.score > 0 ? saved.score : null;
}

/** True when going from `before` to `after` earns a cheer. `best` is the score to pass in Endless. */
export function paradeCheer(before: Seen, after: Seen, endless: boolean, best: number | null): boolean {
  if (after.phase === 'cleared' && before.phase !== 'cleared') return true;
  if (!endless || after.collected <= before.collected) return false;
  if (Math.floor(after.collected / CHEER_EVERY) > Math.floor(before.collected / CHEER_EVERY)) return true;
  return best !== null && before.score <= best && after.score > best;
}

/** Seconds Rilla's cheer plays: a happy flutter with a hop, over the cheer's chirp. */
export const CHEER_SECONDS = 0.6;

export type CheerPose = { lift: number; tilt: number; roll: number };

/**
 * Rilla's cheer, `age` seconds in: two little hops, her chin up and a flutter from side to side.
 * With Reduce Motion she holds one still, happy pose for the same time.
 */
export function cheerPose(age: number, reduced: boolean, out: CheerPose): CheerPose {
  out.lift = out.tilt = out.roll = 0;
  if (age < 0 || age >= CHEER_SECONDS) return out;
  if (reduced) {
    out.lift = 0.06;
    out.tilt = 0.25;
    return out;
  }
  const u = age / CHEER_SECONDS;
  out.lift = 0.18 * Math.abs(Math.sin(2 * Math.PI * u));
  out.tilt = 0.3 * Math.sin(Math.PI * u);
  out.roll = 0.28 * Math.sin(2 * Math.PI * 7 * age) * (1 - u);
  return out;
}
