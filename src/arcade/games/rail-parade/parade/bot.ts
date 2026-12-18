/**
 * The planning bot (spec: Fairness). It plays the real pure engine like a careful child: it waits
 * 0.35 s before its first swipe, makes at most four swipes a second (0.25 s apart), and decides
 * every swipe from what it saw at least 0.35 s earlier. The only new thing a round ever shows is
 * the next mango, so each plan is made when a mango appears, and its first swipe comes 0.35 s
 * later; until then the parade follows the safe way past the last mango that the previous plan
 * already chose. It obeys the 2-turn queue and one turn a square by only ever swiping one turn
 * per step, inside the step before the square it turns on.
 */
import { holds, inside, isHedge, opposite, toward, type Direction, type ParadeGarden, type Square } from "./garden";
import type { ParadeInput, ParadeState } from "./engine";
import { INPUT_GAP_MS, REACTION_MS } from "./tuning";

/** One recorded swipe: the ms (the state's `time`) it was made at, and its direction. */
export type BotInput = readonly [ms: number, dir: Direction];
export type Engine = {
  step: (s: ParadeState, input: ParadeInput, dt: number) => ParadeState;
  reduce: (s: ParadeState, input: ParadeInput) => ParadeState;
};
export type BotGoal = { chicks: number };
/** `appear`: when the round began and each mango appeared (the ms of each pickup), the moments the bot reacts to. */
export type BotRun = { ok: boolean; state: ParadeState; inputs: BotInput[]; appear: number[]; reason: string; plans: number };

const tick = { type: "tick" } as const;
const TURNS: Record<Direction, readonly Direction[]> = { up: ["left", "right"], down: ["left", "right"], left: ["up", "down"], right: ["up", "down"] };

/** Advance whole milliseconds, a second at most per step, as the app would. */
export function advance(engine: Engine, s: ParadeState, ms: number): ParadeState {
  while (ms > 0) {
    const d = Math.min(1000, ms);
    s = engine.step(s, tick, d / 1000);
    ms -= d;
  }
  return s;
}
/** Plays recorded swipes on the engine from s, then `after` ms more; `check` sees every state. */
export function replay(engine: Engine, s: ParadeState, inputs: readonly BotInput[], after = 0, check?: (s: ParadeState) => void): ParadeState {
  for (const [ms, dir] of inputs) {
    s = advance(engine, s, ms - s.time);
    check?.(s);
    s = engine.reduce(s, { type: "turn", direction: dir });
    check?.(s);
  }
  s = advance(engine, s, after);
  check?.(s);
  return s;
}

type Node = { s: ParadeState; last: number; input: BotInput | null; prev: Node | null; depth: number };
const goalReached = (s: ParadeState, from: number, goal: BotGoal) => s.phase === "cleared" || s.collected >= Math.min(goal.chicks, from + 1);

/** The step under way ends safely: still gliding (or at the nest), nothing touched. */
const fine = (s: ParadeState) => s.phase === "step" || s.phase === "cleared";

/** The children of a node: straight on, or a turn swiped inside this step for the next square. */
function children(engine: Engine, n: Node, info: number): Node[] {
  const s = n.s,
    m = s.move!,
    out: Node[] = [];
  const straight = advance(engine, s, m.ms);
  if (fine(straight)) out.push({ s: straight, last: n.last, input: null, prev: n, depth: n.depth + 1 });
  const at = Math.max(s.time, info + REACTION_MS, n.last + INPUT_GAP_MS);
  if (at > s.time + m.ms - 1) return out;
  for (const d of TURNS[s.direction]) {
    let t = advance(engine, s, at - s.time);
    t = engine.reduce(t, { type: "turn", direction: d });
    if (t.queue.length !== 1) continue;
    t = advance(engine, t, s.time + m.ms - at);
    if (fine(t)) out.push({ s: t, last: at, input: [at, d], prev: n, depth: n.depth + 1 });
  }
  return out;
}

