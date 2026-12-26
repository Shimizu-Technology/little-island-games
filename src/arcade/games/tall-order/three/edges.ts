/**
 * The beach's side scenery at the screen's edges (order p1.18). Pure: no React and no three.
 *
 * The camera only ever moves straight up and down, so where a thing is drawn across the screen never changes in play.
 * A palm or the stand that would be cut by the screen's side edge would stay a fragment the whole climb (a frond's tip
 * floating in the sky, a slab of awning), so on each screen each is placed either where it stands, if it is drawn
 * whole there, or moved out just past the edge, so it is never drawn cut into pieces in play. The end view zooms out
 * and brings it back into the picture with the sand.
 */
import { depthScale } from './view';

/** How far past the edge a moved piece's nearest point is put, in H across the screen. */
export const EDGE_MARGIN = 0.01;

/** Where a point at (x, z) is drawn across the screen, in H in the fruit plane, the camera's axis at `poseX`. */
export const screenX = (poseX: number, x: number, z: number) => poseX + (x - poseX) * depthScale(z);

/** The leftmost and rightmost places a piece's points are drawn across the screen, moved `dx` from where they stand. */
export function drawnSpan(points: readonly (readonly [number, number])[], dx: number, poseX: number): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const [x, z] of points) { const s = screenX(poseX, x + dx, z); lo = Math.min(lo, s); hi = Math.max(hi, s); }
  return [lo, hi];
}

/**
 * How far to move a piece sideways (H, along `side`: −1 left, 1 right) so it is drawn whole or not at all on a screen
 * `half` H either side of the camera's axis: 0 if it is drawn whole or wholly outside already, otherwise just far enough
 * out that its nearest point is EDGE_MARGIN past the edge. `points` are its (x, z) places, its outline included.
 */
export function edgeShift(points: readonly (readonly [number, number])[], poseX: number, half: number, side: -1 | 1): number {
  const lo = poseX - half, hi = poseX + half, [a, b] = drawnSpan(points, 0, poseX);
  if ((a >= lo && b <= hi) || b <= lo || a >= hi) return 0;
  let dx = 0;
  for (let i = 0; i < 12; i++) {
    const [p, q] = drawnSpan(points, dx, poseX), gap = side < 0 ? q - (lo - EDGE_MARGIN) : hi + EDGE_MARGIN - p;
    if (gap <= 1e-9) break;
    // Every point moves at least the farthest one's share of a step across the screen, so one step by that share clears it.
    const k = Math.min(...points.map(([, z]) => depthScale(z)));
    dx += (side * gap) / k;
  }
  return dx;
}
