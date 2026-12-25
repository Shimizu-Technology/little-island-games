/**
 * order p1.14 (issue #510): Tall Order's recorded intro line is written, as text, for both voices.
 *
 * - The playing intro's words are in scripts/arcade-speech.json under the key Tall Order's entry speaks, word for word
 *   the entry's own `ORDER_INTRO`, with the same curly apostrophe (’) as the on-screen lesson words.
 * - order p1.15 (#511): the build lead recorded it in both voices. scripts/learn/arcade.json (both voices are made from
 *   it) holds the same words, both clips ship, and src/arcade/unrecorded.ts no longer lists it.
 * - The lesson and card words Tall Order shows stay as written here.
 */
import { existsSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import speech from '../scripts/arcade-speech.json';
import recorded from '../scripts/learn/arcade.json';
import { UNRECORDED } from '../src/arcade/unrecorded';
import { orderLevels } from '../src/arcade/games/tall-order/order/levels';
import { tallOrderGame } from '../src/arcade/games/tall-order/play/game';

vi.mock('react-native', () => ({ View: 'View', Text: 'Text' }));
const { orderPlay, ORDER_FREE_TEACHING, ORDER_GOAL, ORDER_HELPER, ORDER_INTRO, ORDER_INTRO_KEY, ORDER_TEACHING } = await import('../src/arcade/games/tall-order/play/entry');

const lines = speech as Record<string, string>, clips = recorded as Record<string, string>;

describe('Tall Order\'s playing intro', () => {
  it('is written word for word under the key the entry speaks, at every level and in Free Play', () => {
    expect(ORDER_INTRO_KEY).toBe('arcade-order-intro');
    expect(lines[ORDER_INTRO_KEY]).toBe('Slide your tray under the falling fruit. Catch the fruit on Rio’s card, and stack them tall. A miss just drops in the sand.');
    expect(lines[ORDER_INTRO_KEY]).toBe(ORDER_INTRO);
    for (const level of [...orderLevels, 'endless' as const]) for (const together of [false, true]) expect(orderPlay.speech(false, together, level)).toBe(ORDER_INTRO_KEY);
  });

  it('uses the curly apostrophe, as the lesson\'s words on screen do', () => {
    expect(ORDER_INTRO).toContain('Rio’s');
    expect(ORDER_INTRO).not.toContain("'");
    expect(ORDER_TEACHING).toContain('Rio’s');
    for (const text of [ORDER_TEACHING, ORDER_FREE_TEACHING]) expect(text).not.toContain("'");
  });

  it('is recorded in both voices from the same words, and no longer listed as unrecorded', () => {
    expect(clips[ORDER_INTRO_KEY]).toBe(ORDER_INTRO);
    expect(UNRECORDED.has(ORDER_INTRO_KEY)).toBe(false);
    for (const clip of ['assets/audio/arcade-order-intro.m4a', 'assets/audio/calm/arcade-order-intro.m4a']) expect(existsSync(clip), clip).toBe(true);
  });
});

describe('Tall Order\'s words', () => {
  it('are the goal line, tagline, hero line, finish title, Helper text and lesson words as written', () => {
    expect({
      goal: ORDER_GOAL, tagline: tallOrderGame.tagline, hero: tallOrderGame.hero, finish: orderPlay.clearedTitle, helper: ORDER_HELPER,
      teaching: ORDER_TEACHING, free: ORDER_FREE_TEACHING,
    }).toEqual({
      goal: 'Slide the tray. Catch the fruit on the card.',
      tagline: 'Catch the fruit. Stack it tall!',
      hero: 'Rio the reef heron',
      finish: 'Picnic time!',
      helper: 'Helper makes the fruit fall slower and the tray wider. Same fruit, same stars.',
      teaching: 'Drag to slide the tray under the falling fruit. Catch the fruit Rio’s card asks for. A miss just drops in the sand.',
      free: 'Drag to slide the tray under the falling fruit. Catch the fruit Rio’s card asks for. A miss just drops in the sand. A fruit the card doesn’t want bounces off the top.',
    });
    expect(orderPlay.helperDetail).toBe(ORDER_HELPER);
    expect(orderPlay.goal!('endless', false)).toBe(ORDER_GOAL);
  });
});
