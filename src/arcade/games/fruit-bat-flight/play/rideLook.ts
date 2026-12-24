/**
 * Which surfaces show the ride (amendment 2, #463): the Islander riding Tavi, in the words, the Show me lesson and the
 * pictures around the game. A mode rides when it is in `RIDE_LOOK` (play/switch.ts), read by its own id: the world for
 * a level, 'endless' for Endless and 'learn' for Number Canopy. As shipped every mode rides. With `RIDE_LOOK` emptied
 * (tests only) nothing rides, so these surfaces are the glider's, word for word and picture for picture. The spoken
 * intro doesn't read this: since #464 the game always speaks the ride's (play/lessonWords.ts `flightSpeech`).
 *
 * Reads only the switch, which imports nothing, so the medallion's pictures may load it
 * (tests/arcade-art-imports.test.ts).
 */
import { RIDE_LOOK } from './switch';

type Mode = { readonly world: string } | 'endless';

/** The switch's id for a level, or 'endless'. */
export const rideMode = (level: Mode) => (level === 'endless' ? 'endless' : level.world);

/** True when this mode shows the ride. */
export const ridesTavi = (level: Mode) => RIDE_LOOK.has(rideMode(level));

/** Every mode of the game, by its switch id. The modes are written out here because this file imports only the switch. */
const EVERY_MODE = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'];

/**
 * The medallion's pictures (level card, map, Pause sheet and result) are drawn without their world, so they show the
 * ride when every mode rides, as shipped. If any mode ever left the ride, every picture would keep the glider rather
 * than show the ride where it isn't played. tests/flight-ride-switch.test.ts holds the shipped switch at every mode.
 */
export const pictureRides = () => EVERY_MODE.every(mode => RIDE_LOOK.has(mode));

/**
 * The whole game's own surfaces with the ride (#466): the closet is "Saddles", the shelf and Home icon are the
 * Islander riding Tavi, and the tagline and hero line say ride. As shipped this is true; with `RIDE_LOOK` emptied
 * (tests only) each of those surfaces is the glider's.
 */
export const wholeGameRides = () => pictureRides();
