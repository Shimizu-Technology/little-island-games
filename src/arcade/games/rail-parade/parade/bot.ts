/**
 * The planning bot (spec: Fairness). It plays the real pure engine like a careful child: it waits
 * 0.35 s before its first swipe, makes at most four swipes a second (0.25 s apart), and decides
 * every swipe from what it saw at least 0.35 s earlier. The only new thing a round ever shows is
 * the next mango, so each plan is made when a mango appears, and its first swipe comes 0.35 s
 * later; until then the parade follows the safe way past the last mango that the previous plan
 * already chose. It obeys the 2-turn queue and one turn a square by only ever swiping one turn
 * per step, inside the step before the square it turns on.
 *
 * It never sees a mango before it appears: the way past a mango is chosen blind to the next one,
 * then played on the real round, where the next mango may be gathered on the way.
 */
import { holds, inside, isHedge, opposite, toward, type Direction, type ParadeGarden, type Square } from "./garden";
import type { ParadeInput, ParadeState } from "./engine";
import { INPUT_GAP_MS, REACTION_MS, SPAWN_MIN_DISTANCE } from "./tuning";

/** One recorded swipe: the ms (the state's `time`) it was made at, and its direction. */
export type BotInput = readonly [ms: number, dir: Direction];
export type Engine = {
  step: (s: ParadeState, input: ParadeInput, dt: number) => ParadeState;
  reduce: (s: ParadeState, input: ParadeInput) => ParadeState;
};
export type BotGoal = { chicks: number };
/** `appear`: when the round began and each mango appeared (the ms of every pickup), the moments the bot reacts to. */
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
 * Going straight on from a square stays safe until a swipe made 0.35 s from now could turn: if
 * something new shows up on the way here, there is still time to react to it. Played blind, as
 * `blindCoast` plays: the pickup is taken off the garden (a held tail stays held), so the coast
 * never gathers it and never brings out the next one, which nobody has seen yet.
 */
function coasts(engine: Engine, s: ParadeState): boolean {
  if (s.phase === "cleared") return true;
  let t: ParadeState = { ...s, pickup: null };
  for (let i = Math.floor(REACTION_MS / s.move!.ms) + 1; i > 0 && t.phase === "step"; i--) {
    t = advance(engine, t, t.move!.ms - t.move!.elapsed);
    if (!fine(t)) return false;
  }
  return true;
}

/**
 * The steps the next plan cannot yet change: keep safe until a swipe made from what was seen at
 * `info` (0.35 s later) can still turn on the next square, and end with room and a safe way straight on.
 * Wary: also keep a safe way straight on wherever a new mango could turn up on the way (see `wary`).
 */
function carryOn(engine: Engine, g: ParadeGarden, n: Node, info: number, until: number, budget: { left: number }, careful: boolean, wary: Node | null = null): Node | null {
  if (n.s.phase === "cleared") return n;
  if (n.s.time >= until && n.last + INPUT_GAP_MS <= n.s.time + n.s.move!.ms - 1 && roomy(g, n.s, careful) && coasts(engine, n.s)) return n;
  if (budget.left-- <= 0) return null;
  for (const c of children(engine, n, info)) {
    // A pickup on the way would show something new before this plan could see it.
    if (c.s.phase !== "cleared" && c.s.collected !== n.s.collected) continue;
    if (wary && !surviveSurprise(engine, g, wary, c)) continue;
    const found = carryOn(engine, g, c, info, until, budget, careful, wary);
    if (found) return found;
  }
  return null;
}

/**
 * Whether the way past pickup k still has time to react if pickup k+1 turns up on square n. It
 * uses only the spawn rules, never where pickup k+1 is: a new pickup appears at least two steps
 * from the Islander (at `from`) and never on the snake's row, so it could be gathered only there.
 */
function surviveSurprise(engine: Engine, g: ParadeGarden, from: Node, n: Node): boolean {
  const head = from.s.body[0],
    at = n.s.body[0];
  if (Math.abs(at.col - head.col) + Math.abs(at.row - head.row) < SPAWN_MIN_DISTANCE || at.row === g.snake?.row) return true;
  return coasts(engine, n.s);
}

/** A plan made honestly that the real round then broke: the next mango came up where it could not keep up. */
type Missed = { missed: string };
const missed = (v: Node | Missed | null): v is Missed => !!v && "missed" in v;

/** Every pickup along a plan, as the ms it was gathered at (the boundary it was gathered at), in order. */
function pickupsOf(n: Node, stop: Node | null): number[] {
  const out: number[] = [];
  for (let m: Node | null = n; m && m !== stop && m.prev; m = m.prev) if (m.s.collected > m.prev.s.collected) out.push(m.s.time);
  return out.reverse();
}

/**
 * The way past pickup k, chosen blind to pickup k+1 (it has not been seen yet): the coast is
 * planned with no pickup on the garden, the tail still held for pickup k. Wary first: a way that
 * keeps time to react wherever pickup k+1 could turn up; otherwise any safe way.
 */
