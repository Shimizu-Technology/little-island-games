/**
 * What it takes to prove a parade garden and its seeds (spec: Fairness). Pure; the seeds found
 * are written to proved.ts by tests/parade-proofs.test.ts in write mode, and the tests replay them.
 */
import { nextRandom, type LevelId } from "../../../types";
import { advance, botPlay, type BotInput, type BotRun } from "./bot";
import { createParadeIn, live, paradeBumps, paradeIn, paradeStars, type ParadeState } from "./engine";
import { FOUR, inside, isHedge, openSquares, toward, type ParadeGarden } from "./garden";
import { ENDLESS_GARDEN, type ParadeLevel } from "./levels";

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
  for (const h of g.hedges) {
    if (!inside(g, h)) out.push(`hedge off the garden at ${h.col},${h.row}`);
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
 * The regroup start after a real bump once `chicks` are gathered (spec: Fairness, recovery proof):
 * the proved swipes play on the real engine until the parade gathers `chicks`, then the child stops
 * steering. The parade walks on until it meets the fence, a hedge, itself or the snake; the grace
 * pause runs out, the bump commits, and the bonk ends in the regroup, waiting for a swipe. Null when
 * the parade reaches the nest first (no bump left to make).
 */
export function regroupAfter(level: ParadeLevel, start: ParadeState, inputs: readonly BotInput[], chicks: number): ParadeState | null {
  const engine = paradeIn(level, level.id);
  let s = start,
    i = 0;
  while (s.collected < chicks) {
    // Arrival by arrival, so the parade stops steering at the square it gathers the chick on.
    const swipe = i < inputs.length ? inputs[i][0] : Infinity,
      arrival = s.phase === "step" && !s.hold ? s.time + s.move!.ms - s.move!.elapsed : Infinity,
      to = Math.min(swipe, arrival);
    if (!live(s) || to === Infinity) return null;
    s = advance(engine, s, to - s.time);
    while (i < inputs.length && inputs[i][0] === s.time) s = engine.reduce(s, { type: "turn", direction: inputs[i++][1] });
  }
  if (s.phase === "wait") s = engine.reduce(s, { type: "turn", direction: s.direction });
  const hits = paradeBumps(s);
  for (let ms = 0; ms < BUMP_WITHIN_MS && live(s); ms += 20) {
    s = advance(engine, s, 20);
    if (s.phase === "wait" && paradeBumps(s) > hits) return s;
  }
  return null;
}
export type RegroupProof = { ok: boolean; regroups: number; reason: string; runs: { chicks: number; start: ParadeState; run: BotRun }[] };
/**
 * After a bump at every chick count of a proved run, the bot finishes from the regroup start with no
 * further bump. The bot sees nothing before the regroup shows it, as in any proved round.
 */
export function proveRegroups(level: ParadeLevel, proof: ProofRun, start: ParadeState): RegroupProof {
  const engine = paradeIn(level, level.id),
    runs: RegroupProof["runs"] = [];
  for (let chicks = 0; chicks < level.target; chicks++) {
    const from = regroupAfter(level, start, proof.inputs, chicks);
    if (!from) continue;
    const run = botPlay(engine, level, from, { chicks: level.target }),
      ok = run.ok && run.state.phase === "cleared" && paradeBumps(run.state) === paradeBumps(from);
    if (!ok) return { ok, regroups: runs.length, reason: `after a bump at ${chicks} chicks: ${run.reason || `phase ${run.state.phase}, bumps ${paradeBumps(run.state)}`}`, runs };
    runs.push({ chicks, start: from, run });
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
export function searchSeeds(name: LevelId | "endless", want: number, prove: (seed: number, helper: boolean) => ProofRun, tries = 64): number[] {
  const out: number[] = [];
  for (const seed of candidates(name, tries)) {
    if (HELPERS.every((h) => prove(seed, h).ok)) out.push(seed);
    if (out.length === want) return out;
  }
  throw new Error(`only ${out.length} of ${want} ${name} seeds proved in ${tries} tries`);
}
