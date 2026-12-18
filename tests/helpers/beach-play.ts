/**
 * Shared drivers for the new Beach Ball's pure engine tests: start a match, place a ball, and play a
 * timed script of touches under any way of slicing time into steps.
 */
import { expect } from "vitest";
import { TICK } from "../../src/arcade/games/beach-ball/play/constants";
import { serveSpeed } from "../../src/arcade/games/beach-ball/play/court";
import {
  beachPlayEngine,
  courtOf,
  beachPlayReduce,
  beachPlayStep,
  createBeachPlay,
  openingWait,
  validBeachPlay,
  type Ball,
  type BeachPlayInput,
  type BeachPlayState,
  type Strength,
} from "../../src/arcade/games/beach-ball/play/engine";
import type { Mode } from "../../src/arcade/games/beach-ball/play/controls";
import type { LevelId } from "../../src/arcade/types";

export { TICK };
export const engine = beachPlayEngine;
export type Options = { level?: LevelId | "endless"; seed?: number; helper?: boolean; mode?: Mode; strength?: Strength; opening?: 0 | 1 };

export const start = (o: Options = {}) => createBeachPlay(o.level ?? "w1-1", o.seed ?? 7, o.helper ?? false, o.mode ?? "solo", o.strength ?? "gentle", o.opening ?? 0);

/**
 * A match already under way, with its first ball moving as given and any second ball just served
 * from its lane. The first ball has ended every point so far. The result must be a reachable state.
 */
export function rally(ball: Partial<Ball>, o: Options = {}, over: Partial<BeachPlayState> = {}): BeachPlayState {
  const s = start(o),
    goals = (over.points ?? s.points)[0] + (over.points ?? s.points)[1];
  // The first ball was last served after the points so far, at the serve speed those points reached.
  const balls = s.balls.map((b, i) => (i === 0 ? { ...b, wait: 0, goals, serve: servedAt(s, goals), ...ball } : { ...b, wait: 0 }));
  return placedAt(s, { ...s, tick: openingWait(s.balls.length - 1) + 10, balls, ...over });
}

/** The serve speed a ball served after `played` points has, on this match's court and Helper setting. */
export const servedAt = (s: BeachPlayState, played: number) => serveSpeed(courtOf(s), s.helper, played);

/**
 * A fixture placed as given, with the moving tide's clock kept to the play clock as it is on every
 * level whose float ring moves. The result must be a reachable state.
 */
export function placedAt(s: BeachPlayState, placed: BeachPlayState): BeachPlayState {
  const fixed = courtOf(s).tide && s.level !== "endless" ? { ...placed, tideClock: placed.tick } : placed;
  expect(validBeachPlay(fixed), "the fixture is a reachable state").toBe(true);
  return fixed;
}

export const tick = (s: BeachPlayState, n = 1) => {
  for (let i = 0; i < n; i++) s = beachPlayStep(s, { type: "tick" }, TICK);
  return s;
};
export const send = (s: BeachPlayState, ...inputs: BeachPlayInput[]) => inputs.reduce(beachPlayReduce, s);

/** Inputs at given times, in seconds from the start. */
export type Script = [number, BeachPlayInput][];

/** What a run of `play` saw: its longest step taken while a ball was in play. */
export type Seen = { longestLive: number };

/**
 * Plays a script to `until` seconds, cutting time into steps from `pattern` in turn, and ending each
 * step early at the next input. Every state on the way is checked. When `seen` is given, it records
 * the longest step that started with the match running and a ball in play.
 */
export function play(s: BeachPlayState, script: Script, until: number, pattern: readonly number[], seen?: Seen) {
  let now = 0,
    k = 0,
    next = 0;
  const events = [...script].sort((a, b) => a[0] - b[0]);
  const runTo = (t: number) => {
    while (t - now > 1e-12) {
      const d = Math.min(pattern[k++ % pattern.length], t - now);
      if (seen && s.phase === "play" && s.balls.some((b) => b.wait === 0)) seen.longestLive = Math.max(seen.longestLive, d);
      s = beachPlayStep(s, { type: "tick" }, d);
      now += d;
      if (!validBeachPlay(s)) throw new Error(`unreachable state at ${now}`);
    }
  };
  while (next < events.length) {
    runTo(events[next][0]);
    s = beachPlayReduce(s, events[next][1]);
    next++;
  }
  runTo(until);
  return s;
}

/** The state without its leftover fraction of a tick, which may differ in its last bits. */
export const settled = ({ carry: _carry, ...rest }: BeachPlayState) => rest;
