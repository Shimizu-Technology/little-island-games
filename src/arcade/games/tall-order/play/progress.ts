/**
 * The round's progress picture on the order card (order p1.27c): the Islander walks a short path to the picnic blanket
 * and arrives as the round's last fruit lands, so the picture says why the round ends. It has no clock, no numbers, no
 * colour alarm, no ticking, flashing or sound.
 *
 * Read only from what the round already knows, and never written back:
 * - A world round's drops stop when its drop window closes on the plan's own clock (order/plan.ts, ROUND_TICKS). The
 *   plan clock only ever goes forward, runs on the Helper-off fall whatever Helper does, stands still while the round is
 *   paused, held or counting, and is part of the validated state, so a restored round carries it on. Until the window
 *   closes, the Islander walks the first WALK_ON_CLOCK of the path by that clock.
 * - Once it has closed, no new fruit drops, and the round ends when the last falling fruit lands. The last stretch is
 *   walked as the highest falling fruit comes down to the catch line: each fruit only falls, the catch line only rises
 *   and fruit only leave, so the way the highest one has left only shrinks. The Islander stands on the blanket only once
 *   the round has ended, which is the tick the last fruit lands.
 *
 * Every input only moves one way, so the picture never moves backwards, Helper on or off, after a pause, or after a
 * restore. `walkedAfter` keeps the furthest place reached as well, so a board never draws it further back.
 *
 * World rounds only: Free Play has no window, and Number Stand (the learning world) has no clock (spec-tall-order L63).
 */
import { catchLine } from '../order/camera';
import type { OrderState } from '../order/engine';
import { bottomAt } from '../order/plan';
import { ROUND_TICKS } from '../order/tuning';

/** The share of the path walked by the plan's clock; the rest as the last fruit come down after the window closes. */
export const WALK_ON_CLOCK = 0.9;
/** The furthest the Islander goes while any fruit is still falling: the blanket is reached only when the last one lands. */
export const BEFORE_BLANKET = 0.98;
/** A falling fruit's way down, in H, counted for the last stretch: a fruit starts at most 1 H above the catch line. */
const LAST_FALL = 1;

/** The catching worlds whose rounds show the picture. Number Stand ("learn") and Free Play ("endless") never do. */
export const PROGRESS_WORLDS: ReadonlySet<string> = new Set(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);

export const progressShown = (level: OrderState['level']) => level !== 'endless' && PROGRESS_WORLDS.has(level.split('-')[0]);

const unit = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

export type ProgressSource = Pick<OrderState, 'level' | 'phase' | 'plan' | 'fruit' | 'height' | 'tick'>;

/** How far along the path the Islander is, 0 to 1 (1: on the blanket), or null where the round shows no picture. */
export function roundProgress(s: ProgressSource): number | null {
  if (!progressShown(s.level) || !s.plan) return null;
  if (s.phase !== 'play') return 1;
  if (!s.plan.closed) return WALK_ON_CLOCK * unit(s.plan.tick / ROUND_TICKS);
  const line = catchLine(s.height);
  const left = s.fruit.reduce((most, f) => Math.max(most, unit((bottomAt(f.from, f.at, s.tick, f.fall) - line) / LAST_FALL)), 0);
  return WALK_ON_CLOCK + (BEFORE_BLANKET - WALK_ON_CLOCK) * (1 - left);
}

/** The furthest place reached: the round's progress now, never less than where the Islander already stood. */
export function walkedAfter(before: number | null, s: ProgressSource): number | null {
  const now = roundProgress(s);
  return now === null ? null : Math.max(before ?? 0, now);
}

/** What VoiceOver reads on the picture. Words only, never a number, and never announced: it is read when focused. */
export function progressLabel(p: number): string {
  const where = p >= 1 ? 'at the picnic'
    : p >= 0.85 ? 'nearly there'
      : p >= 0.6 ? 'past halfway'
        : p >= 0.4 ? 'about halfway'
          : p >= 0.15 ? 'on the way'
            : 'just starting';
  return `Picnic path, ${where}`;
}
