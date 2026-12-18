/**
 * Proving Clever Chicks (spec: Fairness, "Clever Chicks no-trap proof"). Pure, on the real engine:
 * - the learning bot gathers every tile of a served seed with no wrong tile, Helper off and on, as a
 *   child could: its first swipe 0.35 s after each new pair of tiles appears, then a swipe at most
 *   every 0.25 s, each one glide;
 * - the no-trap proof walks every resting state a child can reach on a served seed (every swipe in
 *   every order, soft stops, wrong tiles and unfolds included) and checks that each passes
 *   validation, has a legal move, and can still reach the right tile.
 * A served seed's tiles depend only on where the parade stands when a tile is gathered, so the
 * resting states of a seed are few enough to walk them all.
 */
import { createParadeIn, paradeIn, paradeResult, type ParadeState } from "./engine";
import { FOUR, type Direction } from "./garden";
import { legalMoves, type LearnGarden } from "./learn";
import type { LearnLevel } from "./levels";
import { advance, type BotInput, type BotRun, type Engine } from "./bot";
import { INPUT_GAP_MS, REACTION_MS } from "./tuning";

const cellsOf = (s: ParadeState) => s.body.map((p) => p.row * 10 + p.col).join(",");
/** Where a resting round stands, time and counts aside: the tiles' stage and the line. */
const stageOf = (s: ParadeState) => `${s.collected}:${s.rng}:${s.learn!.target?.col},${s.learn!.target?.row}:${s.learn!.decoy?.col},${s.learn!.decoy?.row}`;
const placeOf = (s: ParadeState) => `${stageOf(s)}|${cellsOf(s)}`;

/** One swipe from a resting round, played to rest: the glide, or the soft stop or wrong tile in place. */
export function swipeTo(engine: Engine, s: ParadeState, d: Direction): ParadeState {
  const t = engine.reduce(s, { type: "turn", direction: d });
  return t.phase === "step" ? advance(engine, t, t.move!.ms - t.move!.elapsed) : t;
}

/**
 * The shortest swipes from a resting round to its next right tile, never touching the wrong one:
 * a breadth-first search over where the line can stand. Null when none reaches it.
 */
export function swipesToTile(engine: Engine, s0: ParadeState, maxNodes = 400000): Direction[] | null {
  type Node = { s: ParadeState; dir: Direction | null; prev: Node | null };
  const seen = new Set([placeOf(s0)]),
    queue: Node[] = [{ s: s0, dir: null, prev: null }];
  for (let i = 0; i < queue.length && i < maxNodes; i++) {
    const n = queue[i];
    for (const d of FOUR) {
      const t = swipeTo(engine, n.s, d);
      if (t.learn!.wrong !== n.s.learn!.wrong || t.time === n.s.time) continue;
      if (t.collected > n.s.collected) {
        const path: Direction[] = [d];
        for (let m: Node | null = n; m && m.dir; m = m.prev) path.unshift(m.dir);
        return path;
      }
      const k = placeOf(t);
      if (seen.has(k)) continue;
      seen.add(k);
      queue.push({ s: t, dir: d, prev: n });
    }
  }
  return null;
}

/**
 * The learning bot plays from a resting round to the last tile. It plans when a pair of tiles
 * appears and swipes 0.35 s later, each swipe after the glide before it and at least 0.25 s after
 * the last. `appear` holds the round's start and the moment of every tile gathered.
 */
export function learnBotPlay(engine: Engine, s0: ParadeState): BotRun {
  const inputs: BotInput[] = [],
    appear: number[] = [s0.time];
  let s = s0,
    last = -Infinity,
    plans = 0;
  const fail = (reason: string): BotRun => ({ ok: false, state: s, inputs, appear, reason, plans });
  while (s.phase === "wait") {
    plans++;
    const path = swipesToTile(engine, s);
    if (!path) return fail(`no way to tile ${s.collected + 1}`);
    const from = appear[appear.length - 1];
    for (const d of path) {
      const at = Math.max(s.time, from + REACTION_MS, last + INPUT_GAP_MS);
      s = advance(engine, s, at - s.time);
      const before = s.collected;
      s = engine.reduce(s, { type: "turn", direction: d });
      inputs.push([at, d]);
      last = at;
      if (s.phase !== "step") return fail(`swipe ${d} at ${at} did not glide`);
      s = advance(engine, s, s.move!.ms - s.move!.elapsed);
      if (s.collected > before) appear.push(s.time);
    }
  }
  if (s.phase !== "cleared") return fail(`ended ${s.phase}`);
  return { ok: true, state: s, inputs, appear, reason: "", plans };
}

