import type { ArcadeGame } from '../../../types';
import { REEF_3D } from './choose';

const rockDetails = {
  w4: 'Clear lines around two rocks.',
  w5: 'Clear lines around four rocks.',
  w6: 'Clear lines around six rocks.',
} as const;

/** Only the world's own switch changes its description on the map. */
export function withReefWholeGame(game: ArcadeGame): ArcadeGame {
  if (!game.worlds.some(({ id }) => id in rockDetails && REEF_3D.has(id))) return game;
  return {
    ...game,
    worlds: game.worlds.map(world => {
      const { id } = world;
      if ((id === 'w4' || id === 'w5' || id === 'w6') && REEF_3D.has(id)) return { ...world, detail: rockDetails[id] };
      return world;
    }),
  };
}