function blindCoast(engine: Engine, g: ParadeGarden, c: Node, careful: boolean, wary: boolean): Node[] | null {
  const blind: Node = { ...c, s: { ...c.s, pickup: null } },
    end = carryOn(engine, g, blind, c.s.time, c.s.time + REACTION_MS, { left: 400 }, careful, wary ? blind : null);
  if (!end) return null;
  const steps: Node[] = [];
  for (let m: Node | null = end; m && m !== blind; m = m.prev) steps.push(m);
  return steps.reverse();
}

/**
 * The chosen blind coast played on the real round, where pickup k+1 may be gathered on the way. Its
 * swipes stay as planned; the real round must keep safe and give every swipe its 0.35 s after
 * anything new, or the plan has missed.
 */
function pastPickup(engine: Engine, c: Node, steps: readonly Node[]): Node | Missed {
  let real = c,
    fresh = -Infinity;
  for (const b of steps) {
    let s = real.s;
    const m = s.move!;
    // A mango gathered on the way is new: the rest of this plan was made without it, so stop
    // following it before a swipe that would come within 0.35 s, and plan again from what shows now.
    if (b.input && b.input[0] < fresh + REACTION_MS) return real;
    if (b.input) {
      const [at, d] = b.input;
      if (at > s.time + m.ms - 1) return { missed: `a swipe planned for ${at} came after its square` };
      s = engine.reduce(advance(engine, s, at - s.time), { type: "turn", direction: d });
      if (s.queue.length !== 1) return { missed: `a swipe at ${at} was not taken` };
      s = advance(engine, s, real.s.time + m.ms - at);
    } else s = advance(engine, s, m.ms);
    if (!fine(s)) return { missed: `the way past the mango at ${c.s.time} met something at ${s.time}` };
    if (s.collected > real.s.collected) fresh = s.time;
    real = { s, last: b.last, input: b.input, prev: real, depth: real.depth + 1 };
    if (s.phase === "cleared") break;
  }
  const inputs = inputsOf(real, c),
    late = pickupsOf(real, c).find((a) => inputs.some(([ms]) => ms >= a && ms < a + REACTION_MS));
  if (late !== undefined) return { missed: `a planned swipe came within 0.35 s of the mango at ${late}` };
  return real;
}

/** How many ways to a pickup are weighed for a wary way past it before taking the first safe one. */
const WAYS_WEIGHED = 8;

/**
 * From a node at a square boundary, the swipes to the next pickup and the safe way past it,
 * decided from what was seen at `info`. Breadth first: shortest in steps.
 */
function planToPickup(engine: Engine, g: ParadeGarden, root: Node, info: number, goal: BotGoal, maxNodes: number, careful: boolean): Node | Missed | null {
  const from = root.s.collected,
    snakeRow = g.snake?.row ?? -1,
    // Careful: never cross above the snake's row unless the pickup is up there.
    farOff = careful && root.s.pickup !== null && root.s.pickup.row > snakeRow,
    seen = new Set<string>(),
    open: Node[] = [root],
    weighed: Node[] = [];
  search: for (let i = 0; i < open.length && i < maxNodes; i++) {
    for (const c of children(engine, open[i], info)) {
      if (goalReached(c.s, from, goal)) {
        if (c.s.phase === "cleared" || c.s.collected >= goal.chicks) return c;
        // Ways past the pickup are chosen blind, and only the chosen one is played on the real
        // round: trying another after the real round showed the next mango would be peeking.
        const wary = blindCoast(engine, g, c, careful, true);
        if (wary) return pastPickup(engine, c, wary);
        if (weighed.push(c) >= WAYS_WEIGHED) break search;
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
  for (const c of weighed) {
    const steps = blindCoast(engine, g, c, careful, false);
    if (steps) return pastPickup(engine, c, steps);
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
 * `goal.chicks` gathered. Every swipe is checked against the reaction rules by `reactionProblems` in tests.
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
      const plan = planFrom(engine, g, start, info, goal, maxNodes);
      if (missed(plan)) return fail(plan.missed, s0);
      if (plan) {
        best = plan;
        inputs.push(...inputsOf(best, null));
        for (const at of pickupsOf(best, null)) appear.push((info = at));
        root = { ...best, prev: null, input: null };
        break;
      }
    }
    if (!best) return fail("no safe first swipe", s0);
  } else root = { s: s0, last: -Infinity, input: null, prev: null, depth: 0 };
  root = root!;
  while (!(root.s.phase === "cleared" || root.s.collected >= goal.chicks)) {
    if (++plans > maxPlans) return fail("too many plans", root.s);
    const found = planFrom(engine, g, root, info, goal, maxNodes);
    if (missed(found)) return fail(found.missed, root.s);
    if (!found) return fail(`no safe way at ${root.s.collected} chicks`, root.s);
    inputs.push(...inputsOf(found, root));
    for (const at of pickupsOf(found, root)) appear.push((info = at));
    root = { ...found, prev: null, input: null };
  }
  return { ok: true, state: root.s, inputs, appear, reason: "", plans };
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
