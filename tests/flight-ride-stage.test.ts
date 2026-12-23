/**
 * Amendment 2, #463: the stage's `ride` option. The Show me lesson is drawn in Sunset Forest for any level, so it tells
 * the stage whether the mode it teaches rides, rather than letting the stage read the switch from its world. Told to,
 * the stage draws the Islander riding Tavi; told not to, today's glider with Tavi alongside, whatever the switch holds.
 * Left out, the stage reads the switch as before (tests/flight-ride.test.ts, tests/flight-ride-off.test.ts).
 */
import { describe, expect, it, vi } from 'vitest';
import { FlightStage } from '../src/arcade/games/fruit-bat-flight/play/scene';
import { FLIGHT_GLIDERS } from '../src/arcade/games/fruit-bat-flight/three/gliders';
import { CanopyLessonRound, FlightLessonRound, canopyLesson, flightLesson } from '../src/arcade/games/fruit-bat-flight/play/lesson';
import { createRingsSlot, type FlightRingsExtra } from '../src/arcade/games/fruit-bat-flight/three/rings';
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

  it('builds the lesson\'s stages for real: the ride, the raised forest and, for Number Canopy, the rings, together', () => {
    // As ShowMe.tsx asks for them where the mode rides: Sunset Forest, the outfit's saddle, the raised forest.
    const flying = new FlightStage({ world: 'w1', look: defaultLook, ride: true, gliderDesign: FLIGHT_GLIDERS.explorer, raised: true });
    const canopy = new FlightStage({ world: 'w1', look: defaultLook, rings: createRingsSlot, ride: true, gliderDesign: FLIGHT_GLIDERS.explorer, raised: true });
    // The raised forest is the world's own (three/FlightWorld.ts), built only when asked for.
    const raisedOf = (s: InstanceType<typeof FlightStage>) => (s.world as unknown as { raised: unknown }).raised;
    try {
      for (const [name, stage] of [['flying', flying], ['canopy', canopy]] as const) {
        expect(stage.world.ride, name).not.toBeNull();
        expect(raisedOf(stage), name).not.toBeNull();
      }
      expect(canopy.world.rings.root.name).toBe('flight-rings');
      expect(flying.world.rings.root.name).toBe('flight-rings-slot');
      // Each draws its lesson with all of it together, upright and wide, as ShowMe.tsx draws it.
      const fly = new FlightLessonRound(flightLesson()), sums = new CanopyLessonRound(canopyLesson());
      const rings: FlightRingsExtra = { x: 0, numbers: [0, 0, 0], heights: [0, 0, 0], chosen: null, result: null };
      for (let i = 0; i < 240; i++) {
        const [w, h] = i % 2 ? [844, 390] : [390, 844];
        fly.advance(1 / 60);
        flying.update(fly.view(), 1 / 60, w, h, false, undefined, fly.take());
        sums.advance(1 / 60);
        const v = sums.view();
        Object.assign(rings, { x: v.rings.x, numbers: v.rings.numbers, heights: v.rings.heights, chosen: v.chosen, result: v.result ? { index: v.result.index, right: v.result.right, clock: v.result.seconds } : null });
        canopy.setRings(rings);
        canopy.update(sums.run.stage(v), 1 / 60, w, h, false);
      }
      expect(canopy.world.rings.root.visible).toBe(true);
      expect(fly.tapped).toBeGreaterThan(0);
    } finally {
      for (const s of [flying, canopy]) s.dispose();
    }
  });
});
