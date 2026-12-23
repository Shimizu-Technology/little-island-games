/**
 * Legal-input pilots for every Arcade engine, used as dare witnesses (AR-10).
 * Beach and Flight pilots are the v3 play-spec reachability policies
 * (artifacts v3/master-audit/play-spec/probes/reachability.ts); Reef replays tests/fixtures/puzzle-feel.json;
 * Run uses the shipped runFixture. Cargo plays its proving bot (cargo/bot.ts) on a seed from
 * the level's proved pool, as the certification does.
 * Pilots only send real inputs to the real transitions: no state is patched. Every
 * pilot creates its engine in the requested Helper mode and reports the mode it ran in.
 * Rail, Crab and Palm pilots start where real play starts: the requested seed picks from the level's
 * bot-proved pool. Rail and Palm play their planning bots (parade/prove.ts, patrol/prove.ts), as the proofs do;
 * Crab plays the crossing's steady player (tests/helpers/crossing-player.ts), which plans like the proving bot.
 */
import { readFileSync } from "node:fs";
import * as reef from "../../src/arcade/games/reef-builder/engine";
import * as song from "../../src/arcade/games/shell-song/engine";
import { paradeBumps, paradeResult } from "../../src/arcade/games/rail-parade/parade/engine";
import { paradeLevel, paradeServedSeed } from "../../src/arcade/games/rail-parade/parade/levels";
import { proveLevelRun } from "../../src/arcade/games/rail-parade/parade/prove";
import { paradeTerminal } from "../../src/arcade/games/rail-parade/play/words";
import { createCrossing, crossingResult } from "../../src/arcade/games/crab-crossing/crossing/engine";
import { crossingLevel, crossingSeed } from "../../src/arcade/games/crab-crossing/crossing/levels";
import { patrolAim, patrolResult } from "../../src/arcade/games/palm-patrol/patrol/engine";
import { patrolLevel } from "../../src/arcade/games/palm-patrol/patrol/levels";
import { proveLevelRun as provePatrolRun } from "../../src/arcade/games/palm-patrol/patrol/prove";
import { patrolServedSeed } from "../../src/arcade/games/palm-patrol/play/seeds";
import { patrolTerminal } from "../../src/arcade/games/palm-patrol/play/words";
import * as beach from "../../src/arcade/games/beach-ball/engine";
import * as flight from "../../src/arcade/games/fruit-bat-flight/engine";
import { flightLevel, runLevel } from "../../src/arcade/games/scrolling/content";
import { runFixture } from "../../src/arcade/games/lagoon-run/fixtures";
import { cargoResult, createCargo3D } from "../../src/arcade/games/canoe-cargo/cargo/engine";
import { botPlay, realEngine } from "../../src/arcade/games/canoe-cargo/cargo/bot";
import { provedCargo } from "../../src/arcade/games/canoe-cargo/cargo/proved";
import type { ArcadeId, ArcadeResult, LevelId } from "../../src/arcade/types";
import { steadyRun } from "./crossing-player";

const tick = { type: "tick" } as const;
const fixtures = JSON.parse(readFileSync("tests/fixtures/puzzle-feel.json", "utf8")) as { reef: { id: LevelId; seed: number; moves: { slot: number; row: number; col: number }[] }[] };

/** A pilot's terminal result and the Helper mode its engine actually ran in. */
export type PilotRun = { result: ArcadeResult | null; helper: boolean };
const ran = (result: ArcadeResult | null, state: { helper: boolean }): PilotRun => ({ result, helper: state.helper });

