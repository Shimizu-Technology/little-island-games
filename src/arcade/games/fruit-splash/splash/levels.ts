/**
 * Fruit Splash's levels for Phase 1: World 1's eight, and Free Play (spec-fruit-splash: "Phases", Phase 1). The map
 * shows World 1 and Free Play only, because the level list holds World 1 alone (presentation.ts `shownWorlds`).
 *
 * PROVISIONAL (splash p1.08): every World 1 level plays the tracer's single-fruit tosses, and the star targets are
 * half and seven tenths of the round's fruit, rounded down. splash p1.09 brings World 1's real pace; splash p1.11
 * replaces these targets with the planning bot's proved ones.
 */
import type { ArcadeLevel, LevelId } from '../../../types';
import { FIRST_TOSS_TICKS, ROUND_TICKS } from './tuning';

export type SplashLevel = ArcadeLevel & {
  /** Ticks between tosses. */
  readonly tossTicks: number;
  /** The 2nd- and 3rd-star targets, in points. */
  readonly targets: readonly [number, number];
};

/** One toss every 2.6 s: World 1 level 1's pace (spec: "What makes each world different"). */
export const TRACER_TOSS_TICKS = 624;
/** Marks the targets below as the tracer's, until splash p1.11 proves the real ones. */
export const PROVISIONAL_TARGETS = true;

/** Tosses in a round at this pace: from 1.5 s, one every `tossTicks`, none after 60 s. */
export const roundTosses = (tossTicks: number) => Math.floor((ROUND_TICKS - FIRST_TOSS_TICKS) / tossTicks) + 1;

function level(index: number): SplashLevel {
  const fruit = roundTosses(TRACER_TOSS_TICKS);
  const targets = [Math.floor(fruit * 0.5), Math.floor(fruit * 0.7)] as const;
  return {
    id: `w1-${index}` as LevelId,
    world: 'w1',
    index,
    name: `Lagoon toss ${index}`,
    goals: ['Finish the round', `Reach ${targets[0]} points`, `Reach ${targets[1]} points`],
    tossTicks: TRACER_TOSS_TICKS,
    targets,
  };
}

export const splashLevels: readonly SplashLevel[] = Array.from({ length: 8 }, (_, i) => level(i + 1));

export function splashLevel(id: LevelId): SplashLevel {
  const found = splashLevels.find(l => l.id === id);
  if (!found) throw new Error(`Fruit Splash has no level ${id}`);
  return found;
}
