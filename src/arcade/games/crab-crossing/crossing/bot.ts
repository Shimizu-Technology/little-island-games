/**
 * The planning bot (spec: Fairness). It plays the real engine with a 0.35 s reaction delay: it
 * waits 0.35 s before its first hop, never hops sooner than 0.35 s after it lands, and commits to
 * each hop from what it saw before then. Lanes are deterministic, so it plans by moving through the
 * engine's own hop (planHop, hopTick, standTick), then feeds the hops to the engine and checks
 * nothing was hit.
 */
import { directions, type Direction } from "../../grid/rules";
import type { CrossingInput, CrossingState } from "./engine";
import { hopTick, planHop, standTick, type Moment } from "./hop";
import { BACK_ROWS, COLS, HELPER_PACE, HOP_TICKS, PACE, REACTION_TICKS, TICKS_PER_SECOND } from "./tuning";
import { isSolid, type Ride, type World } from "./world";

/** One recorded input: the tick it was made on and the hop. */
export type BotInput = readonly [tick: number, dir: Direction];
export type Engine = {
  step: (s: CrossingState, input: CrossingInput, dt: number) => CrossingState;
  reduce: (s: CrossingState, input: CrossingInput) => CrossingState;
};

/** The bot considers hopping every this many ticks while it waits. */
const WAIT = 12;
export const HOP_AND_REACT = HOP_TICKS + REACTION_TICKS;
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

/** Whether standing still from tick a (exclusive) to b (inclusive) is safe; returns where the Islander is at b, or null. */
function stay(world: World, n: Pick<Node, "row" | "x" | "ride">, a: number, b: number, travelAt: (k: number) => number): Moment | null {
  let m: Moment = { row: n.row, x: n.x, ride: n.ride, landed: false, hit: null };
  for (let k = a + 1; k <= b; k++) if ((m = standTick(world, m, travelAt(k))).hit) return null;
  return m;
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
    if (waited) {
      const w = { ...n, x: waited.x, tick: n.tick + WAIT, f: n.tick + WAIT + h(n.row) };
      // A wait keeps the last hop as its link, so the plan is rebuilt from hops only.
      if (!seen.has(key(w))) open.push(w);
    }
    for (const dir of directions) {
      const hop = planHop(world, { row: n.row, x: n.x, furthest: n.furthest, travel: travelAt(n.tick) }, dir);
      if (!hop) continue;
      let m: Moment | null = null;
      for (let t = 1; t <= HOP_TICKS; t++) if ((m = hopTick(world, hop, t, travelAt(n.tick + t))).hit) break;
      if (!m || m.hit) continue;
      const landed = n.tick + HOP_TICKS,
        after = stay(world, m, landed, landed + REACTION_TICKS, travelAt);
      if (!after) continue;
      const next: Node = { row: m.row, x: after.x, ride: m.ride, tick: landed + REACTION_TICKS, furthest: Math.max(n.furthest, m.row), dir, hopTick: n.tick, prev: n, f: 0 };
      next.f = next.tick + h(m.row);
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
  while (lo - 1 >= Math.max(0, s.furthest - BACK_ROWS) && world.row(lo - 1).kind === "rest") lo--;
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
 * shells on the way. It waits the reaction time before its first hop. ok means it got there with
 * no bump.
 */
export function botPlay(engine: Engine, world: World, start: CrossingState, target: number, options: { shells?: boolean; finish?: number } = {}): BotRun {
  let s = advance(engine, start, REACTION_TICKS);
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

/**
 * Plays recorded inputs back through the engine, then lets the last hop and reaction time run out.
 * `visit` sees every state on the way, at most a quarter second apart. A round that ends early
 * stops the replay.
 */
const VISIT_TICKS = TICKS_PER_SECOND / 4;
export function replay(engine: Engine, start: CrossingState, inputs: readonly BotInput[], visit?: (s: CrossingState) => void): CrossingState {
  let s = start;
  const run = (ticks: number) => {
    while (ticks > 0 && s.phase === "play") {
      const n = Math.min(ticks, VISIT_TICKS);
      s = advance(engine, s, n);
      ticks -= n;
      visit?.(s);
    }
  };
  for (const [tick, dir] of inputs) {
    run(tick - s.tick);
    if (s.phase !== "play") break;
    s = engine.reduce(s, { type: "hop", direction: dir });
    visit?.(s);
  }
  run(HOP_AND_REACT);
  return s;
}

/**
 * Compact text for saved proofs, one string per run. Each hop is its direction letter (u, r, d or
 * l), preceded by how many ticks it came later than it could have, when that is not 0: the first
 * hop can come after the reaction time, each later one after a hop and the reaction time.
 */
const LETTERS: Record<Direction, string> = { up: "u", right: "r", down: "d", left: "l" };
const NAMES: Record<string, Direction> = { u: "up", r: "right", d: "down", l: "left" };
export function encodeInputs(inputs: readonly BotInput[], startTick: number): string {
  let soonest = startTick + REACTION_TICKS,
    out = "";
  for (const [tick, dir] of inputs) {
    if (tick < soonest) throw new Error(`hop at tick ${tick} comes before the bot could react (${soonest})`);
    out += `${tick > soonest ? tick - soonest : ""}${LETTERS[dir]}`;
    soonest = tick + HOP_AND_REACT;
  }
  return out;
}
export function decodeInputs(text: string, startTick: number): BotInput[] {
  const out: BotInput[] = [];
  let soonest = startTick + REACTION_TICKS;
  for (const m of text.matchAll(/(\d*)([urdl])/g)) {
    const tick = soonest + Number(m[1] || 0);
    out.push([tick, NAMES[m[2]]]);
    soonest = tick + HOP_AND_REACT;
  }
  return out;
}
