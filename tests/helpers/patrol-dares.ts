/**
 * Palm Patrol aiming-dare rounds for PP1.08 (spec-palm-patrol: "Goals, score, saves, dares and Endless",
 * Testing Decision 16). Each round is played by the planning bot on a served seed, or replayed from the
 * proved pool, while a watch counts tosses and landings tick by tick apart from the engine's own aim.
 */
import { readFileSync } from "node:fs";
import { botPlay, decodeInputs, replayInputs, type BotOptions } from "../../src/arcade/games/palm-patrol/patrol/bot";
import { createPatrolIn, patrolAim, patrolIn, patrolResult, type PatrolResult, type PatrolState } from "../../src/arcade/games/palm-patrol/patrol/engine";
import { courseFor, patrolLevel, type PatrolLevel } from "../../src/arcade/games/palm-patrol/patrol/levels";
import { provedPatrol } from "../../src/arcade/games/palm-patrol/patrol/proved";
import { patrolTerminal } from "../../src/arcade/games/palm-patrol/play/words";
import type { ArcadeResult, LevelId } from "../../src/arcade/types";

const proofs = JSON.parse(readFileSync("tests/fixtures/patrol-proofs.json", "utf8")) as { levels: Record<string, Record<string, { off: string; on: string }>> };

/** What a watched round showed: its end, the Twin Toss it caught and used, and every broken count. */
export type DareRound = {
  state: PatrolState;
  result: PatrolResult;
  /** The result the 3D board hands the shared screen, which saves it (Board.tsx). */
  terminal: ArcadeResult;
  /** Twin Toss pickups: the timer rose. */
  twinCatches: number;
  /** Volleys tossed as a Twin Toss pair. */
  twinVolleys: number;
  /** Ticks on which a falling bubble was in the sky. */
  bubbleTicks: number;
  /** Ticks on which a beetle telegraphed or dived. */
  diveTicks: number;
  problems: string[];
};

/** Counts each tick against the one before: one volley a toss (one husk, or a Twin Toss pair), and 0 <= landed <= shots. */
function watcher() {
  const w = { twinCatches: 0, twinVolleys: 0, bubbleTicks: 0, diveTicks: 0, problems: [] as string[] };
  const onState = (s: PatrolState, prev: PatrolState) => {
    const at = `tick ${s.tick}`;
    if (s.landed < 0 || s.landed > s.shots) w.problems.push(`${at}: landed ${s.landed} of ${s.shots}`);
    if (s.shots < prev.shots || s.landed < prev.landed) w.problems.push(`${at}: a count went down`);
    if (s.twin > prev.twin) w.twinCatches++;
    if (s.bubbles.length) w.bubbleTicks++;
    if (s.beetles.some((b) => b.mode === "tele" || b.mode === "dive")) w.diveTicks++;
    if (s.shots > prev.shots) {
      const pair = s.husks.filter((h) => h.volley === prev.shots).length;
      if (s.shots - prev.shots !== 1) w.problems.push(`${at}: ${s.shots - prev.shots} volleys in one toss`);
      if (pair === 2) w.twinVolleys++;
      if (pair < 1 || pair > 2 || (pair === 2 && prev.twin === 0 && s.twin === 0)) w.problems.push(`${at}: a volley of ${pair} husks`);
    }
  };
  return { w, onState };
}
function finish(state: PatrolState, w: ReturnType<typeof watcher>["w"]): DareRound {
  const result = patrolResult(state);
  if (!result) throw new Error(`round still ${state.phase} at tick ${state.tick}`);
  if (result.facts?.aim !== patrolAim(state)) w.problems.push(`aim fact ${result.facts?.aim} is not ${patrolAim(state)}`);
  return { state, result, terminal: patrolTerminal(result, state.caught, patrolAim(state), state.lives.hit), ...w };
}

export const servedSeeds = (id: LevelId): readonly number[] => provedPatrol.levels[id] ?? [];
export const levelOf = (id: LevelId): PatrolLevel => patrolLevel(id)!;

/** The proved pool's own saved round for this seed, replayed through the real engine. */
export function provedRound(id: LevelId, seed: number, helper: boolean): DareRound {
  const level = levelOf(id),
    course = courseFor(level, seed),
    { w, onState } = watcher();
  const state = replayInputs(patrolIn(course), createPatrolIn(course, level, seed, helper), decodeInputs(proofs.levels[id][seed][helper ? "on" : "off"]), { onState });
  return finish(state, w);
}

/** The planning bot plays the seed afresh at its steady 1.11 tosses a second, with these options. */
export function botRound(id: LevelId, seed: number, helper: boolean, opts: BotOptions = {}): DareRound {
  const level = levelOf(id),
    course = courseFor(level, seed),
    { w, onState } = watcher();
  const run = botPlay(patrolIn(course), course, createPatrolIn(course, level, seed, helper), {
    ...opts,
    onState: (s, prev) => {
      onState(s, prev);
      opts.onState?.(s, prev);
    },
  });
  return finish(run.state, w);
}

/**
 * A child who lets every diver reach the leaf shields ("Bumps are fine") and catches the bubbles: from World 2
 * on, a wave's bubble is Twin Toss while every shield is whole, so this round tosses with it.
 */
export const shieldRound = (id: LevelId, seed: number, helper: boolean) => botRound(id, seed, helper, { spare: () => true });

/**
 * A child who stops tossing, so divers wear a shield through and reach the palms, until `hearts` hearts are lost,
 * then plays on. A toss never made is never a miss, so only the tosses made count toward aim.
 */
export const heartsRound = (id: LevelId, seed: number, helper: boolean, hearts: number) =>
  botRound(id, seed, helper, { hold: (s) => s.lives.hit < hearts, spare: (s) => s.lives.hit < hearts });
