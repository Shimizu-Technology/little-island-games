/**
 * What it takes to prove a parade garden and its seeds (spec: Fairness). Pure; the seeds found are
 * written to proved.ts by `npm run prove:parade -- search`, and `npm run prove:parade` proves every
 * served seed again (tests replay a sample, and check the stamp that full run leaves).
 */
import { nextRandom, type LevelId } from "../../../types";
import { advance, botPlay, reactionProblems, replay, type BotInput, type BotRun, type Engine } from "./bot";
import { createParadeIn, live, paradeBumps, paradeEngine, paradeIn, paradeResult, paradeStars, validParade, type ParadeState } from "./engine";
import { learnRun, proveNoTrap, type NoTrapProof } from "./coach";
import { FOUR, inside, isHedge, openSquares, toward, type ParadeGarden } from "./garden";
import { ENDLESS_GARDEN, type LearnLevel, type ParadeLevel } from "./levels";
import { REACTION_MS, START_LENGTH } from "./tuning";

export const HELPERS = [false, true] as const;
/** Endless seeds are proved by gathering this many chicks with no bump. */
export const ENDLESS_PROOF_CHICKS = 60;
export const SEEDS_PER_LEVEL = 8;
export const ENDLESS_SEEDS = 8;
/** Candidate seeds tried per level: long parades in the later worlds pass less often. */
export const SEED_TRIES = 240;

/**
 * Layout rules every garden keeps (spec: "What makes each world different", Fairness): every open
 * square connected, at least two ways out of every open square (no one-square dead ends), the
 * snake's patrol row and the outer ring free of hedges, and the bottom two rows clear for regroups.
 */
export function layoutProblems(g: ParadeGarden): string[] {
  const out: string[] = [],
    open = openSquares(g);
  const hedged = new Set<string>();
  for (const h of g.hedges) {
    if (!Number.isInteger(h.col) || !Number.isInteger(h.row) || !inside(g, h)) out.push(`hedge off the garden at ${h.col},${h.row}`);
    if (hedged.has(`${h.col},${h.row}`)) out.push(`hedge twice at ${h.col},${h.row}`);
    hedged.add(`${h.col},${h.row}`);
    if (h.row === 0 || h.col === 0 || h.row === g.rows - 1 || h.col === g.cols - 1) out.push(`hedge on the outer ring at ${h.col},${h.row}`);
    if (h.row >= g.rows - 2) out.push(`hedge in the bottom two rows at ${h.col},${h.row}`);
    if (g.snake && h.row === g.snake.row) out.push(`hedge on the snake's row at ${h.col},${h.row}`);
  }
  for (const p of open) {
    const ways = FOUR.filter((d) => {
      const q = toward(p, d);
      return inside(g, q) && !isHedge(g, q);
    }).length;
    if (ways < 2) out.push(`dead end at ${p.col},${p.row}`);
  }
  const seen = new Set<string>([`${open[0].col},${open[0].row}`]),
    list = [open[0]];
  for (let i = 0; i < list.length; i++)
    for (const d of FOUR) {
      const q = toward(list[i], d);
      if (!inside(g, q) || isHedge(g, q) || seen.has(`${q.col},${q.row}`)) continue;
      seen.add(`${q.col},${q.row}`);
      list.push(q);
    }
  if (seen.size !== open.length) out.push(`${open.length - seen.size} open squares cut off`);
  if (g.snake && (g.snake.row < 0 || g.snake.row >= g.rows - 2 || g.snake.span < 1 || g.snake.span > g.cols - 2)) out.push("snake row or span out of range");
  for (const p of g.start.body) if (!inside(g, p) || isHedge(g, p) || p.row === g.snake?.row) out.push(`start square ${p.col},${p.row} not open`);
  return out;
}

export type ProofRun = BotRun & { stars: number };
/** The bot plays one level seed: it must reach the nest with no bump and three stars. */
export function proveLevelRun(level: ParadeLevel, seed: number, helper: boolean): ProofRun {
  const engine = paradeIn(level, level.id),
    run = botPlay(engine, level, createParadeIn(level, level.id, seed, helper), { chicks: level.target }),
    stars = paradeStars(run.state),
    ok = run.ok && run.state.phase === "cleared" && paradeBumps(run.state) === 0 && stars === 3;
  return { ...run, ok, stars, reason: ok ? "" : run.reason || `phase ${run.state.phase}, stars ${stars}` };
}
/** Longest a parade left to walk straight may take to meet something, in ms. */
const BUMP_WITHIN_MS = 60000;
/**
 * What happens once the child stops steering after `chicks` (spec: Fairness, recovery proof): a real
 * bump that ends in the regroup start, a straight walk that reaches the nest first (no bump left to
 * make), or a run that went wrong and proves nothing.
 */
