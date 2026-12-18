/**
 * The tagline and hero line of the whole of Fruit Bat Flight (spec: "Two steps on"; p2.09, issue
 * #193). They change only at step 2, the gate build, when every mode plays the new game
 * (`flightWholeGame`, play/switch.ts). As shipped and at the checkpoint, each is exactly today's.
 * The game's other whole-game surfaces live in the shared tables: the closet's words in
 * src/arcade/presentation.ts (`closetWords`) and the shelf and Home icon in src/arcade/shelfArt.tsx.
 */
import type { ArcadeGame } from '../../../types';
import { flightWholeGame } from './switch';

/** The tagline once the whole game is on. Every word is already in the word games' list (tests/flight-gliders.test.tsx). */
export const FLIGHT_TAGLINE = 'Tap to lift. Fly high through a glowing forest.';
/** The hero line once the whole game is on: the child's own Islander flies; Tavi comes along. */
export const FLIGHT_HERO = 'Your Islander, flying with Tavi the fruit bat';

/**
 * The game's entry in the registry, with today's tagline and hero line, wrapped so the whole game's
 * take over only at step 2. Read on every use, so they follow the switch.
 */
export function withFlightWholeGame(today: ArcadeGame): ArcadeGame {
  return Object.defineProperties({ ...today }, {
    tagline: { enumerable: true, get: () => (flightWholeGame() ? FLIGHT_TAGLINE : today.tagline) },
    hero: { enumerable: true, get: () => (flightWholeGame() ? FLIGHT_HERO : today.hero) },
  });
}
