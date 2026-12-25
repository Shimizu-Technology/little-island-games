/**
 * splash p1.18 (issue #486): Fruit Splash's "Show me" lessons are rounds of the real game.
 *
 * - **The real engine.** Each lesson's round is the engine's own, on a served seed: replaying the script's touches by
 *   hand through `createSplash`, `splashReduce` and `splashStep`, one tick at a time, gives the same state on every tick,
 *   and every state validates. World 1's lesson plays one of W1-4's served seeds.
 * - **What it shows.** A toss (Flip's fruit leaving the water) from the first clip; a swipe that splits a fruit, whose
 *   halves glide into the basket; a big splash. Free Play's lesson also shows a puffer fish in the air, left alone, that
 *   splashes back at no cost; World 1's has none.
 * - **UX-01.** A child who can't read makes the first slice within three taps or swipes after the level card: the
 *   lesson's own first slice comes on its first swipe, and on every served W1-1 seed a child copying the lesson (one
 *   level swipe across each fruit as it slows at the top, late by the bot's 0.35 s reaction, at 1 H/s, up to 0.03 H off)
 *   slices by the third.
 * - **Nothing kept.** A lesson is only an engine state: it never reports a result and never ends its round.
 *
 * splash p2.01 (issue #488): Show me leaves a puffer fish alone from World 2 on. World 2's lesson plays one of W2-1's
 * served seeds (World 2 is off the map until Phase 2 opens, so it is a level the rules know, not one the game lists),
 * and shows a puffer fish in the air beside a fruit it slices, left alone, splashing back at no cost. Every World 2
 * level gets it. Planted fault: the same lesson with its last swipe carried on through the puffer fish slices it.
 */
