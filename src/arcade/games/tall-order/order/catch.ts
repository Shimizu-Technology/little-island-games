/**
 * The catch, judged by crossing (design note order p1.01, section 5). A fruit is judged once, at the moment its
 * bottom crosses the catch line, found between two engine ticks. The zone test uses the fruit's, the tray's and the
 * top fruit's sideways positions at that moment.
 */
import { TOWER_REACH, TRAY_SLACK } from './tuning';

/**
 * The moment within a tick, from 0 at its start to 1 at its end, when a bottom going from b0 to b1 crosses the line:
 * from above it (b0 > line) to at or below it (b1 <= line). Null when it doesn't cross in this tick.
 */
export function crossing(b0: number, b1: number, line: number): number | null {
  if (!(b0 > line) || !(b1 <= line)) return null;
  return (b0 - line) / (b0 - b1);
}

/** A value moving linearly over the tick from a (at 0) to b (at 1), at moment f. */
export const between = (a: number, b: number, f: number) => a + (b - a) * f;

/**
 * Whether a fruit with its middle at `fruitX` is caught. On the empty tray (`stacked` 0) the zone is half the tray's
 * width plus TRAY_SLACK around the tray's middle; on the tower it is `reach` (TOWER_REACH, or Helper's) around the top
 * fruit's middle. The tray's and the top fruit's positions are taken at the crossing moment f, between their tick-start
 * and tick-end values.
 */
export function judge(fruitX: number, tray0: number, tray1: number, top0: number, top1: number, f: number, stacked: number, trayWidth: number, reach = TOWER_REACH): boolean {
  if (stacked === 0) return Math.abs(fruitX - between(tray0, tray1, f)) <= trayWidth / 2 + TRAY_SLACK;
  return Math.abs(fruitX - between(top0, top1, f)) <= reach;
}

/** One fruit's bottom over a tick, for ordering crossings. */
export type Falling = { n: number; b0: number; b1: number };

/**
 * Every crossing in one tick, in order of its moment. A catch raises the line from that moment on, and a fruit the
 * raised line passes is judged at that moment. `caughtAt` judges the fruit and says whether it was caught; the line
 * then rises by `rise`. Returns the line at the tick's end.
 */
export function crossingsInTick(fruit: readonly Falling[], line: number, rise: number, caughtAt: (n: number, f: number) => boolean): number {
  const left = [...fruit];
  let at = 0;
  while (left.length) {
    let best = -1, bestF = Infinity;
    for (let i = 0; i < left.length; i++) {
      const f = crossingFrom(left[i], line, at);
      if (f !== null && (f < bestF || (f === bestF && left[i].n < left[best].n))) { best = i; bestF = f; }
    }
    if (best < 0) break;
    const [here] = left.splice(best, 1);
    at = bestF;
    if (caughtAt(here.n, bestF)) line += rise;
  }
  return line;
}

/** When, from moment `at` on, a fruit's bottom meets the line: at once if a raised line already passes it. */
function crossingFrom({ b0, b1 }: Falling, line: number, at: number): number | null {
  if (at > 0 && between(b0, b1, at) <= line) return at;
  return crossing(b0, b1, line);
}
