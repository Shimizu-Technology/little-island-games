/**
 * Which arcade games the shared checks treat as World-1-first or dare-free (spec: Room for new arcade games, Shared
 * checks). A World-1-first game ships World 1 and Free Play first: its level list is World 1's eight levels and its
 * map leaves the later worlds out. A dare-free game has no dares. Every other playable game is still held to all 56
 * levels, seven worlds and dares.
 *
 * The marks are a list kept here in the tests, not read from a game's own entry, so a game that loses levels or dares
 * by mistake still fails: only the change that ships a game World 1 first, or without dares, names it here. Nothing
 * in the app imports this file.
 */
import { allLevelIds, playableArcadeIds, type ArcadeId, type LevelId } from '../../src/arcade/types';
import { WORLD_ONE_FIRST_ID } from './world-one-first';

export type GameMarks = {
  /** Games whose level list is World 1's eight levels. */
  readonly worldOneFirst: readonly ArcadeId[];
  /** Games with no dares. */
  readonly dareFree: readonly ArcadeId[];
};

/** The real marks. Fruit Splash and Tall Order (switched off) ship World 1 first, with no dares; every playable game has all of both. */
export const gameMarks: GameMarks = { worldOneFirst: ['fruit-splash', 'tall-order'], dareFree: ['fruit-splash', 'tall-order'] };

/** The marks with the test World-1-first entry's game (tests/helpers/world-one-first.ts) added to both lists. */
export const worldOneFirstMarks = (id: ArcadeId = WORLD_ONE_FIRST_ID): GameMarks => ({
  worldOneFirst: [...gameMarks.worldOneFirst, id],
  dareFree: [...gameMarks.dareFree, id],
});

export const isWorldOneFirst = (id: ArcadeId, marks: GameMarks = gameMarks): boolean => marks.worldOneFirst.includes(id);

/** The level ids a game must ship, in order: World 1's eight for a World-1-first game, otherwise all 56. */
export const shippedLevelIds = (id: ArcadeId, marks: GameMarks = gameMarks): readonly LevelId[] =>
  isWorldOneFirst(id, marks) ? allLevelIds.filter(level => level.startsWith('w1-')) : allLevelIds;

/** The playable games that must have dares: every one not marked dare-free. */
export const daredArcadeIds = (marks: GameMarks = gameMarks, ids: readonly ArcadeId[] = playableArcadeIds): readonly ArcadeId[] =>
  ids.filter(id => !marks.dareFree.includes(id));
