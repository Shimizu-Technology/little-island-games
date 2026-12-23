/**
 * Which surfaces show the ride (amendment 2, #463): the Islander riding Tavi, in the words, the Show me lesson and the
 * pictures around the game. A mode rides when it plays the new flight (`FLIGHT_3D`) and is in `RIDE_LOOK`
 * (play/switch.ts), read by its own id: the world for a level, 'endless' for Endless and 'learn' for Number Canopy.
 * With `RIDE_LOOK` empty nothing rides, so these surfaces are the checkpoint's glider, word for word and picture for
 * picture. The spoken intro doesn't read this: since #464 a mode on the new flight always speaks the ride's
 * (play/lessonWords.ts `flightSpeech`). The whole game's own surfaces (the closet, the shelf and Home icon, the
 * tagline and the hero line) switch only at step 2, and show the ride there only when every mode rides
 * (`wholeGameRides`, #466).
 *
 * Reads only the switch, which imports nothing, so the medallion's pictures may load it
 * (tests/arcade-art-imports.test.ts).
 */
import { FLIGHT_3D, flightWholeGame, RIDE_LOOK } from './switch';

type Mode = { readonly world: string } | 'endless';

/** The switch's id for a level, or 'endless'. */
export const rideMode = (level: Mode) => (level === 'endless' ? 'endless' : level.world);

/** True when this mode plays the new flight and shows the ride. */
export const ridesTavi = (level: Mode) => {
  const mode = rideMode(level);
  return FLIGHT_3D.has(mode) && RIDE_LOOK.has(mode);
};

/**
 * The medallion's pictures (level card, map, Pause sheet and result) are drawn without their world: the arcade
 * draws Fruit Bat's own picture only for a mode that plays the new flight (plays.tsx `heroWithIslander`). They show
 * the ride when every such mode rides, which is exact at every step the program ships: nothing on, the look
 * checkpoint (Sunset Forest and Endless in both sets) and everything on. If a mode ever plays the new flight without
 * the ride, every picture keeps the glider rather than show the ride where it isn't played; with no mode on the new
 * flight, nothing rides, so no picture does either. tests/flight-ride-switch.test.ts holds the shipped switches equal
 * (RIDE_LOOK exactly FLIGHT_3D): a mixed state would need the pictures told their world, and since #464 an empty
 * RIDE_LOOK would speak the ride's intro over the glider.
 */
export const pictureRides = () => FLIGHT_3D.size > 0 && [...FLIGHT_3D].every(mode => RIDE_LOOK.has(mode));

/**
 * The whole game's own surfaces at step 2 with the ride (#466): every mode plays the new flight and every mode rides.
 * Then the closet is "Saddles", the shelf and Home icon are the Islander riding Tavi, and the tagline and hero line
 * say ride. As shipped and at the look checkpoint this is false, so each of those surfaces is today's. Every mode on
 * the new flight without the ride (a state tests/flight-ride-switch.test.ts allows) keeps the gliders' step 2.
 */
export const wholeGameRides = () => flightWholeGame() && pictureRides();
