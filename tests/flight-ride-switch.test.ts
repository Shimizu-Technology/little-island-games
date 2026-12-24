/**
 * Amendment 2, #463 and #464, and step 2 of the off switch (the gate build): the switches as the app ships them, read
 * from the real play/switch.ts and play/choose.ts (no mocks). RIDE_LOOK must hold exactly the modes FLIGHT_3D holds.
 * This is the one place their shipped value is pinned: every mode, all six worlds, Number Canopy ('learn') and
 * Endless, so `flightWholeGame()` is true and the whole game's own surfaces ride Tavi (`wholeGameRides`). At the
 * look checkpoint (step 1) both held Sunset Forest and Endless only; tests/flight-checkpoint.test.tsx injects that.
 *
 * Why exactly equal:
 * - The medallion's pictures (level card, map, Pause sheet and result) are drawn without their world, so they switch to
 *   the ride together (play/rideLook.ts `pictureRides`). A mixed state, such as a world on the new flight without the
 *   ride, or the ride in some modes only, would show the wrong picture in some world. Shipping one would first need
 *   the per-world pictures: `world` threaded through Art.tsx's `companionArt`, Juice.tsx's Hero, LevelMap.tsx and
 *   ArcadeScreen.tsx (shared files, the program lead's OK), so each picture reads `ridesTavi` for its own mode.
 * - RIDE_LOOK empty while FLIGHT_3D is on is refused too. The checkpoint's glider intros were deleted with the look
 *   checkpoint (#464), so a mode on the new flight always speaks the ride's intro (play/lessonWords.ts `flightSpeech`).
 *   Emptying only RIDE_LOOK would play the glider with the ride's words. To roll the look back, revert the merge
 *   commit, not the switch.
 *
 * Tests may still empty RIDE_LOOK, for the glider-era switch-off proofs, only through tests/helpers/ride-switch.ts
 * (or by emptying it inside one test and putting it back); the app never ships it so.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { FLIGHT_3D as CHOSEN, FLIGHT_EVERY_MODE, flightWholeGame as chosenWholeGame } from '../src/arcade/games/fruit-bat-flight/play/choose';
import { pictureRides, ridesTavi, wholeGameRides } from '../src/arcade/games/fruit-bat-flight/play/rideLook';
import { FLIGHT_3D, RIDE_LOOK, flightWholeGame } from '../src/arcade/games/fruit-bat-flight/play/switch';

/** Step 2: every mode by the ids the code uses, the six worlds, Number Canopy and Endless. */
const EVERY = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'];

describe('the switches as shipped', () => {
  it('reads one FLIGHT_3D: choose.ts hands on the switch\'s own set', () => {
    expect(CHOSEN).toBe(FLIGHT_3D);
  });

  it('ships step 2: every mode on the new flight, and riding Tavi', () => {
    expect([...FLIGHT_3D]).toEqual(EVERY);
    expect([...RIDE_LOOK]).toEqual(EVERY);
    // The same ids as choose.ts's list of every mode.
    expect([...FLIGHT_3D].sort()).toEqual([...FLIGHT_EVERY_MODE].sort());
    // Written out in the file exactly so, as inert Sets (tests/arcade-art-imports.test.ts).
    const file = readFileSync('src/arcade/games/fruit-bat-flight/play/switch.ts', 'utf8');
    for (const name of ['FLIGHT_3D', 'RIDE_LOOK']) {
      expect(file, name).toContain(`export const ${name}: ReadonlySet<string> = new Set(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);`);
    }
    expect(pictureRides()).toBe(true);
  });

  it('ships the whole game on: flightWholeGame() is true, and its surfaces ride Tavi', () => {
    expect(flightWholeGame()).toBe(true);
    expect(chosenWholeGame()).toBe(true);
    expect(wholeGameRides()).toBe(true);
  });

  it('is never empty as shipped', () => {
    expect(FLIGHT_3D.size).toBeGreaterThan(0);
    expect(RIDE_LOOK.size).toBeGreaterThan(0);
  });

  it('ships RIDE_LOOK exactly equal to FLIGHT_3D: never mixed, and never empty while the new flight is on', () => {
    const flight = [...FLIGHT_3D].sort(), ride = [...RIDE_LOOK].sort();
    expect(ride, `RIDE_LOOK [${ride}] against FLIGHT_3D [${flight}]`).toEqual(flight);
  });

  it('so every mode the pictures stand for agrees with them', () => {
    // Each mode on the new flight rides exactly when the pictures do.
    for (const mode of FLIGHT_3D) expect(ridesTavi(mode === 'endless' ? 'endless' : { world: mode }), mode).toBe(pictureRides());
  });
});
