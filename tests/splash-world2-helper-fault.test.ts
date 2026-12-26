/**
 * splash p2.01 (issue #488), planted fault: Helper letting a puffer fish through. With the arc module's `tossFlown`
 * replaced by one that flies a Helper toss with its puffer fish still in it, the check tests/splash-world2.test.ts makes
 * ("with Helper on, none") finds them in World 2's rounds. The real `tossFlown` leaves them out, so the same check finds
 * none there.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/arcade/games/fruit-splash/splash/arc', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/fruit-splash/splash/arc')>();
  return { ...actual, tossFlown: (objects: Parameters<typeof actual.tossFlown>[0], helper: boolean, toss: number) => objects.map(o => actual.flown(o, helper, toss)) };
});

const { createSplash, splashStep } = await import('../src/arcade/games/fruit-splash/splash/engine');
const { worldTwoLevels } = await import('../src/arcade/games/fruit-splash/splash/levels');
const { TICKS_PER_SECOND } = await import('../src/arcade/games/fruit-splash/splash/tuning');

/** Puffer fish a whole round with Helper on ever has in the air, with no swipes. */
function helperPuffers(level: (typeof worldTwoLevels)[number], seed: number): number {
  let s = createSplash(level, seed, true);
  const seen = new Set<number>();
  while (s.phase === 'play' && s.tick < 70 * TICKS_PER_SECOND) {
    s = splashStep(s, { type: 'tick' }, 1 / 4);
    for (const o of s.objects) if (o.kind === 'puffer') seen.add(o.toss);
  }
  return seen.size;
}

describe('planted fault: Helper lets a puffer fish through', () => {
  it('the Helper-on check finds them in every World 2 level', () => {
    for (const level of worldTwoLevels) expect(helperPuffers(level, level.seeds[0]), level.id).toBe(3);
  });
});
