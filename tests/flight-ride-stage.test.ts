/**
 * Amendment 2, #463: the stage's `ride` option. The Show me lesson is drawn in Sunset Forest for any level, so it tells
 * the stage whether the mode it teaches rides, rather than letting the stage read the switch from its world. Told to,
 * the stage draws the Islander riding Tavi; told not to, today's glider with Tavi alongside, whatever the switch holds.
 * Left out, the stage reads the switch as before (tests/flight-ride.test.ts, tests/flight-ride-off.test.ts).
 */
import { describe, expect, it, vi } from 'vitest';
import { FlightStage } from '../src/arcade/games/fruit-bat-flight/play/scene';
import { FLIGHT_GLIDERS } from '../src/arcade/games/fruit-bat-flight/three/gliders';
import { defaultLook } from '../src/islander/look';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
// The switch holds Sunset Forest, so a stage told not to ride shows the option wins over it.
vi.mock('../src/arcade/games/fruit-bat-flight/play/switch', async importOriginal => ({ ...(await importOriginal<object>()), RIDE_LOOK: new Set(['w1']) }));

describe('the stage the lesson asks for', () => {
  it('rides when told to and draws the glider when told not to, over the switch\'s own reading', () => {
    const told = new FlightStage({ world: 'w1', look: defaultLook, ride: false });
    const own = new FlightStage({ world: 'w1', look: defaultLook });
    const saddled = new FlightStage({ world: 'w2', look: defaultLook, ride: true, gliderDesign: FLIGHT_GLIDERS.explorer });
    try {
      expect(told.world.ride).toBeNull();
      expect(own.world.ride).not.toBeNull();
      expect(saddled.world.ride).not.toBeNull();
    } finally {
      for (const s of [told, own, saddled]) s.dispose();
    }
  });
});
