/**
 * The planning bot (spec: Fairness). It plays the real engine with a 0.35 s reaction delay: it
 * never hops sooner than 0.35 s after it lands, and it commits to each hop from what it saw before
 * then. Lanes are deterministic, so it plans with the same world questions the engine asks
 * (planHop, hopPoint, hitAt, rideAt), then feeds the hops to the engine and checks nothing was hit.
 */
import { directions, type Direction } from "../../grid/rules";
import { hopPoint, planHop, type CrossingInput, type CrossingState } from "./engine";
import { COLS, HELPER_PACE, HOP_TICKS, PACE, REACTION_TICKS, TICKS_PER_SECOND } from "./tuning";
import { hitAt, isSolid, onField, rideAt, rideX, travelSeconds, type Ride, type World } from "./world";

/** One recorded input: the tick it was made on and the hop. */
export type BotInput = readonly [tick: number, dir: Direction];
export type Engine = {
  step: (s: CrossingState, input: CrossingInput, dt: number) => CrossingState;
  reduce: (s: CrossingState, input: CrossingInput) => CrossingState;
};

const WAIT = 12;
const HOP_AND_REACT = HOP_TICKS + REACTION_TICKS;
type Node = { row: number; x: number; ride: Ride | null; tick: number; furthest: number; dir: Direction | null; hopTick: number; prev: Node | null; f: number };

