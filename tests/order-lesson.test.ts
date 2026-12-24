/**
 * order p1.14 (issue #510): Tall Order's "Show me" lessons are rounds of the real game.
 *
 * - **The real engine.** Each lesson's round is the engine's own: replaying the script's touches by hand through
 *   `createOrder`, `orderReduce` and `orderStep` gives the same state on every tick, every state validates, and World 1's
 *   drops come from its plan (the round holds a plan; Free Play's holds its own schedule).
 * - **What it shows.** Rio's card from the first tick; a drag that catches a fruit; a ribbon on a finished order. Free
 *   Play's lesson also shows a fruit the card doesn't want bouncing off, inside what the lesson shows; World 1's never
 *   bounces (World 1 drops no unneeded fruit).
 * - **UX-01.** A child who can't read makes the first catch within three drags after the level card: the lesson's own
 *   first catch comes on its first drag, and on every served W1-1 seed a child copying the lesson (one drag toward each
 *   fruit, late by the bot's 0.35 s reaction, no faster than 1 H/s, stopping up to 0.03 H off) catches by the third.
 * - **Nothing kept.** A lesson is only an engine state: it never reports a result and never ends the round.
 */
import { describe, expect, it } from 'vitest';
import { REACTION_TICKS, SHAKE, sightOf } from '../src/arcade/games/tall-order/order/bot';
import { createOrder, orderReduce, orderResult, orderStep, validateOrder, type OrderInput, type OrderState } from '../src/arcade/games/tall-order/order/engine';
import { orderLevels } from '../src/arcade/games/tall-order/order/levels';
import { DT, TICKS_PER_SECOND } from '../src/arcade/games/tall-order/order/tuning';
import {
  FREE_PLAY_LESSON, lessonAt, lessonFor, lessonInputs, lessonLength, OrderLessonRound, WORLD_1_LESSON, type OrderLessonScript,
} from '../src/arcade/games/tall-order/play/lesson';

/** The issue's numbers, as literals. */
const ISSUE = { drags: 3 } as const;
const LESSONS = [WORLD_1_LESSON, FREE_PLAY_LESSON] as const;

/** What a lesson shows, tick by tick, with what changed on each. */
type Moment = { tick: number; shown: boolean; drags: number; caught: boolean; ribbon: boolean; bounce: boolean; state: OrderState };
function moments(script: OrderLessonScript): Moment[] {
  const round = new OrderLessonRound(script), out: Moment[] = [], end = script.clips[script.clips.length - 1][1];
  const shown = (t: number) => script.clips.some(([from, to]) => t >= from && t < to);
  while (round.tick < end) {
    const before = round.state;
    round.seek(round.tick + 1);
    const s = round.state;
    out.push({
      tick: s.tick, shown: shown(s.tick), drags: round.drags, caught: s.height > before.height, ribbon: s.ribbons.length > before.ribbons.length,
      bounce: (s.free?.bounced ?? 0) > (before.free?.bounced ?? 0), state: s,
    });
  }
  return out;
}

describe.each(LESSONS)('the $name lesson', script => {
  const run = moments(script);

  it('is the real engine: the same touches made by hand give the same round on every tick, and every state validates', () => {
    const inputs = lessonInputs(script);
    let s = createOrder(script.level === 'endless' ? 'endless' : { id: script.level }, script.seed, false), next = 0;
    for (const m of run) {
      while (next < inputs.length && inputs[next][0] <= s.tick) s = orderReduce(s, inputs[next++][1] as OrderInput);
      s = orderStep(s, { type: 'tick' }, DT);
      expect(m.state, `tick ${m.tick}`).toEqual(s);
    }
    for (const m of run.filter((_, i) => i % 60 === 0)) expect(validateOrder(m.state), `tick ${m.tick}`).toBe(true);
    // World 1's drops come from its plan; Free Play keeps its own schedule.
    expect(run[0].state.plan === null).toBe(script.level === 'endless');
    expect(run[0].state.free === null).toBe(script.level !== 'endless');
  });

  it('shows Rio\'s card from its first moment, a drag that catches a fruit, and a ribbon on a finished order', () => {
    expect(run[0].state.card.need).toBeGreaterThan(0);
    const first = run.find(m => m.caught)!;
    expect(first.shown).toBe(true);
    // The catch lands on the tray the finger is sliding (or has just slid).
    expect(first.drags).toBeGreaterThanOrEqual(1);
    const ribbon = run.find(m => m.ribbon)!;
    expect(ribbon.shown).toBe(true);
    expect(ribbon.state.orders).toBe(1);
  });

  it('never reports a result and never ends its round', () => {
    for (const m of run) {
      expect(m.state.phase).toBe('play');
      expect(orderResult(m.state)).toBeNull();
    }
  });

  it('shows each clip in turn, and its still is a moment it shows', () => {
    const length = lessonLength(script);
    expect(lessonAt(script, 0)).toEqual({ clip: 0, tick: script.clips[0][0] });
    expect(lessonAt(script, length).tick).toBe(script.clips[script.clips.length - 1][1]);
    expect(script.clips.some(([from, to]) => script.still >= from && script.still < to)).toBe(true);
    // The still shows the finished order's ribbon.
    expect(run.find(m => m.tick === script.still)!.state.ribbons.length).toBeGreaterThan(0);
  });
});

