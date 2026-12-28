/**
 * order p1.19, item 5: World 1 no longer plays itself. Before, a fruit landed anywhere within 0.12 H of the middle, and
 * the tray starts in the middle and catches within 0.11 H (the empty tray) or 0.08 H of the top fruit (0.10 H with
 * Helper), so a round nobody touched caught about half its fruit and earned 2 or 3 stars. Now World 1's fruit land
 * between 0.10 H and 0.12 H from the middle, on either side (order/tuning.ts `W1_LANDING_INNER`): an untouched tray
 * catches only the first fruit, and the round earns only the finishing star the spec gives every finished round. The
 * planning bot, steady and shaky, still reaches every 3rd-star target (tests/order-proofs.test.ts proves every seed).
 *
 * Stars already earned stay: nothing here reads, recounts or rescores a stored result. A save holding stars from an
 * untouched round, made the way 89bd9c01 made it, loads unchanged and keeps them after a new untouched round.
 */
import { describe, expect, it } from 'vitest';
import { createOrder, orderResult, orderStep } from '../src/arcade/games/tall-order/order/engine';
import { orderLevels } from '../src/arcade/games/tall-order/order/levels';
import { planWorld1 } from '../src/arcade/games/tall-order/order/plan';
import { runBot } from '../src/arcade/games/tall-order/order/prove';
import { LANDING_RANGE, ROUND_TICKS, W1_LANDING_INNER } from '../src/arcade/games/tall-order/order/tuning';
import { arcadeLearner, gameProgress } from '../src/arcade/progress';
import { applyArcadeAction } from '../src/arcade/saveAction';
import { starCount, type Stars } from '../src/arcade/types';
import { encodeSave } from '../src/state/profiles';
import { parseSave } from '../src/state/validation';
import { crossingTestBuild } from './helpers/kept-saves';

/** A round nobody touches: ticks only, until it ends. */
function untouched(level: (typeof orderLevels)[number], seed: number, helper: boolean) {
  let s = createOrder(level, seed, helper);
  while (s.phase === 'play') s = orderStep(s, { type: 'tick' }, 1 / 60);
  return { result: orderResult(s)!, caught: s.height, missed: s.missed };
}

describe('a World 1 round nobody touches earns only the finishing star', () => {
  it('the landing gap: every World 1 drop lands between 0.10 H and 0.12 H from the middle, on both sides', () => {
    expect(W1_LANDING_INNER).toBe(0.1);
    expect(LANDING_RANGE).toBe(0.12);
    for (const level of orderLevels) for (const seed of level.seeds) {
      const { drops } = planWorld1({ paceTicks: level.paceTicks, orderLength: level.orderLength, windowTicks: ROUND_TICKS }, seed, Array.from({ length: 400 }, () => 1 as const));
      expect(drops.every(d => Math.abs(d.x) >= W1_LANDING_INNER - 1e-12 && Math.abs(d.x) <= LANDING_RANGE + 1e-12), `${level.id} seed ${seed}`).toBe(true);
      expect(drops.some(d => d.x < 0) && drops.some(d => d.x > 0), `${level.id} seed ${seed}: both sides`).toBe(true);
    }
  });

  it('at every World 1 level, on every seed it serves, Helper off and on: below the 2nd-star target, 1 star', () => {
    const report: string[] = [];
    for (const helper of [false, true]) for (const level of orderLevels) {
      const scores: number[] = [];
      for (const seed of level.seeds) {
        const { result } = untouched(level, seed, helper);
        expect(result.cleared, `${level.id} seed ${seed}`).toBe(true);
        expect(result.score, `${level.id} seed ${seed}, Helper ${helper}`).toBeLessThan(level.targets[0]);
        expect(result.stars, `${level.id} seed ${seed}, Helper ${helper}`).toBe(1);
        scores.push(result.score);
      }
      report.push(`${level.id}${helper ? ' Helper' : ''}: untouched ${Math.min(...scores)}–${Math.max(...scores)} (2nd star ${level.targets[0]})`);
    }
    console.log(report.join('; '));
    // Planted fault: the old spread (landingX, anywhere within 0.12 H) in plan.ts: W1-1's untouched rounds score 48–77
    // and earn 2 or 3 stars, so the score check fails on the first seed.
  });

  it('a child who plays still reaches 3 stars: the bot, steady, on the first seed of every level, Helper off and on', () => {
    for (const helper of [false, true]) for (const level of orderLevels) {
      const run = runBot(level, level.seeds[0], { helper });
      expect(run.stars, `${level.id}, Helper ${helper}`).toBe(3);
      expect(run.score, `${level.id}, Helper ${helper}`).toBeGreaterThanOrEqual(level.targets[1]);
    }
  });
});

describe('stars already earned stay', () => {
  it('a save holding stars from an untouched round, made as 89bd9c01 made it, loads unchanged and keeps them after a new untouched round', () => {
    // 89bd9c01's untouched W1-1 round on its seed 3001044796 finished with 76 points and 3 stars; an untouched W1-2
    // round on seed 2519756800 with 69 points and 2 stars (measured on 89bd9c01's engine). The board's finish reached
    // the store as these actions, written by the store's own atomic write (arcade/saveAction.ts, applyArcadeAction).
    const base = parseSave(crossingTestBuild());
    const owner = base.learning?.active ?? 'family', expected = { epoch: 1, learner: owner };
    const write = (save: typeof base, level: 'w1-1' | 'w1-2', stars: 0 | Stars, score: number, round: string) =>
      applyArcadeAction(save, { type: 'finish', game: 'tall-order', level, stars, score, round, name: 'Nova' }, expected, 1);
    const before = write(write(base, 'w1-1', 3, 76, 'order-old-1'), 'w1-2', 2, 69, 'order-old-2');
    const bytes = encodeSave(before);
    const loaded = parseSave(bytes);
    // The same bytes, so the same stars, best and closet.
    expect(encodeSave(loaded)).toBe(bytes);
    const held = gameProgress(arcadeLearner(loaded.arcade, owner), 'tall-order');
    expect(held.stars).toEqual({ 'w1-1': 3, 'w1-2': 2 });
    expect(starCount(held.stars)).toBe(5);
    // A new untouched round on this build: 1 star and 1 point. The level keeps its 3 stars and the game its best.
    const now = untouched(orderLevels[0], orderLevels[0].seeds[3], false).result;
    expect(now).toMatchObject({ stars: 1, score: 1 });
    const after = write(loaded, 'w1-1', now.stars, now.score, 'order-new-1');
    const kept = gameProgress(arcadeLearner(after.arcade, owner), 'tall-order');
    expect(kept.stars).toEqual({ 'w1-1': 3, 'w1-2': 2 });
    expect(kept.best).toBe(held.best);
    expect(kept.unlockedOutfits).toEqual(held.unlockedOutfits);
    // And it loads unchanged again after that round.
    expect(gameProgress(arcadeLearner(parseSave(encodeSave(after)).arcade, owner), 'tall-order').stars).toEqual({ 'w1-1': 3, 'w1-2': 2 });
    // Planted fault: a "recount" that rescored the stored W1-1 result on the new rules would show 1 star: this fails.
  });
});
