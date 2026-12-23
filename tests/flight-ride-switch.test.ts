/**
 * Amendment 2, #463: the switches as the app ships them, read from the real play/switch.ts and play/choose.ts (no
 * mocks). RIDE_LOOK must be empty or hold exactly the modes FLIGHT_3D holds. Since the look checkpoint (#464) it ships
 * on: this is the one place its shipped value, Sunset Forest and Endless, is pinned. Every other test that needs it
 * off empties it (tests/helpers/ride-switch.ts).
 *
 * Why: the medallion's pictures (level card, map, Pause sheet and result) are drawn without their world, so they
 * switch to the ride together (play/rideLook.ts `pictureRides`). That is exact only while RIDE_LOOK is empty or equal
 * to FLIGHT_3D. A mixed state, such as a world on the new flight without the ride, or the ride in some modes only,
 * would show the wrong picture in some world. Shipping one would first need the per-world pictures: `world` threaded
 * through Art.tsx's `companionArt`, Juice.tsx's Hero, LevelMap.tsx and ArcadeScreen.tsx (shared files, the program
 * lead's OK), so each picture reads `ridesTavi` for its own mode. Until then this test refuses a mixed switch.
 */
import { describe, expect, it } from 'vitest';
import { FLIGHT_3D as CHOSEN } from '../src/arcade/games/fruit-bat-flight/play/choose';
import { pictureRides, ridesTavi } from '../src/arcade/games/fruit-bat-flight/play/rideLook';
import { FLIGHT_3D, RIDE_LOOK } from '../src/arcade/games/fruit-bat-flight/play/switch';

describe('the switches as shipped', () => {
  it('reads one FLIGHT_3D: choose.ts hands on the switch\'s own set', () => {
    expect(CHOSEN).toBe(FLIGHT_3D);
  });

  it('ships the look checkpoint: Sunset Forest and Endless on the new flight, and riding Tavi', () => {
    expect([...FLIGHT_3D].sort()).toEqual(['endless', 'w1']);
    expect([...RIDE_LOOK].sort()).toEqual(['endless', 'w1']);
    expect(pictureRides()).toBe(true);
  });

  it('ships RIDE_LOOK empty or exactly equal to FLIGHT_3D, never mixed', () => {
    const flight = [...FLIGHT_3D].sort(), ride = [...RIDE_LOOK].sort();
    expect(ride.length === 0 || JSON.stringify(ride) === JSON.stringify(flight), `RIDE_LOOK [${ride}] against FLIGHT_3D [${flight}]`).toBe(true);
  });

  it('so every mode the pictures stand for agrees with them', () => {
    // Each mode on the new flight rides exactly when the pictures do.
    for (const mode of FLIGHT_3D) expect(ridesTavi(mode === 'endless' ? 'endless' : { world: mode }), mode).toBe(pictureRides());
  });
});
