/**
 * A test-only World-1-first play entry: a game that ships World 1 and Free Play first, with its later worlds and
 * its Discover world left out of its own level list (spec: Room for new arcade games, Shared checks). It is built
 * from a real game's entry, so every other field is that game's own, and its board is a bare stand-in that a test
 * drives through its props (`onResult`, `onEnd`). Nothing in the app imports it.
 *
 * Two ways to use it:
 * - `worldOneFirst(arcadePlays['reef-builder'])` gives the entry on its own, for checks that loop over entries.
 * - `dressWorldOneFirst(arcadePlays, id)` puts it in the real play table in place of that game's entry, for a
 *   screen test, and returns what puts the game's own entry back (call it in `afterEach`).
 */
import React from 'react';
import type { ArcadeBoardProps, ArcadePlay } from '../../src/arcade/plays';
import type { ArcadeId, ArcadeLevel, PlayableArcadeId } from '../../src/arcade/types';

/** The game a screen test dresses as World-1-first unless it names another. */
export const WORLD_ONE_FIRST_ID: PlayableArcadeId = 'reef-builder';
/** The host element the stand-in board renders, with every board prop on it. */
export const WORLD_ONE_FIRST_BOARD = 'world-one-first-board';

/** World 1's eight levels, in their order, from a game's full list. */
export const worldOneLevels = (levels: readonly ArcadeLevel[]): readonly ArcadeLevel[] => levels.filter((level) => level.world === 'w1');

/**
 * The World-1-first version of a game's entry: World 1's levels only, a stand-in board, and any field the test
 * adds or replaces (`ownWeather`, `lockSideways`, ...). The level lookup is the game's own.
 */
export function worldOneFirst(base: ArcadePlay, extra: Partial<ArcadePlay> = {}): ArcadePlay {
  const levels = worldOneLevels(base.levels);
  return {
    ...base,
    levels,
    Board: (props: ArcadeBoardProps) => React.createElement(WORLD_ONE_FIRST_BOARD, props),
    ...extra,
  };
}

/** Puts the World-1-first entry in the play table in place of `id`'s own, and returns what puts the own entry back. */
export function dressWorldOneFirst(plays: Record<PlayableArcadeId, ArcadePlay> & Partial<Record<ArcadeId, ArcadePlay>>, id: PlayableArcadeId = WORLD_ONE_FIRST_ID, extra: Partial<ArcadePlay> = {}): () => void {
  const own = plays[id];
  plays[id] = worldOneFirst(own, extra);
  return () => { plays[id] = own; };
}
