/**
 * The tagline and hero line of the whole of Fruit Bat Flight (spec: "Two steps on"; p2.09, issue #193). As shipped
 * they say the Islander rides Tavi (amendment 2, #466; `wholeGameRides`, play/rideLook.ts). With `RIDE_LOOK` emptied
 * (tests only) they are the glider's. The game's other whole-game surfaces live in the shared tables: the closet's
 * words in src/arcade/presentation.ts (`closetWords`) and the shelf and Home icon in src/arcade/shelfArt.tsx.
 */
import type { ArcadeGame } from '../../../types';
import { wholeGameRides } from './rideLook';

/** The glider's tagline. Every word is already in the word games' list (tests/flight-gliders.test.tsx). */
export const FLIGHT_TAGLINE = 'Tap to lift. Fly high through a glowing forest.';
/** The glider's hero line: the child's own Islander flies; Tavi comes along. */
export const FLIGHT_HERO = 'Your Islander, flying with Tavi the fruit bat';

/** The tagline with the ride, as shipped. Every word is already in the word games' list (tests/flight-saddles.test.tsx). */
export const FLIGHT_RIDE_TAGLINE = 'Tap to lift. Ride high through a glowing forest.';
/** The hero line with the ride, as shipped: the child's own Islander rides Tavi. */
export const FLIGHT_RIDE_HERO = 'Your Islander rides Tavi the fruit bat';

/**
 * The game's entry in the registry, wrapped so its tagline and hero line follow the ride: the ride's as shipped,
 * the glider's where `RIDE_LOOK` is emptied. Read on every use, so they follow the switch.
 */
export function withFlightWholeGame(game: ArcadeGame): ArcadeGame {
  return Object.defineProperties({ ...game }, {
    tagline: { enumerable: true, get: () => (wholeGameRides() ? FLIGHT_RIDE_TAGLINE : FLIGHT_TAGLINE) },
    hero: { enumerable: true, get: () => (wholeGameRides() ? FLIGHT_RIDE_HERO : FLIGHT_HERO) },
  });
}
