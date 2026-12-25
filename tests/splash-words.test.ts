/**
 * splash p1.18 (issue #486): Fruit Splash's words, as written.
 *
 * - The goal line, finish title, Helper text, "Show me" words and the playing intro are the game's own (words.ts); the
 *   tagline and hero line are its descriptor's (registry.ts), kept as written at splash p1.08.
 * - Each is shown or spoken where it belongs: the level card's goal for a level and for Free Play, the result's title
 *   (spoken by VoiceOver too), the Helper line by the switch, Free Play's own lesson words, and the intro under the key
 *   the entry speaks at every level and in Free Play.
 * - None uses a straight apostrophe, so what is shown and what is spoken never differ by one.
 */
import { describe, expect, it, vi } from 'vitest';
import { allArcadeGames } from '../src/arcade/registry';
import { splashLevels } from '../src/arcade/games/fruit-splash/splash/levels';

vi.mock('react-native', () => ({ View: 'View', Text: 'Text' }));
const { splashPlay } = await import('../src/arcade/games/fruit-splash/play/entry');
const W = await import('../src/arcade/games/fruit-splash/play/words');

const splash = allArcadeGames.find(g => g.id === 'fruit-splash')!;

describe('Fruit Splash\'s words', () => {
  it('are the goal line, tagline, hero line, finish title, Helper text, lesson words and intro as written', () => {
    expect({
      goal: W.SPLASH_GOAL, freeGoal: W.SPLASH_FREE_GOAL, tagline: splash.tagline, hero: splash.hero, finish: W.SPLASH_CLEARED, helper: W.SPLASH_HELPER,
      teaching: W.SPLASH_TEACHING, free: W.SPLASH_FREE_TEACHING, intro: W.SPLASH_INTRO,
    }).toEqual({
      goal: 'Swipe to slice the fruit Flip tosses. Two in one swipe make a big splash.',
      freeGoal: 'Slice as many fruit as you like, and leave the puffer fish alone. Tap Finish to stop.',
      tagline: 'Flip tosses the fruit. You make the splash!',
      hero: 'Flip the spinner dolphin',
      finish: 'Basket full!',
      helper: 'Helper makes the fruit bigger and slower, and they float higher. No puffer fish. Same stars.',
      teaching: 'Swipe across a fruit to slice it, and its halves drop in your basket. Slice two with one swipe for a big splash. A fruit you miss just splashes back into the sea.',
      free: 'Swipe across a fruit to slice it, and its halves drop in your basket. Slice two with one swipe for a big splash. A fruit you miss just splashes back into the sea. Leave the puffer fish alone: slicing one takes away 3 points.',
      intro: 'Flip tosses fruit up from the waves. Swipe across a fruit to slice it into your basket. Slice two with one swipe for a big splash!',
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

  it('use no straight apostrophe', () => {
    for (const text of [W.SPLASH_GOAL, W.SPLASH_FREE_GOAL, W.SPLASH_CLEARED, W.SPLASH_HELPER, W.SPLASH_TEACHING, W.SPLASH_FREE_TEACHING, W.SPLASH_INTRO, splash.tagline, splash.hero]) expect(text).not.toContain("'");
  });
});
