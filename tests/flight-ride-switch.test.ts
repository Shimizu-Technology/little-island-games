/**
 * Amendment 2, #463 and #464: the ride switch as the app ships it, read from the real play/switch.ts (no mocks). This
 * is the one place its shipped value is pinned: every mode, all six worlds, Number Canopy ('learn') and Endless, so the
 * whole game's own surfaces ride Tavi (`wholeGameRides`). Since the 2D flight was retired (p1.13, issue #197) it is the
 * only switch left; p1.13b removes it with the glider-era code.
 *
 * Why every mode:
 * - The medallion's pictures (level card, map, Pause sheet and result) are drawn without their world, so they show the
 *   ride only when every mode rides (play/rideLook.ts `pictureRides`). The ride in some modes only would show the wrong
 *   picture in some world. Shipping one would first need the per-world pictures: `world` threaded through Art.tsx's
 *   `companionArt`, Juice.tsx's Hero, LevelMap.tsx and ArcadeScreen.tsx (shared files, the program lead's OK), so each
 *   picture reads `ridesTavi` for its own mode.
 * - RIDE_LOOK empty is refused too. The glider's intros were deleted at the look checkpoint (#464), so every mode always
 *   speaks the ride's intro (play/lessonWords.ts `flightSpeech`). Emptying RIDE_LOOK would play the glider with the
 *   ride's words. To roll the look back, revert the merge commit, not the switch.
 *
 * Tests may still empty RIDE_LOOK, for the glider-era proofs, only through tests/helpers/ride-switch.ts (or by emptying
 * it inside one test and putting it back); the app never ships it so.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { FLIGHT_EVERY_MODE } from '../src/arcade/games/fruit-bat-flight/play/choose';
import { pictureRides, ridesTavi, wholeGameRides } from '../src/arcade/games/fruit-bat-flight/play/rideLook';
import * as sw from '../src/arcade/games/fruit-bat-flight/play/switch';

/** Every mode by the ids the code uses, the six worlds, Number Canopy and Endless. */
const EVERY = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'];

describe('the ride switch as shipped', () => {
  it('ships every mode riding Tavi, written out as an inert Set, and is the only switch the module holds', () => {
    expect([...sw.RIDE_LOOK]).toEqual(EVERY);
    // The same ids as choose.ts's list of every mode.
    expect([...sw.RIDE_LOOK].sort()).toEqual([...FLIGHT_EVERY_MODE].sort());
    // Written out in the file exactly so (tests/arcade-art-imports.test.ts).
    const file = readFileSync('src/arcade/games/fruit-bat-flight/play/switch.ts', 'utf8');
    expect(file).toContain("export const RIDE_LOOK: ReadonlySet<string> = new Set(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']);");
    expect(Object.keys(sw)).toEqual(['RIDE_LOOK']);
  });

  it('so the pictures and the whole game ride, and every mode agrees with them', () => {
    expect(pictureRides()).toBe(true);
    expect(wholeGameRides()).toBe(true);
    for (const mode of sw.RIDE_LOOK) expect(ridesTavi(mode === 'endless' ? 'endless' : { world: mode }), mode).toBe(true);
  });

  it('with any one mode left out, no picture rides and the whole game is the glider\'s', () => {
    const ride = sw.RIDE_LOOK as Set<string>;
    try {
      for (const mode of EVERY) {
        ride.delete(mode);
        expect(pictureRides(), mode).toBe(false);
        expect(wholeGameRides(), mode).toBe(false);
        expect(ridesTavi(mode === 'endless' ? 'endless' : { world: mode }), mode).toBe(false);
        ride.add(mode);
      }
    } finally {
      ride.clear();
      for (const mode of EVERY) ride.add(mode);
    }
  });
});
