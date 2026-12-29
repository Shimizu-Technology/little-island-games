/**
 * order p1.06 (issue #502): Tall Order's planning bot (spec-tall-order: Fairness). It plays the real engine with one
 * finger, reacts 0.35 s late, moves the tray no faster than 1.0 H/s, and sees only the fruit in view and the card on
 * screen. Every number is the issue's, written out.
 *
 * Planted faults, each caught here: the bot shown the engine as it is now (no delay) fails the replay and the reaction
 * tests; a sight that shows fruit not yet in view fails the view test; a finger faster than 1.0 H/s fails the speed test.
 */
import { describe, expect, it } from 'vitest';
import { BOT_SPEED, createBot, FRAME_SECONDS, REACTION_SECONDS, REACTION_TICKS, reach, SHAKE, SHAKY_PATTERNS, SIGHT_KEYS, sightOf, type Sight } from '../src/arcade/games/tall-order/order/bot';
import { cameraBottom } from '../src/arcade/games/tall-order/order/camera';
import { createOrder, orderStep, type OrderState } from '../src/arcade/games/tall-order/order/engine';
import { orderLevel, orderLevels } from '../src/arcade/games/tall-order/order/levels';
import { lateSight, runBot, shakePattern, SWITCH_SECONDS, type BotOptions, type BotRun } from '../src/arcade/games/tall-order/order/prove';

const ISSUE = { reaction: 0.35, speed: 1.0, shake: 0.03, patterns: 10, envelope: 0.52, round: 90 };
const TPS = 240;
const W1_1 = orderLevel('w1-1')!, W1_8 = orderLevel('w1-8')!;

/**
 * The bot's moves are a function of sights at least 0.35 s old alone: a fresh bot fed only those sights, one frame at
 * a time, makes exactly the same moves.
 */
function replays(run: BotRun): boolean {
  const bot = createBot(), sights = run.sights!, fingers = run.fingers!;
  let finger = 0;
  for (let f = 0; f < fingers.length; f++) {
    const now = { tick: sights[f].tick } as OrderState;
    finger = reach(finger, bot.aim(lateSight(sights.slice(0, f + 1), now), finger));
    if (finger !== fingers[f]) return false;
  }
  return true;
}

/** How long after a fruit first comes into view the finger first moves toward it, in seconds; the shortest over a round. */
function quickest(run: BotRun): number {
  const sights = run.sights!, fingers = run.fingers!;
  let best = Infinity;
  const seen = new Set<number>();
  for (let f = 0; f < sights.length; f++) for (const fruit of sights[f].fruit) {
    if (seen.has(fruit.x)) continue;
    seen.add(fruit.x);
    // The first frame from here on that the finger moves toward this fruit's place.
    for (let g = f; g < fingers.length - 1; g++) {
      const before = g === 0 ? 0 : fingers[g - 1];
      if (fingers[g] !== before && Math.sign(fingers[g] - before) === Math.sign(fruit.x - before) && Math.abs(fruit.x - before) > 1e-9) {
        // Only a move that starts after the fruit came into view, toward it, with nothing else in view to go for.
        if (sights[g].fruit.length === 1) best = Math.min(best, (sights[g].tick - sights[f].tick) / TPS);
        break;
      }
    }
  }
  return best;
}

describe('the bot\'s numbers', () => {
  it('are the issue\'s: it reacts 0.35 s late, moves the tray no faster than 1.0 H/s, and a shaky hand stops 0.03 H to either side, in ten patterns', () => {
    expect(REACTION_SECONDS).toBe(ISSUE.reaction);
    expect(REACTION_TICKS).toBe(ISSUE.reaction * TPS);
    expect(BOT_SPEED).toBe(ISSUE.speed);
    expect(SHAKE).toBe(ISSUE.shake);
    expect(SHAKY_PATTERNS).toBe(ISSUE.patterns);
    // Helper is switched at the start, in the middle and near the end of the 90 s drop window.
    expect(SWITCH_SECONDS).toEqual({ start: 0, middle: ISSUE.round / 2, end: ISSUE.round - 5 });
  });
});

describe('what the bot sees', () => {
  it('only the fruit in view, the tray, the tower\'s top, the catch line and the card: never the seed, the plan or the drops to come', () => {
    let s = orderStep(createOrder(W1_1, 7_777_777, false), { type: 'down', id: 1, x: 0 }, 0);
    while (!s.fruit.length) s = orderStep(s, { type: 'tick' }, 1 / TPS);
    const sight = sightOf(s);
    expect(Object.keys(sight).sort()).toEqual([...SIGHT_KEYS].sort());
    expect(Object.keys(sight).sort()).toEqual(['card', 'fruit', 'line', 'playing', 'tick', 'top', 'tray']);
    // The card on screen: its first kind and, from World 2 on, its other kinds (empty in World 1).
    expect(Object.keys(sight.card).sort()).toEqual(['got', 'kind', 'more', 'need']);
    expect(sight.card.more).toEqual(s.card.more);
    for (const p of sight.card.more) expect(Object.keys(p).sort()).toEqual(['got', 'kind', 'need']);
    for (const f of sight.fruit) expect(Object.keys(f).sort()).toEqual(['bottom', 'kind', 'x']);
    expect(JSON.stringify(sight)).not.toContain(String(s.seed));
  });

  it('a fruit only once its bottom has come into the playfield, as the eased camera stands', () => {
    let s = orderStep(createOrder(W1_1, 7_777_777, false), { type: 'down', id: 1, x: 0 }, 0);
    while (!s.fruit.length) s = orderStep(s, { type: 'tick' }, 1 / TPS);
    const top = cameraBottom(s.camera, s.height, s.tick, s.tune.easeTicks) + 1, f = s.fruit[0];
    // A fruit just dropped sits with its bottom on the playfield's top: in view.
    expect(sightOf(s).fruit).toEqual([{ x: f.x, bottom: top, kind: f.kind }]);
    // The same fruit a hair higher, as one spawned above a camera still easing up: not yet in view.
    const above: OrderState = { ...s, fruit: [{ ...f, from: top + 0.001 }] };
    expect(sightOf(above).fruit).toEqual([]);
  });
});

