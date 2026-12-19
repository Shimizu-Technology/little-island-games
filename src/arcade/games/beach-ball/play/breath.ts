/**
 * What the board shows of each ball's serve clock (spec-beach-ball: "Serve flow, point breath, Match
 * Point, and match-end celebration"). These read the state and change nothing, so the board, the
 * rules and the tests all see the same timings.
 *
 * After a point the scoring ball's 1.80 s breath runs: the edge splash for its first 0.80 s, the
 * score pop for its first 0.85 s, the Match point ribbon from 0.90 s when a side is at match point,
 * and the drop-in ring for its last 0.80 s. The opening faceoff is only the drop-in ring. A ball held
 * for a Free Play tier change stands 1.00 s into its breath, and its ring shows once it is let go.
 */
import { BREATH_TICKS, POP_TICKS, RIBBON_TICKS, RING_SCALE, SERVE_WAIT_TICKS, SPLASH_TICKS } from "./constants";
import type { Seat } from "./controls";
import { courtOf, matchPoint, type Ball, type BeachPlayState } from "./state";

export type BreathView = {
  /** The drop-in ring is this many times the ball's size as it shrinks from 3 to 1, and null when it is not shown. */
  ring: number | null;
  /** This is the seat that won the ball's last point while its breath runs, and null otherwise. */
  scorer: Seat | null;
  /** This is where along the end line the ball left while the splash shows, and null otherwise. */
  splash: number | null;
  /** This is the score pop's value (1, 2 or 5) while the pop shows, and null otherwise. */
  pop: number | null;
};

/**
 * The ball whose point is the newest, or null when no ball is in a breath. A ball in a breath
 * scored after any live ball last did, and the most recent point has the longest wait left. Two
 * balls that scored on the same tick share one moment; the lower index is used.
 */
export function latestBreath(balls: readonly Ball[]): number | null {
  let best: number | null = null;
  for (let i = 0; i < balls.length; i++) if (balls[i].point !== null && (best === null || balls[i].wait > balls[best].wait)) best = i;
  return best;
}

/** This is what ball `index` shows of its serve clock right now. */
export function breathView(s: BeachPlayState, index: number): BreathView {
  // The celebration replaces the breath, and nothing of it shows once the match has ended or stopped.
  if (s.phase !== "play") return { ring: null, scorer: null, splash: null, pop: null };
  const b = s.balls[index],
    ring = !b.held && b.wait > 0 && b.wait <= SERVE_WAIT_TICKS ? 1 + ((RING_SCALE - 1) * b.wait) / SERVE_WAIT_TICKS : null;
  if (b.point === null) return { ring, scorer: null, splash: null, pop: null };
  const since = BREATH_TICKS - b.wait;
  return {
    ring,
    scorer: b.point.seat,
    splash: since < SPLASH_TICKS ? b.point.x : null,
    pop: since < POP_TICKS ? courtOf(s).countBy : null,
  };
}

/**
 * The Match point ribbon shows from 0.90 s into the newest point's breath to its end, while a side
 * is at match point. A newer point hides it at once, so that point's own score pop plays first.
 * The celebration replaces it.
 */
export function ribbonShown(s: BeachPlayState): boolean {
  if (s.phase !== "play") return false;
  const latest = latestBreath(s.balls);
  return latest !== null && BREATH_TICKS - s.balls[latest].wait >= RIBBON_TICKS && matchPoint(s.points, courtOf(s).target);
}