/** Room to keep going: from the square ahead, the line's own tail is in reach, or more open squares than the line is long. */
function roomy(g: ParadeGarden, s: ParadeState, careful: boolean): boolean {
  const from = s.move ? s.move.next : s.body[0],
    // Careful: the snake's row counts as a wall when the parade is on the near side of it.
    fence = careful && g.snake && from.row > g.snake.row ? g.snake.row : -1,
    walls = s.body.slice(0, -1),
    seen = new Set<number>([from.row * g.cols + from.col]),
    list: Square[] = [from],
    tail = s.body[s.body.length - 1];
  for (let i = 0; i < list.length; i++)
    for (const d of ["up", "right", "down", "left"] as const) {
      const p = toward(list[i], d),
        k = p.row * g.cols + p.col;
      if (!inside(g, p) || isHedge(g, p) || seen.has(k) || p.row === fence) continue;
      if (p.col === tail.col && p.row === tail.row) return true;
      if (holds(walls, p)) continue;
      seen.add(k);
      list.push(p);
    }
  return list.length > s.body.length + 2;
}

/**
 * After a mango, the steps the next plan cannot yet change: keep safe until a swipe made from the
 * new mango's appearance (0.35 s later) can still turn on the next square, and end with room.
 */
function carryOn(engine: Engine, g: ParadeGarden, n: Node, info: number, until: number, budget: { left: number }, careful: boolean): Node | null {
  if (n.s.phase === "cleared") return n;
  if (n.s.time >= until && n.last + INPUT_GAP_MS <= n.s.time + n.s.move!.ms - 1 && roomy(g, n.s, careful)) return n;
  if (budget.left-- <= 0) return null;
  for (const c of children(engine, n, info)) {
    // A pickup on the way would show something new before this plan could see it.
    if (c.s.phase !== "cleared" && c.s.collected !== n.s.collected) continue;
    const found = carryOn(engine, g, c, info, until, budget, careful);
    if (found) return found;
  }
  return null;
}

/**
 * From a node at a square boundary, the swipes to the next pickup and the safe way past it,
 * decided from what was seen at `info`. Breadth first: shortest in steps.
 */
function planToPickup(engine: Engine, g: ParadeGarden, root: Node, info: number, goal: BotGoal, maxNodes: number, careful: boolean): Node | null {
  const from = root.s.collected,
    snakeRow = g.snake?.row ?? -1,
    // Careful: never cross above the snake's row unless the pickup is up there.
    farOff = careful && root.s.pickup !== null && root.s.pickup.row > snakeRow,
    seen = new Set<string>(),
    open: Node[] = [root];
  for (let i = 0; i < open.length && i < maxNodes; i++) {
    for (const c of children(engine, open[i], info)) {
      if (goalReached(c.s, from, goal)) {
        const end = c.s.phase === "cleared" || c.s.collected >= goal.chicks ? c : carryOn(engine, g, c, c.s.time, c.s.time + REACTION_MS, { left: 400 }, careful);
        if (end) return end;
        continue;
      }
      // The snake moves with the parade, so the same square at another snake position is another place.
      if (farOff && c.s.move!.next.row < snakeRow && open[i].s.move!.next.row >= snakeRow) continue;
      const k = `${c.s.move!.next.col},${c.s.move!.next.row},${c.s.direction},${c.s.grow},${c.s.snake ? `${c.s.snake.cells[0].col}${c.s.snake.heading}` : ""}`;
      if (seen.has(k)) continue;
      seen.add(k);
      open.push(c);
    }
  }
  return null;
}

/** No way to the pickup found yet: a short safe way that keeps room, then plan again (nothing new has been seen). */
function stall(engine: Engine, g: ParadeGarden, root: Node, info: number): Node | null {
  return carryOn(engine, g, root, info, root.s.time + 8 * root.s.move!.ms, { left: 3000 }, false);
}
/** The careful plan first, then the plain one, then a short safe way to think again. */
const planFrom = (engine: Engine, g: ParadeGarden, root: Node, info: number, goal: BotGoal, maxNodes: number) =>
  planToPickup(engine, g, root, info, goal, maxNodes, true) ?? planToPickup(engine, g, root, info, goal, maxNodes, false) ?? stall(engine, g, root, info);

