/**
 * Fruit Bat Flight's off switch on its own (spec: "The off switch", "Two steps on"): the modes, by id,
 * that play the new 3D flight, "learn" for Number Canopy and "endless" for Endless. It ships at step 2,
 * the gate build: all six worlds, Number Canopy and Endless play the new flight, and with every mode
 * listed the whole game's own surfaces change too (`flightWholeGame`). Step 1, the checkpoint, listed
 * only 'w1' and 'endless'. Emptying the set switches it all off again; to roll step 2 back, revert its
 * merge commit, not the switch. This module imports nothing, so a shared module (the closet's words, the
 * shelf and Home icon) can read the switch without loading the game's levels. `choose.ts` re-exports it,
 * with the questions that read it.
 */
export const FLIGHT_3D: ReadonlySet<string> = new Set(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);

/**
 * Step 2 of the off switch, the gate build: every world, Number Canopy and Endless play the new game.
 * Only then do the whole game's own surfaces change (the closet and its saddles, the shelf and Home
 * icon, the tagline and the hero line). As shipped it is true. Read each time, so it follows the set.
 * The modes are written out here because this file imports nothing; tests/flight-gliders.test.tsx
 * checks them against the arcade's own world list.
 */
export const flightWholeGame = () => ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'].every(mode => FLIGHT_3D.has(mode));

/**
 * Amendment 2: the ride and the raised look. The modes, by id as in FLIGHT_3D, that show them: read as
 * `RIDE_LOOK.has(mode)`, the world for a level, 'endless' for Endless and 'learn' for Number Canopy. It holds exactly
 * FLIGHT_3D's modes (tests/flight-ride-switch.test.ts): at step 2 the Islander rides Tavi through every world's raised
 * look, Number Canopy and Endless. It never ships empty while FLIGHT_3D is on: the glider's intros were deleted with
 * this switch, so the glider would speak the ride's words (play/lessonWords.ts). To roll the look back, revert the
 * merge commit, not the switch. Only tests empty it, for the switch-off proofs (tests/helpers/ride-switch.ts).
 */
export const RIDE_LOOK: ReadonlySet<string> = new Set(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);