import { describe, expect, it } from 'vitest';
import { REACTION_TICKS, sightOf, type Sight } from '../src/arcade/games/fruit-splash/splash/bot';
import { createSplash, splashReduce, splashResult, splashStep, validSplash, type SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { knownSplashLevel, splashLevels, worldTwoLevels } from '../src/arcade/games/fruit-splash/splash/levels';
import { TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { halfAt, GLIDE_END } from '../src/arcade/games/fruit-splash/play/halves';
import {
  FREE_PLAY_LESSON, lessonAt, lessonFor, lessonInputs, lessonLength, SplashLessonRound, WORLD_1_LESSON, WORLD_2_LESSON, type SplashLessonScript,
} from '../src/arcade/games/fruit-splash/play/lesson';

/** The issue's numbers, as literals. */
const ISSUE = { swipes: 3 } as const;
const LESSONS = [WORLD_1_LESSON, WORLD_2_LESSON, FREE_PLAY_LESSON] as const;
const DT = 1 / TICKS_PER_SECOND;

/** What a lesson shows, tick by tick, with what changed on each. */
type Moment = { tick: number; shown: boolean; swipes: number; tossed: boolean; split: boolean; big: boolean; puffer: boolean; state: SplashState };
function moments(script: SplashLessonScript): Moment[] {
  const round = new SplashLessonRound(script), out: Moment[] = [], end = script.clips[script.clips.length - 1][1];
  const shown = (t: number) => script.clips.some(([from, to]) => t >= from && t < to);
  while (round.tick < end) {
    const before = round.state;
    round.seek(round.tick + 1);
    const s = round.state;
    out.push({
      tick: s.tick, shown: shown(s.tick), swipes: round.swipes, tossed: s.objects.length > before.objects.length && s.objects.some(o => o.launch === s.tick),
      split: s.sliced > before.sliced, big: s.bigSplashes > before.bigSplashes, puffer: s.objects.some(o => o.kind === 'puffer'), state: s,
    });
  }
  return out;
}
const runs = new Map(LESSONS.map(s => [s.name, moments(s)]));

describe.each(LESSONS)('the $name lesson', script => {
  const run = runs.get(script.name)!;

  it('is the real engine on a served seed: the same touches made by hand, a tick at a time, give the same round on every tick', () => {
    const inputs = lessonInputs(script);
    let s = createSplash(script.level === 'endless' ? 'endless' : knownSplashLevel(script.level), script.seed, false), next = 0;
    for (const m of run) {
      while (next < inputs.length && inputs[next][0] <= s.tick) s = splashReduce(s, inputs[next++][1]);
      s = splashStep(s, { type: 'tick' }, DT);
      expect(m.state, `tick ${m.tick}`).toEqual(s);
    }
    for (const m of run.filter((_, i) => i % 60 === 0)) expect(validSplash(m.state), `tick ${m.tick}`).toBe(true);
    if (script.level !== 'endless') expect(knownSplashLevel(script.level).seeds).toContain(script.seed);
  });

  it('shows a toss, a swipe that splits a fruit into the basket, and a big splash, each inside what it shows', () => {
    const toss = run.find(m => m.tossed)!;
    expect(toss.shown).toBe(true);
    expect(toss.tick).toBe(script.clips[0][0] + 360);
    const split = run.find(m => m.split)!;
    expect(split.shown).toBe(true);
    const e = split.state.events.findLast(v => v.kind === 'split')!;
    if (e.kind !== 'split') throw new Error('no split');
    // Its halves glide into the basket within the clip: none left out of it by the end of the glide.
    expect(halfAt(e, { x: 0.3, y: 0.1 }, GLIDE_END)).toEqual([]);
    expect(script.clips.some(([from, to]) => split.tick >= from && split.tick + GLIDE_END * TICKS_PER_SECOND <= to)).toBe(true);
    const big = run.find(m => m.big)!;
    expect(big.shown).toBe(true);
    expect(big.state.events.findLast(v => v.kind === 'bigSplash')).toMatchObject({ fruit: 2 });
  });

  it('never slices a puffer fish, never reports a result and never ends its round', () => {
    for (const m of run) {
      expect(m.state.phase).toBe('play');
      expect(m.state.puffed).toBe(0);
      expect(splashResult(m.state)).toBeNull();
    }
  });

  it('shows each clip in turn, and its still is a moment it shows', () => {
    const length = lessonLength(script);
    expect(lessonAt(script, 0)).toEqual({ clip: 0, tick: script.clips[0][0] });
    expect(lessonAt(script, length).tick).toBe(script.clips[script.clips.length - 1][1]);
    expect(script.clips.some(([from, to]) => script.still >= from && script.still < to)).toBe(true);
    // The still shows halves on their way into the basket.
    const still = run.find(m => m.tick === script.still)!;
    expect(still.state.events.some(e => e.kind === 'split' && (script.still - e.tick) / TICKS_PER_SECOND < GLIDE_END)).toBe(true);
  });
});

describe('what each lesson leaves in or out', () => {
  it('Free Play\'s lesson shows a puffer fish in the air beside a fruit that is sliced, left alone, splashing back at no cost', () => {
    const run = runs.get('free-play')!;
    const flying = run.filter(m => m.puffer && m.shown);
    expect(flying.length).toBeGreaterThan(0.5 * TICKS_PER_SECOND);
    // The swipe that slices the fruit beside it is made while it is in the air.
    expect(flying.some(m => m.split)).toBe(true);
    // It splashes back into the sea, untouched, inside what the lesson shows.
    const id = flying[0].state.objects.find(o => o.kind === 'puffer')!.id;
    const back = run.find(m => m.state.events.some(e => e.kind === 'splash' && e.id === id))!;
    expect(back.shown).toBe(true);
    expect(back.state.puffed).toBe(0);
    // The still shows it, still whole in the air, beside the fresh halves.
    expect(run.find(m => m.tick === FREE_PLAY_LESSON.still)!.puffer).toBe(true);
  });

  it.each([['free-play', FREE_PLAY_LESSON], ['world-2', WORLD_2_LESSON]] as const)('%s: the swipe beside the puffer fish takes the fruit and leaves it whole, and it splashes back at no cost', (name, script) => {
    const run = runs.get(name)!;
    const flying = run.filter(m => m.puffer && m.shown);
    expect(flying.length).toBeGreaterThan(0.5 * TICKS_PER_SECOND);
    expect(flying.some(m => m.split)).toBe(true);
    const id = flying[0].state.objects.find(o => o.kind === 'puffer')!.id;
    const back = run.find(m => m.state.events.some(e => e.kind === 'splash' && e.id === id))!;
    expect(back.shown).toBe(true);
    expect(back.state.puffed).toBe(0);
    expect(run.find(m => m.tick === script.still)!.puffer).toBe(true);
  });

  it('World 2\'s lesson plays World 2: a W2-1 seed, its first puffer fish 10 s or more into the round', () => {
    expect(WORLD_2_LESSON.level).toBe('w2-1');
    const first = runs.get('world-2')!.find(m => m.puffer)!;
    expect(first.tick / TICKS_PER_SECOND).toBeGreaterThanOrEqual(10);
  });

  it('planted fault: World 2\'s lesson with its last swipe carried on through the puffer fish slices it', () => {
    const last = WORLD_2_LESSON.swipes[2];
    const through: SplashLessonScript = { ...WORLD_2_LESSON, swipes: [...WORLD_2_LESSON.swipes.slice(0, 2), { ...last, reach: last.reach + 60, to: [0.42, 0.66], up: last.up + 60 }] };
    const round = new SplashLessonRound(through);
    round.seek(through.clips[1][1]);
    expect(round.state.puffed).toBe(1);
    // The real lesson leaves it whole.
    const real = new SplashLessonRound(WORLD_2_LESSON);
    real.seek(WORLD_2_LESSON.clips[1][1]);
    expect(real.state.puffed).toBe(0);
  });

  it('World 1\'s lesson leaves the puffer fish out: none is ever in its round', () => {
    expect(runs.get('world-1')!.some(m => m.puffer)).toBe(false);
    // Planted fault: World 1's lesson played with Free Play's script would show one.
    expect(moments({ ...FREE_PLAY_LESSON, name: 'world-1' }).some(m => m.puffer && m.shown)).toBe(true);
  });

  it('gives Free Play its own lesson, World 2\'s levels World 2\'s, and World 1\'s levels World 1\'s', () => {
    expect(lessonFor('endless')).toBe(FREE_PLAY_LESSON);
    for (const level of splashLevels) expect(lessonFor(level)).toBe(WORLD_1_LESSON);
    expect(lessonFor(undefined)).toBe(WORLD_1_LESSON);
    // From World 2 on, the lesson that leaves a puffer fish alone.
    for (const level of worldTwoLevels) expect(lessonFor(level)).toBe(WORLD_2_LESSON);
  });

  it('planted fault: a lesson that skips the engine (time moved, no rules stepped) shows no toss and no slice', () => {
    const round = new SplashLessonRound(WORLD_1_LESSON);
    const fake = { ...round.state, tick: WORLD_1_LESSON.still };
    expect(fake.objects).toHaveLength(0);
    expect(fake.sliced).toBe(0);
    // The real run to the same tick has sliced and made its big splash.
    round.seek(WORLD_1_LESSON.still);
    expect([round.state.sliced, round.state.bigSplashes]).toEqual([3, 1]);
    expect(fake).not.toEqual(round.state);
  });
});

describe('UX-01: the first slice within three taps or swipes after the level card', () => {
  it('in the lesson, the first slice comes on its first swipe', () => {
    for (const script of LESSONS) {
      const first = runs.get(script.name)!.find(m => m.split)!;
      expect(first.swipes, script.name).toBe(1);
      expect(first.swipes, script.name).toBeLessThanOrEqual(ISSUE.swipes);
    }
  });

  /** Most rise a seen fruit may have for a child to judge it at the top of its toss, as the lesson's swipes are made. */
  const NEAR_TOP = 0.4;
  /**
   * A child copying the lesson: once a fruit seen 0.35 s late is slowing near the top of its toss, one level swipe across
   * it from 0.25 H to its left to 0.25 H to its right at 1 H/s, `off` above or below where it was seen. Each swipe goes
   * for the next fruit. Returns the swipe the first slice came on, or Infinity.
   */
  function firstSliceSwipe(seed: number, off: number): number {
    let s = createSplash(splashLevels[0], seed, false), swipes = 0, target = -1;
    let stroke: { x: number; y: number; end: number } | null = null;
    const seen = new Map<number, Sight>();
    while (s.tick < 30 * TICKS_PER_SECOND && s.phase === 'play' && swipes <= ISSUE.swipes) {
      seen.set(s.tick, sightOf(s));
      const late = seen.get(s.tick - REACTION_TICKS);
      if (!stroke && late) {
        const fruit = late.objects.find(o => o.kind === 'fruit' && o.id > target && o.vy <= NEAR_TOP && o.vy > -NEAR_TOP);
        if (fruit) {
          target = fruit.id; swipes++;
          stroke = { x: fruit.x - 0.25, y: fruit.y + off, end: fruit.x + 0.25 };
          s = splashReduce(s, { type: 'down', id: swipes, x: stroke.x, y: stroke.y });
        }
      } else if (stroke && s.tick % 4 === 0) {
        stroke.x = Math.min(stroke.end, stroke.x + 4 / TICKS_PER_SECOND);
        s = splashReduce(s, { type: 'move', id: swipes, x: stroke.x, y: stroke.y });
        if (stroke.x >= stroke.end) { s = splashReduce(s, { type: 'up', id: swipes }); stroke = null; }
      }
      if (s.sliced > 0) return swipes;
      s = splashStep(s, { type: 'tick' }, DT);
    }
    return Infinity;
  }

  it.each(splashLevels[0].seeds)('W1-1 seed %i: a child copying the lesson slices within three swipes, steady or up to 0.03 H off', seed => {
    for (const off of [0, -0.03, 0.03]) expect(firstSliceSwipe(seed, off), `off ${off}`).toBeLessThanOrEqual(ISSUE.swipes);
    // Planted fault: a child who swipes 0.3 H above each fruit never slices, so the check fails.
    expect(firstSliceSwipe(seed, 0.3)).toBeGreaterThan(ISSUE.swipes);
  });
});
