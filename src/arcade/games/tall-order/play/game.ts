/**
 * Tall Order's descriptor for the arcade's game list (registry.ts). The game is switched off in the build
 * (`arcadeOffIds` in types.ts), so nothing lists it until that switch turns it on. It ships World 1 first, so its
 * worlds are World 1 alone; the later worlds come with their levels.
 */
import type { ArcadeGame, ArcadeId, ArcadeWorld } from '../../../types';
import { NUMBER_STAND_SHOWN } from './switch';

/** Number Stand, the learning world (order p2.07), listed only once Phase 2 opens (switch.ts). */
export const NUMBER_STAND_WORLD: ArcadeWorld = { id: 'learn', name: 'Number Stand', detail: 'Catch fruit to make the number.', stars: 0, learning: true };

export const orderWorlds: readonly ArcadeWorld[] = [
  { id: 'w1', name: 'Fruit Stand', detail: 'One kind of fruit at a time.', stars: 0 },
  ...(NUMBER_STAND_SHOWN ? [NUMBER_STAND_WORLD] : []),
];

export const tallOrderGame: ArcadeGame<ArcadeId> = {
  id: 'tall-order',
  name: 'Tall Order',
  tagline: 'Catch the fruit. Stack it tall!',
  color: '#2F6F5E',
  surface: '#FCE9C4',
  subject: 'math',
  twoPlayer: false,
  worlds: orderWorlds,
  hero: 'Rio the reef heron',
};