/** The bot plays one served learning seed from its start. */
export function learnRun(level: LearnLevel, seed: number, helper: boolean): BotRun {
  return learnBotPlay(paradeIn(level, level.id), createParadeIn(level, level.id, seed, helper));
}

export type NoTrapProof = {
  /** Resting states reached, the tiles' stages they fall into, and unfolds seen on the way. */
  states: number;
  stages: number;
  unfolds: number;
  /** Swipes that gathered the level's last tile, from every way the line could stand next to it. */
  finishes: number;
  problems: string[];
};

/**
 * Every resting state a child can reach on one seed (spec: Clever Chicks no-trap proof): from the
 * start, every swipe from every resting state, played on the real engine. Each state reached must
 * pass `validate`, have a legal move, and reach the right tile by some way of swiping (a resting
 * state that cannot reach a gathering one is a trap). Gathering a tile starts the next stage; the
 * last tile ends the level, and the round there must be cleared with no unfold.
 */
export function proveNoTrap(level: LearnLevel, seed: number, validate: (s: ParadeState) => boolean, limit = 3000000): NoTrapProof {
  const engine = paradeIn(level, level.id),
    g = level as LearnGarden,
    start = createParadeIn(level, level.id, seed, false),
    problems: string[] = [],
    ids = new Map<string, number>(),
    stage: number[] = [],
    stages = new Map<string, number>(),
    gathers: boolean[] = [],
    back: number[][] = [];
  let unfolds = 0,
    finishes = 0;
  const pending: ParadeState[] = [];
  const add = (s: ParadeState) => {
    const k = placeOf(s);
    if (ids.has(k)) return ids.get(k)!;
    const id = ids.size,
      sk = stageOf(s);
    ids.set(k, id);
    if (!stages.has(sk)) stages.set(sk, stages.size);
    stage.push(stages.get(sk)!);
    gathers.push(false);
    back.push([]);
    pending.push(s);
    if (problems.length < 20) {
      if (s.phase !== "wait") problems.push(`${placeOf(s)}: rests in ${s.phase}`);
      else if (!validate(s)) problems.push(`${placeOf(s)}: fails validation`);
      else if (!legalMoves(g, s.body, s.learn!.decoy).length) problems.push(`${placeOf(s)}: no legal move`);
    }
    return id;
  };
  add(start);
  for (let i = 0; i < pending.length; i++) {
    if (ids.size > limit) {
      problems.push(`more than ${limit} resting states`);
      break;
    }
    const s = pending[i];
    pending[i] = undefined as unknown as ParadeState;
    for (const d of FOUR) {
      const t = swipeTo(engine, s, d);
      if (t.time === s.time) continue; // a soft stop or a wrong tile: the line stays where it is
      if (t.event !== s.event && t.cue === "unfold") unfolds++;
      if (t.collected > s.collected) {
        gathers[i] = true;
        if (t.phase === "cleared") {
          finishes++;
          if (t.collected !== g.learn.sequence.length || t.cue !== "nest" || !paradeResult(t)?.cleared) problems.push(`${placeOf(s)} ${d}: the last tile did not clear the level`);
          if (t.body[0].col !== s.learn!.target!.col || t.body[0].row !== s.learn!.target!.row) problems.push(`${placeOf(s)} ${d}: the last tile moved the parade`);
          if (!validate(t)) problems.push(`${placeOf(s)} ${d}: the cleared round fails validation`);
          continue;
        }
        if (t.learn!.decoy === null || t.learn!.target === null) problems.push(`${placeOf(s)} ${d}: no tiles after gathering one`);
        add(t);
        continue;
      }
      const j = add(t);
      if (stage[j] === stage[i]) back[j].push(i);
    }
  }
  // Backwards from every state that gathers its tile: every state of its stage must reach one.
  const good = new Uint8Array(ids.size),
    queue: number[] = [];
  for (let i = 0; i < gathers.length; i++)
    if (gathers[i]) {
      good[i] = 1;
      queue.push(i);
    }
  for (let q = 0; q < queue.length; q++)
    for (const p of back[queue[q]])
      if (!good[p]) {
        good[p] = 1;
        queue.push(p);
      }
  let traps = 0;
  for (let i = 0; i < good.length; i++) if (!good[i]) traps++;
  if (traps) {
    const k = [...ids.entries()].find(([, id]) => !good[id])![0];
    problems.push(`${traps} resting states cannot reach the right tile, such as ${k}`);
  }
  return { states: ids.size, stages: stages.size, unfolds, finishes, problems };
}
