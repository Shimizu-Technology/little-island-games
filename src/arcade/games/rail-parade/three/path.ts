/**
 * One smooth path for the whole parade (spec: Breadcrumb corner following). The line's path is the
 * polyline through `next`, `body[0]`, `body[1]`, ... with each 90° corner rounded into a quarter
 * circle of radius 0.45 square. Everyone stands on that path, one square apart, so Rilla and every
 * chick follow the Islander's exact curve: no snapping, no cutting across, no whip.
 *
 * Positions are measured along the polyline (one square per step), so on straight runs each drawn
 * centre is exactly its grid position, and the arcs stay inside the corner's own square.
 *
 * A turn the rules have not yet made is not on the path: the corner the Islander is leaving grows
 * from sharp to fully round over that step, so the Islander leaves its square's centre in a straight
 * line and the followers meet the full curve. A turn that is queued and certain (`paradeAhead` in
 * play/ahead.ts) is drawn early instead: the square after the one being entered joins the front of
 * the path, and the corner there is rounded as much as the Islander's distance to it allows, up to
 * the full radius, so the Islander starts round it up to 0.45 square before the centre. That corner
 * keeps its radius as the step commits and it becomes the corner being left. Nothing jumps when a
 * step starts or commits.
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
  /** 1 when a square ahead of `head` leads the path: `sample` counts from `head` all the same. */
  lead = 0;

  /**
   * Lay the path through `head` (if any) then `squares`. `growth` (0..1) is how round the corner at
   * the first of `squares` is when `head` is set: the Islander's step progress. `trail` is the
   * square the tail last left, if the caller knows it: nobody stands there, but it says which way
   * the tail's own square turns, so the last chick keeps its curve when a step commits.
   *
   * `ahead`, with `head` set, is the square the parade will turn into after `head` (a certain turn,
   * drawn early): the corner at `head` is rounded by `aheadRadius`. `held` is how round the corner
   * at the first of `squares` already was when the step began (it was drawn early): it never grows
   * back from sharp.
   */
  set(head: RailSquare | null, squares: readonly RailSquare[], growth: number, trail: RailSquare | null = null, ahead: RailSquare | null = null, aheadRadius = 0, held = 0): this {
    const lead = head && ahead ? 1 : 0;
    let n = lead + (head ? 1 : 0) + squares.length;
    let i = 0;
    this.lead = lead;
    if (lead) { this.cols[0] = ahead!.col; this.rows[0] = ahead!.row; i = 1; }
    if (head) { this.cols[i] = head.col; this.rows[i] = head.row; i++; }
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
        if (unitA && unitB && ac * bc + ar * br === 0) {
          if (lead && k === 1) r = Math.min(CORNER_RADIUS, Math.max(0, aheadRadius));
          else r = head && k === lead + 1 ? Math.min(CORNER_RADIUS, Math.max(held, CORNER_RADIUS * clamp01(growth))) : CORNER_RADIUS;
        }
      }
      this.radius[k] = r;
    }
    return this;
  }

  /**
   * The point `s` squares back along the path from `head` (s = 0), or from the first of `squares`
   * without one; a square `ahead` lies at s = -1. Past either end the path carries on straight.
   */
  sample(s: number, out: PathSample): PathSample {
    const n = this.length;
    s += this.lead;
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

/** Seconds over which the Islander glides back onto the path when a turn drawn early is not taken. */
export const RECOVER_TAU = 0.06;
/** How far the Islander turns toward a certain turn as soon as it is drawn early, before its corner: a lean into it. */
export const TURN_LEAN = Math.PI / 6;

const sameSquare = (a: RailSquare | null, b: RailSquare | null) => (a === null || b === null ? a === b : a.col === b.col && a.row === b.row);

/**
 * A certain turn drawn early, kept from frame to frame (see `RoundedPath.set`): the square entered
 * and the square after it, the radius its corner was given when it was first drawn (as round as the
 * Islander's distance to it allows), and that radius again as the corner being left once the step
 * commits. If the rules take another way after all (a swipe in Pause's count replaced the queue),
 * the path changes under the Islander: `offset` (in squares) is where the Islander was drawn on the
 * old path less where it stands on the new one, and fades over `RECOVER_TAU`, so it glides back
 * onto the line instead of jumping. Plain numbers; no allocation per frame.
 */
export class EarlyTurn {
  /** For `RoundedPath.set`: the square after `head` the parade will turn into, its corner's radius, and the leaving corner's. */
  ahead: RailSquare | null = null;
  radius = 0;
  held = 0;
  readonly offset = { col: 0, row: 0 };

  private readonly to = { col: 0, row: 0 };
  private readonly at = { col: 0, row: 0 };
  private readonly was = { col: 0, row: 0 };
  private readonly last = { col: 0, row: 0 };
  private stepping = false;
  private readonly scratch = new RoundedPath();
  private readonly a = createSample();
  private readonly b = createSample();

  /**
   * This frame's `head` (the square being entered, or null while not moving), the line, the eased
   * progress and trail as the garden lays them, the certain turn's square after `head` (or null),
   * and the frame's seconds (0 while paused: nothing changes).
   */
  update(head: RailSquare | null, body: readonly RailSquare[], eased: number, trail: RailSquare | null, ahead: RailSquare | null, dt: number): void {
    if (dt > 0) {
      const k = Math.exp(-dt / RECOVER_TAU);
      this.offset.col *= k;
      this.offset.row *= k;
      if (Math.abs(this.offset.col) + Math.abs(this.offset.row) < 1e-5) { this.offset.col = 0; this.offset.row = 0; }
    }
    const from = body[0] ?? null;
    if (!head || !from) {
      // The step into a corner drawn early ended in a stop (Pause's count chose a way into a grace
      // or the snake, all in one frame): the Islander stands on that square's centre now, but was
      // drawn round its corner. Where the old path had it at the step's end, [ahead, from, ...body],
      // less the centre, glides away as above.
      if (this.stepping && this.ahead && from && sameSquare(this.last, from)) {
        this.scratch.set(this.ahead, body, 0, trail, null, 0, this.radius).sample(1, this.a);
        this.offset.col += this.a.col - from.col;
        this.offset.row += this.a.row - from.row;
      }
      this.stepping = false; this.ahead = null; this.radius = 0; this.held = 0;
      return;
    }
    // A copy: `to` is rewritten below, and the old answer is needed to place the Islander.
    let drawn: RailSquare | null = null;
    if (this.ahead) { this.was.col = this.ahead.col; this.was.row = this.ahead.row; drawn = this.was; }
    const same = this.stepping && sameSquare(this.last, head);
    const committed = this.stepping && !same && sameSquare(this.last, from);
    let oldHead: RailSquare | null = null, oldAhead: RailSquare | null = null, oldRadius = 0, oldHeld = 0;
    if (same) {
      if (sameSquare(drawn, ahead)) return;
      // Mid-step, the rules' answer changed: draw the new one, from where the Islander was.
      oldHead = head; oldAhead = drawn; oldRadius = this.radius; oldHeld = this.held;
    } else if (committed) {
      if (drawn) {
        if (sameSquare(drawn, head)) this.held = this.radius;
        else { oldHead = drawn; oldHeld = this.radius; this.held = 0; }
      } else this.held = 0;
    } else this.held = 0;
    this.stepping = true;
    this.last.col = head.col; this.last.row = head.row;
    if (ahead) {
      this.to.col = ahead.col; this.to.row = ahead.row;
      this.ahead = this.to;
      // As round as the Islander's distance to the corner allows: it is at the corner's start, never past it.
      this.radius = Math.min(CORNER_RADIUS, Math.max(0, 1 - clamp01(eased)));
    } else { this.ahead = null; this.radius = 0; }
    if (oldHead) {
      const s = memberDistance(0, true, eased);
      this.at.col = oldHead.col; this.at.row = oldHead.row;
      this.scratch.set(this.at, body, eased, trail, oldAhead, oldRadius, oldHeld).sample(s, this.a);
      this.scratch.set(head, body, eased, trail, this.ahead, this.radius, this.held).sample(s, this.b);
      this.offset.col += this.a.col - this.b.col;
      this.offset.row += this.a.row - this.b.row;
    }
  }

  /** A line that jumps (a regroup, a new round): nothing carries over. */
  reset(): void {
    this.stepping = false;
    this.ahead = null;
    this.radius = 0;
    this.held = 0;
    this.offset.col = 0;
    this.offset.row = 0;
  }
}

/**
 * The heading to face through a turn drawn early, from the moment it is certain until the corner is
 * behind the Islander: the path's own heading, turned up to `lean` further toward the new way. On
 * the straight before the corner that is a lean into the turn at once; on the corner it keeps the
 * eased heading up with the curve; past it, the path already faces the new way.
 */
export function leanInto(pathYaw: number, wayYaw: number, lean = TURN_LEAN): number {
  let d = (wayYaw - pathYaw) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return pathYaw + Math.sign(d) * Math.min(Math.abs(d), lean);
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
