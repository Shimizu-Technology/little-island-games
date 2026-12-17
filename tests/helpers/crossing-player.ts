/**
 * A steady player of the 3D crossing. It plans like the proving bot (0.35 s to react before every
 * hop), and can also stop on a hazard row until something hits it, then carry on from the rest strip.
 */
import { advance, HOP_AND_REACT, nextGoal, planCrossing } from '../../src/arcade/games/crab-crossing/crossing/bot';
import { createCrossing, crossingEngine, crossingResult, crossingWorld, type CrossingResult, type CrossingState } from '../../src/arcade/games/crab-crossing/crossing/engine';
import { crossingLevel } from '../../src/arcade/games/crab-crossing/crossing/levels';
import { REACTION_TICKS, TICKS_PER_SECOND } from '../../src/arcade/games/crab-crossing/crossing/tuning';
import type { LevelId } from '../../src/arcade/types';

const engine = { step: crossingEngine.step!, reduce: crossingEngine.reduce };

/** Plays to the end of the level, or to row `rows` in Endless. `bump` says when to stand still on a hazard row. */
export function steadyRun(start: CrossingState, bump: (s: CrossingState) => boolean, rows = Infinity, each?: (s: CrossingState) => void): CrossingState {
  const world = crossingWorld(start), target = Math.min(world.finish, rows);
  let s = advance(engine, start, REACTION_TICKS);
  while (s.phase === 'play' && s.furthest < target) {
    const plan = planCrossing(world, s, nextGoal(world, s.row, target));
    if (!plan) throw new Error(`no way on from row ${s.row}`);
    const hits = s.lives.hit;
    for (const [tick, direction] of plan) {
      s = engine.reduce(advance(engine, s, tick - s.tick), { type: 'hop', direction });
      s = advance(engine, s, HOP_AND_REACT);
      each?.(s);
      if (s.phase !== 'play' || s.lives.hit > hits) break;
      if (world.row(s.row).kind !== 'rest' && s.row === s.furthest && bump(s)) {
        for (let quarter = 0; quarter < 240 && s.phase === 'play' && s.lives.hit === hits; quarter++) s = advance(engine, s, TICKS_PER_SECOND / 4);
        if (s.lives.hit === hits) throw new Error(`nothing hit the Islander on row ${s.row}`);
        s = advance(engine, s, REACTION_TICKS);
        each?.(s);
        break;
      }
    }
  }
  return s;
}

type Options = { helper: boolean; seed?: number; /** Bump once, on the first hazard row from here on. */ bumpAfter?: number; rows?: number };
export function carefulRun(id: LevelId | 'endless', { helper, seed, bumpAfter = Infinity, rows }: Options): CrossingState {
  const level = id === 'endless' ? id : crossingLevel(id)!, round = seed ?? (level === 'endless' ? 1 : level.seeds[0]);
  const s = steadyRun(createCrossing(level, round, helper), (at) => at.lives.hit === 0 && at.furthest >= bumpAfter, rows);
  return id === 'endless' ? engine.reduce(s, { type: 'finish' }) : s;
}
export const played = (id: LevelId | 'endless', options: Options): CrossingResult => crossingResult(carefulRun(id, options))!;
/** A player with Helper on who bumps whenever a clean stretch is nearly done, and still finishes. */
export const bumpyRun = (id: LevelId) => {
  const level = crossingLevel(id)!;
  return steadyRun(createCrossing(level, level.seeds[0], true), (s) => s.stretch >= 8);
};
