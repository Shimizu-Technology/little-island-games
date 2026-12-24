/**
 * The tagline and hero line of the whole of Fruit Bat Flight (spec: "Two steps on"; p2.09, issue #193): the Islander
 * rides Tavi (amendment 2, #466). The game's other whole-game surfaces live in the shared tables: the closet's words
 * in src/arcade/presentation.ts (`closetWords`) and the shelf and Home icon in src/arcade/shelfArt.tsx.
 */
import type { ArcadeGame } from '../../../types';

/** The tagline. Every word is already in the word games' list (tests/flight-saddles.test.tsx). */
export const FLIGHT_RIDE_TAGLINE = 'Tap to lift. Ride high through a glowing forest.';
/** The hero line: the child's own Islander rides Tavi the fruit bat. */
export const FLIGHT_RIDE_HERO = 'Your Islander rides Tavi the fruit bat';

/** The game's entry in the registry, with its tagline and hero line. */
export function withFlightWholeGame(game: ArcadeGame): ArcadeGame {
  return { ...game, tagline: FLIGHT_RIDE_TAGLINE, hero: FLIGHT_RIDE_HERO };
}
