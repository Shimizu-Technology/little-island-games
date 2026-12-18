/**
 * One smooth path for the whole parade (spec: Breadcrumb corner following). The line's path is the
 * polyline through `next`, `body[0]`, `body[1]`, ... with each 90° corner rounded into a quarter
 * circle of radius 0.45 square. Everyone stands on that path, one square apart, so Rilla and every
 * chick follow the Islander's exact curve: no snapping, no cutting across, no whip.
 *
 * Positions are measured along the polyline (one square per step), so on straight runs each drawn
 * centre is exactly its grid position, and the arcs stay inside the corner's own square.
 *
 * The Islander learns which way it turns only when a step starts, so the corner it is leaving grows
 * from sharp to fully round over that step: the Islander leaves its square's centre in a straight
 * line, and the followers meet the full curve. Nothing jumps when a step starts or commits.
 *
 * Pure: plain numbers in, plain numbers out, written into caller-owned scratch.
 */
import type { RailSquare } from './frame';

export const CORNER_RADIUS = 0.45;

/** A drawn position in grid units (decimal column and row) and the direction of travel. */
export type PathSample = { col: number; row: number; dirCol: number; dirRow: number };

export const createSample = (): PathSample => ({ col: 0, row: 0, dirCol: 0, dirRow: -1 });

/** A polyline of squares with a rounding radius at each vertex. Reused frame to frame. */
export class RoundedPath {
  readonly cols: number[] = [];
  readonly rows: number[] = [];
  readonly radius: number[] = [];
  length = 0;

  /**
   * Lay the path through `head` (if any) then `squares`. `growth` (0..1) is how round the corner at
   * the first of `squares` is when `head` is set: the Islander's step progress. `trail` is the
   * square the tail last left, if the caller knows it: nobody stands there, but it says which way
   * the tail's own square turns, so the last chick keeps its curve when a step commits.
   */
  set(head: RailSquare | null, squares: readonly RailSquare[], growth: number, trail: RailSquare | null = null): this {
    let n = (head ? 1 : 0) + squares.length;
    let i = 0;
    if (head) { this.cols[0] = head.col; this.rows[0] = head.row; i = 1; }
    for (let j = 0; j < squares.length; j++, i++) { this.cols[i] = squares[j].col; this.rows[i] = squares[j].row; }
    const last = squares[squares.length - 1];
    if (trail && last && Math.abs(trail.col - last.col) + Math.abs(trail.row - last.row) === 1) {
      this.cols[n] = trail.col; this.rows[n] = trail.row; n++;
    }
    this.length = n;
    for (let k = 0; k < n; k++) {
      let r = 0;
      if (k > 0 && k < n - 1) {
        const ac = this.cols[k - 1] - this.cols[k], ar = this.rows[k - 1] - this.rows[k];
        const bc = this.cols[k + 1] - this.cols[k], br = this.rows[k + 1] - this.rows[k];
        // Only a true 90° turn between neighbouring squares is rounded.
        const unitA = Math.abs(ac) + Math.abs(ar) === 1, unitB = Math.abs(bc) + Math.abs(br) === 1;
        if (unitA && unitB && ac * bc + ar * br === 0) r = CORNER_RADIUS * (head && k === 1 ? clamp01(growth) : 1);
      }
      this.radius[k] = r;
    }
    return this;
  }

