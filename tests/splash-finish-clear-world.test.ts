/**
 * splash p1.24: an object fading out in Free Play's end beat (play/endBeat.ts) is drawn see-through by its share, in
 * the 3D lagoon and on the stand-in board, and still never below the waterline; a whole one stays solid beside it. Its
 * outline takes each of Home's skies' ink, as a whole object's does, and on the stand-in board a disc that faded is drawn
 * solid again when the next frame gives it a whole object (a pooled disc is reused for the next round's fruit).
 *
 * Planted faults (each fails a test here): the fading object drawn on the solid materials; the fade pair without the
 * waterline plane; the fade ink left out of the sky's repaint; the stand-in disc left see-through after a fade.
 */
import { describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { StandInWorld } from '../src/arcade/games/fruit-splash/play/StandInWorld';
import { LagoonWorld } from '../src/arcade/games/fruit-splash/three/LagoonWorld';
import { LAGOON_SKIES, type SkyId } from '../src/arcade/games/fruit-splash/three/sky';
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

  it('the fading outline takes each sky\'s ink, as a whole object\'s does, under day, sunset and night', () => {
    const world = new LagoonWorld(defaultLook), v = viewOf(devices[2]);
    // Night first, then back through sunset to day, so a repaint left out shows on every change.
    for (const sky of ['night', 'sunset', 'day', 'night'] as SkyId[]) {
      world.update({ ...frameOn(v, { objects: [whole(1, 0, -0.3, 0.4), { ...whole(2, 1, 0.3, 0.4), fade: 0.5 }] }), sky });
      const ink = `#${LAGOON_SKIES[sky].ink.replace('#', '').toLowerCase()}`;
      expect(`#${world.fadeInk.color.getHexString()}`, sky).toBe(ink);
      expect(world.fadeInk.color.getHex(), sky).toBe(world.wholeInk.color.getHex());
    }
  });

  it('the stand-in board draws it see-through by its share too', () => {
    const world = new StandInWorld(), v = viewOf(devices[2]);
    world.update(frameOn(v, { objects: [whole(1, 0, -0.3, 0.4), { ...whole(2, 1, 0.3, 0.4), fade: 0.3 }] }));
    const [a, b] = world.fruit;
    expect(a.material.opacity).toBe(1);
    expect(a.material.transparent).toBe(false);
    expect(b.material.transparent).toBe(true);
    expect(b.material.opacity).toBeCloseTo(0.3, 9);
    // The next round reuses that disc for a whole fruit: it is drawn solid again.
    world.update(frameOn(v, { objects: [whole(3, 0, -0.3, 0.4), whole(4, 1, 0.3, 0.4)] }));
    expect(b.material.transparent).toBe(false);
    expect(b.material.opacity).toBe(1);
  });
});
