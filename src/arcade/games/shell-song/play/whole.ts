import type { ArcadeGame } from '../../../types';
import { SONG_3D } from './choose';

const DETAILS_3D = {
  w4: 'Play a new song each time.',
  w5: 'Hear the tune twice. Play it back twice.',
} as const;

/** The map describes the twist only when that world plays on the 3D shore. */
export function withSongWholeGame(game: ArcadeGame): ArcadeGame {
  if (!SONG_3D.has('w4') && !SONG_3D.has('w5')) return game;
  return {
    ...game,
    worlds: game.worlds.map(world => {
      const { id } = world;
      return (id === 'w4' || id === 'w5') && SONG_3D.has(id)
        ? { ...world, detail: DETAILS_3D[id] }
        : world;
    }),
  };
}