  /**
   * The point `s` squares back along the path from its first vertex (s = 0 is the first vertex).
   * Past either end the path carries on straight.
   */
  sample(s: number, out: PathSample): PathSample {
    const n = this.length;
    if (n === 0) { out.col = 0; out.row = 0; out.dirCol = 0; out.dirRow = -1; return out; }
    if (n === 1) { out.col = this.cols[0]; out.row = this.rows[0]; out.dirCol = 0; out.dirRow = -1; return out; }
    let k = Math.floor(s);
    if (k < 0) k = 0;
    if (k > n - 2) k = n - 2;
    const f = s - k;
    // Corner zones: the end of this segment near vertex k, or near vertex k + 1.
    const rk = this.radius[k], rk1 = this.radius[k + 1];
    if (rk > 0 && f < rk && f >= 0) return this.arc(k, s, out);
    if (rk1 > 0 && f > 1 - rk1 && f <= 1) return this.arc(k + 1, s, out);
    const ac = this.cols[k], ar = this.rows[k], bc = this.cols[k + 1], br = this.rows[k + 1];
    out.col = ac + (bc - ac) * f;
    out.row = ar + (br - ar) * f;
    // Travel runs toward the start of the path (lower s).
    const dc = ac - bc, dr = ar - br, len = Math.hypot(dc, dr) || 1;
    out.dirCol = dc / len;
    out.dirRow = dr / len;
    return out;
  }

  /** The quarter circle at vertex k, entered at s = k - r and left at s = k + r. */
  private arc(k: number, s: number, out: PathSample): PathSample {
    const r = this.radius[k];
    const pc = this.cols[k], pr = this.rows[k];
    const uc = this.cols[k - 1] - pc, ur = this.rows[k - 1] - pr; // toward the front of the line
    const wc = this.cols[k + 1] - pc, wr = this.rows[k + 1] - pr; // toward the back
    const t = (s - (k - r)) / (2 * r);
    const phi = clamp01(t) * Math.PI / 2, c = Math.cos(phi), sn = Math.sin(phi);
    // Centre C = P + r u + r w; the point is C - r (cos φ w + sin φ u): P + r u at t = 0, P + r w at t = 1.
    out.col = pc + r * (uc + wc) - r * (c * wc + sn * uc);
    out.row = pr + r * (ur + wr) - r * (c * wr + sn * ur);
    // Travel (toward u) along the circle.
    out.dirCol = c * uc - sn * wc;
    out.dirRow = c * ur - sn * wr;
    return out;
  }
}

/** The view's easing of a step: steady in the arcade (an even glide), eased in Clever Chicks' single steps. */
export function easeStep(progress: number, learning: boolean): number {
  const p = clamp01(progress);
  return learning ? p * p * (3 - 2 * p) : p;
}

/**
 * Where each member of the line is along its path, in squares from the path's first vertex.
 * Member i stands at its square (i + offset) and walks toward the square ahead as the step goes.
 */
export const memberDistance = (index: number, moving: boolean, eased: number) => index + (moving ? 1 - eased : 0);

/** Yaw that turns a model facing -z toward the travel direction (dirCol → +x, dirRow → +z). */
export const headingYaw = (dirCol: number, dirRow: number) => Math.atan2(-dirCol, -dirRow);

/**
 * The square the tail last left, kept from frame to frame: when the line's tail moves on to a
 * neighbouring square, the square it left becomes the trail. A line that jumps (a regroup) has none.
 */
export class TailTrail {
  private col = 0;
  private row = 0;
  private known = false;
  private tailCol = 0;
  private tailRow = 0;
  private hasTail = false;
  private readonly square = { col: 0, row: 0 };

  /** The trail for this frame's line, or null. */
  update(body: readonly RailSquare[]): RailSquare | null {
    const tail = body[body.length - 1];
    if (!tail) { this.known = false; this.hasTail = false; return null; }
    if (this.hasTail && (tail.col !== this.tailCol || tail.row !== this.tailRow)) {
      const adjacent = Math.abs(tail.col - this.tailCol) + Math.abs(tail.row - this.tailRow) === 1;
      this.known = adjacent;
      this.col = this.tailCol;
      this.row = this.tailRow;
    } else if (!this.hasTail) {
      this.known = false;
    }
    this.tailCol = tail.col; this.tailRow = tail.row; this.hasTail = true;
    if (!this.known) return null;
    this.square.col = this.col; this.square.row = this.row;
    return this.square;
  }

  reset(): void { this.known = false; this.hasTail = false; }
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
