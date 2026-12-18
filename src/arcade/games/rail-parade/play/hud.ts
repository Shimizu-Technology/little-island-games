/**
 * What the slim top bar and the resume overlay show (spec: HUD, Pausing). React re-renders only
 * when one of these changes, never per frame.
 */
import type { Direction } from '../../grid/rules';
import { COUNT_MS } from '../parade/tuning';
import { live, paradeView, type ParadeState, type Square } from '../parade/engine';
import { drawnHead } from './moments';

export type ParadeHud = {
  collected: number;
  /** Chicks to the nest; null in Endless. */
  target: number | null;
  score: number;
  hearts: number;
  max: number;
  /** Waiting for the first swipe, or for the next one after a regroup. */
  waiting: boolean;
  /** Held by Pause: "Tap to go", or the 3, 2, 1 count; null while playing. */
  hold: 'held' | 'count' | null;
  /** The count's number, 3 to 1, while counting; 0 otherwise. */
  count: number;
  /** The way the parade will go when the count ends: the child's pending choice, or straight on. */
  heading: Direction;
  /** The Islander's square. */
  head: Square;
  /**
   * Where the Islander is drawn, in decimal squares: part-way along a step held mid-stride. The
   * heading arrow is placed ahead of this, so it never sits on the Islander.
   */
  at: { col: number; row: number };
  over: boolean;
};

const countOf = (s: ParadeState) => (s.hold?.stage === 'count' ? Math.max(1, Math.ceil((s.hold.left / COUNT_MS) * 3)) : 0);
const headingOf = (s: ParadeState): Direction => s.hold?.pending ?? s.direction;

export function hudOf(s: ParadeState, target: number | null): ParadeHud {
  return {
    collected: s.collected,
    target,
    score: s.score,
    hearts: s.lives.hearts,
    max: s.lives.maxHearts,
    waiting: s.phase === 'wait',
    hold: s.hold?.stage ?? null,
    count: countOf(s),
    heading: headingOf(s),
    head: { col: s.body[0].col, row: s.body[0].row },
    at: drawnHead(paradeView(s), { col: s.body[0].col, row: s.body[0].row }),
    over: !live(s),
  };
}

/** True when `s` would show something `hud` does not. Reads the state; builds nothing. */
export function hudChanged(hud: ParadeHud, s: ParadeState): boolean {
  return (
    hud.collected !== s.collected ||
    hud.score !== s.score ||
    hud.hearts !== s.lives.hearts ||
    hud.max !== s.lives.maxHearts ||
    hud.waiting !== (s.phase === 'wait') ||
    hud.hold !== (s.hold?.stage ?? null) ||
    hud.count !== countOf(s) ||
    hud.over !== !live(s) ||
    // The heading arrow shows only during the count, so straight steps alone never re-render.
    (s.hold?.stage === 'count' && (hud.heading !== headingOf(s) || hud.head.col !== s.body[0].col || hud.head.row !== s.body[0].row))
  );
}
