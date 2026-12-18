/**
 * What belongs to the whole of Fruit Bat Flight rather than to one world (spec: "Two steps on";
 * p2.09, issue #193): the closet and its gliders, the shelf and Home icon, the tagline and the hero
 * line. They change only at step 2, the gate build, when every mode plays the new game
 * (`flightWholeGame`, play/choose.ts). As shipped and at the checkpoint, each is exactly today's.
 *
 * The shared screens read these as data: the game's entry in the registry (`withFlightWholeGame`), its
 * `closet` there, and the shelf picture (`flightShelfSource`). None of them names this game.
 */
import type { ImageSourcePropType } from 'react-native';
import { outfitIds, type OutfitId } from '../../../progress';
import type { ArcadeCloset, ArcadeGame } from '../../../types';
import { FLIGHT_GLIDERS } from '../three/gliders';
import { flightWholeGame } from './choose';

/** The tagline once the whole game is on. Every word is already in the word games' list (tests/flight-gliders.test.tsx). */
export const FLIGHT_TAGLINE = 'Tap to lift. Fly high through a glowing forest.';
/** The hero line once the whole game is on: the child's own Islander flies; Tavi comes along. */
export const FLIGHT_HERO = 'Your Islander, flying with Tavi the fruit bat';

/** The closet once the whole game is on: gliders to fly, opened by the same stars as today's outfits. */
export const FLIGHT_CLOSET: ArcadeCloset = {
  title: 'Gliders',
  intro: 'Gliders open with your stars. Your Islander flies the one you choose, with Tavi beside them.',
  // Keyed by outfit, in today's order: each saved outfit opens as its glider.
  names: Object.fromEntries(outfitIds.map(id => [id, FLIGHT_GLIDERS[id].name])) as Record<OutfitId, string>,
  chosen: 'flying',
  choose: 'choose glider',
  chosenButton: 'Flying',
  chooseButton: 'Fly it',
};

/**
 * The game's entry in the registry, with today's tagline and hero line, wrapped so the whole game's
 * words take over only at step 2. Read on every use, so it follows the switch.
 */
export function withFlightWholeGame(today: ArcadeGame): ArcadeGame {
  return Object.defineProperties({ ...today }, {
    tagline: { enumerable: true, get: () => (flightWholeGame() ? FLIGHT_TAGLINE : today.tagline) },
    hero: { enumerable: true, get: () => (flightWholeGame() ? FLIGHT_HERO : today.hero) },
    closet: { enumerable: true, get: () => (flightWholeGame() ? FLIGHT_CLOSET : undefined) },
  });
}

/* eslint-disable @typescript-eslint/no-require-imports -- pictures load as assets */
const GLIDER_PICTURE: ImageSourcePropType = require('../../../../../assets/art/arcade-shelf/fruit-bat-flight-glider.webp');
/* eslint-enable @typescript-eslint/no-require-imports */
/**
 * The shelf and Home icon (src/art/illustrated.tsx): the glider and Tavi once the whole game is on,
 * otherwise null, and the shelf keeps today's picture. Stickers always keep today's.
 */
export const flightShelfSource = (): ImageSourcePropType | null => (flightWholeGame() ? GLIDER_PICTURE : null);
