/**
 * Flip's own splashes (splash p1.25): a small ring of spray where he leaves the water and where he goes back in, the
 * same ring a missed fruit makes (three/pieces.ts `sprayGeometry`). Pure and drawing only, read off his own path
 * (dolphin.ts `flipPath`, splash p1.26), so swapping them out changes no round.
 *
 * - **When and where:** a leap he takes from the waves (a toss's, a big splash's cheer, the round's end) has a ring
 *   where he leaves the water: as it begins when he is at the surface, or where his middle comes up through his
 *   resting height when it begins from under the water. A leap begun in the air, from another leap, has none: he never
 *   went in. A leap that ends on its own (not cut short by the next) has a ring where he goes back in, as it ends. Each
 *   ring stands where he is at that moment, and lasts `FLIP_RING_SECONDS`, growing and settling flat as it goes.
 * - **Before the card:** the round's end beat (endBeat.ts) has him dive back in at `END_LEAP_SECONDS`; that ring is
 *   quicker, so it has settled `FLIP_RING_CLEAR` before the shortest beat ends and the card opens. Every ring from
 *   earlier in the round has ended by then too.
 * - **Never over a fruit:** each is drawn at his own depth in the waves, just behind him and far behind the halves'
 *   plane (`FLIP_RING_Z`), so with the depth test no ring covers a whole fruit, a puffer fish or a half, as Flip never
 *   does (LagoonWorld.ts).
 * - **Reduce Motion:** none, as a missed fruit's splash is dropped.
 * - **A finished round is always drawn with its end beat** (`afterEnd`, Board.tsx through run.ts): a "Show me" lesson
 *   never reaches the round's end (its script stops while the round plays, tests/splash-lesson-view.test.tsx), so a
 *   finished round without the beat's seconds is drawn as the beat's first frame.
 */
import type { SplashState } from '../splash/engine';
import { BLEND_SECONDS, END_LEAP_SECONDS, FLIP_LENGTH, FLIP_Z, flipPath, REST_Y, WAVE, type FlipRoom } from './dolphin';
import { END_BEAT_SECONDS } from './endBeat';

/** How long each of Flip's rings lasts (s): a missed fruit's splash lasts as long (frame.ts `SPLASH_SECONDS`). */
export const FLIP_RING_SECONDS = 0.5;
/** How long before the shortest end beat ends his last ring has settled (s): six frames at 60 frames a second. */
export const FLIP_RING_CLEAR = 0.1;
/** His last ring of the round, back in the water in the end beat, settles `FLIP_RING_CLEAR` before the shortest beat with a leap ends (Reduce Motion's has none). */
export const FLIP_LAST_RING_SECONDS = Math.min(FLIP_RING_SECONDS, END_BEAT_SECONDS - END_LEAP_SECONDS - FLIP_RING_CLEAR);
/**
 * His ring's depth: just behind every point of him (none is farther than a quarter of his length from his middle), so
 * his body covers its middle and the spray shows round him, never painted across him, and far behind the halves.
 */
export const FLIP_RING_Z = FLIP_Z - 0.25 * FLIP_LENGTH - 0.01;

/** One of Flip's rings: where it is (world x at his depth), how long ago it began and how long it lasts, and why. */
export type FlipRing = { readonly x: number; readonly age: number; readonly life: number; readonly kind: 'out' | 'in' };

/**
 * Flip's rings on this frame. `afterEnd` is the end beat's seconds drawn so far, as dolphin.ts takes it (none: its
 * first frame); `clock` the board's seconds. `lastRing` is how long his last ring lasts; `room` the screen's edges, as
 * his pose takes them.
 */
export function flipRings(s: SplashState, clock: number, reduced: boolean, afterEnd?: number, lastRing = FLIP_LAST_RING_SECONDS, room?: FlipRoom): FlipRing[] {
  if (reduced) return [];
  const done = s.phase === 'done', path = flipPath(s, clock, null, false, done ? Math.max(0, afterEnd ?? 0) : afterEnd, room);
  const { leaps, now } = path, out: FlipRing[] = [], eps = 1e-6;
  const push = (t: number, kind: FlipRing['kind'], life: number) => { const age = now - t; if (age >= -eps && age < life) out.push({ x: path.x(t), age: Math.max(0, age), life, kind }); };
  leaps.forEach((l, i) => {
    const next = leaps[i + 1]?.at ?? Infinity;
    // Out of the water: from the waves as it begins, or from under them where his middle comes up through his resting height.
    const from = path.vert(l.at, i).y;
    let out_: number | null = null;
    if (from >= REST_Y - WAVE && from <= REST_Y + WAVE) out_ = l.at;
    else if (from < REST_Y) {
      let lo = l.at, hi = Math.min(l.at + BLEND_SECONDS, l.at + l.long, next);
      if (path.vert(hi, i + 1).y >= REST_Y) {
        for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (path.vert(mid, i + 1).y < REST_Y) lo = mid; else hi = mid; }
        out_ = hi;
      }
    }
    if (out_ !== null && out_ < next - eps) push(out_, 'out', FLIP_RING_SECONDS);
    // Back in as it ends on its own: not cut short by the next leap (the round's end's included). A leap ending on the
    // round's last tick gives no ring of its own there (the end's leap begins at once), even where the seconds,
    // worked out two ways, differ by a rounding step.
    const ends = l.at + l.long;
    if (ends < next - eps && ends <= now + eps) push(ends, 'in', l.pose === 'end' ? lastRing : FLIP_RING_SECONDS);
  });
  return out;
}