export type RegroupStart = { kind: "regroup"; state: ParadeState } | { kind: "nest" } | { kind: "failed"; reason: string };
/**
 * The regroup start after a real bump once `chicks` are gathered: the proved swipes play on the real
 * engine until the parade gathers `chicks`, then the child stops steering. The parade walks on until
 * it meets the fence, a hedge, itself or the snake; the grace pause runs out, the bump commits, and
 * the bonk ends in the regroup, waiting for a swipe. Only a parade that walks straight into the nest
 * has no bump to make; anything else that never reaches the regroup is a failed run.
 */
export function regroupAfter(level: ParadeLevel, start: ParadeState, inputs: readonly BotInput[], chicks: number): RegroupStart {
  const engine = paradeIn(level, level.id);
  let s = start,
    i = 0;
  while (s.collected < chicks) {
    // Arrival by arrival, so the parade stops steering at the square it gathers the chick on.
    const swipe = i < inputs.length ? inputs[i][0] : Infinity,
      arrival = s.phase === "step" && !s.hold ? s.time + s.move!.ms - s.move!.elapsed : Infinity,
      to = Math.min(swipe, arrival);
    if (!live(s) || to === Infinity) return { kind: "failed", reason: `the proved swipes stopped at ${s.collected} of ${chicks} chicks (phase ${s.phase})` };
    s = advance(engine, s, to - s.time);
    while (i < inputs.length && inputs[i][0] === s.time) s = engine.reduce(s, { type: "turn", direction: inputs[i++][1] });
  }
  if (paradeBumps(s) > 0) return { kind: "failed", reason: `a bump before ${chicks} chicks` };
  if (s.phase === "cleared") return { kind: "nest" };
  if (s.phase === "wait") s = engine.reduce(s, { type: "turn", direction: s.direction });
  for (let ms = 0; ms < BUMP_WITHIN_MS && live(s); ms += 20) {
    s = advance(engine, s, 20);
    if (s.phase === "wait" && paradeBumps(s) > 0) return { kind: "regroup", state: s };
  }
  if (s.phase === "cleared") return { kind: "nest" };
  return { kind: "failed", reason: `no bump within ${BUMP_WITHIN_MS / 1000} s of walking straight after ${chicks} chicks (phase ${s.phase})` };
}
export type RegroupProof = { ok: boolean; regroups: number; reason: string; runs: { chicks: number; start: ParadeState; run: BotRun }[] };
/**
 * After a bump at every chick count of a proved run, the bot finishes from the regroup start with no
 * further bump. The bot sees nothing before the regroup shows it, as in any proved round. The proof
 * fails if the proved run failed, or if any chick count gives neither a regroup nor a straight walk
 * into the nest.
 */
