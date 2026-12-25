/**
 * splash p1.18 (issue #486): Fruit Splash's words, as written.
 *
 * - The goal line, finish title, Helper text, "Show me" words and the playing intro are the game's own (words.ts); the
 *   tagline and hero line are its descriptor's (registry.ts), kept as written at splash p1.08.
 * - Each is shown or spoken where it belongs: the level card's goal for a level and for Free Play, the result's title
 *   (spoken by VoiceOver too), the Helper line by the switch, Free Play's own lesson words, and the intro under the key
 *   the entry speaks at every level and in Free Play.
 * - None uses a straight apostrophe, so what is shown and what is spoken never differ by one.
 * - The intro is in scripts/arcade-speech.json word for word. splash p1.19 (#487): the build lead recorded it in both
 *   voices from those words; scripts/learn/arcade.json holds them, both clips ship, and UNRECORDED no longer lists it.
 * - World 1's lesson plays W1-4's served seed (W1-1 and W1-2 never toss two fruit together), so every line that names
 *   the big splash says it comes when two fruit fly up together, and none promises it on the level the child opened.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { allArcadeGames } from '../src/arcade/registry';
import { splashLevels } from '../src/arcade/games/fruit-splash/splash/levels';

vi.mock('react-native', () => ({ View: 'View', Text: 'Text' }));
const { splashPlay } = await import('../src/arcade/games/fruit-splash/play/entry');
const W = await import('../src/arcade/games/fruit-splash/play/words');
const { UNRECORDED } = await import('../src/arcade/unrecorded');
const { WORLD_1_LESSON } = await import('../src/arcade/games/fruit-splash/play/lesson');
const speech = JSON.parse(readFileSync(new URL('../scripts/arcade-speech.json', import.meta.url), 'utf8')) as Record<string, string>;

/** True when every line that names the big splash ties it to two fruit flying up together (the lesson's own labels: tests/splash-lesson-view.test.tsx). */
const bigSplashIsConditional = (lines: readonly string[]) =>
  lines.filter(line => /big splash/.test(line)).every(line => /two (fruit )?(fly|flew) up together/.test(line));

const splash = allArcadeGames.find(g => g.id === 'fruit-splash')!;

describe('Fruit Splash\'s words', () => {
  it('are the goal line, tagline, hero line, finish title, Helper text, lesson words and intro as written', () => {
    expect({
      goal: W.SPLASH_GOAL, freeGoal: W.SPLASH_FREE_GOAL, tagline: splash.tagline, hero: splash.hero, finish: W.SPLASH_CLEARED, helper: W.SPLASH_HELPER,
      teaching: W.SPLASH_TEACHING, free: W.SPLASH_FREE_TEACHING, intro: W.SPLASH_INTRO,
    }).toEqual({
      goal: 'Swipe to slice the fruit Flip tosses. When two fly up together, one swipe through both makes a big splash.',
      freeGoal: 'Slice as many fruit as you like, and leave the puffer fish alone. Tap Finish to stop.',
      tagline: 'Flip tosses the fruit. You make the splash!',
      hero: 'Flip the spinner dolphin',
      finish: 'Basket full!',
      helper: 'Helper makes the fruit bigger and slower, and they float higher. No puffer fish. Same stars.',
      teaching: 'Swipe across a fruit to slice it, and its halves drop in your basket. When two fruit fly up together, one swipe through both makes a big splash. A fruit you miss just splashes back into the sea.',
      free: 'Swipe across a fruit to slice it, and its halves drop in your basket. When two fruit fly up together, one swipe through both makes a big splash. A fruit you miss just splashes back into the sea. Leave the puffer fish alone: slicing one takes away 3 points.',
      intro: 'Flip tosses fruit up from the waves. Swipe across a fruit to slice it into your basket. When two fly up together, slice both with one swipe for a big splash!',
    });
  });

  it('are shown and spoken where they belong', () => {
    const play = splashPlay();
    for (const level of splashLevels) expect(play.goal!(level, false)).toBe(W.SPLASH_GOAL);
    expect(play.goal!('endless', false)).toBe(W.SPLASH_FREE_GOAL);
    expect(play.clearedTitle).toBe(W.SPLASH_CLEARED);
    expect(play.helperDetail).toBe(W.SPLASH_HELPER);
    expect(W.SPLASH_SPEECH).toBe('arcade-splash-intro');
    for (const level of [...splashLevels, 'endless' as const]) for (const together of [false, true]) expect(play.speech(false, together, level)).toBe(W.SPLASH_SPEECH);
    // The finish title is the game's own, not another game's.
    expect(W.SPLASH_CLEARED).not.toBe('What a splash!');
  });

  it('give the intro to scripts/arcade-speech.json word for word, recorded in both voices from the same words', () => {
    expect(speech['arcade-splash-intro']).toBe('Flip tosses fruit up from the waves. Swipe across a fruit to slice it into your basket. When two fly up together, slice both with one swipe for a big splash!');
    expect(speech[W.SPLASH_SPEECH]).toBe(W.SPLASH_INTRO);
    const clips = JSON.parse(readFileSync(new URL('../scripts/learn/arcade.json', import.meta.url), 'utf8')) as Record<string, string>;
    expect(clips['arcade-splash-intro']).toBe(W.SPLASH_INTRO);
    expect(UNRECORDED.has('arcade-splash-intro')).toBe(false);
    for (const clip of ['assets/audio/arcade-splash-intro.m4a', 'assets/audio/calm/arcade-splash-intro.m4a']) expect(existsSync(clip), clip).toBe(true);
  });

  it('tie the big splash to two fruit flying up together, and never promise it on the level the child opened', () => {
    const lines = [W.SPLASH_INTRO, W.SPLASH_GOAL, W.SPLASH_TEACHING, W.SPLASH_FREE_TEACHING];
    expect(lines.filter(line => /big splash/.test(line))).toHaveLength(4);
    expect(bigSplashIsConditional(lines)).toBe(true);
    // Planted fault: the old goal line promised it outright.
    expect(bigSplashIsConditional(['Swipe to slice the fruit Flip tosses. Two in one swipe make a big splash.'])).toBe(false);
    // World 1's lesson is W1-4's served seed.
    expect([WORLD_1_LESSON.level, WORLD_1_LESSON.seed]).toEqual(['w1-4', 178341381]);
  });

  it('use no straight apostrophe', () => {
    for (const text of [W.SPLASH_GOAL, W.SPLASH_FREE_GOAL, W.SPLASH_CLEARED, W.SPLASH_HELPER, W.SPLASH_TEACHING, W.SPLASH_FREE_TEACHING, W.SPLASH_INTRO, splash.tagline, splash.hero]) expect(text).not.toContain("'");
  });
});
