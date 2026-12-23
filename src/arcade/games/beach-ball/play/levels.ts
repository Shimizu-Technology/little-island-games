/**
 * These are Beach Ball's 56 levels as the level map, the level cards and the stars know them: each level's id, its
 * place in its world, its name, its three star goals, its point target and how Counting Coast counts. They moved
 * here unchanged from the retired 2D engine (BB1.25), and tests/beach-levels.test.ts pins every value. Each world's
 * name stays in src/arcade/registry.ts, and the rules of play are in court.ts.
 */
import { allLevelIds, levelNumber, worldOf, type ArcadeLevel, type LevelId } from '../../../types';

export type BeachLevel = ArcadeLevel & {
  /** This is how many points a side needs to win the level. */
  target: number;
  /** This is how many points each point is worth on Counting Coast's scoreboard, and 1 everywhere else. */
  countBy: 1 | 2 | 5;
};

/** These are the arcade levels' names, by the level's place in its world. */
const NAMES = ['First splash', 'Beach buddies', 'Back & forth', 'A sunny rally', 'Sea breeze', 'Turtle time', 'Double splash', 'Sunset final'];

export const beachLevels: readonly BeachLevel[] = allLevelIds.map((id) => {
  const index = levelNumber(id),
    world = worldOf(id),
    rank = world === 'learn' ? 0 : Number(world[1]) - 1,
    learning = world === 'learn',
    target = rank >= 3 ? 7 : 5,
    countBy = learning ? (index <= 4 ? 2 : 5) : 1;
  return {
    id,
    index,
    world,
    name: learning ? (index <= 4 ? 'Two by two' : 'High fives') : NAMES[index - 1],
    target,
    countBy,
    goals: [
      `First to ${target * countBy} points${learning ? (index <= 4 ? ' · count by 2s' : ' · count by 5s') : ''}`,
      'Concede at most 1 point',
      'Win without conceding a point',
    ],
  };
});

/** This finds a level by its id. */
export function beachLevel(id: LevelId): BeachLevel {
  return beachLevels.find((l) => l.id === id)!;
}
