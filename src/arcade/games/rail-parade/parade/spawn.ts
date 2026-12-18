/**
 * Where things appear (spec: Pickups, Bumps): the next mango or nest, and the clear runway a
 * regroup starts from. Pure; the only randomness is the round's own seeded generator.
 */
import { nextRandom } from "../../../types";
import { FOUR, holds, inside, isHedge, manhattan, same, toward, type Direction, type ParadeGarden, type Square } from "./garden";
import { PARADE_SLOTS, RUNWAY, SPAWN_MIN_DISTANCE, START_LENGTH } from "./tuning";

const key = (g: ParadeGarden, p: Square) => p.row * g.cols + p.col;
const at = (g: ParadeGarden, k: number): Square => ({ col: k % g.cols, row: Math.floor(k / g.cols) });

/**
 * Breadth-first search from `from` over open squares (in the garden, not hedged, not `walls`).
 * Returns the parent of every reached square (-1 for `from`, -2 unreached).
 */
function search(g: ParadeGarden, from: Square, walls: readonly Square[]): Int32Array {
  const parent = new Int32Array(g.cols * g.rows).fill(-2),
    blocked = new Uint8Array(g.cols * g.rows);
  for (const h of g.hedges) blocked[key(g, h)] = 1;
  for (const w of walls) if (inside(g, w)) blocked[key(g, w)] = 1;
  const start = key(g, from),
    queue = [start];
  parent[start] = -1;
  for (let i = 0; i < queue.length; i++) {
    const here = at(g, queue[i]);
    for (const d of FOUR) {
      const p = toward(here, d);
      if (!inside(g, p)) continue;
      const k = key(g, p);
      if (blocked[k] || parent[k] !== -2) continue;
      parent[k] = queue[i];
      queue.push(k);
    }
  }
  return parent;
}

/**
 * Whether reaching `to` by the shortest way still leaves a way out: the Islander can then reach
 * its own tail, or the open space around it holds the whole line (an open loop).
 */
function leavesWayOut(g: ParadeGarden, body: readonly Square[], grow: boolean, parent: Int32Array, to: Square): boolean {
  const path: Square[] = [];
  for (let k = key(g, to); k !== -1 && path.length <= g.cols * g.rows; k = parent[k]) path.push(at(g, k));
  // path runs from `to` back to the head; the line follows it, then the old body.
  const length = Math.min(PARADE_SLOTS, body.length + (grow ? 1 : 0)),
    line = [...path, ...body.slice(1)].slice(0, length),
    tail = line[line.length - 1],
    // Collecting holds the tail for the next step, so the tail counts as a wall too.
    reach = search(g, to, line.slice(1)),
    tailReached = FOUR.some((d) => {
      const p = toward(tail, d);
      return inside(g, p) && reach[key(g, p)] !== -2;
    });
  if (tailReached) return true;
  let open = 0;
  for (let k = 0; k < reach.length; k++) if (reach[k] !== -2) open++;
  return open > length;
}

export type Scattered = { at: Square; rng: number; tier: number };
/**
 * The next pickup (spec: Next mango spawn), uniformly among the squares that pass every rule: open,
 * off the snake's patrol row, off the parade, reachable from the Islander with the line as walls,
 * at least two steps from the Islander, and leaving a way out after it. If none passes, the rules
 * relax in a fixed order: the distance first, then the way out, then reachability, down to any
 * open square off the patrol row and off the parade.
 *
 * The open squares are shuffled once with the round's generator and each rule takes the first
 * square in that order that passes it: a uniform choice among the squares that pass.
 */
export function scatter(g: ParadeGarden, body: readonly Square[], grow: boolean, rng: number): Scattered {
  const head = body[0],
    snakeRow = g.snake?.row ?? -1,
    parent = search(g, head, body.slice(1)),
    open: Square[] = [];
  for (let row = 0; row < g.rows; row++)
    for (let col = 0; col < g.cols; col++) {
      const p = { col, row };
      if (row !== snakeRow && !isHedge(g, p) && !holds(body, p)) open.push(p);
    }
  if (!open.length) throw new Error("no open square for a pickup");
  for (let i = open.length - 1; i > 0; i--) {
    const [next, r] = nextRandom(rng),
      j = Math.floor(r * (i + 1));
    rng = next;
    [open[i], open[j]] = [open[j], open[i]];
  }
  const reached = (p: Square) => parent[key(g, p)] !== -2,
    far = (p: Square) => manhattan(p, head) >= SPAWN_MIN_DISTANCE,
    known = new Map<Square, boolean>(),
    safe = (p: Square) => {
      if (!known.has(p)) known.set(p, leavesWayOut(g, body, grow, parent, p));
      return known.get(p)!;
    },
    tiers = [(p: Square) => reached(p) && far(p) && safe(p), (p: Square) => reached(p) && safe(p), reached, () => true];
  for (let tier = 0; tier < tiers.length; tier++) {
    const at = open.find(tiers[tier]);
    if (at) return { at, rng, tier };
  }
  throw new Error("no open square for a pickup");
}

/**
 * Where a regroup puts the line of three (spec: Regroup and wait): a straight line with RUNWAY clear
 * squares ahead, clear of hedges, the snake's patrol row and the current pickup. Bottom rows first,
 * then upward; facing right, then left; nearest the middle first.
 */
export function runway(g: ParadeGarden, pickup: Square | null): { body: Square[]; direction: Direction } {
  const snakeRow = g.snake?.row ?? -1,
    rows = Array.from({ length: g.rows }, (_, i) => g.rows - 1 - i).filter((r) => r !== snakeRow),
    mid = (g.cols - 1) / 2;
  for (const row of rows)
    for (const direction of ["right", "left"] as const) {
      const dx = direction === "right" ? 1 : -1,
        heads = Array.from({ length: g.cols }, (_, c) => c).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid) || a - b);
      for (const col of heads) {
        const cells = Array.from({ length: START_LENGTH + RUNWAY }, (_, i) => ({ col: col + (i - (START_LENGTH - 1)) * dx, row }));
        if (cells.every((p) => inside(g, p) && !isHedge(g, p) && !(pickup && same(p, pickup))))
          return { body: cells.slice(0, START_LENGTH).reverse(), direction };
      }
    }
  throw new Error("no clear runway in this garden");
}