export function proveRegroups(level: ParadeLevel, proof: ProofRun, start: ParadeState): RegroupProof {
  const engine = paradeIn(level, level.id),
    runs: RegroupProof["runs"] = [];
  if (!proof.ok) return { ok: false, regroups: 0, reason: `the proved run failed: ${proof.reason}`, runs };
  for (let chicks = 0; chicks < level.target; chicks++) {
    const from = regroupAfter(level, start, proof.inputs, chicks);
    if (from.kind === "nest") continue;
    if (from.kind === "failed") return { ok: false, regroups: runs.length, reason: `no regroup start at ${chicks} chicks: ${from.reason}`, runs };
    const run = botPlay(engine, level, from.state, { chicks: level.target }),
      ok = run.ok && run.state.phase === "cleared" && paradeBumps(run.state) === paradeBumps(from.state);
    if (!ok) return { ok, regroups: runs.length, reason: `after a bump at ${chicks} chicks: ${run.reason || `phase ${run.state.phase}, bumps ${paradeBumps(run.state)}`}`, runs };
    runs.push({ chicks, start: from.state, run });
  }
  // A bump happens at most chick counts; the nest can come first only near the end.
  if (runs.length < Math.ceil(level.target / 2)) return { ok: false, regroups: runs.length, reason: `only ${runs.length} regroups made`, runs };
  return { ok: true, regroups: runs.length, reason: "", runs };
}
/** A served level seed: cleared with no bump, and finishable after a bump at any chick count. */
export function proveLevelSeed(level: ParadeLevel, seed: number, helper: boolean): ProofRun {
  const run = proveLevelRun(level, seed, helper);
  if (!run.ok) return run;
  const regroups = proveRegroups(level, run, createParadeIn(level, level.id, seed, helper));
  return regroups.ok ? run : { ...run, ok: false, reason: regroups.reason };
}
/** The bot plays one Endless seed: 60 chicks with no bump. */
export function proveEndlessRun(seed: number, helper: boolean): ProofRun {
  const engine = paradeIn(ENDLESS_GARDEN, "endless"),
    run = botPlay(engine, ENDLESS_GARDEN, createParadeIn(ENDLESS_GARDEN, "endless", seed, helper), { chicks: ENDLESS_PROOF_CHICKS }),
    ok = run.ok && run.state.collected >= ENDLESS_PROOF_CHICKS && paradeBumps(run.state) === 0;
  return { ...run, ok, stars: 0, reason: ok ? "" : run.reason || `gathered ${run.state.collected}` };
}

/** Candidate seeds for a level or Endless, in a fixed order from its name. */
export function candidates(name: LevelId | "endless", count: number): number[] {
  let h = 2166136261;
  for (const ch of name) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const [next] = nextRandom(h);
    h = next;
    out.push(next);
  }
  return out;
}
/** The first `want` candidate seeds the bot proves Helper off and on. */
export function searchSeeds(name: LevelId | "endless", want: number, prove: (seed: number, helper: boolean) => boolean, tries = 64): number[] {
  const out: number[] = [];
  for (const seed of candidates(name, tries)) {
    if (HELPERS.every((h) => prove(seed, h))) out.push(seed);
    if (out.length === want) return out;
  }
  throw new Error(`only ${out.length} of ${want} ${name} seeds proved in ${tries} tries`);
}

/** The served engine, as the app plays it. */
const servedEngine: Engine = { step: paradeEngine.step!, reduce: paradeEngine.reduce };

