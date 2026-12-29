/**
 * Flip's own splashes (splash p1.25): a small ring of spray where he leaves the water and where he goes back in, the
 * same ring a missed fruit makes (three/pieces.ts `sprayGeometry`). Pure and drawing only, worked out from what his
 * pose is worked out from (dolphin.ts `dolphinAt`): the latest toss, the big splashes in the round's events, the round's
 * end and its end beat. So swapping them out changes no round.
 *
 * - **When:** each leap he takes (a toss's, a big splash's cheer, the round's end) starts with a ring where he leaves
 *   the water, and one that ends on its own (not cut short by the next) ends with a ring where he goes back in. Each
 *   ring lasts `FLIP_RING_SECONDS`, growing and settling flat as it goes.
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
import { TICKS_PER_SECOND } from '../splash/tuning';
import { CAMERA_DISTANCE } from '../three/camera';
import { CHEER_LEAP_SECONDS, END_LEAP_SECONDS, FLIP_LENGTH, FLIP_Z, LEAP_SECONDS } from './dolphin';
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

type Leap = { readonly from: number; readonly to: number; readonly kind: 'toss' | 'cheer' | 'end' };
const AT_FLIP = (CAMERA_DISTANCE - FLIP_Z) / CAMERA_DISTANCE;

/**
 * Flip's rings on this frame. `afterEnd` is the end beat's seconds drawn so far, as dolphin.ts takes it (none: its
 * first frame); `_clock` the board's seconds, which no ring needs. `lastRing` is how long his last ring lasts.
 */
export function flipRings(s: SplashState, _clock: number, reduced: boolean, afterEnd?: number, lastRing = FLIP_LAST_RING_SECONDS): FlipRing[] {
  if (reduced) return [];
  let x = 0;
  for (const o of s.toss) x += o.x0;
  x = s.toss.length ? (x / s.toss.length) * AT_FLIP : 0;
  const done = s.phase === 'done';
  // Board seconds, with the end beat after the round's last tick.
  const end = done ? s.tick / TICKS_PER_SECOND : Infinity, now = (done ? end + Math.max(0, afterEnd ?? 0) : s.tick / TICKS_PER_SECOND);
  const leaps: Leap[] = [];
  if (s.toss.length) { const launch = Math.min(...s.toss.map(o => o.launch)) / TICKS_PER_SECOND; leaps.push({ from: launch, to: launch + LEAP_SECONDS, kind: 'toss' }); }
  for (const e of s.events) if (e.kind === 'bigSplash') { const at = e.tick / TICKS_PER_SECOND; leaps.push({ from: at, to: at + CHEER_LEAP_SECONDS, kind: 'cheer' }); }
  if (done) leaps.push({ from: end, to: end + END_LEAP_SECONDS, kind: 'end' });
  /** The leap he is in at board second `t`, as dolphinAt chooses it: the round's end, then the newest cheer, then the toss. */
  const active = (t: number): Leap | null => {
    if (t >= end) return leaps.find(l => l.kind === 'end') ?? null;
    let cheer: Leap | null = null;
    for (const l of leaps) if (l.kind === 'cheer' && l.from <= t && t < l.to && (!cheer || l.from > cheer.from)) cheer = l;
    return cheer ?? leaps.find(l => l.kind === 'toss' && l.from <= t && t < l.to) ?? null;
  };
  const out: FlipRing[] = [], eps = 1e-6;
  for (const l of leaps) {
    // Out of the water as the leap begins, if it is the leap he takes then.
    if (active(l.from + eps) === l) {
      const age = now - l.from;
      if (age >= 0 && age < FLIP_RING_SECONDS) out.push({ x, age, life: FLIP_RING_SECONDS, kind: 'out' });
    }
    // Back in as it ends on its own: still his leap just before, and not cut short by the round's end. A leap ending on
    // the round's last tick gives no ring of its own there (the end's leap begins at once), even where the seconds,
    // worked out two ways, differ by a rounding step.
    if (l.to <= now + eps && active(l.to - eps) === l && (l.kind === 'end' || l.to < end - eps)) {
      const life = l.kind === 'end' ? lastRing : FLIP_RING_SECONDS, age = now - l.to;
      if (age >= 0 && age < life) out.push({ x, age, life, kind: 'in' });
    }
  }
  return out;
}
