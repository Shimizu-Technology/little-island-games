/**
 * splash p1.08 (issue #476): `SplashFrame`, the contract the stand-in board and the 3D lagoon share (design note §3),
 * and the stand-in world built from it without a screen.
 *
 * splash p1.10 (issue #478, amendment 1): whole objects carry their round-global `toss`, listed flat, oldest toss
 * first, in level rounds (where two tosses' fruit may cross) and across Free Play's whole run; the stand-in draws its
 * discs in that order (`renderOrder` 1 + slot, after the halves at 0, writing no depth).
 */
import { describe, expect, it } from 'vitest';
import { FLIP_Z } from '../src/arcade/games/fruit-splash/play/dolphin';
import { DEPTH, splashFrame } from '../src/arcade/games/fruit-splash/play/frame';
import { GLIDE_END, halfAt } from '../src/arcade/games/fruit-splash/play/halves';
import { StandInWorld } from '../src/arcade/games/fruit-splash/play/StandInWorld';
import { splashView } from '../src/arcade/games/fruit-splash/play/view';
import { objectAt } from '../src/arcade/games/fruit-splash/splash/arc';
import { createSplash, splashReduce, type SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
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
    // splash p1.15: Flip is in every frame, out in the waves behind the band, behind the halves.
    expect(after.flip).toEqual(expect.objectContaining({ z: FLIP_Z }));
    expect(after.flip.z).toBeLessThan(DEPTH.flip);
    // The stand-in world builds and draws the frame with no screen, and frees what it made.
    const world = new StandInWorld();
    world.update(after);
    expect(world.camera.left).toBe(view.camera.left);
    world.dispose();
  });
});

describe('whole objects by toss', () => {
  it('carry a round-global toss that never decreases along the list, oldest toss first, and never restarts in Free Play', () => {
    const view = splashView(844, 330);
    let groups = 0;
    const rounds: [SplashState, number][] = [[createSplash(splashLevel('w1-8'), splashLevel('w1-8').seeds[3], true), 2 ** 30], [createSplash('endless', 9, false), 200 * TICKS_PER_SECOND]];
    for (const [s0, end] of rounds) {
      let last = -1;
      runTo(s0, end, fixed(1 / 60), s => {
        const f = splashFrame(s, view, 0, false);
        const tosses = f.objects.map(o => o.toss);
        expect(tosses).toEqual([...tosses].sort((a, b) => a - b));
        for (const o of f.objects) expect(o.toss).toBe(s.objects.find(x => x.id === o.id)!.toss);
        expect(new Set(tosses).size).toBeLessThanOrEqual(2);
        if (new Set(tosses).size === 2) groups++;
        if (tosses.length) {
          expect(Math.max(...tosses)).toBeGreaterThanOrEqual(last);
          last = Math.max(...tosses);
          expect(last).toBeLessThan(s.tossed);
        }
      });
      // Free Play's count runs on past every 20 s, one toss each 2.6 s.
      if (s0.level === 'endless') expect(last).toBeGreaterThan(70);
    }
    // W1-8 with Helper has fruit from two tosses in the air together.
    expect(groups).toBeGreaterThan(0);
  });

  it('draws in list order on the stand-in: disc k after the halves, writing no depth, showing the k-th whole object', () => {
    const world = new StandInWorld();
    world.fruit.forEach((disc, k) => {
      expect(disc.renderOrder).toBe(1 + k);
      expect(disc.material.depthWrite).toBe(false);
      expect(disc.material.depthTest).toBe(true);
    });
    for (const half of world.halves) expect(half.renderOrder).toBe(0);
    let crossing: SplashState | null = null;
    runTo(createSplash(splashLevel('w1-8'), splashLevel('w1-8').seeds[3], true), 2 ** 30, fixed(1 / 60), x => {
      if (!crossing && new Set(x.objects.map(o => o.toss)).size === 2) crossing = x;
    });
    expect(crossing).not.toBeNull();
    const f = splashFrame(crossing!, splashView(844, 330), 0, false);
    world.update(f);
    f.objects.forEach((o, k) => {
      expect(world.fruit[k].visible).toBe(true);
      expect([world.fruit[k].position.x, world.fruit[k].position.y]).toEqual([o.x, o.y]);
    });
    expect(world.fruit[f.objects.length].visible).toBe(false);
    world.dispose();
  });
});