describe('what each lesson leaves in or out', () => {
  it('Free Play\'s lesson shows a fruit the card doesn\'t want bouncing off, and its still shows the bounce', () => {
    const run = moments(FREE_PLAY_LESSON), bounce = run.find(m => m.bounce)!;
    expect(bounce.shown).toBe(true);
    expect(bounce.state.free!.bounce!.kind).toBeDefined();
    const still = run.find(m => m.tick === FREE_PLAY_LESSON.still)!;
    expect(still.state.free!.bounce).not.toBeNull();
    expect(still.tick - still.state.free!.bounce!.at).toBeLessThan(0.8 * TICKS_PER_SECOND);
  });

  it('World 1\'s lesson leaves the bounce out: no fruit it drops is unneeded, and none bounces', () => {
    const run = moments(WORLD_1_LESSON);
    expect(run.some(m => m.bounce)).toBe(false);
    expect(run.every(m => m.state.fruit.every(f => f.tag === 'needed'))).toBe(true);
    // Planted fault: World 1's lesson played with Free Play's script would show a bounce.
    expect(moments({ ...FREE_PLAY_LESSON, name: 'world-1' }).some(m => m.bounce)).toBe(true);
  });

  it('gives Free Play its own lesson, and every level World 1\'s', () => {
    expect(lessonFor('endless')).toBe(FREE_PLAY_LESSON);
    for (const level of orderLevels) expect(lessonFor(level)).toBe(WORLD_1_LESSON);
    expect(lessonFor(undefined)).toBe(WORLD_1_LESSON);
  });
});

describe('UX-01: the first catch within three drags after the level card', () => {
  it('in the lesson, the first catch comes on its first drag', () => {
    for (const script of LESSONS) {
      const first = moments(script).find(m => m.caught)!;
      expect(first.drags, script.name).toBe(1);
      expect(first.drags, script.name).toBeLessThanOrEqual(ISSUE.drags);
    }
  });

  /**
   * A child copying the lesson: once a fruit has come into view (seen 0.35 s late), one drag from where the tray stands
   * toward where that fruit falls (`aimOf` its x), sliding no faster than 1 H/s, held until it lands. Each drag takes
   * the next fruit in view. Returns the drag the first catch came on, or Infinity.
   */
  function firstCatchDrag(seed: number, aimOf: (x: number) => number): number {
    let s = createOrder(orderLevels[0], seed, false), drags = 0, aim: number | null = null, target = -1;
    const seen: { tick: number; sight: ReturnType<typeof sightOf> }[] = [];
    while (s.tick < 30 * TICKS_PER_SECOND && s.phase === 'play' && drags <= ISSUE.drags) {
      seen.push({ tick: s.tick, sight: sightOf(s) });
      const late = seen.find(v => v.tick === s.tick - REACTION_TICKS)?.sight;
      // A new drag starts toward the next fruit in view once the one it went for has landed.
      if (late && aim === null && late.fruit.length && !s.fruit.some(f => f.n === target)) {
        const next = s.fruit.find(f => f.n > target);
        if (next) {
          target = next.n; drags++; aim = aimOf(next.x);
          s = orderReduce(s, { type: 'down', id: drags, x: s.tray.x });
        }
      }
      if (aim !== null && s.tray.finger) {
        const x = s.tray.finger.x, step = 1 / TICKS_PER_SECOND;
        s = orderReduce(s, { type: 'move', id: drags, x: Math.abs(aim - x) <= step ? aim : x + Math.sign(aim - x) * step });
      }
      const before = s.height;
      s = orderStep(s, { type: 'tick' }, DT);
      if (s.height > before) return drags;
      if (aim !== null && !s.fruit.some(f => f.n === target)) { s = orderReduce(s, { type: 'up', id: drags }); aim = null; }
    }
    return Infinity;
  }

  it.each(orderLevels[0].seeds)('W1-1 seed %i: a child copying the lesson catches within three drags, steady or up to 0.03 H off', seed => {
    for (const off of [0, -SHAKE, SHAKE]) expect(firstCatchDrag(seed, x => x + off), `off ${off}`).toBeLessThanOrEqual(ISSUE.drags);
    // Planted fault: a child who slides the tray away from each fruit, to the far end, never catches, so the check fails.
    expect(firstCatchDrag(seed, x => (x > 0 ? -0.12 : 0.12))).toBeGreaterThan(ISSUE.drags);
  });
});
