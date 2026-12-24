/**
 * Amendment 2, #463: the stages the Show me lesson builds, drawn in Sunset Forest for any level. Every stage rides
 * Tavi through the raised forest (play/scene.ts), so the lesson asks only for the outfit's saddle and, for Number
 * Canopy, the rings.
 */
import { describe, expect, it, vi } from 'vitest';
import { FlightStage } from '../src/arcade/games/fruit-bat-flight/play/scene';
import { FLIGHT_GLIDERS } from '../src/arcade/games/fruit-bat-flight/three/gliders';
import { CanopyLessonRound, FlightLessonRound, canopyLesson, flightLesson } from '../src/arcade/games/fruit-bat-flight/play/lesson';
import { createRingsSlot, type FlightRingsExtra } from '../src/arcade/games/fruit-bat-flight/three/rings';
import { defaultLook } from '../src/islander/look';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

describe('the stage the lesson asks for', () => {
  it('builds the lesson\'s stages for real: the ride, the raised forest and, for Number Canopy, the rings, together', () => {
    // As ShowMe.tsx asks for them: Sunset Forest and the outfit's saddle.
    const flying = new FlightStage({ world: 'w1', look: defaultLook, gliderDesign: FLIGHT_GLIDERS.explorer });
    const canopy = new FlightStage({ world: 'w1', look: defaultLook, rings: createRingsSlot, gliderDesign: FLIGHT_GLIDERS.explorer });
    // The raised forest is the world's own (three/FlightWorld.ts).
    const raisedOf = (s: InstanceType<typeof FlightStage>) => (s.world as unknown as { raised: unknown }).raised;
    try {
      for (const [name, stage] of [['flying', flying], ['canopy', canopy]] as const) {
        expect(stage.world.rider, name).not.toBeNull();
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