/** The first swipe from a waiting parade, 0.35 s after `info`. */
function starts(engine: Engine, s: ParadeState, info: number, last: number): Node[] {
  const at = Math.max(s.time, info + REACTION_MS, last + INPUT_GAP_MS),
    waited = advance(engine, s, at - s.time),
    out: Node[] = [];
  for (const d of ["up", "right", "down", "left"] as const) {
    if (opposite(s.direction, d)) continue;
    const t = engine.reduce(waited, { type: "turn", direction: d });
    if (t.phase === "step") out.push({ s: t, last: at, input: [at, d], prev: null, depth: 0 });
  }
  return out;
}

const inputsOf = (n: Node, stop: Node | null): BotInput[] => {
  const out: BotInput[] = [];
  for (let m: Node | null = n; m && m !== stop; m = m.prev) if (m.input) out.push(m.input);
  return out.reverse();
};

/**
 * Plays from a waiting or gliding parade (at a square boundary) until the goal: the nest, or
 * `goal.chicks` gathered. Every swipe is checked against the reaction rules by `reacts` in tests.
 */
export function botPlay(engine: Engine, g: ParadeGarden, s0: ParadeState, goal: BotGoal, opts: { maxNodes?: number; maxPlans?: number } = {}): BotRun {
  const maxNodes = opts.maxNodes ?? 20000,
    maxPlans = opts.maxPlans ?? 600,
    inputs: BotInput[] = [],
    appear: number[] = [s0.time];
  let info = s0.time,
    plans = 0,
    root: Node;
  const fail = (reason: string, state: ParadeState): BotRun => ({ ok: false, state, inputs, appear, reason, plans });
  if (s0.phase === "wait") {
    let best: Node | null = null;
    for (const start of starts(engine, s0, info, -Infinity)) {
      best = planFrom(engine, g, start, info, goal, maxNodes);
      if (best) {
        const chain = inputsOf(best, null);
        inputs.push(...chain);
        if (best.s.collected > s0.collected) appear.push((info = timeOfPickup(best)));
        root = { ...best, prev: null, input: null };
        break;
      }
    }
    if (!best) return fail("no safe first swipe", s0);
  } else root = { s: s0, last: -Infinity, input: null, prev: null, depth: 0 };
  root = root!;
  while (!(root.s.phase === "cleared" || root.s.collected >= goal.chicks)) {
    if (++plans > maxPlans) return fail("too many plans", root.s);
    const before = root.s.collected,
      found = planFrom(engine, g, root, info, goal, maxNodes);
    if (!found) return fail(`no safe way at ${root.s.collected} chicks`, root.s);
    inputs.push(...inputsOf(found, root));
    if (found.s.collected > before) appear.push((info = timeOfPickup(found)));
    root = { ...found, prev: null, input: null };
  }
  return { ok: true, state: root.s, inputs, appear, reason: "", plans };
}

/** When the last pickup along a plan was collected (the boundary it was gathered at). */
function timeOfPickup(n: Node): number {
  let m: Node = n;
  while (m.prev && m.prev.s.collected === n.s.collected) m = m.prev;
  return m.s.time;
}

/** The reaction rules every bot swipe keeps, for tests: 0.35 s after each new mango, 0.25 s apart. */
export function reactionProblems(inputs: readonly BotInput[], appear: readonly number[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < inputs.length; i++) {
    const [ms] = inputs[i];
    if (i && ms - inputs[i - 1][0] < INPUT_GAP_MS) out.push(`swipe ${i} only ${ms - inputs[i - 1][0]} ms after the last`);
    if (appear.some((a) => ms >= a && ms < a + REACTION_MS)) out.push(`swipe ${i} at ${ms} within 0.35 s of a new mango`);
  }
  return out;
}
