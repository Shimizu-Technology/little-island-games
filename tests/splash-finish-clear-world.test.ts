/**
 * splash p1.24: an object fading out in Free Play's end beat (play/endBeat.ts) is drawn see-through by its share, in
 * the 3D lagoon and on the stand-in board, and still never below the waterline; a whole one stays solid beside it. The
 * small ring of an object fading at the waterline is drawn smaller than a missed fruit's.
 *
 * Planted faults (each fails a test here): the fading object drawn on the solid materials; the fade pair without the
 * waterline plane; the ring's size ignored.
 */
import { describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { StandInWorld } from '../src/arcade/games/fruit-splash/play/StandInWorld';
import { LagoonWorld } from '../src/arcade/games/fruit-splash/three/LagoonWorld';
import { devices, viewOf } from './helpers/splash-devices';
import { frameOn, whole } from './helpers/splash-3d';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

describe('a fading object in the end beat', () => {
  it('the lagoon draws it see-through by its share, clipped at the waterline, and a whole one solid', () => {
    const world = new LagoonWorld(defaultLook), v = viewOf(devices[2]);
    world.update(frameOn(v, { objects: [whole(1, 0, -0.3, 0.4), { ...whole(2, 1, 0.3, 0.4, undefined, 'puffer'), fade: 0.4 }] }));
    expect(world.whole[0].lit.material).toBe(world.wholeLit);
    expect(world.whole[0].ink.material).toBe(world.wholeInk);
    expect(world.whole[1].lit.material).toBe(world.fadeLit);
    expect(world.whole[1].ink.material).toBe(world.fadeInk);
    expect(world.fadeLit.transparent && world.fadeInk.transparent).toBe(true);
    expect(world.fadeLit.opacity).toBeCloseTo(0.4, 9);
    expect(world.fadeInk.opacity).toBeCloseTo(0.4, 9);
    expect(world.wholeLit.opacity).toBe(1);
    expect(world.fadeLit.clippingPlanes).toEqual([world.waterline]);
    expect(world.fadeInk.clippingPlanes).toEqual([world.waterline]);
    // Once it is whole again (the next round's frames), the slot is back on the solid pair.
    world.update(frameOn(v, { objects: [whole(1, 0, -0.3, 0.4), whole(2, 1, 0.3, 0.4)] }));
    expect(world.whole[1].lit.material).toBe(world.wholeLit);
    world.dispose?.();
  });

  it('the lagoon draws a small ring smaller than a missed fruit\'s', () => {
    const world = new LagoonWorld(defaultLook), v = viewOf(devices[2]);
    const scaleOf = (size?: number) => {
      world.update(frameOn(v, { splashes: [{ x: 0, age: 0.2, ...(size === undefined ? {} : { size }) }] }));
      const m = world.spray.instanceMatrix.array;
      return Math.hypot(m[0], m[1], m[2]);
    };
    expect(scaleOf(0.5)).toBeCloseTo(scaleOf() / 2, 9);
  });

  it('the stand-in board draws it see-through by its share too', () => {
    const world = new StandInWorld(), v = viewOf(devices[2]);
    world.update(frameOn(v, { objects: [whole(1, 0, -0.3, 0.4), { ...whole(2, 1, 0.3, 0.4), fade: 0.3 }] }));
    const [a, b] = world.fruit;
    expect(a.material.opacity).toBe(1);
    expect(a.material.transparent).toBe(false);
    expect(b.material.transparent).toBe(true);
    expect(b.material.opacity).toBeCloseTo(0.3, 9);
  });
});