/** Small binary heap on f. */
class Heap {
  items: Node[] = [];
  push(n: Node) {
    const a = this.items;
    a.push(n);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): Node | undefined {
    const a = this.items,
      top = a[0],
      last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1,
          r = l + 1;
        let m = i;
        if (l < a.length && a[l].f < a[m].f) m = l;
        if (r < a.length && a[r].f < a[m].f) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
  get size() {
    return this.items.length;
  }
}

/** Whether standing still from tick a (exclusive) to b (inclusive) is safe; returns the x at b or null. */
function stay(world: World, n: Pick<Node, "row" | "x" | "ride">, a: number, b: number, travelAt: (k: number) => number): number | null {
  const row = world.row(n.row);
  let x = n.x;
  for (let k = a + 1; k <= b; k++) {
    const tau = travelSeconds(travelAt(k));
    if (n.ride) {
      x = rideX(row, n.ride, tau);
      if (!onField(x)) return null;
    }
    if (hitAt(row, x, tau)) return null;
  }
  return x;
}

/**
 * Earliest safe way to land on `goal` and stay there for the reaction time, from an idle Islander.
 * Returns the hops as [tick, dir], or null when none is found within the horizon.
 */
export function planCrossing(world: World, s: CrossingState, goal: number, horizonSeconds = 40, maxNodes = 120000): BotInput[] | null {
  const pace = s.helper ? HELPER_PACE : PACE,
    t0 = s.tick,
    travelAt = (k: number) => s.travel + (k - t0) * pace,
    end = t0 + horizonSeconds * TICKS_PER_SECOND,
    h = (row: number) => Math.max(0, goal - row) * HOP_AND_REACT,
    seen = new Set<string>(),
    open = new Heap();
  const key = (n: Pick<Node, "row" | "x" | "ride" | "tick">) => `${n.row}|${n.ride ? `r${n.ride.item}:${n.ride.offset}` : n.x}|${n.tick}`;
  open.push({ row: s.row, x: s.x, ride: s.ride, tick: t0, furthest: s.furthest, dir: null, hopTick: -1, prev: null, f: t0 + h(s.row) });
  let expanded = 0;
  while (open.size && expanded++ < maxNodes) {
    const n = open.pop()!;
    if (n.row === goal && n.dir !== null) {
      const plan: BotInput[] = [];
      for (let m: Node | null = n; m && m.dir; m = m.prev) plan.push([m.hopTick, m.dir]);
      return plan.reverse();
    }
    const k = key(n);
    if (seen.has(k) || n.tick > end) continue;
    seen.add(k);
    const waited = stay(world, n, n.tick, n.tick + WAIT, travelAt);
    if (waited !== null) {
      const w = { ...n, x: waited, tick: n.tick + WAIT, dir: n.dir, hopTick: n.hopTick, prev: n.prev, f: n.tick + WAIT + h(n.row) };
      // A wait keeps the last hop as its link, so the plan is rebuilt from hops only.
      if (!seen.has(key(w))) open.push(w);
    }
    for (const dir of directions) {
      const hop = planHop(world, { row: n.row, x: n.x, ride: n.ride, furthest: n.furthest, travel: travelAt(n.tick) }, dir);
      if (!hop) continue;
      let ok = true,
        x = n.x,
        row = n.row,
        ride: Ride | null = null;
      for (let t = 1; t <= HOP_TICKS && ok; t++) {
        const travel = travelAt(n.tick + t),
          tau = travelSeconds(travel),
          p = hopPoint(world, hop, t, travel);
        row = p.row;
        x = p.x;
        if (!onField(x)) ok = false;
        else if (t === HOP_TICKS && world.row(row).kind === "water") {
          ride = rideAt(world.row(row), x, tau);
          if (!ride) ok = false;
          else x = rideX(world.row(row), ride, tau);
        }
        if (ok && hitAt(world.row(row), x, tau)) ok = false;
      }
      if (!ok) continue;
      const landed = n.tick + HOP_TICKS,
        after = stay(world, { row, x, ride }, landed, landed + REACTION_TICKS, travelAt);
      if (after === null) continue;
      const next: Node = { row, x: after, ride, tick: landed + REACTION_TICKS, furthest: Math.max(n.furthest, row), dir, hopTick: n.tick, prev: n, f: 0 };
      next.f = next.tick + h(row);
      if (!seen.has(key(next))) open.push(next);
    }
  }
  return null;
}

/** The first rest row past the next run of hazard rows above `row`, or `target` if that comes first. */
export function nextGoal(world: World, row: number, target: number): number {
  let r = row + 1;
  while (r < target && world.row(r).kind === "rest") r++;
  while (r < target && world.row(r).kind !== "rest") r++;
  return Math.min(r, target);
}

/** Hops that collect every shell left on the rest band the Islander stands on, finish row excluded. */
export function shellWalk(world: World, s: CrossingState, finish: number): Direction[] {
  if (world.row(s.row).kind !== "rest" || s.hop) return [];
  let lo = s.row,
    hi = s.row;
  while (lo - 1 >= Math.max(0, s.furthest - 8) && world.row(lo - 1).kind === "rest") lo--;
  while (hi + 1 < finish && world.row(hi + 1).kind === "rest") hi++;
  const want = new Set<string>();
  for (let y = lo; y <= hi; y++) for (const c of world.row(y).shells) if (!s.taken.includes(y * COLS + c)) want.add(`${y}:${c}`);
  const moves: Direction[] = [];
  let at: [number, number] = [s.row, s.x];
  while (want.size) {
    // Breadth-first to the nearest wanted shell inside the band.
    const prev = new Map<string, [string, Direction] | null>([[`${at[0]}:${at[1]}`, null]]),
      queue: [number, number][] = [at];
    let found: string | null = null;
    while (queue.length && !found) {
      const [y, c] = queue.shift()!;
      for (const dir of directions) {
        const ny = y + (dir === "up" ? 1 : dir === "down" ? -1 : 0),
          nc = c + (dir === "right" ? 1 : dir === "left" ? -1 : 0),
          k = `${ny}:${nc}`;
        if (ny < lo || ny > hi || nc < 0 || nc >= COLS || isSolid(world.row(ny), nc) || prev.has(k)) continue;
        prev.set(k, [`${y}:${c}`, dir]);
        if (want.has(k)) { found = k; break; }
        queue.push([ny, nc]);
      }
    }
    if (!found) break;
    const path: Direction[] = [];
    for (let k: string | undefined = found; prev.get(k); k = prev.get(k)![0]) path.push(prev.get(k)![1]);
    moves.push(...path.reverse());
    want.delete(found);
    const [fy, fc] = found.split(":").map(Number);
    at = [fy, fc];
  }
  return moves;
}

/** Steps the engine whole ticks, at most a second per call. */
export function advance(engine: Engine, s: CrossingState, ticks: number): CrossingState {
  while (ticks > 0 && (s.phase === "play" || s.phase === "ending")) {
    const n = Math.min(ticks, TICKS_PER_SECOND);
    s = engine.step(s, { type: "tick" }, n / TICKS_PER_SECOND);
    ticks -= n;
  }
  return s;
}

export type BotRun = { state: CrossingState; inputs: BotInput[]; ok: boolean; reason: string };
/**
 * Plays the engine until the Islander reaches `target` (or the level is cleared), collecting rest
 * shells on the way. ok means it got there with no bump.
 */
export function botPlay(engine: Engine, world: World, start: CrossingState, target: number, options: { shells?: boolean; finish?: number } = {}): BotRun {
  let s = start;
  const inputs: BotInput[] = [],
    finish = options.finish ?? world.finish;
  const hop = (dir: Direction) => {
    inputs.push([s.tick, dir]);
    s = engine.reduce(s, { type: "hop", direction: dir });
    s = advance(engine, s, HOP_AND_REACT);
  };
  const fail = (reason: string): BotRun => ({ state: s, inputs, ok: false, reason });
  while (s.phase === "play" && s.furthest < target) {
    if (options.shells) for (const dir of shellWalk(world, s, finish)) hop(dir);
    const goal = nextGoal(world, s.row, target),
      plan = planCrossing(world, s, goal);
    if (!plan) return fail(`no plan from row ${s.row} to ${goal} at tick ${s.tick}`);
    for (const [tick, dir] of plan) {
      s = advance(engine, s, tick - s.tick);
      if (s.lives.hit || s.phase !== "play") return fail(`hit waiting at row ${s.row}`);
      hop(dir);
      if (s.lives.hit) return fail(`hit on row ${s.row} at tick ${s.tick}`);
    }
    if (s.row !== goal && s.phase === "play") return fail(`plan ended on row ${s.row}, not ${goal}`);
  }
  if (s.lives.hit) return fail("bumped");
  return { state: s, inputs, ok: s.furthest >= target || s.phase === "cleared", reason: "" };
}

/** Plays recorded inputs back through the engine, then lets the last hop and reaction time run out. */
export function replay(engine: Engine, start: CrossingState, inputs: readonly BotInput[]): CrossingState {
  let s = start;
  for (const [tick, dir] of inputs) {
    s = advance(engine, s, tick - s.tick);
    s = engine.reduce(s, { type: "hop", direction: dir });
  }
  return advance(engine, s, HOP_AND_REACT);
}

/** Compact text for saved proofs: ticks since the last hop in decimal, then u, r, d or l. */
export const encodeInputs = (inputs: readonly BotInput[]) => {
  let last = 0;
  return inputs
    .map(([t, d]) => {
      const s = `${t - last}${d[0]}`;
      last = t;
      return s;
    })
    .join("");
};
export function decodeInputs(text: string): BotInput[] {
  const out: BotInput[] = [],
    names: Record<string, Direction> = { u: "up", r: "right", d: "down", l: "left" };
  let last = 0;
  for (const m of text.matchAll(/(\d+)([urdl])/g)) {
    last += Number(m[1]);
    out.push([last, names[m[2]]]);
  }
  return out;
}