/** Rail plays the arcade worlds with its planning bot, on the served seed the requested one picks. */
function railPilot(id: LevelId, seed: number, helper: boolean): PilotRun {
  const level = paradeLevel(id);
  if (!level || level.learn) throw new Error(`Rail Parade's pilot plays the arcade worlds, not ${id}`);
  // The terminal result the board hands the app (play/words.ts), as every other pilot reports.
  const run = proveLevelRun(level, paradeServedSeed(level, seed), helper), r = paradeResult(run.state);
  return ran(r && paradeTerminal(r, run.state.collected, paradeBumps(run.state)), run.state);
}
/** Crab Crossing: the steady player crosses one of the level's proved seeds without stopping to be hit. */
function crabPilot(id: LevelId, seed: number, helper: boolean): PilotRun {
  const level = crossingLevel(id)!, s = steadyRun(createCrossing(level, crossingSeed(level, seed), helper), () => false);
  return ran(crossingResult(s), s);
}
/** Palm plays the arcade worlds with its planning bot, on the served seed the requested one picks. */
function palmPilot(id: LevelId, seed: number, helper: boolean): PilotRun {
  const level = patrolLevel(id);
  if (!level) throw new Error(`Palm Patrol's pilot plays the arcade worlds, not ${id}`);
  // The terminal result the board hands the app (play/words.ts), as every other pilot reports.
  const s = provePatrolRun(level, patrolServedSeed(level, seed), helper).state, r = patrolResult(s);
  return ran(r && patrolTerminal(r, s.caught, patrolAim(s), s.lives.hit), s);
}
function beachPilot(level: beach.BeachLevel, seed: number, helper: boolean): PilotRun {
  let s = beach.createBeach(level, seed, helper);
  for (let i = 0; i < 40000 && s.phase === "play"; i++) {
    const b = s.balls.filter(b => b.vy > 0).sort((a, b) => (513 - a.y) / a.vy - (513 - b.y) / b.vy)[0] ?? s.balls[0];
    const aim = beach.reflectedX(b.x + b.vx * Math.max(0, (513 - b.y) / Math.max(1, b.vy)));
    s = beach.beachTransition(s, { type: "paddle", seat: 0, x: aim + (aim > 180 ? -29 : 29) });
    s = beach.beachStep(s, tick, 1 / 60);
  }
  return ran(beach.beachResult(s), s);
}
function fly(level: flight.FlightState["level"], seed: number, helper: boolean, offset: number, look: number, trigger: number): PilotRun {
  let s = flight.createFlight(level, seed, helper);
  for (let i = 0; i < 15000 && !flight.flightResult(s); i++) {
    const gate = s.gates.filter(g => !g.passed && g.x > look).sort((a, b) => a.x - b.x)[0];
    const target = gate ? flight.flightLearning(s) ? [.24, .5, .76][gate.fact.choices.indexOf(gate.fact.answer)] : gate.center : .5;
    if (s.waiting || (s.y > target + offset && s.vy > trigger)) s = flight.flightTransition(s, { type: "flap" });
    s = flight.flightStep(s, { type: "idle" }, 1 / 60);
  }
  return ran(flight.flightResult(s), s);
}
/** Same bounded controller search as the v3 probe; the first three-star parameters win. */
function flightPilot(level: flight.FlightState["level"], seed: number, helper: boolean): PilotRun {
  let best: PilotRun | null = null;
  for (const trigger of [-.05, -.35, .1]) for (const look of [.175, .19, .2, .22, .14]) for (const offset of [.045, .025, .065, 0, -.02, .035, .055, .015, .075, .06, .07, .05, .04]) {
    const r = fly(level, seed, helper, offset, look, trigger);
    if (!best || (r.result?.stars ?? 0) > (best.result?.stars ?? 0)) best = r;
    if (r.result?.stars === 3) return r;
  }
  return best!;
}
/** Reef has only its recorded fixture plan; Helper changes no reef rule, so the plan replays in either mode. */
function reefPilot(id: LevelId, seed: number | undefined, helper: boolean): PilotRun {
  const f = fixtures.reef.find(f => f.id === id)!;
  let s = reef.createReef(reef.reefLevel(id), seed ?? f.seed, helper);
  if (seed !== undefined && seed !== f.seed) return ran(null, s);
  for (const m of f.moves) s = reef.reefTransition(s, { type: "place", ...m });
  return ran(reef.reefResult(s), s);
}
/**
 * Canoe Cargo plays its proving bot, as the certification does, on one of the level's proved seeds: the
 * requested seed picks from the pool (none means the pool's first). With `rows` above one, the bot aims to
 * send that many canoes with one bundle (a dare's threshold).
 */
function cargoPilot(id: LevelId, seed: number | undefined, helper: boolean, rows: number): PilotRun {
  const pool = provedCargo.levels[id];
  if (!pool?.length) throw new Error(`Canoe Cargo has no proved seeds for ${id}`);
  const start = createCargo3D(id, pool[(seed ?? 0) % pool.length], helper);
  const run = botPlay(realEngine, start, rows > 1 ? { rows } : {});
  return ran(cargoResult(run.state), run.state);
}
function songPilot(id: LevelId, seed: number, helper: boolean): PilotRun {
  const l = song.songLevel(id);
  let s = song.createSong(l, seed, helper), n = 0;
  while (!song.songResult(s) && n++ < 20000) {
    if (s.phase === "watch") s = song.songStep(s, tick, 1 / 30);
    else if (s.phase === "repeat") s = song.songTransition(s, { type: "shell", index: s.pattern[s.cursor] });
    else if (s.phase === "picture") s = song.songTransition(s, { type: "picture", word: l.word! });
  }
  return ran(song.songResult(s), s);
}
/** The v3 probe's fixture seeds per game; Reef uses its recorded fixture seeds, and Cargo its proved pool. */
export const pilotSeeds: Partial<Record<ArcadeId, number>> = { "rail-parade": 120, "crab-crossing": 120, "palm-patrol": 42, "beach-ball": 42, "fruit-bat-flight": 981, "lagoon-run": 771, "shell-song": 42 };
/**
 * Plays one level with legal input. `seed` undefined means the game's fixture seed. `rows` is
 * the Cargo bot's goal for canoes sent with one bundle (a dare's threshold).
 */
export function pilotRun(game: ArcadeId, id: LevelId, seed?: number, helper = false, rows = 1): PilotRun {
  const s = seed ?? pilotSeeds[game] ?? 42;
  switch (game) {
    case "reef-builder": return reefPilot(id, seed, helper);
    case "canoe-cargo": return cargoPilot(id, seed, helper, rows);
    case "shell-song": return songPilot(id, s, helper);
    case "rail-parade": return railPilot(id, s, helper);
    case "crab-crossing": return crabPilot(id, s, helper);
    case "palm-patrol": return palmPilot(id, s, helper);
    case "beach-ball": return beachPilot(beach.beachLevel(id), s, helper);
    case "fruit-bat-flight": return flightPilot(flightLevel(id), s, helper);
    case "lagoon-run": { const r = runFixture(runLevel(id), s, helper); return ran(r.result, r.state); }
    // A switched-off game has no pilot until it is turned on and brings its own.
    default: throw new Error(`No pilot for ${game}`);
  }
}
export const pilot = (game: ArcadeId, id: LevelId, seed?: number, helper = false, rows = 1): ArcadeResult | null => pilotRun(game, id, seed, helper, rows).result;