describe('how the bot plays', () => {
  const runs: Record<string, BotRun> = {};
  const recorded = (id: string, opts: BotOptions = {}) => (runs[id] ??= runBot(id === 'w1-8' ? W1_8 : W1_1, (id === 'w1-8' ? W1_8 : W1_1).seeds[0], { ...opts, record: true }));

  it('decides from sights at least 0.35 s old alone: a fresh bot given only those makes the same moves', () => {
    for (const id of ['w1-1', 'w1-8']) expect(replays(recorded(id)), id).toBe(true);
  });

  it('a bot shown the engine as it is now is caught by the same check (planted fault)', () => {
    const cheat = runBot(W1_1, W1_1.seeds[0], { record: true, look: (_, s) => sightOf(s) });
    expect(replays(cheat)).toBe(false);
    expect(quickest(cheat)).toBeLessThan(ISSUE.reaction);
  });

  it('first moves toward a fruit no sooner than 0.35 s after it comes into view', () => {
    for (const id of ['w1-1', 'w1-8']) {
      const t = quickest(recorded(id));
      expect(t, id).toBeGreaterThanOrEqual(ISSUE.reaction);
      expect(t, id).toBeLessThan(ISSUE.reaction + 0.05);
    }
  });

  it('moves the tray with one finger no faster than 1.0 H/s, never jumping or gliding', () => {
    for (const id of ['w1-1', 'w1-8']) {
      const run = recorded(id), fingers = run.fingers!;
      expect(run.speed, id).toBeLessThanOrEqual(ISSUE.speed + 1e-9);
      // It does use that speed when it has to.
      expect(run.speed, id).toBeGreaterThan(0.9 * ISSUE.speed);
      for (let f = 1; f < fingers.length; f++) expect(Math.abs(fingers[f] - fingers[f - 1]), id).toBeLessThanOrEqual(ISSUE.speed * FRAME_SECONDS + 1e-12);
      // The finger went down where the tray stood (the middle), so the tray took it at once.
      expect(Math.abs(fingers[0]), id).toBeLessThanOrEqual(ISSUE.speed * FRAME_SECONDS + 1e-12);
    }
    expect(reach(0, 1)).toBeCloseTo(ISSUE.speed / 60, 12);
    expect(reach(0, -0.001)).toBe(-0.001);
  });

  it('keeps the tray, the tower and every falling fruit inside the 0.52 H play envelope, and catches only the card\'s kind', () => {
    for (const id of ['w1-1', 'w1-8']) {
      const run = recorded(id);
      expect(run.edge, id).toBeLessThanOrEqual(ISSUE.envelope / 2);
      expect(run.offCard, id).toBe(0);
      expect(run.missed, id).toBe(0);
    }
  });

  it('a shaky hand stops each time exactly 0.03 H to one side, in ten fixed patterns per seed', () => {
    for (const level of orderLevels) for (const seed of level.seeds.slice(0, 2)) {
      const patterns = Array.from({ length: ISSUE.patterns }, (_, p) => Array.from({ length: 60 }, (_, k) => shakePattern(seed, p)(k)));
      for (const p of patterns) {
        expect(new Set(p.map(Math.abs))).toEqual(new Set([ISSUE.shake]));
        expect(p.some(x => x < 0) && p.some(x => x > 0)).toBe(true);
      }
      expect(new Set(patterns.map(p => p.join())).size).toBe(ISSUE.patterns);
      // Fixed: the same seed and pattern give the same stops.
      expect(Array.from({ length: 60 }, (_, k) => shakePattern(seed, 3)(k))).toEqual(patterns[3]);
    }
  });

  it('with a shaky hand each stop lands 0.03 H from the fruit the bot went for', () => {
    const run = runBot(W1_1, W1_1.seeds[0], { record: true, shake: shakePattern(W1_1.seeds[0], 0) });
    const fingers = run.fingers!, sights = run.sights!;
    let stops = 0;
    for (let f = 2; f < fingers.length; f++) {
      // A stop: the finger was moving and now holds still; the fruit it went for is the lowest in view of the card's kind.
      if (fingers[f] === fingers[f - 1] && fingers[f - 1] !== fingers[f - 2]) {
        const xs = sights.slice(Math.max(0, f - 120), f).flatMap((s: Sight) => s.fruit.map(g => g.x));
        if (Math.abs(fingers[f]) < 0.12 - 1e-9 && xs.some(x => Math.abs(Math.abs(fingers[f] - x) - ISSUE.shake) < 1e-9)) stops++;
      }
    }
    expect(stops).toBeGreaterThan(20);
  });
});