/** Every pickup on the served engine while the swipes play, as the ms it was gathered at. */
function realPickups(start: ParadeState, inputs: readonly BotInput[], end: number): number[] {
  const out: number[] = [];
  let s = start;
  const to = (t: number) => {
    while (s.time < t && live(s)) {
      // Arrival by arrival, so each pickup is seen at its own square.
      const before = s.collected;
      s = advance(servedEngine, s, s.phase === "step" && !s.hold ? Math.min(t - s.time, s.move!.ms - s.move!.elapsed) : t - s.time);
      if (s.collected > before) out.push(s.time);
    }
  };
  for (const [ms, direction] of inputs) {
    to(ms);
    s = servedEngine.reduce(s, { type: "turn", direction });
  }
  to(end);
  return out;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined),
    kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => sameValue((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/**
 * The honesty check every proved run keeps (spec: Fairness): the served engine replays the bot's
 * swipes to the same end, every state on the way valid; the bot's recorded moments are exactly the
 * round's start and every real pickup; and no swipe comes within 0.35 s of one, or less than 0.25 s
 * after the last. Returns what broke (empty when honest) and the served end.
 */
export function servedProblems(run: BotRun, start: ParadeState, validate: (s: ParadeState) => boolean = validParade): { problems: string[]; end: ParadeState } {
  const moments = [start.time, ...realPickups(start, run.inputs, run.state.time)],
    problems: string[] = [];
  if (!sameValue(run.appear, moments)) problems.push(`recorded moments ${JSON.stringify(run.appear)} are not the real pickups ${JSON.stringify(moments)}`);
  problems.push(...reactionProblems(run.inputs, moments));
  if (!run.inputs.length || run.inputs[0][0] < start.time + REACTION_MS) problems.push("no first swipe 0.35 s after the start");
  let invalid = 0;
  const end = replay(servedEngine, start, run.inputs, run.state.time - (run.inputs.at(-1)?.[0] ?? 0), (s) => {
    if (!validate(s)) invalid++;
  });
  if (invalid) problems.push(`${invalid} invalid states on the served engine`);
  if (!sameValue(end, run.state)) problems.push("the served engine ends somewhere else");
  return { problems, end };
}

/**
 * Everything one served level seed must keep, Helper off or on (empty when it keeps it all): the bot
 * clears it with no bump and three stars; after a real bump at every chick count it finishes from a
 * real regroup start (waiting, three in a line, one bump spent, the chicks kept) with two stars; and
 * every one of those runs passes `servedProblems`. The full proof, the seed search and the sampled
 * test all use this.
 */
export function levelSeedProblems(level: ParadeLevel, seed: number, helper: boolean): { problems: string[]; regroups: number } {
  const where = `${level.id}:${seed} helper ${helper}`,
    // Not createParade: the seed search proves seeds before they are served.
    start = createParadeIn(level, level.id, seed, helper),
    run = proveLevelRun(level, seed, helper);
  if (!run.ok) return { problems: [`${where}: ${run.reason}`], regroups: 0 };
  const problems = servedProblems(run, start).problems.map((p) => `${where}: ${p}`),
    result = paradeResult(run.state);
  if (!result?.cleared || result.stars !== 3 || result.score !== level.target * 40 || result.helped !== helper || result.end !== "nest") problems.push(`${where}: ends ${JSON.stringify(result)}`);
  const proof = proveRegroups(level, run, start);
  if (!proof.ok) problems.push(`${where}: ${proof.reason}`);
  for (const { chicks, start: from, run: after } of proof.runs) {
    const at = `${where} after a bump at ${chicks}`;
    if (!validParade(from) || from.phase !== "wait" || from.cue !== "regroup" || from.lives.hit !== 1 || from.body.length !== START_LENGTH || from.collected < chicks)
      problems.push(`${at}: not a real regroup start`);
    problems.push(...servedProblems(after, from).problems.map((p) => `${at}: ${p}`));
    const end = paradeResult(after.state);
    if (!end?.cleared || end.stars !== 2 || end.end !== "nest") problems.push(`${at}: ends ${JSON.stringify(end)}`);
  }
  return { problems, regroups: proof.runs.length };
}
/** Everything one served Endless seed must keep, Helper off or on: 60 chicks with no bump, played honestly. */
export function endlessSeedProblems(seed: number, helper: boolean): string[] {
  const where = `endless:${seed} helper ${helper}`,
    run = proveEndlessRun(seed, helper);
  if (!run.ok) return [`${where}: ${run.reason}`];
  const { problems, end } = servedProblems(run, createParadeIn(ENDLESS_GARDEN, "endless", seed, helper));
  if (end.collected < ENDLESS_PROOF_CHICKS || end.lives.hit !== 0) problems.push(`gathered ${end.collected}, bumps ${end.lives.hit}`);
  return problems.map((p) => `${where}: ${p}`);
}

/**
 * Everything one Clever Chicks seed must keep, Helper off or on (empty when it keeps it all): the
 * learning bot gathers every tile in order with no wrong tile, as a child could (coach.ts), for
 * three stars and a result not marked helped unless Helper was on; and the served engine replays
 * its swipes to the same end with every state valid. `validate` is the served check; the seed
 * search passes one that takes any seed.
 */
export function learnSeedProblems(level: LearnLevel, seed: number, helper: boolean, validate: (s: ParadeState) => boolean = validParade): string[] {
  const where = `${level.id}:${seed} helper ${helper}`,
    start = createParadeIn(level, level.id, seed, helper),
    run = learnRun(level, seed, helper);
  if (!run.ok) return [`${where}: ${run.reason}`];
  const problems = servedProblems(run, start, validate).problems.map((p) => `${where}: ${p}`),
    result = paradeResult(run.state);
  if (!result?.cleared || result.stars !== 3 || result.score !== level.target * 40 || result.helped !== helper || result.end !== "nest" || run.state.learn?.wrong !== 0)
    problems.push(`${where}: ends ${JSON.stringify(result)}`);
  return problems;
}
/** Every resting state a child can reach on one served Clever Chicks seed, proved (coach.ts). */
export function noTrapProblems(level: LearnLevel, seed: number, validate: (s: ParadeState) => boolean = validParade): NoTrapProof {
  const proof = proveNoTrap(level, seed, validate);
  return { ...proof, problems: proof.problems.map((p) => `${level.id}:${seed} no-trap: ${p}`) };
}
