/**
 * splash p1.08 (issue #476): `SplashFrame`, the contract the stand-in board and the 3D lagoon share (design note §3),
 * and the stand-in world built from it without a screen.
 */
import { describe, expect, it } from 'vitest';
import { DEPTH, splashFrame } from '../src/arcade/games/fruit-splash/play/frame';
import { GLIDE_END, halfAt } from '../src/arcade/games/fruit-splash/play/halves';
import { StandInWorld } from '../src/arcade/games/fruit-splash/play/StandInWorld';
import { splashView } from '../src/arcade/games/fruit-splash/play/view';
import { objectAt } from '../src/arcade/games/fruit-splash/splash/arc';
import { splashReduce } from '../src/arcade/games/fruit-splash/splash/engine';
import { TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { down, fixed, move, round, runTo, tossesOf } from './fixtures/splash';

describe('drawing order and halves', () => {
  it('draws halves behind whole fruit, Flip behind the halves, and the trail last', () => {
    expect(DEPTH.halves).toBeLessThan(DEPTH.whole);
    expect(DEPTH.flip).toBeLessThan(DEPTH.halves);
    expect(DEPTH.water).toBeGreaterThan(DEPTH.whole);
    expect(DEPTH.trail).toBe(Math.max(...Object.values(DEPTH)));
  });

  it('brings every half into the basket within 1.2 s of the split, across the band', () => {
    const basket = splashView(1280, 700).basket;
    expect(GLIDE_END).toBeLessThanOrEqual(1.2);
    for (const x of [-0.3, 0, 0.3]) for (const y of [0.1, 0.5, 0.8]) for (const [dx, dy] of [[1, 0], [0, -1], [0.6, 0.8]]) {
      const split = { kind: 'split' as const, tick: 0, id: 0, look: 0, x, y, r: 0.11, dx, dy, finger: 1, swipe: 0 };
      const near = halfAt(split, basket, GLIDE_END - 1e-6);
      for (const h of near) expect(Math.hypot(h.x - basket.x, h.y - basket.y)).toBeLessThan(0.01);
      expect(halfAt(split, basket, GLIDE_END)).toEqual([]);
    }
  });
});

describe('a frame from a real round', () => {
  it('shows the fruit where it can be cut, its halves after the split, and the finger trail', () => {
    const s0 = round(5), first = tossesOf(s0)[0];
    const apex = first.launch + Math.round((first.vy / first.pull) * TICKS_PER_SECOND);
    let s = runTo(s0, apex, fixed(1 / 60));
    const view = splashView(844, 330);
    const before = splashFrame(s, view, 0, false);
    const at = objectAt(first, apex);
    expect(before.objects).toEqual([expect.objectContaining({ id: first.id, x: at.x, y: at.y, r: first.r })]);
    s = splashReduce(s, down(1, at.x - 0.3, at.y));
    s = runTo(s, s.tick + 4, fixed(1 / 60));
    s = splashReduce(s, move(1, at.x + 0.3, objectAt(first, s.tick).y));
    const after = splashFrame(s, view, 0, false);
    expect(after.objects).toEqual([]);
    expect(after.halves).toHaveLength(2);
    expect(after.trails).toEqual([expect.objectContaining({ finger: 1 })]);
    expect(after.flip).toBeNull();
    // The stand-in world builds and draws the frame with no screen, and frees what it made.
    const world = new StandInWorld();
    world.update(after);
    expect(world.camera.left).toBe(view.camera.left);
    world.dispose();
  });
});
